import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { hacherMotDePasse } from '../../src/auth/mot-de-passe';
import { Role } from '../../src/auth/types';
import { BackofficeService } from '../../src/backoffice/backoffice.service';
import { cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { JournalNotificateur } from '../../src/notifications/notificateur';
import { OsrmService } from '../../src/osrm/osrm.service';
import { ParametresService } from '../../src/parametres/parametres.service';
import { CLE_ATTENTES, cleAttente } from '../../src/propositions/attente.store';
import { CLE_EXPIRATIONS_PROPOSITIONS } from '../../src/propositions/cloture.service';
import { ExpirationPropositionsService } from '../../src/propositions/expiration-propositions.service';
import type {
  ClientsEnAttente,
  PropositionChauffeur,
  PropositionClient,
} from '../../src/propositions/propositions.service';
import { etaParTrace } from '../../src/recherche/classement';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Taxi } from '../support/fixtures';

/*
 * EF-86 à EF-89, RM-26 à RM-30 : clients en attente et propositions du chauffeur, contre PostGIS
 * et Redis réels. L'état vivant des taxis est écrit directement dans Redis (comme carte-client-7a).
 * Le tour d'expiration de l'API est arrêté : les tests l'appellent eux-mêmes, sans attendre 30 s.
 */

const LIGNE = 'Agdal → Hay Riad';
const AUTRE_LIGNE = 'Bab Chellah → Hay Riad';
const DESTINATION_M = 5000;

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let expiration: ExpirationPropositionsService;
let journal: JournalNotificateur;
let url: string;
const sockets: Socket[] = [];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Attend qu'une condition devienne vraie (effets publiés après le COMMIT). */
async function jusqua(f: () => Promise<boolean> | boolean, ms = 3000): Promise<void> {
  const fin = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > fin) throw new Error('condition non remplie à temps');
    await pause(20);
  }
}

async function pointA(ligneId: string, m: number) {
  const r = await pool.query<{ lon: number; lat: number }>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [ligneId, m],
  );
  return r.rows[0];
}

async function vivant(taxi: Taxi, m: number, ageS = 0, plus: Record<string, string> = {}) {
  const p = await pointA(taxi.ligneId, m);
  const vu = Date.now() - ageS * 1000;
  await redis.hset(cleTaxi(taxi.serviceId), {
    ligne_id: taxi.ligneId,
    lat: p.lat,
    lon: p.lon,
    vitesse: 30,
    horodatage: vu,
    last_seen: vu,
    abscisse: m,
    ...plus,
  });
}

/** Un taxi en route à l'abscisse 600 m. */
async function taxiA(m = 600, occupees = 0, aLaStation = false, ligne = LIGNE): Promise<Taxi> {
  const t = await fx.taxi(ligne, occupees, 6, aLaStation);
  await vivant(t, m);
  return t;
}

const attendre = async (
  c: Compte,
  ligneId: string,
  m: number,
  nbPlaces = 1,
  dest = DESTINATION_M,
) =>
  http()
    .put('/attente')
    .set(bearer(c))
    .send({
      position: await pointA(ligneId, m),
      destination: await pointA(ligneId, dest),
      nbPlaces,
    });

/** Un nouveau client qui attend à l'abscisse m. */
async function clientA(ligneId: string, m = 1500, nbPlaces = 1): Promise<Compte> {
  const c = await fx.compte('CLIENT');
  const r = await attendre(c, ligneId, m, nbPlaces);
  expect(r.status).toBe(200);
  return c;
}

const attenteDe = async (c: Compte) =>
  (JSON.parse((await redis.get(cleAttente(c.id))) ?? '{"id":null}') as { id: string | null }).id;

async function liste(taxi: Taxi): Promise<ClientsEnAttente> {
  const r = await http().get('/services/courant/clients-en-attente').set(bearer(taxi.chauffeur));
  expect(r.status).toBe(200);
  return r.body as ClientsEnAttente;
}
/** Le client dans la liste du chauffeur, sinon undefined. */
async function vuPar(taxi: Taxi, c: Compte) {
  const id = await attenteDe(c);
  return (await liste(taxi)).clients.find((x) => x.attenteId === id);
}

const proposer = async (taxi: Taxi, c: Compte) =>
  http()
    .post('/propositions')
    .set(bearer(taxi.chauffeur))
    .send({ attenteId: (await attenteDe(c)) ?? randomUUID() });

async function proposition(taxi: Taxi, c: Compte): Promise<PropositionChauffeur> {
  const r = await proposer(taxi, c);
  expect(r.body).toMatchObject({ etat: 'EN_ATTENTE' });
  expect(r.status).toBe(201);
  return r.body as PropositionChauffeur;
}
const repondre = (c: Compte, id: string, reponse: 'accepter' | 'refuser') =>
  http().post(`/propositions/${id}/${reponse}`).set(bearer(c));

const reservees = async (t: Taxi) => (await fx.compteurs(t.serviceId)).places_reservees;
const etatDe = async (id: string) =>
  (
    await pool.query<{ etat: string; exacts: number }>(
      `SELECT etat, num_nonnulls(position_client, destination_client) AS exacts
         FROM proposition WHERE id = $1`,
      [id],
    )
  ).rows[0];
/** Fait passer l'échéance d'une proposition, comme si le délai était écoulé. */
const echoir = (id: string) =>
  pool.query(`UPDATE proposition SET expire_le = now() - interval '1 second' WHERE id = $1`, [id]);

const reserver = async (c: Compte, taxi: Taxi, m = 1500) =>
  http()
    .post('/reservations')
    .set(bearer(c))
    .send({
      serviceId: taxi.serviceId,
      nbPlaces: 1,
      priseEnCharge: await pointA(taxi.ligneId, m),
      depose: await pointA(taxi.ligneId, DESTINATION_M),
      cleIdempotence: randomUUID(),
    });

async function connecter(c: Compte): Promise<Socket> {
  const s = io(url, {
    auth: { token: c.jeton },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(s);
  await new Promise<void>((ok, ko) => {
    s.once('connect', () => ok());
    s.once('connect_error', ko);
  });
  await pause(100);
  return s;
}
function collecter<T>(s: Socket, evenement: string): T[] {
  const recus: T[] = [];
  s.on(evenement, (d: T) => recus.push(d));
  return recus;
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  expiration = app.get(ExpirationPropositionsService);
  expiration.onModuleDestroy();
  journal = app.get(JournalNotificateur, { strict: false });
});

afterAll(async () => {
  try {
    sockets.forEach((s) => s.disconnect());
    if (redis) {
      const cles = await redis.keys('attente:*');
      if (cles.length > 0) await redis.del(...cles);
      await redis.del(CLE_ATTENTES, CLE_EXPIRATIONS_PROPOSITIONS);
    }
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('PUT et DELETE /attente (EF-86)', () => {
  it('garde l’attente 60 s dans Redis, la renouvelle, et change d’identifiant si la demande change', async () => {
    const ligneId = await fx.ligneId(LIGNE);
    const c = await fx.compte('CLIENT');
    const r = await attendre(c, ligneId, 1500);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ dureeS: 60 });
    expect(await redis.ttl(cleAttente(c.id))).toBeGreaterThan(55);
    const premier = await attenteDe(c);
    await redis.expire(cleAttente(c.id), 10);
    expect((await attendre(c, ligneId, 1520)).status).toBe(200);
    expect(await redis.ttl(cleAttente(c.id))).toBeGreaterThan(55);
    expect(await attenteDe(c)).toBe(premier);
    await attendre(c, ligneId, 1520, 3);
    expect(await attenteDe(c)).not.toBe(premier);
    // Rien n'est écrit dans PostgreSQL tant que personne ne propose.
    const n = await pool.query('SELECT 1 FROM proposition WHERE client_id = $1', [c.id]);
    expect(n.rows).toHaveLength(0);
    expect((await http().delete('/attente').set(bearer(c))).status).toBe(204);
    expect(await attenteDe(c)).toBeNull();
    expect(await redis.zscore(CLE_ATTENTES, c.id)).toBeNull();
  });

  it('disparaît sans renouvellement (app fermée), même si l’index Redis la contient encore', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    const id = await attenteDe(c);
    expect(await vuPar(taxi, c)).toBeDefined();
    await redis.del(cleAttente(c.id));
    expect((await liste(taxi)).clients.some((x) => x.attenteId === id)).toBe(false);
    await redis.zadd(CLE_ATTENTES, Date.now() - 1, c.id);
    await liste(taxi);
    expect(await redis.zscore(CLE_ATTENTES, c.id)).toBeNull();
  });

  it('refuse un client qui a déjà une réservation, et efface l’attente à la réservation', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    expect((await reserver(c, taxi)).status).toBe(201);
    await jusqua(async () => (await attenteDe(c)) === null);
    const r = await attendre(c, taxi.ligneId, 1500);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'RESERVATION_EN_COURS' });
    expect(await attenteDe(c)).toBeNull();
  });

  it('refuse une destination qu’aucune ligne ne relie, et une demande mal formée', async () => {
    const ligneId = await fx.ligneId(LIGNE);
    const c = await fx.compte('CLIENT');
    const loin = await http()
      .put('/attente')
      .set(bearer(c))
      .send({
        position: await pointA(ligneId, 1500),
        destination: { lon: -6.75, lat: 34.06 },
        nbPlaces: 1,
      });
    expect(loin.status).toBe(409);
    expect(loin.body).toMatchObject({ code: 'AUCUNE_LIGNE' });
    expect((await attendre(c, ligneId, 1500, 7)).status).toBe(400);
    expect((await attendre(c, ligneId, 1500, 0)).status).toBe(400);
    expect(await attenteDe(c)).toBeNull();
  });
});

describe('GET /services/courant/clients-en-attente (EF-87)', () => {
  it('montre le point de montée sur le tracé, la distance, les places et l’arrêt, rien d’autre', async () => {
    const taxi = await taxiA(600);
    const c = await fx.compte('CLIENT');
    await pool.query(`UPDATE utilisateur SET prenom = 'Prenomsecret' WHERE id = $1`, [c.id]);
    // Le client est à une centaine de mètres du tracé : son point exact ne doit pas sortir.
    const p = await pointA(taxi.ligneId, 1500);
    const exact = { lon: p.lon + 0.0009, lat: p.lat + 0.0007 };
    const dest = await pointA(taxi.ligneId, DESTINATION_M);
    const destination = { lon: dest.lon + 0.0004, lat: dest.lat };
    await http()
      .put('/attente')
      .set(bearer(c))
      .send({ position: exact, destination, nbPlaces: 2 })
      .expect(200);
    const r = await http().get('/services/courant/clients-en-attente').set(bearer(taxi.chauffeur));
    const id = await attenteDe(c);
    const vu = (r.body as ClientsEnAttente).clients.find((x) => x.attenteId === id)!;
    expect(Object.keys(vu).sort()).toEqual(
      [
        'attenteId',
        'nbPlaces',
        'pointMontee',
        'abscisseMonteeM',
        'distanceM',
        'arretDescente',
        'blocage',
      ].sort(),
    );
    expect(vu).toMatchObject({ nbPlaces: 2, blocage: null });
    expect(vu.distanceM).toBe(vu.abscisseMonteeM - 600);
    expect(Math.abs(vu.abscisseMonteeM - 1500)).toBeLessThan(150);
    const arret = await pool.query<{ nom: string }>(
      'SELECT nom FROM arret WHERE ligne_id = $1 ORDER BY abs(abscisse_m - $2) LIMIT 1',
      [taxi.ligneId, DESTINATION_M],
    );
    expect(vu.arretDescente).toBe(arret.rows[0].nom);
    const d = await pool.query<{ m: number }>(
      `SELECT ST_Distance(trace::geography, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography)
                ::float8 AS m FROM ligne WHERE id = $1`,
      [taxi.ligneId, vu.pointMontee.lon, vu.pointMontee.lat],
    );
    expect(d.rows[0].m).toBeLessThan(1);
    const tel = await pool.query<{ telephone: string }>(
      'SELECT telephone FROM utilisateur WHERE id = $1',
      [c.id],
    );
    for (const secret of [
      c.id,
      'Prenomsecret',
      tel.rows[0].telephone,
      String(exact.lon),
      String(exact.lat),
      String(destination.lon),
    ]) {
      expect(r.text).not.toContain(secret);
    }
  });

  it('ne montre ni un client dépassé, ni trop loin, ni dans l’autre sens, ni trop nombreux', async () => {
    const taxi = await taxiA(2000, 4);
    const devant = await clientA(taxi.ligneId, 2600, 2);
    const passe = await clientA(taxi.ligneId, 1500);
    const nombreux = await clientA(taxi.ligneId, 2700, 3);
    const inverse = await fx.compte('CLIENT');
    await attendre(inverse, taxi.ligneId, 3500, 1, 2500);
    const loin = await fx.compte('CLIENT');
    const p = await pointA(taxi.ligneId, 2600);
    await redis
      .multi()
      .set(
        cleAttente(loin.id),
        JSON.stringify({
          id: randomUUID(),
          clientId: loin.id,
          nbPlaces: 1,
          position: { lon: p.lon + 0.02, lat: p.lat + 0.02 },
          destination: await pointA(taxi.ligneId, DESTINATION_M),
          depuis: Date.now(),
        }),
        'EX',
        60,
      )
      .zadd(CLE_ATTENTES, Date.now() + 60_000, loin.id)
      .exec();
    expect(await vuPar(taxi, devant)).toBeDefined();
    for (const c of [passe, nombreux, inverse, loin]) expect(await vuPar(taxi, c)).toBeUndefined();
    const refuse = await proposer(taxi, passe);
    expect(refuse.status).toBe(409);
    expect(refuse.body).toMatchObject({ code: 'CLIENT_DEPASSE' });
    expect((await proposer(taxi, nombreux)).body).toMatchObject({ code: 'PLACES_INSUFFISANTES' });
    expect((await proposer(taxi, loin)).body).toMatchObject({ code: 'CLIENT_INDISPONIBLE' });
    expect(await reservees(taxi)).toBe(0);
  });

  it('trie du plus proche au plus loin', async () => {
    const taxi = await taxiA(600);
    const b = await clientA(taxi.ligneId, 2400);
    const a = await clientA(taxi.ligneId, 1100);
    const ids = (await liste(taxi)).clients.map((x) => x.attenteId);
    expect(ids.indexOf((await attenteDe(a))!)).toBeLessThan(ids.indexOf((await attenteDe(b))!));
    const distances = (await liste(taxi)).clients.map((x) => x.distanceM);
    expect(distances).toEqual([...distances].sort((x, y) => x - y));
  });

  it('dit pourquoi la liste est vide : position ancienne ou déviation', async () => {
    const taxi = await fx.taxi(LIGNE);
    const c = await clientA(taxi.ligneId);
    expect(await liste(taxi)).toEqual({ clients: [], indisponible: 'POSITION' });
    await vivant(taxi, 600, 65);
    expect(await liste(taxi)).toEqual({ clients: [], indisponible: 'POSITION' });
    expect((await proposer(taxi, c)).body).toMatchObject({ code: 'POSITION_NON_A_JOUR' });
    await vivant(taxi, 600, 0, { deviation: '1' });
    expect(await liste(taxi)).toEqual({ clients: [], indisponible: 'DEVIATION' });
    expect((await proposer(taxi, c)).body).toMatchObject({ code: 'TAXI_EN_DEVIATION' });
  });

  it('taxi à la station : montre tous les clients, bloque ceux qui sont ailleurs (409)', async () => {
    const taxi = await taxiA(40, 0, true);
    const ici = await clientA(taxi.ligneId, 30);
    const ailleurs = await clientA(taxi.ligneId, 1500);
    expect(await vuPar(taxi, ici)).toMatchObject({ blocage: null, distanceM: 0 });
    expect(await vuPar(taxi, ailleurs)).toMatchObject({ blocage: 'STATION' });
    const r = await proposer(taxi, ailleurs);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      code: 'TAXI_A_LA_STATION',
      message: 'Quittez la station pour proposer à ce client',
    });
    expect(await reservees(taxi)).toBe(0);
    const p = await proposition(taxi, ici);
    expect((await repondre(ici, p.id, 'accepter')).status).toBe(200);
    await pool.query('UPDATE service_taxi SET a_la_station = false WHERE id = $1', [
      taxi.serviceId,
    ]);
    await vivant(taxi, 400);
    expect(await vuPar(taxi, ailleurs)).toMatchObject({ blocage: null });
    await proposition(taxi, ailleurs);
  });
});

describe('proposition du chauffeur (EF-88, RM-26 à RM-28)', () => {
  it('bloque les places, prévient le client sans donnée du chauffeur, et se rejoue sans doublon', async () => {
    const taxi = await taxiA(600, 1);
    await fx.noter(taxi, 4.2);
    await pool.query(`UPDATE utilisateur SET prenom = 'Chauffeursecret' WHERE id = $1`, [
      taxi.chauffeur.id,
    ]);
    const c = await clientA(taxi.ligneId, 1500, 2);
    const prochain = collecter<PropositionClient>(await connecter(c), 'proposition');
    const chezLui = collecter<PropositionChauffeur>(await connecter(taxi.chauffeur), 'proposition');
    const p = await proposition(taxi, c);
    expect(Object.keys(p).sort()).toEqual(
      [
        'id',
        'etat',
        'nbPlaces',
        'expireDansS',
        'dureeS',
        'pointMontee',
        'abscisseMonteeM',
        'arretDescente',
      ].sort(),
    );
    expect(p.expireDansS).toBeGreaterThan(27);
    expect(p.expireDansS).toBeLessThanOrEqual(30);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 1,
      places_reservees: 2,
    });

    await jusqua(() => prochain.length > 0 && chezLui.length > 0);
    const vue = prochain[0];
    expect(vue).toMatchObject({
      id: p.id,
      etat: 'EN_ATTENTE',
      nbPlaces: 2,
      numeroTaxi: '999',
      ligneNom: LIGNE,
      noteChauffeur: 4.2,
      reservationId: null,
    });
    expect(vue.montantDh).toBe(2 * vue.tarifPlaceDh);
    expect(vue.marcheDepartM).toBeLessThan(5);
    // Sans OSRM : le tracé à 20 km/h, comme dans la recherche.
    expect(vue.etaS).toBe(etaParTrace(600, p.abscisseMonteeM));
    const immat = await pool.query<{ immatriculation: string }>(
      'SELECT immatriculation FROM vehicule WHERE id = $1',
      [taxi.vehiculeId],
    );
    for (const secret of [
      'Chauffeursecret',
      immat.rows[0].immatriculation,
      taxi.chauffeur.id,
      taxi.chauffeurId,
    ]) {
      expect(JSON.stringify(vue)).not.toContain(secret);
    }
    expect(JSON.stringify(chezLui)).not.toContain(c.id);

    // Même requête rejouée après une coupure : même proposition, places bloquées une fois.
    const encore = await proposer(taxi, c);
    expect(encore.status).toBe(200);
    expect(encore.body).toMatchObject({ id: p.id });
    expect(await reservees(taxi)).toBe(2);

    // Notification : au client seulement, périmée à l'échéance, sans donnée personnelle.
    await jusqua(() => journal.historique.some((n) => n.donnees.propositionId === p.id));
    const notifs = journal.historique.filter((n) => n.donnees.propositionId === p.id);
    expect(notifs).toHaveLength(1);
    expect(notifs[0]).toMatchObject({
      utilisateurId: c.id,
      titre: 'Un taxi vous propose 2 places',
    });
    expect(notifs[0].corps).toMatch(/^Taxi n° 999 · Répondez dans les \d+ s$/);
    expect(new Date(notifs[0].expireLe!).getTime()).toBeGreaterThan(Date.now());
  });

  it('annonce le temps d’arrivée d’OSRM, calculé une fois à la proposition', async () => {
    const taxi = await taxiA(600);
    const c = await clientA(taxi.ligneId, 1500);
    const recu = collecter<PropositionClient>(await connecter(c), 'proposition');
    const espion = jest.spyOn(app.get(OsrmService), 'durees').mockResolvedValue([95.4]);
    try {
      const p = await proposition(taxi, c);
      const depart = await pointA(taxi.ligneId, 600);
      expect(espion).toHaveBeenCalledTimes(1);
      expect(espion.mock.calls[0][0][0].lat).toBeCloseTo(depart.lat, 5);
      expect(espion.mock.calls[0][1]).toEqual(p.pointMontee);
      await jusqua(() => recu.length > 0);
      expect(recu[0].etaS).toBe(95);
      // Le taxi avance, l'app est rouverte et la requête rejouée : la valeur annoncée reste.
      await vivant(taxi, 1200);
      expect((await proposer(taxi, c)).status).toBe(200);
      const relue = await http().get('/propositions/courante').set(bearer(c));
      expect(relue.body).toMatchObject({ id: p.id, etaS: 95 });
      expect(espion).toHaveBeenCalledTimes(1);
    } finally {
      espion.mockRestore();
    }
  });

  it('part quand même si le temps d’arrivée ne peut pas être estimé', async () => {
    const taxi = await taxiA(600);
    const c = await clientA(taxi.ligneId, 1500);
    const recu = collecter<PropositionClient>(await connecter(c), 'proposition');
    const espion = jest.spyOn(app.get(OsrmService), 'durees').mockRejectedValue(new Error('panne'));
    try {
      const p = await proposition(taxi, c);
      await jusqua(() => recu.length > 0);
      expect(recu[0]).toMatchObject({ id: p.id, etat: 'EN_ATTENTE', etaS: null });
      expect(await reservees(taxi)).toBe(1);
    } finally {
      espion.mockRestore();
    }
  });

  it('se retrouve après un redémarrage de l’app, des deux côtés, puis donne 404', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    const duClient = () => http().get('/propositions/courante').set(bearer(c));
    const duChauffeur = () =>
      http().get('/services/courant/proposition').set(bearer(taxi.chauffeur));
    expect((await duClient()).status).toBe(404);
    expect((await duChauffeur()).status).toBe(404);
    const p = await proposition(taxi, c);
    expect((await duClient()).body).toMatchObject({ id: p.id, etat: 'EN_ATTENTE' });
    expect((await duChauffeur()).body).toMatchObject({ id: p.id, etat: 'EN_ATTENTE' });
    // Échue mais pas encore traitée par le serveur : elle n'est plus proposée à l'écran.
    await echoir(p.id);
    expect((await duClient()).status).toBe(404);
    expect((await duChauffeur()).status).toBe(404);
  });

  it('une seule en attente par chauffeur et par client (RM-27), garantie par la base', async () => {
    const [a, b] = [await taxiA(600), await taxiA(700)];
    const [x, y] = [await clientA(a.ligneId), await clientA(a.ligneId, 1600)];
    await proposition(a, x);
    const autreClient = await proposer(a, y);
    expect(autreClient.status).toBe(409);
    expect(autreClient.body).toMatchObject({ code: 'PROPOSITION_EN_ATTENTE' });
    // x répond déjà à un autre taxi : il n'est plus dans la liste de b.
    expect(await vuPar(b, x)).toBeUndefined();
    expect((await proposer(b, x)).status).toBe(409);
    expect(await reservees(a)).toBe(1);
    expect(await reservees(b)).toBe(0);
    await expect(
      pool.query(
        `INSERT INTO proposition (service_id, chauffeur_id, client_id, nb_places, abscisse_montee_m,
                                  abscisse_descente_m, position_client, destination_client,
                                  tarif_place_dh, tarif_nuit, expire_le)
         SELECT $1, $2, client_id, 1, 1, 2, position_client, destination_client, 5, false, now()
           FROM proposition WHERE service_id = $3 AND etat = 'EN_ATTENTE'`,
        [b.serviceId, b.chauffeurId, a.serviceId],
      ),
    ).rejects.toMatchObject({ constraint: 'proposition_une_en_attente_par_client' });
  });

  it('après un refus, le même chauffeur attend 5 min ; un autre peut proposer (RM-28)', async () => {
    const [a, b] = [await taxiA(600), await taxiA(700)];
    const c = await clientA(a.ligneId);
    const p = await proposition(a, c);
    expect((await repondre(c, p.id, 'refuser')).body).toMatchObject({ etat: 'REFUSEE' });
    expect(await reservees(a)).toBe(0);
    expect(await vuPar(a, c)).toBeUndefined();
    expect((await proposer(a, c)).body).toMatchObject({ code: 'CLIENT_INDISPONIBLE' });
    const autre = await proposition(b, c);
    await repondre(c, autre.id, 'refuser');
    await pool.query(
      `UPDATE proposition SET close_le = now() - interval '301 seconds' WHERE id = $1`,
      [p.id],
    );
    expect(await vuPar(a, c)).toBeDefined();
    await proposition(a, c);
  });

  it('une expiration ne lance pas le délai de 5 min', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    const p = await proposition(taxi, c);
    await echoir(p.id);
    expect(await expiration.balayer()).toBeGreaterThanOrEqual(1);
    expect(await etatDe(p.id)).toEqual({ etat: 'EXPIREE', exacts: 0 });
    expect(await reservees(taxi)).toBe(0);
    await proposition(taxi, c);
  });

  it('expire par l’échéance Redis, et par le balayage SQL si Redis l’a perdue (redémarrage)', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    const p = await proposition(taxi, c);
    expect(Number(await redis.zscore(CLE_EXPIRATIONS_PROPOSITIONS, p.id))).toBeGreaterThan(
      Date.now(),
    );
    // Horloge de Node en avance : PostgreSQL décide, rien n'expire trop tôt.
    await redis.zadd(CLE_EXPIRATIONS_PROPOSITIONS, Date.now() - 1, p.id);
    expect(await expiration.traiterEcheances()).toBe(0);
    expect(await etatDe(p.id)).toMatchObject({ etat: 'EN_ATTENTE' });
    await echoir(p.id);
    expect(await expiration.traiterEcheances()).toBe(1);
    expect(await redis.zscore(CLE_EXPIRATIONS_PROPOSITIONS, p.id)).toBeNull();

    const q = await proposition(taxi, c);
    await redis.del(CLE_EXPIRATIONS_PROPOSITIONS);
    await echoir(q.id);
    expect(await expiration.balayer()).toBe(1);
    expect(await reservees(taxi)).toBe(0);
  });

  it('le chauffeur peut retirer sa proposition ; un autre chauffeur reçoit 404', async () => {
    const taxi = await taxiA();
    const autre = await taxiA(700);
    const c = await clientA(taxi.ligneId);
    const p = await proposition(taxi, c);
    const annuler = (t: Taxi) =>
      http().post(`/propositions/${p.id}/annuler`).set(bearer(t.chauffeur));
    expect((await annuler(autre)).status).toBe(404);
    expect((await annuler(taxi)).body).toMatchObject({ etat: 'ANNULEE' });
    expect((await annuler(taxi)).status).toBe(200);
    expect(await reservees(taxi)).toBe(0);
    expect((await repondre(c, p.id, 'accepter')).body).toMatchObject({
      code: 'PROPOSITION_ANNULEE',
    });
  });
});

describe('réponse du client (EF-89, RM-29, RM-30)', () => {
  it('Oui : réservation ACCEPTEE, places comptées une fois, historique, suivi, notification', async () => {
    const taxi = await taxiA(600, 3);
    const c = await clientA(taxi.ligneId, 1500, 3);
    const sc = await connecter(c);
    const sch = await connecter(taxi.chauffeur);
    const chezClient = collecter<{ id: string; etat: string; immatriculation: string }>(
      sc,
      'reservation',
    );
    const demandes = collecter(sch, 'demande');
    const chezChauffeur = collecter<{ id: string; etat: string }>(sch, 'reservation');
    const positions = collecter(sc, 'taxi:position');
    const p = await proposition(taxi, c);
    const r = await repondre(c, p.id, 'accepter');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ etat: 'ACCEPTEE', nbPlaces: 3, serviceId: taxi.serviceId });
    expect(r.body.immatriculation).toMatch(/^T-/);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 3,
      places_reservees: 3,
    });
    expect(await etatDe(p.id)).toEqual({ etat: 'ACCEPTEE', exacts: 0 });
    const t = await pool.query(
      'SELECT de, vers, acteur FROM transition_etat WHERE reservation_id = $1',
      [r.body.id],
    );
    expect(t.rows).toEqual([{ de: null, vers: 'ACCEPTEE', acteur: 'CLIENT' }]);

    // Suivi normal : le chauffeur reçoit la réservation (pas une demande), le client la position.
    await jusqua(() => chezClient.length > 0 && chezChauffeur.length > 0 && positions.length > 0);
    expect(demandes).toHaveLength(0);
    expect(chezChauffeur[0]).toMatchObject({ id: r.body.id, etat: 'ACCEPTEE' });
    expect(JSON.stringify(chezChauffeur[0])).not.toContain(c.id);
    await jusqua(() => journal.historique.some((n) => n.donnees.reservationId === r.body.id));
    const notif = journal.historique.find((n) => n.donnees.reservationId === r.body.id)!;
    expect(notif).toMatchObject({
      utilisateurId: taxi.chauffeur.id,
      titre: 'Proposition acceptée',
      canal: 'reservations',
    });
    expect(notif.expireLe).toBeUndefined();

    // Le cycle de vie continue comme pour une demande acceptée.
    await jusqua(async () => (await attenteDe(c)) === null);
    expect((await http().get('/reservations/courante').set(bearer(c))).body.id).toBe(r.body.id);
    await http().post(`/reservations/${r.body.id}/annuler`).set(bearer(c)).expect(200);
    expect(await reservees(taxi)).toBe(0);
  });

  it('double Oui : une seule réservation, même réponse, même en parallèle', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId, 1500, 2);
    const p = await proposition(taxi, c);
    const rs = await Promise.all(Array.from({ length: 6 }, () => repondre(c, p.id, 'accepter')));
    expect(rs.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(new Set(rs.map((r) => r.body.id)).size).toBe(1);
    expect((await repondre(c, p.id, 'accepter')).body.id).toBe(rs[0].body.id);
    expect(await reservees(taxi)).toBe(2);
    const refuse = await repondre(c, p.id, 'refuser');
    expect(refuse.status).toBe(409);
    expect(refuse.body).toMatchObject({ code: 'PROPOSITION_ACCEPTEE' });
  });

  it('double Non, puis Oui après Non : places rendues une fois, Oui refusé', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId, 1500, 2);
    const p = await proposition(taxi, c);
    const rs = await Promise.all(Array.from({ length: 4 }, () => repondre(c, p.id, 'refuser')));
    expect(rs.map((r) => r.body.etat)).toEqual(Array(4).fill('REFUSEE'));
    expect(await reservees(taxi)).toBe(0);
    const oui = await repondre(c, p.id, 'accepter');
    expect(oui.status).toBe(409);
    expect(oui.body).toMatchObject({ code: 'PROPOSITION_REFUSEE' });
  });

  it('réponse au moment de l’expiration : Oui refusé, places rendues, pas de réservation', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    const p = await proposition(taxi, c);
    await echoir(p.id);
    // Le tour d'expiration n'est pas encore passé : c'est la réponse qui ferme la proposition.
    const r = await repondre(c, p.id, 'accepter');
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'PROPOSITION_EXPIREE' });
    expect(await etatDe(p.id)).toEqual({ etat: 'EXPIREE', exacts: 0 });
    expect(await reservees(taxi)).toBe(0);
    expect((await http().get('/reservations/courante').set(bearer(c))).status).toBe(404);

    // Non en retard : une expiration, pas un refus.
    const q = await proposition(taxi, c);
    await echoir(q.id);
    expect((await repondre(c, q.id, 'refuser')).body).toMatchObject({ etat: 'EXPIREE' });
    expect(await reservees(taxi)).toBe(0);
  });

  it('garde le tarif annoncé même si le tarif de la ligne change avant le Oui (RM-30)', async () => {
    const taxi = await taxiA();
    const avant = await pool.query<{ tarif_dh: string; tarif_nuit_dh: string | null }>(
      'SELECT tarif_dh, tarif_nuit_dh FROM ligne WHERE id = $1',
      [taxi.ligneId],
    );
    const c = await clientA(taxi.ligneId, 1500, 2);
    const p = await proposition(taxi, c);
    const annonce = (await http().get('/propositions/courante').set(bearer(c)))
      .body as PropositionClient;
    try {
      await pool.query(
        `UPDATE ligne SET tarif_dh = tarif_dh + 7,
                          tarif_nuit_dh = tarif_nuit_dh + 7 WHERE id = $1`,
        [taxi.ligneId],
      );
      const r = await repondre(c, p.id, 'accepter');
      expect(r.body).toMatchObject({
        tarifPlaceDh: annonce.tarifPlaceDh,
        tarifNuit: annonce.tarifNuit,
        montantDh: annonce.montantDh,
      });
      expect(annonce.tarifPlaceDh).toBe(
        Number(annonce.tarifNuit ? avant.rows[0].tarif_nuit_dh : avant.rows[0].tarif_dh),
      );
    } finally {
      await pool.query('UPDATE ligne SET tarif_dh = $2, tarif_nuit_dh = $3 WHERE id = $1', [
        taxi.ligneId,
        avant.rows[0].tarif_dh,
        avant.rows[0].tarif_nuit_dh,
      ]);
    }
  });

  it('taxi passé avant le Oui : message clair, places rendues, le client redevient visible', async () => {
    const taxi = await taxiA(600);
    const suivant = await taxiA(500);
    const c = await clientA(taxi.ligneId, 1500);
    const p = await proposition(taxi, c);
    await vivant(taxi, 1600);
    const r = await repondre(c, p.id, 'accepter');
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'TAXI_PASSE' });
    expect(r.body.message).toContain('Ce taxi a déjà dépassé votre point de montée');
    expect(await etatDe(p.id)).toMatchObject({ etat: 'ANNULEE' });
    expect(await reservees(taxi)).toBe(0);
    expect(await attenteDe(c)).not.toBeNull();
    expect(await vuPar(suivant, c)).toBeDefined();
    await proposition(suivant, c);
  });

  it('taxi en déviation au moment du Oui : refusé, places rendues', async () => {
    const taxi = await taxiA(600);
    const c = await clientA(taxi.ligneId);
    const p = await proposition(taxi, c);
    await vivant(taxi, 700, 0, { deviation: '1' });
    expect((await repondre(c, p.id, 'accepter')).body).toMatchObject({ code: 'TAXI_EN_DEVIATION' });
    expect(await reservees(taxi)).toBe(0);
  });
});

describe('annulations (RM-29) : places rendues une seule fois', () => {
  it('le client réserve un autre taxi', async () => {
    const [a, b] = [await taxiA(600), await taxiA(700)];
    const c = await clientA(a.ligneId);
    const p = await proposition(a, c);
    expect((await reserver(c, b)).status).toBe(201);
    await jusqua(async () => (await etatDe(p.id)).etat === 'ANNULEE');
    expect(await reservees(a)).toBe(0);
    expect(await reservees(b)).toBe(1);
    // Un Oui parti juste avant ne crée pas de seconde réservation.
    expect((await repondre(c, p.id, 'accepter')).status).toBe(409);
  });

  it('un Oui alors que le client a déjà une réservation ferme la proposition', async () => {
    const [a, b] = [await taxiA(600), await taxiA(700)];
    const c = await clientA(a.ligneId);
    const p = await proposition(a, c);
    // Réservation écrite sans passer par l'API : l'annulation automatique n'a pas lieu.
    await pool.query(
      `INSERT INTO reservation (client_id, service_id, nb_places, point_prise_en_charge,
                                point_depose, abscisse_pec_m, abscisse_depose_m, trajet_croise,
                                cle_idempotence, expire_le)
       SELECT $1, $2, 1, position_client, destination_client, 1, 2, false, gen_random_uuid(),
              now() + interval '1 minute' FROM proposition WHERE id = $3`,
      [c.id, b.serviceId, p.id],
    );
    const r = await repondre(c, p.id, 'accepter');
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'RESERVATION_EN_COURS' });
    expect(await etatDe(p.id)).toMatchObject({ etat: 'ANNULEE' });
    expect(await reservees(a)).toBe(0);
  });

  it('le client arrête de chercher', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    const p = await proposition(taxi, c);
    await http().delete('/attente').set(bearer(c)).expect(204);
    expect(await etatDe(p.id)).toMatchObject({ etat: 'ANNULEE' });
    expect(await reservees(taxi)).toBe(0);
  });

  it('fin de service et changement de ligne, qui restent possibles', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    const p = await proposition(taxi, c);
    const recus = collecter<PropositionClient>(await connecter(c), 'proposition');
    const change = await http()
      .patch('/services/courant/ligne')
      .set(bearer(taxi.chauffeur))
      .send({ ligneId: await fx.ligneId(AUTRE_LIGNE) });
    expect(change.status).toBe(200);
    expect(change.body).toMatchObject({ placesReservees: 0 });
    expect(await etatDe(p.id)).toMatchObject({ etat: 'ANNULEE' });
    await jusqua(() => recus.some((x) => x.etat === 'ANNULEE'));

    const autre = await taxiA();
    const q = await proposition(autre, c);
    const fin = await http().post('/services/courant/fin').set(bearer(autre.chauffeur));
    expect(fin.status).toBeLessThan(300);
    expect(await etatDe(q.id)).toMatchObject({ etat: 'ANNULEE' });
    expect(await reservees(autre)).toBe(0);
    expect((await repondre(c, q.id, 'accepter')).status).toBe(409);
  });

  it('client ou chauffeur suspendu : attente effacée, proposition annulée, places rendues', async () => {
    const admin = await fx.compte('ADMIN');
    const suspendre = (c: Compte) =>
      http()
        .patch(`/admin/utilisateurs/${c.id}/suspension`)
        .set(bearer(admin))
        .send({ suspendu: true })
        .expect(200);
    const taxi = await taxiA();
    const a = await clientA(taxi.ligneId);
    const p = await proposition(taxi, a);
    await suspendre(a);
    expect(await etatDe(p.id)).toMatchObject({ etat: 'ANNULEE' });
    expect(await attenteDe(a)).toBeNull();
    expect(await reservees(taxi)).toBe(0);
    // Le jeton d'accès vit encore 15 min au plus : il ne permet plus d'attendre.
    expect((await attendre(a, taxi.ligneId, 1500)).status).toBe(403);

    const b = await clientA(taxi.ligneId);
    const q = await proposition(taxi, b);
    await suspendre(taxi.chauffeur);
    expect(await etatDe(q.id)).toMatchObject({ etat: 'ANNULEE' });
    expect(await reservees(taxi)).toBe(0);
    expect((await proposer(taxi, b)).status).toBe(403);
    // Le client du chauffeur suspendu attend toujours, pour un autre taxi.
    expect(await vuPar(await taxiA(500), b)).toBeDefined();
  });

  it('compte supprimé : attente effacée, proposition annulée, places rendues', async () => {
    const taxi = await taxiA();
    const c = await clientA(taxi.ligneId);
    await pool.query('UPDATE utilisateur SET mot_de_passe_hash = $2 WHERE id = $1', [
      c.id,
      await hacherMotDePasse('Motdepasse1'),
    ]);
    const p = await proposition(taxi, c);
    await http().delete('/moi').set(bearer(c)).send({ motDePasse: 'Motdepasse1' }).expect(204);
    expect(await etatDe(p.id)).toEqual({ etat: 'ANNULEE', exacts: 0 });
    expect(await attenteDe(c)).toBeNull();
    expect(await reservees(taxi)).toBe(0);
  });
});

describe('droits', () => {
  it('chaque route est réservée à son rôle, et une proposition à son client', async () => {
    const taxi = await taxiA();
    const [c, autre] = [await clientA(taxi.ligneId), await fx.compte('CLIENT')];
    const p = await proposition(taxi, c);
    const comptes: Record<Role, Compte> = {
      CLIENT: autre,
      CHAUFFEUR: taxi.chauffeur,
      ADMIN: await fx.compte('ADMIN'),
      SUPPORT: await fx.compte('SUPPORT'),
    };
    const routes: [string, 'get' | 'put' | 'post' | 'delete', Role][] = [
      ['/attente', 'put', 'CLIENT'],
      ['/attente', 'delete', 'CLIENT'],
      ['/propositions/courante', 'get', 'CLIENT'],
      [`/propositions/${p.id}/accepter`, 'post', 'CLIENT'],
      [`/propositions/${p.id}/refuser`, 'post', 'CLIENT'],
      ['/services/courant/clients-en-attente', 'get', 'CHAUFFEUR'],
      ['/services/courant/proposition', 'get', 'CHAUFFEUR'],
      ['/propositions', 'post', 'CHAUFFEUR'],
      [`/propositions/${p.id}/annuler`, 'post', 'CHAUFFEUR'],
    ];
    for (const [chemin, methode, permis] of routes) {
      expect((await http()[methode](chemin)).status).toBe(401);
      for (const role of Object.keys(comptes) as Role[]) {
        if (role === permis) continue;
        const r = await http()[methode](chemin).set(bearer(comptes[role]));
        expect([chemin, role, r.status]).toEqual([chemin, role, 403]);
      }
    }
    // Un autre client ne peut ni répondre à cette proposition, ni savoir qu'elle existe.
    expect((await repondre(autre, p.id, 'accepter')).status).toBe(404);
    expect((await repondre(autre, p.id, 'refuser')).status).toBe(404);
    expect(await etatDe(p.id)).toMatchObject({ etat: 'EN_ATTENTE' });
  });
});

describe('statistiques et prévision', () => {
  it('compte la réservation née d’une proposition, hors des taux de refus et d’expiration', async () => {
    const taxi = await fx.taxi(AUTRE_LIGNE);
    await vivant(taxi, 300);
    const stats = () => app.get(BackofficeService).statistiques(undefined, undefined, taxi.ligneId);
    const avant = await stats();
    // Une demande refusée, puis une proposition acceptée et une refusée.
    const [x, y, z] = await fx.clients(3);
    const demande = await reserver(x, taxi, 900);
    await http()
      .post(`/reservations/${demande.body.id}/refuser`)
      .set(bearer(taxi.chauffeur))
      .expect(200);
    await attendre(y, taxi.ligneId, 900);
    await attendre(z, taxi.ligneId, 950);
    await repondre(y, (await proposition(taxi, y)).id, 'accepter').expect(200);
    await repondre(z, (await proposition(taxi, z)).id, 'refuser').expect(200);
    const apres = await stats();
    expect(apres.total - avant.total).toBe(2);
    expect(apres.propositions - avant.propositions).toBe(1);
    const refusees = apres.parLigne.reduce(
      (n, l) => n + (l as unknown as { refusees: number }).refusees,
      0,
    );
    expect(apres.tauxRefus).toBe(
      Math.round((refusees / (apres.total - apres.propositions)) * 1000) / 10,
    );
  });
});

it('les seuils de la migration 020 sont lus dans la table parametre', async () => {
  const s = await app.get(ParametresService).seuils();
  expect(s).toMatchObject({ attente_client_s: 60, proposition_delai_refus_s: 300 });
});
