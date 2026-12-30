import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { CLE_TAXIS_VUS, cleLigne, cleResa, cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { JournalNotificateur } from '../../src/notifications/notificateur';
import { OsrmService } from '../../src/osrm/osrm.service';
import type { Candidat } from '../../src/recherche/classement';
import { REDIS } from '../../src/redis/redis.module';
import { INTERVALLE_MIN_MS } from '../../src/temps-reel/regles';
import { SurveillanceService } from '../../src/temps-reel/surveillance.service';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';

/*
 * Partie 4D-1 contre PostGIS et Redis réels, sur la base de test (D8c), avec de vrais clients
 * socket.io. OSRM n'est pas configuré ici (pas de OSRM_URL) : les ETA prennent le repli le long
 * du tracé, sauf dans le test qui remplace OsrmService.durees.
 *
 * Abscisses utiles sur LIGNE dans la base de test (arrêt 2 = prise en charge à 912 m,
 * arrêt 4 = dépose à 5231 m), distances à vol d'oiseau jusqu'à l'arrêt 2 :
 *   300 m → 614 m (ni approche, ni attente)   600 m → 315 m (approche, pas d'attente)
 *   900 m →  13 m (attente)                   5231 m → 20 m de la dépose (dépose automatique)
 */

const LIGNE = 'Agdal → Hay Riad';
const AUTRE_LIGNE = 'Bab Chellah → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let urlApi: string;
let ligneId: string;
let points: Points;
let journal: JournalNotificateur;
let surveillance: SurveillanceService;
const sockets: Socket[] = [];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

type Accuse = {
  ok: boolean;
  raison?: string;
  ignoree?: boolean;
  abscisse?: number;
  aLaStation?: boolean;
};

/** Ouvre une connexion ; les écouteurs posés juste après ne ratent aucun événement. */
function ouvrir(c: Compte | null, url = urlApi): Socket {
  const s = io(url, {
    auth: c ? { token: c.jeton } : {},
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(s);
  return s;
}

/** Attend la connexion, puis laisse le serveur placer la connexion dans ses salles. */
async function connecte(s: Socket): Promise<Socket> {
  await new Promise<void>((ok, ko) => {
    s.once('connect', () => ok());
    s.once('connect_error', (e) => ko(e));
  });
  await pause(100);
  return s;
}

const connecter = (c: Compte | null, url = urlApi) => connecte(ouvrir(c, url));

function attendre<T = Record<string, unknown>>(
  s: Socket,
  evenement: string,
  filtre: (d: T) => boolean = () => true,
  ms = 3000,
): Promise<T> {
  return new Promise((ok, ko) => {
    const f = (d: T) => {
      if (!filtre(d)) return;
      clearTimeout(minuterie);
      s.off(evenement, f);
      ok(d);
    };
    const minuterie = setTimeout(() => {
      s.off(evenement, f);
      ko(new Error(`« ${evenement} » non reçu en ${ms} ms`));
    }, ms);
    s.on(evenement, f);
  });
}

function collecter<T = Record<string, unknown>>(s: Socket, evenement: string): T[] {
  const recus: T[] = [];
  s.on(evenement, (d: T) => recus.push(d));
  return recus;
}

/** Point du tracé à l'abscisse m (ST_LineInterpolatePoint). */
async function pointA(m: number, idLigne = ligneId) {
  const r = await pool.query<{ lon: number; lat: number }>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [idLigne, m],
  );
  return r.rows[0];
}

let dernierHorodatage = 0;

/**
 * Envoie une position à l'abscisse m. Pour ne pas attendre 1 s entre deux envois (D6d), on
 * recule d'abord last_seen d'une seconde dans le hash du taxi.
 */
async function position(
  s: Socket,
  taxi: Taxi | null,
  m: number,
  extra: Record<string, unknown> = {},
  idLigne = ligneId,
): Promise<Accuse> {
  if (taxi) {
    const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
    if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  }
  dernierHorodatage = Math.max(Date.now(), dernierHorodatage + 1);
  const pt = await pointA(m, idLigne);
  return s.timeout(5000).emitWithAck('position', {
    ...pt,
    vitesse: 0,
    horodatage: dernierHorodatage,
    ...extra,
  }) as Promise<Accuse>;
}

/** Fait comme si la dernière position du taxi avait ageS secondes. */
async function vieillir(taxi: Taxi, ageS: number) {
  const t = Date.now() - ageS * 1000;
  await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', t);
  await redis.zadd(CLE_TAXIS_VUS, t, taxi.serviceId);
}

async function demander(client: Compte, taxi: Taxi, nbPlaces = 1) {
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces,
    priseEnCharge: points.pec,
    depose: points.depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function action(c: Compte, id: string, nom: string) {
  return http().post(`/reservations/${id}/${nom}`).set(bearer(c));
}

async function etat(id: string) {
  const r = await pool.query<{ etat: string; motif: string | null }>(
    'SELECT etat, motif_annulation AS motif FROM reservation WHERE id = $1',
    [id],
  );
  return r.rows[0];
}

/** Attend qu'une condition devienne vraie (traitements faits après la réponse HTTP). */
async function attendreQue(condition: () => Promise<boolean> | boolean, ms = 3000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (await condition()) return;
    await pause(50);
  }
  throw new Error('Condition non remplie à temps');
}

/** Taxi en service avec un chauffeur connecté, déjà sorti de la station (abscisse 300). */
async function taxiEnRoute(m = 300, occupees = 0, vitesse = 0) {
  const taxi = await fx.taxi(LIGNE, occupees, 6, true);
  const ws = await connecter(taxi.chauffeur);
  const a = await position(ws, taxi, m, { vitesse });
  expect(a).toMatchObject({ ok: true, aLaStation: m <= 150 });
  return { taxi, ws };
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  urlApi = await app.getUrl();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  journal = app.get(JournalNotificateur);
  surveillance = app.get(SurveillanceService);
  ligneId = await fx.ligneId(LIGNE);
  points = await fx.points(ligneId);
});

afterAll(async () => {
  try {
    sockets.forEach((s) => s.disconnect());
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('migration 008', () => {
  it('contient les seuils du temps réel', async () => {
    const r = await pool.query<{ cle: string; valeur: string }>(
      `SELECT cle, valeur FROM parametre WHERE cle IN ('station_rayon_m', 'arret_vitesse_kmh',
         'position_non_a_jour_s', 'position_retrait_s', 'annulation_systeme_s') ORDER BY cle`,
    );
    expect(Object.fromEntries(r.rows.map((x) => [x.cle, x.valeur]))).toEqual({
      annulation_systeme_s: '180',
      arret_vitesse_kmh: '5',
      position_non_a_jour_s: '20',
      position_retrait_s: '60',
      station_rayon_m: '150',
    });
  });
});

describe('connexion WebSocket (D3d)', () => {
  it('refuse une connexion sans jeton ou avec un jeton invalide', async () => {
    await expect(connecter(null)).rejects.toThrow('Jeton manquant');
    await expect(connecter({ id: 'x', jeton: 'abc' })).rejects.toThrow('Jeton invalide ou expiré');
  });

  it('accepte un jeton d’accès valide', async () => {
    const [client] = await fx.clients(1);
    const s = await connecter(client);
    expect(s.connected).toBe(true);
  });
});

describe('positions du chauffeur (EF-20, D6d, D7d)', () => {
  it('refuse un client, un chauffeur sans service et une position invalide', async () => {
    const [client] = await fx.clients(1);
    const sc = await connecter(client);
    expect(await position(sc, null, 300)).toEqual({ ok: false, raison: 'Réservé au chauffeur' });

    const sansService = await fx.compte('CHAUFFEUR');
    const ss = await connecter(sansService);
    expect(await position(ss, null, 300)).toEqual({ ok: false, raison: 'Aucun service ouvert' });

    const taxi = await fx.taxi(LIGNE);
    const s = await connecter(taxi.chauffeur);
    const hors = (await s
      .timeout(5000)
      .emitWithAck('position', { lat: 33.5, lon: -7.6 })) as Accuse;
    expect(hors).toEqual({ ok: false, raison: 'position hors de la ville' });
    const futur = (await s.timeout(5000).emitWithAck('position', {
      ...(await pointA(300)),
      horodatage: Date.now() + 60_000,
    })) as Accuse;
    expect(futur).toEqual({ ok: false, raison: 'horodatage dans le futur' });
    expect(await redis.exists(cleTaxi(taxi.serviceId))).toBe(0);
  });

  it('enregistre l’état vivant dans Redis et reste « à la station » sous 150 m', async () => {
    const taxi = await fx.taxi(LIGNE, 2, 6, true);
    const s = await connecter(taxi.chauffeur);
    const a = await position(s, taxi, 50, { vitesse: 12 });
    expect(a.ok).toBe(true);
    expect(a.aLaStation).toBe(true);
    expect(Math.abs((a.abscisse as number) - 50)).toBeLessThanOrEqual(2);

    const h = await redis.hgetall(cleTaxi(taxi.serviceId));
    expect(h).toMatchObject({
      ligne_id: ligneId,
      vitesse: '12',
      places_libres: '4',
      etat_position: 'ok',
      abscisse: String(a.abscisse),
    });
    expect(await redis.ttl(cleTaxi(taxi.serviceId))).toBeGreaterThan(290);
    expect((await redis.geopos(cleLigne(ligneId), taxi.serviceId))[0]).not.toBeNull();
    expect(await redis.zscore(CLE_TAXIS_VUS, taxi.serviceId)).toBe(h.last_seen);
    const svc = await pool.query('SELECT a_la_station FROM service_taxi WHERE id = $1', [
      taxi.serviceId,
    ]);
    expect(svc.rows[0].a_la_station).toBe(true);
  });

  it('ignore une position ancienne ou trop rapprochée', async () => {
    const taxi = await fx.taxi(LIGNE);
    const s = await connecter(taxi.chauffeur);
    await position(s, taxi, 300);
    const meme = (await s.timeout(5000).emitWithAck('position', {
      ...(await pointA(310)),
      horodatage: dernierHorodatage,
    })) as Accuse;
    expect(meme).toEqual({ ok: true, ignoree: true, raison: 'ancienne' });
    dernierHorodatage++;
    const tropTot = (await s.timeout(5000).emitWithAck('position', {
      ...(await pointA(310)),
      horodatage: dernierHorodatage,
    })) as Accuse;
    expect(tropTot).toEqual({ ok: true, ignoree: true, raison: 'trop-frequente' });
  });

  it('D7d / RM-11 : quitte la station au-delà de station_rayon_m', async () => {
    const taxi = await fx.taxi(LIGNE, 0, 6, true);
    const s = await connecter(taxi.chauffeur);
    expect(await position(s, taxi, 100)).toMatchObject({ ok: true, aLaStation: true });
    expect(await position(s, taxi, 400)).toMatchObject({ ok: true, aLaStation: false });
    const svc = await pool.query('SELECT a_la_station FROM service_taxi WHERE id = $1', [
      taxi.serviceId,
    ]);
    expect(svc.rows[0].a_la_station).toBe(false);
  });
});

describe('suivi par le client (D3d, D5d)', () => {
  it('prévient le chauffeur d’une demande, puis abonne le seul client concerné au taxi', async () => {
    const { taxi, ws } = await taxiEnRoute(300);
    const [client, autre] = await fx.clients(2);
    const sc = await connecter(client);
    const sa = await connecter(autre);
    const positionsAutre = collecter(sa, 'taxi:position');

    const demande = attendre<{ id: string; etat: string }>(ws, 'demande');
    const id = await demander(client, taxi);
    expect(await demande).toMatchObject({ id, etat: 'DEMANDEE' });

    const acceptee = attendre<{ etat: string }>(sc, 'reservation', (r) => r.etat === 'ACCEPTEE');
    const instantane = attendre<{ serviceId: string; abscisse: number }>(sc, 'taxi:position');
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await acceptee;
    expect(await instantane).toMatchObject({ serviceId: taxi.serviceId, etatPosition: 'ok' });

    const enDirect = attendre<{ abscisse: number }>(sc, 'taxi:position', (p) => p.abscisse > 350);
    await position(ws, taxi, 400, { vitesse: 25 });
    expect(await enDirect).toMatchObject({ serviceId: taxi.serviceId, vitesse: 25 });
    await pause(200);
    expect(positionsAutre).toEqual([]);
  });

  it('reconnexion : le client retrouve la salle du taxi et la dernière position', async () => {
    const { taxi } = await taxiEnRoute(300);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);

    const s = ouvrir(client);
    const instantane = attendre<{ serviceId: string }>(s, 'taxi:position');
    await connecte(s);
    expect(await instantane).toMatchObject({ serviceId: taxi.serviceId });
  });
});

describe('détection et gardes (D9d, D10d, RM-06, RM-07)', () => {
  it('approche, attente au point, puis client absent après attente_absent_s', async () => {
    const { taxi, ws } = await taxiEnRoute(300);
    const [client] = await fx.clients(1);
    const sc = await connecter(client);
    const id = await demander(client, taxi, 2);
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);

    const enApproche = attendre<{ etat: string }>(
      sc,
      'reservation',
      (r) => r.etat === 'EN_APPROCHE',
    );
    await position(ws, taxi, 600);
    await enApproche;
    expect(await etat(id)).toMatchObject({ etat: 'EN_APPROCHE' });
    const tot = await action(taxi.chauffeur, id, 'absent');
    expect(tot.status).toBe(409);
    expect(tot.body.message).toBe("Le taxi n'est pas encore au point de prise en charge");

    const attente = attendre<{ reservationId: string; absentPossibleDansS: number }>(ws, 'attente');
    const auPoint = attendre<{ reservationId: string }>(sc, 'taxi:au-point');
    await position(ws, taxi, 900);
    expect(await attente).toEqual({ reservationId: id, absentPossibleDansS: 120 });
    expect(await auPoint).toEqual({ reservationId: id });
    const debut = Number(await redis.hget(cleResa(id), 'attente_debut'));
    expect(Date.now() - debut).toBeLessThan(3000);

    const avant = await action(taxi.chauffeur, id, 'absent');
    expect(avant.status).toBe(409);
    expect(avant.body.message).toMatch(/^Client absent possible dans \d+ s$/);

    // RM-07 : on recule le début d'attente de 121 s plutôt que d'attendre 2 min.
    await redis.hset(cleResa(id), 'attente_debut', Date.now() - 121_000);
    const absent = await action(taxi.chauffeur, id, 'absent');
    expect(absent.status).toBe(200);
    expect(absent.body.etat).toBe('NON_PRESENTE');
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({ places_reservees: 0 });
    await attendreQue(async () => (await redis.exists(cleResa(id))) === 0);
  });

  it('RM-06 : dépose automatique près de la destination, acteur SYSTEME', async () => {
    const { taxi, ws } = await taxiEnRoute(300, 1);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi, 2);
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await position(ws, taxi, 900);
    expect(await etat(id)).toMatchObject({ etat: 'EN_APPROCHE' });
    expect((await action(taxi.chauffeur, id, 'prise-en-charge')).status).toBe(200);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 3,
      places_reservees: 0,
    });

    await position(ws, taxi, 3000, { vitesse: 40 });
    expect(await etat(id)).toMatchObject({ etat: 'A_BORD' });
    await position(ws, taxi, 5231, { vitesse: 3 });
    expect(await etat(id)).toMatchObject({ etat: 'TERMINEE' });
    const t = await pool.query<{ acteur: string }>(
      `SELECT acteur FROM transition_etat WHERE reservation_id = $1 AND vers = 'TERMINEE'`,
      [id],
    );
    expect(t.rows).toEqual([{ acteur: 'SYSTEME' }]);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 1,
      places_reservees: 0,
    });
  });

  it('EF-39 : refuse un taxi qui a dépassé le client, sauf si sa position a plus de 60 s', async () => {
    const { taxi } = await taxiEnRoute(1200);
    const [client] = await fx.clients(1);
    const corps = {
      serviceId: taxi.serviceId,
      nbPlaces: 1,
      priseEnCharge: points.pec,
      depose: points.depose,
    };
    const r = await http()
      .post('/reservations')
      .set(bearer(client))
      .send({ ...corps, cleIdempotence: randomUUID() });
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Ce taxi a déjà dépassé votre point de prise en charge');

    await vieillir(taxi, 70);
    const ok = await http()
      .post('/reservations')
      .set(bearer(client))
      .send({ ...corps, cleIdempotence: randomUUID() });
    expect(ok.status).toBe(201);
  });

  it('D10d : abandon refusé en roulant, permis à l’arrêt ou sans position récente (précision 3)', async () => {
    const roule = await taxiEnRoute(300, 0, 30);
    const [c1, c2] = await fx.clients(2);
    const id1 = await demander(c1, roule.taxi);
    expect((await action(roule.taxi.chauffeur, id1, 'accepter')).status).toBe(200);
    const refus = await action(roule.taxi.chauffeur, id1, 'abandonner');
    expect(refus.status).toBe(409);
    expect(refus.body.message).toBe("Arrêtez le taxi avant d'abandonner la course");
    await vieillir(roule.taxi, 61);
    const apres = await action(roule.taxi.chauffeur, id1, 'abandonner');
    expect(apres.status).toBe(200);
    expect(apres.body).toMatchObject({ etat: 'ANNULEE', motifAnnulation: 'CHAUFFEUR' });

    const arrete = await taxiEnRoute(300, 0, 4);
    const id2 = await demander(c2, arrete.taxi);
    expect((await action(arrete.taxi.chauffeur, id2, 'accepter')).status).toBe(200);
    expect((await action(arrete.taxi.chauffeur, id2, 'abandonner')).status).toBe(200);
  });
});

describe('surveillance des positions (D11d, séquence 07)', () => {
  it('non à jour à 20 s, avertissement et retrait à 60 s, annulation SYSTEME à 180 s', async () => {
    const { taxi, ws } = await taxiEnRoute(300);
    const [client] = await fx.clients(1);
    const sc = await connecter(client);
    const id = await demander(client, taxi, 2);
    // La position envoyée à l'acceptation doit être partie avant de vieillir le taxi : sinon elle
    // porterait déjà l'avertissement (n° 12), en plus de celui de la surveillance.
    const premiere = attendre(sc, 'taxi:position');
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await premiere;
    const nonAJour = collecter<{ serviceId: string }>(sc, 'taxi:non-a-jour');

    const p20 = attendre<{ serviceId: string; depuisS: number }>(sc, 'taxi:non-a-jour');
    await vieillir(taxi, 25);
    await surveillance.verifier();
    expect(await p20).toMatchObject({ serviceId: taxi.serviceId });
    expect(await redis.hget(cleTaxi(taxi.serviceId), 'etat_position')).toBe('non_a_jour');
    await surveillance.verifier();
    await pause(200);
    expect(nonAJour).toHaveLength(1);

    const p60 = attendre<{ serviceId: string }>(sc, 'taxi:position-indisponible');
    await vieillir(taxi, 65);
    await surveillance.verifier();
    expect(await p60).toMatchObject({ serviceId: taxi.serviceId });
    expect((await redis.geopos(cleLigne(ligneId), taxi.serviceId))[0]).toBeNull();
    expect(
      journal.historique.some(
        (n) => n.utilisateurId === taxi.chauffeur.id && n.titre === 'Position non reçue',
      ),
    ).toBe(true);
    expect(await etat(id)).toMatchObject({ etat: 'ACCEPTEE' });

    const annulee = attendre<{ etat: string }>(sc, 'reservation', (r) => r.etat === 'ANNULEE');
    await vieillir(taxi, 185);
    await surveillance.verifier();
    await annulee;
    expect(await etat(id)).toEqual({ etat: 'ANNULEE', motif: 'SYSTEME' });
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({ places_reservees: 0 });
    expect(await redis.zscore(CLE_TAXIS_VUS, taxi.serviceId)).toBeNull();
    await attendreQue(() =>
      journal.historique.some((n) => n.utilisateurId === client.id && n.titre === 'Course annulée'),
    );

    // Le réseau revient : la position suivante remet le taxi à jour et dans les index.
    expect(await position(ws, taxi, 350)).toMatchObject({ ok: true });
    const h = await redis.hgetall(cleTaxi(taxi.serviceId));
    expect(h.etat_position).toBe('ok');
    expect(h.non_a_jour ?? h.averti ?? h.retire).toBeUndefined();
    expect((await redis.geopos(cleLigne(ligneId), taxi.serviceId))[0]).not.toBeNull();
    expect(await redis.zscore(CLE_TAXIS_VUS, taxi.serviceId)).not.toBeNull();
  });
});

describe('recherche de taxis candidats V1 (D8d, précisions 1 et 2)', () => {
  let client: Compte;
  let proche: Taxi;
  let loin: Taxi;
  let grise: Taxi;
  let ids: Set<string>;

  const chercher = (corps: Record<string, unknown>) =>
    http().post('/recherches').set(bearer(client)).send(corps);
  const nos = (candidats: Candidat[]) => candidats.filter((c) => ids.has(c.serviceId));

  beforeAll(async () => {
    [client] = await fx.clients(1);
    loin = (await taxiEnRoute(200)).taxi;
    proche = (await taxiEnRoute(600)).taxi;
    grise = (await taxiEnRoute(400)).taxi;
    await vieillir(grise, 30);
    const perime = (await taxiEnRoute(500)).taxi;
    await vieillir(perime, 70);
    const passe = (await taxiEnRoute(1200)).taxi;
    const station = (await taxiEnRoute(100)).taxi;
    const plein = (await taxiEnRoute(300, 5)).taxi;
    ids = new Set([loin, proche, grise, perime, passe, station, plein].map((t) => t.serviceId));
  });

  it('ne garde que les taxis frais ou grisés, devant le client, avec assez de places', async () => {
    const r = await chercher({ position: points.pec, destination: points.depose, nbPlaces: 2 });
    expect(r.status).toBe(200);
    expect(r.body.lignes).toContainEqual(expect.objectContaining({ id: ligneId, nom: LIGNE }));
    const c = nos(r.body.candidats);
    expect(c.map((x) => x.serviceId)).toEqual([proche.serviceId, grise.serviceId, loin.serviceId]);
    expect(c.every((x) => x.etaSource === 'trace' && x.numeroTaxi === '999')).toBe(true);
    expect(c.map((x) => x.nonAJour)).toEqual([false, true, false]);
    expect(c[1].ageS).toBeGreaterThanOrEqual(30);
    // Repli le long du tracé : (912 − 600) m à 20 km/h ≈ 56 s.
    expect(Math.abs(c[0].etaS - 56)).toBeLessThanOrEqual(3);
    expect(c[0]).toMatchObject({ ligneId, ligneNom: LIGNE, placesLibres: 6 });
  });

  it('ne propose pas la ligne dans le mauvais sens', async () => {
    const r = await chercher({ position: points.depose, destination: points.pec, nbPlaces: 1 });
    expect(r.status).toBe(200);
    expect(r.body.lignes.map((l: { id: string }) => l.id)).not.toContain(ligneId);
    expect(nos(r.body.candidats)).toEqual([]);
  });

  it('prend les ETA d’OSRM /table quand il répond, puis départage par la note (V2)', async () => {
    await fx.noter(proche, 3.5);
    await fx.noter(loin, 4.8);
    const osrm = app.get(OsrmService);
    const espion = jest
      .spyOn(osrm, 'durees')
      .mockImplementation(async (sources) => sources.map(() => 42));
    try {
      const r = await chercher({ position: points.pec, destination: points.depose, nbPlaces: 2 });
      // 6-C : une requête /table par ligne retenue (vers son point de montée).
      expect(espion).toHaveBeenCalled();
      const c = nos(r.body.candidats);
      // V2 (EF-40) : même ETA, même trajet ; la note départage avec 30 s par étoile manquante,
      // et un chauffeur sans note compte pour 4 (HR-21) : 4,8 puis grisé (4) puis 3,5. En V1,
      // le chauffeur sans note passait en dernier.
      expect(c.map((x) => x.serviceId)).toEqual([
        loin.serviceId,
        grise.serviceId,
        proche.serviceId,
      ]);
      expect(c.every((x) => x.etaSource === 'osrm' && x.etaS === 42)).toBe(true);
      expect(c[0].noteChauffeur).toBe(4.8);
    } finally {
      espion.mockRestore();
    }
  });

  it('valide le corps (400) et réserve la route aux clients (403)', async () => {
    const r = await chercher({ position: points.pec, destination: points.depose, nbPlaces: 7 });
    expect(r.status).toBe(400);
    const ch = await http()
      .post('/recherches')
      .set(bearer(proche.chauffeur))
      .send({ position: points.pec, destination: points.depose, nbPlaces: 1 });
    expect(ch.status).toBe(403);
  });
});

describe('plusieurs instances de l’API (D2d)', () => {
  it('le client connecté à une autre instance reçoit transitions et positions, une seule fois', async () => {
    const module2 = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app2 = module2.createNestApplication();
    configurerApp(app2);
    await app2.listen(0, '127.0.0.1');
    try {
      const { taxi, ws } = await taxiEnRoute(300);
      const [client] = await fx.clients(1);
      const sc = await connecter(client, await app2.getUrl());
      const transitions = collecter<{ etat: string }>(sc, 'reservation');
      const id = await demander(client, taxi);

      const acceptee = attendre<{ etat: string }>(sc, 'reservation', (r) => r.etat === 'ACCEPTEE');
      expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
      await acceptee;
      const enDirect = attendre<{ abscisse: number }>(sc, 'taxi:position', (p) => p.abscisse > 350);
      await position(ws, taxi, 400);
      await enDirect;
      await pause(300);
      expect(transitions.map((t) => t.etat)).toEqual(['DEMANDEE', 'ACCEPTEE']);
    } finally {
      await app2.close();
    }
  });
});

describe('changement de ligne et fin de service (D7d)', () => {
  it('efface l’état vivant et remet le taxi à la station', async () => {
    const { taxi, ws } = await taxiEnRoute(300);
    const autre = await fx.ligneId(AUTRE_LIGNE);
    const r = await http()
      .patch('/services/courant/ligne')
      .set(bearer(taxi.chauffeur))
      .send({ ligneId: autre });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ligneId: autre, aLaStation: true });
    expect(await redis.exists(cleTaxi(taxi.serviceId))).toBe(0);
    expect((await redis.geopos(cleLigne(ligneId), taxi.serviceId))[0]).toBeNull();
    expect(await redis.zscore(CLE_TAXIS_VUS, taxi.serviceId)).toBeNull();

    expect(await position(ws, taxi, 50, {}, autre)).toMatchObject({ ok: true, aLaStation: true });
    expect((await redis.geopos(cleLigne(autre), taxi.serviceId))[0]).not.toBeNull();
    const fin = await http().post('/services/courant/fin').set(bearer(taxi.chauffeur));
    expect(fin.status).toBe(200);
    expect(await redis.exists(cleTaxi(taxi.serviceId))).toBe(0);
    expect((await redis.geopos(cleLigne(autre), taxi.serviceId))[0]).toBeNull();
    expect(await position(ws, taxi, 300, {}, autre)).toEqual({
      ok: false,
      raison: 'Aucun service ouvert',
    });
  });
});

describe('appareils et notifications « journal » (D12d)', () => {
  it('POST /appareils : 201, sans doublon pour le même jeton, 400 et 403', async () => {
    const [client] = await fx.clients(1);
    const corps = { jetonFcm: `fcm-${randomUUID()}`, plateforme: 'android' };
    const r1 = await http().post('/appareils').set(bearer(client)).send(corps);
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject(corps);
    const r2 = await http().post('/appareils').set(bearer(client)).send(corps);
    expect(r2.status).toBe(201);
    expect(r2.body.id).toBe(r1.body.id);
    const n = await pool.query(
      'SELECT count(*)::int AS n FROM appareil_notification WHERE utilisateur_id = $1',
      [client.id],
    );
    expect(n.rows[0].n).toBe(1);

    const mauvais = await http()
      .post('/appareils')
      .set(bearer(client))
      .send({ ...corps, plateforme: 'windows' });
    expect(mauvais.status).toBe(400);
    const admin = await fx.compte('ADMIN');
    expect((await http().post('/appareils').set(bearer(admin)).send(corps)).status).toBe(403);
  });

  it('migration 009 : un jeton déjà connu est réattribué au nouvel utilisateur', async () => {
    const [ancien, nouveau] = await fx.clients(2);
    const corps = { jetonFcm: `fcm-${randomUUID()}`, plateforme: 'android' };
    const r1 = await http().post('/appareils').set(bearer(ancien)).send(corps);
    expect(r1.status).toBe(201);
    const r2 = await http()
      .post('/appareils')
      .set(bearer(nouveau))
      .send({ ...corps, plateforme: 'ios' });
    expect(r2.status).toBe(201);
    expect(r2.body.id).toBe(r1.body.id);
    const lignes = await pool.query<{ utilisateur_id: string; plateforme: string }>(
      'SELECT utilisateur_id, plateforme FROM appareil_notification WHERE jeton_fcm = $1',
      [corps.jetonFcm],
    );
    expect(lignes.rows).toEqual([{ utilisateur_id: nouveau.id, plateforme: 'ios' }]);
    await expect(
      pool.query(
        'INSERT INTO appareil_notification (utilisateur_id, jeton_fcm, plateforme) VALUES ($1, $2, $3)',
        [ancien.id, corps.jetonFcm, 'android'],
      ),
    ).rejects.toThrow(/appareil_notification_jeton_unique/);
  });

  it('journalise la notification du chauffeur pour une nouvelle demande, avec ses appareils', async () => {
    const { taxi } = await taxiEnRoute(300);
    await http()
      .post('/appareils')
      .set(bearer(taxi.chauffeur))
      .send({ jetonFcm: `fcm-${randomUUID()}`, plateforme: 'ios' });
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);
    await attendreQue(() =>
      journal.historique.some(
        (n) => n.donnees.reservationId === id && n.titre === 'Nouvelle demande',
      ),
    );
    const n = journal.historique.find((x) => x.donnees.reservationId === id)!;
    expect(n).toMatchObject({ utilisateurId: taxi.chauffeur.id, appareils: 1 });
  });
});

describe('expiration du jeton sur le WebSocket (4D-2)', () => {
  it('ferme la connexion à l’expiration ; le client se reconnecte avec un jeton rafraîchi', async () => {
    const [client] = await fx.clients(1);
    // Jeton d'accès de 2 s, signé comme ceux de JetonsService (même secret, même charge).
    const court = await app
      .get(JwtService)
      .signAsync({ sub: client.id, role: 'CLIENT', typ: 'acces' }, { expiresIn: 2 });
    const s = ouvrir({ id: client.id, jeton: court });
    const expire = attendre(s, 'jeton:expire', () => true, 5000);
    const raison = new Promise<string>((ok) => s.once('disconnect', (r) => ok(r)));
    await connecte(s);
    await expire;
    expect(await raison).toBe('io server disconnect');
    expect(s.connected).toBe(false);

    // Le même jeton est refusé : il faut passer par le refresh token.
    s.connect();
    await expect(connecte(s)).rejects.toThrow('Jeton invalide ou expiré');

    const paire = await app.get(JetonsService).emettre({ id: client.id, role: 'CLIENT' });
    const r = await http().post('/auth/rafraichir').send({ refreshToken: paire.refresh });
    expect(r.status).toBe(200);
    s.auth = { token: r.body.acces };
    s.connect();
    await connecte(s);
    await pause(300);
    expect(s.connected).toBe(true);
  });
});
