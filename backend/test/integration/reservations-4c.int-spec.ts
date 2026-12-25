import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { cleResa } from '../../src/etat-taxi/etat-taxi.store';
import { REDIS } from '../../src/redis/redis.module';
import { ExpirationService } from '../../src/reservations/expiration.service';
import { CLE_EXPIRATIONS, ReservationsService } from '../../src/reservations/reservations.service';
import { tourDernierePlace } from '../support/enf01';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';

/*
 * Partie 4C contre PostGIS et Redis réels, sur la base de test (D8c).
 * Le serveur écoute sur un vrai port : le test ENF-01 envoie 50 requêtes HTTP simultanées.
 */

const LIGNE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let reservations: ReservationsService;
let expiration: ExpirationService;
let urlApi: string;
let points: Points;

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

function corps(taxi: Taxi, nbPlaces = 1, cle: string = randomUUID()) {
  return {
    serviceId: taxi.serviceId,
    nbPlaces,
    priseEnCharge: points.pec,
    depose: points.depose,
    cleIdempotence: cle,
  };
}

async function demander(client: Compte, taxi: Taxi, nbPlaces = 1) {
  const r = await http().post('/reservations').set(bearer(client)).send(corps(taxi, nbPlaces));
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function etat(id: string) {
  const r = await pool.query<{ etat: string; motif: string | null }>(
    'SELECT etat, motif_annulation AS motif FROM reservation WHERE id = $1',
    [id],
  );
  return r.rows[0];
}

/** Recule l'échéance d'une demande dans PostgreSQL (et dans Redis si demandé). */
async function rendreEchue(id: string, aussiRedis: boolean) {
  await pool.query("UPDATE reservation SET expire_le = now() - interval '1 second' WHERE id = $1", [
    id,
  ]);
  if (aussiRedis) await redis.zadd(CLE_EXPIRATIONS, Date.now() - 1000, id);
  else await redis.zrem(CLE_EXPIRATIONS, id);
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
  reservations = app.get(ReservationsService);
  expiration = app.get(ExpirationService);
  points = await fx.points(await fx.ligneId(LIGNE));
});

afterAll(async () => {
  try {
    if (fx) await fx.nettoyer(redis);
  } finally {
    // Ferme l'application même si le nettoyage échoue : sinon les minuteries d'expiration
    // et les connexions empêchent Jest de se terminer.
    await app?.close();
    await pool?.end();
  }
});

describe('base de test séparée (D8c)', () => {
  it('tourne sur une base *_test et sur une base Redis différente de 0', async () => {
    const r = await pool.query<{ nom: string }>('SELECT current_database() AS nom');
    expect(r.rows[0].nom).toMatch(/_test$/);
    expect(new URL(process.env.REDIS_URL as string).pathname).not.toMatch(/^\/?0?$/);
  });

  it('contient le paramètre corridor_m de la migration 007', async () => {
    const r = await pool.query<{ valeur: string }>(
      "SELECT valeur FROM parametre WHERE cle = 'corridor_m'",
    );
    expect(r.rows[0].valeur).toBe('300');
  });
});

describe('création d’une demande (EF-05, RM-01, RM-03, RM-05, D4c, D5c)', () => {
  it('crée la demande, bloque les places, historise et programme l’échéance', async () => {
    const taxi = await fx.taxi(LIGNE, 2);
    const [client] = await fx.clients(1);
    const r = await http().post('/reservations').set(bearer(client)).send(corps(taxi, 3));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ etat: 'DEMANDEE', nbPlaces: 3, motifAnnulation: null });
    expect(r.body.abscissePecM).toBeLessThan(r.body.abscisseDeposeM);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 2,
      places_reservees: 3,
    });
    const t = await pool.query(
      'SELECT de, vers, acteur FROM transition_etat WHERE reservation_id = $1',
      [r.body.id],
    );
    expect(t.rows).toEqual([{ de: null, vers: 'DEMANDEE', acteur: 'CLIENT' }]);
    const score = await redis.zscore(CLE_EXPIRATIONS, r.body.id);
    // RM-04 : 30 s après la création, à quelques secondes près.
    expect(Number(score) - Date.now()).toBeGreaterThan(25_000);
    expect(Number(score) - Date.now()).toBeLessThanOrEqual(31_000);
  });

  it('rejoue la même clé d’idempotence sans créer de doublon (200), refuse un autre client (409)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [a, b] = await fx.clients(2);
    const cle = randomUUID();
    const r1 = await http()
      .post('/reservations')
      .set(bearer(a))
      .send(corps(taxi, 2, cle));
    const r2 = await http()
      .post('/reservations')
      .set(bearer(a))
      .send(corps(taxi, 2, cle));
    expect([r1.status, r2.status]).toEqual([201, 200]);
    expect(r2.body.id).toBe(r1.body.id);
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(2);
    const r3 = await http()
      .post('/reservations')
      .set(bearer(b))
      .send(corps(taxi, 1, cle));
    expect(r3.status).toBe(409);
  });

  it('traite deux envois simultanés de la même clé comme une seule demande', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [a] = await fx.clients(1);
    const cle = randomUUID();
    const [r1, r2] = await Promise.all([
      http()
        .post('/reservations')
        .set(bearer(a))
        .send(corps(taxi, 1, cle)),
      http()
        .post('/reservations')
        .set(bearer(a))
        .send(corps(taxi, 1, cle)),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 201]);
    expect(r1.body.id).toBe(r2.body.id);
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(1);
  });

  it('refuse une deuxième réservation active pour le même client (409)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    await demander(client, taxi);
    const r = await http().post('/reservations').set(bearer(client)).send(corps(taxi));
    expect(r.status).toBe(409);
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(1);
  });

  it('RM-05 : refuse en entier une demande plus grande que les places libres (409)', async () => {
    const taxi = await fx.taxi(LIGNE, 4);
    const [client] = await fx.clients(1);
    const r = await http().post('/reservations').set(bearer(client)).send(corps(taxi, 3));
    expect(r.status).toBe(409);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 4,
      places_reservees: 0,
    });
  });

  it('D4c : refuse un point hors corridor ou une dépose avant la prise en charge (400)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const loin = { lon: points.pec.lon + 0.01, lat: points.pec.lat }; // environ 920 m à l'est
    const a = await http()
      .post('/reservations')
      .set(bearer(client))
      .send({ ...corps(taxi), priseEnCharge: loin });
    expect(a.status).toBe(400);
    const b = await http()
      .post('/reservations')
      .set(bearer(client))
      .send({ ...corps(taxi), priseEnCharge: points.depose, depose: points.pec });
    expect(b.status).toBe(400);
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(0);
  });

  it('renvoie 404 pour un taxi hors service et 403 si un chauffeur tente de réserver', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [taxi.serviceId]);
    const a = await http().post('/reservations').set(bearer(client)).send(corps(taxi));
    expect(a.status).toBe(404);
    const autre = await fx.taxi(LIGNE);
    const b = await http().post('/reservations').set(bearer(autre.chauffeur)).send(corps(autre));
    expect(b.status).toBe(403);
  });

  it('valide le corps : nbPlaces de 1 à 6, coordonnées et clé UUID (400)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    for (const mauvais of [
      { ...corps(taxi), nbPlaces: 7 },
      { ...corps(taxi), nbPlaces: 0 },
      { ...corps(taxi), cleIdempotence: 'pas-un-uuid' },
      { ...corps(taxi), depose: { lon: 200, lat: 33.9 } },
    ]) {
      const r = await http().post('/reservations').set(bearer(client)).send(mauvais);
      expect(r.status).toBe(400);
    }
  });
});

describe('cycle de vie (diagramme 03, RM-03, RM-06, RM-08, RM-15, D5c, D6c)', () => {
  it('parcourt DEMANDEE → ACCEPTEE → EN_APPROCHE → A_BORD → TERMINEE avec les bons compteurs', async () => {
    const taxi = await fx.taxi(LIGNE, 1);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi, 2);

    const acc = await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur));
    expect(acc.status).toBe(200);
    expect(acc.body.etat).toBe('ACCEPTEE');
    expect(await redis.zscore(CLE_EXPIRATIONS, id)).toBeNull();

    // D3c : pas de route REST pour l'approche en 4C, le déclencheur sera la position (4D).
    await reservations.passerEnApproche(id);

    const pec = await http()
      .post(`/reservations/${id}/prise-en-charge`)
      .set(bearer(taxi.chauffeur));
    expect(pec.body.etat).toBe('A_BORD');
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 3,
      places_reservees: 0,
    });

    const dep = await http().post(`/reservations/${id}/depose`).set(bearer(taxi.chauffeur));
    expect(dep.body.etat).toBe('TERMINEE');
    expect(dep.body.termineeLe).not.toBeNull();
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 1,
      places_reservees: 0,
    });

    const detail = await http().get(`/reservations/${id}`).set(bearer(client));
    expect(
      detail.body.transitions.map((t: { vers: string; acteur: string }) => `${t.vers}:${t.acteur}`),
    ).toEqual([
      'DEMANDEE:CLIENT',
      'ACCEPTEE:CHAUFFEUR',
      'EN_APPROCHE:SYSTEME',
      'A_BORD:CHAUFFEUR',
      'TERMINEE:CHAUFFEUR',
    ]);
  });

  it('rejoue une acceptation déjà faite (200) et refuse une transition absente du diagramme (409)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);
    await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur));
    const encore = await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur));
    expect(encore.status).toBe(200);
    expect(encore.body.etat).toBe('ACCEPTEE');
    // ACCEPTEE → A_BORD n'existe pas : il faut passer par EN_APPROCHE.
    const pec = await http()
      .post(`/reservations/${id}/prise-en-charge`)
      .set(bearer(taxi.chauffeur));
    expect(pec.status).toBe(409);
    const refus = await http().post(`/reservations/${id}/refuser`).set(bearer(taxi.chauffeur));
    expect(refus.status).toBe(409);
    // Message affiché tel quel par les apps : un libellé, pas le code ACCEPTEE.
    expect(refus.body.message).toBe('Action impossible, état de la réservation : acceptée');
  });

  it('n° 14 : une action renvoyée (réponse perdue) ne change les places qu’une fois', async () => {
    // Deux passagers hors app à bord : une double libération se verrait sur leurs places.
    const taxi = await fx.taxi(LIGNE, 2);
    const [client, absent] = await fx.clients(2);
    const agir = (id: string, nom: string) =>
      http().post(`/reservations/${id}/${nom}`).set(bearer(taxi.chauffeur));
    const deuxFois = async (id: string, nom: string, etatVoulu: string) => {
      const enMemeTemps = await Promise.all([agir(id, nom), agir(id, nom)]);
      const plusTard = await agir(id, nom);
      for (const r of [...enMemeTemps, plusTard]) {
        expect([r.status, r.body.etat]).toEqual([200, etatVoulu]);
      }
      const t = await pool.query(
        'SELECT 1 FROM transition_etat WHERE reservation_id = $1 AND vers = $2',
        [id, etatVoulu],
      );
      expect(t.rows).toHaveLength(1);
    };

    const id = await demander(client, taxi, 2);
    await agir(id, 'accepter');
    await reservations.passerEnApproche(id);
    await deuxFois(id, 'prise-en-charge', 'A_BORD');
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 4,
      places_reservees: 0,
    });
    await deuxFois(id, 'depose', 'TERMINEE');
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 2,
      places_reservees: 0,
    });

    const autre = await demander(absent, taxi, 1);
    await agir(autre, 'accepter');
    await reservations.passerEnApproche(autre);
    await redis.hset(cleResa(autre), 'attente_debut', Date.now() - 200_000);
    await deuxFois(autre, 'absent', 'NON_PRESENTE');
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 2,
      places_reservees: 0,
    });
  });

  it('libère les places au refus (RM-03)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi, 2);
    const r = await http().post(`/reservations/${id}/refuser`).set(bearer(taxi.chauffeur));
    expect(r.body.etat).toBe('REFUSEE');
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(0);
    expect(await redis.zscore(CLE_EXPIRATIONS, id)).toBeNull();
  });

  it('annulation client depuis DEMANDEE, ACCEPTEE et EN_APPROCHE, refusée depuis A_BORD (RM-08)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const clients = await fx.clients(4);
    const d = await demander(clients[0], taxi);
    const a = await demander(clients[1], taxi);
    await reservations.appliquer(a, 'accepter', { id: taxi.chauffeur.id, role: 'CHAUFFEUR' });
    const e = await demander(clients[2], taxi);
    await reservations.appliquer(e, 'accepter', { id: taxi.chauffeur.id, role: 'CHAUFFEUR' });
    await reservations.passerEnApproche(e);
    for (const [c, id] of [
      [clients[0], d],
      [clients[1], a],
      [clients[2], e],
    ] as const) {
      const r = await http().post(`/reservations/${id}/annuler`).set(bearer(c));
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ etat: 'ANNULEE', motifAnnulation: 'CLIENT' });
    }
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(0);

    const b = await demander(clients[3], taxi);
    await reservations.appliquer(b, 'accepter', { id: taxi.chauffeur.id, role: 'CHAUFFEUR' });
    await reservations.passerEnApproche(b);
    await reservations.appliquer(b, 'prendreEnCharge', {
      id: taxi.chauffeur.id,
      role: 'CHAUFFEUR',
    });
    const r = await http().post(`/reservations/${b}/annuler`).set(bearer(clients[3]));
    expect(r.status).toBe(409);
  });

  it('abandon par le chauffeur : ANNULEE avec le motif CHAUFFEUR', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi, 2);
    await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur));
    const r = await http().post(`/reservations/${id}/abandonner`).set(bearer(taxi.chauffeur));
    expect(r.body).toMatchObject({ etat: 'ANNULEE', motifAnnulation: 'CHAUFFEUR' });
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(0);
  });

  it('D6c : 404 pour un autre chauffeur ou un autre client, lecture libre pour ADMIN', async () => {
    const taxi = await fx.taxi(LIGNE);
    const autreTaxi = await fx.taxi(LIGNE);
    const [client, intrus] = await fx.clients(2);
    const admin = await fx.compte('ADMIN');
    const id = await demander(client, taxi);
    const a = await http().post(`/reservations/${id}/accepter`).set(bearer(autreTaxi.chauffeur));
    expect(a.status).toBe(404);
    const b = await http().post(`/reservations/${id}/annuler`).set(bearer(intrus));
    expect(b.status).toBe(404);
    const c = await http().get(`/reservations/${id}`).set(bearer(intrus));
    expect(c.status).toBe(404);
    const d = await http().get(`/reservations/${id}`).set(bearer(admin));
    expect(d.status).toBe(200);
    // Un client ne peut pas déclencher une action de chauffeur : refus du garde de rôles.
    const e = await http().post(`/reservations/${id}/accepter`).set(bearer(client));
    expect(e.status).toBe(403);
    expect((await etat(id)).etat).toBe('DEMANDEE');
  });

  it('lectures : réservation courante, historique du client, demandes actives du chauffeur', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const vide = await http().get('/reservations/courante').set(bearer(client));
    expect(vide.status).toBe(404);
    const id = await demander(client, taxi);
    const cour = await http().get('/reservations/courante').set(bearer(client));
    expect(cour.body.id).toBe(id);
    const hist = await http().get('/reservations').set(bearer(client));
    expect(hist.body.map((r: { id: string }) => r.id)).toEqual([id]);
    const ch = await http().get('/services/courant/reservations').set(bearer(taxi.chauffeur));
    expect(ch.body.map((r: { id: string }) => r.id)).toEqual([id]);
  });

  it('D7a : fin de service refusée tant qu’une demande est active', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    await demander(client, taxi);
    const r = await http().post('/services/courant/fin').set(bearer(taxi.chauffeur));
    expect(r.status).toBe(409);
  });
});

describe('expiration (RM-04, EF-37, EF-43, D2c)', () => {
  it('la tâche Redis fait expirer une demande échue et libère ses places', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi, 2);
    await rendreEchue(id, true);
    expect(await expiration.traiterEcheances()).toBeGreaterThanOrEqual(1);
    expect(await etat(id)).toEqual({ etat: 'EXPIREE', motif: null });
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(0);
    expect(await redis.zscore(CLE_EXPIRATIONS, id)).toBeNull();
  });

  it('la minuterie d’une seconde tourne vraiment dans l’application', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);
    await rendreEchue(id, true);
    await new Promise((ok) => setTimeout(ok, 2_500));
    expect((await etat(id)).etat).toBe('EXPIREE');
  });

  it('le balayage SQL rattrape une échéance absente de Redis', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);
    await rendreEchue(id, false);
    expect(await expiration.traiterEcheances()).toBe(0);
    expect((await etat(id)).etat).toBe('DEMANDEE');
    expect(await expiration.balayer()).toBeGreaterThanOrEqual(1);
    expect((await etat(id)).etat).toBe('EXPIREE');
  });

  it('une acceptation tardive fait expirer la demande et renvoie 409, même avant la tâche', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi, 2);
    await rendreEchue(id, false);
    const r = await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur));
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Demande expirée');
    expect((await etat(id)).etat).toBe('EXPIREE');
    expect((await fx.compteurs(taxi.serviceId)).places_reservees).toBe(0);
    // Renvoi de l'action après une coupure (séquence 06) : toujours 409.
    const encore = await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur));
    expect(encore.status).toBe(409);
  });

  it('n’expire pas une demande acceptée entre-temps, ni une demande pas encore échue', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [a, b] = await fx.clients(2);
    const acceptee = await demander(a, taxi);
    await reservations.appliquer(acceptee, 'accepter', {
      id: taxi.chauffeur.id,
      role: 'CHAUFFEUR',
    });
    expect(await reservations.expirer(acceptee)).toBe('deja-traitee');
    const recente = await demander(b, taxi);
    expect(await reservations.expirer(recente)).toBe('pas-encore');
    expect(await redis.zscore(CLE_EXPIRATIONS, recente)).not.toBeNull();
  });
});

describe('compteur corrigeable (RM-02, D7c)', () => {
  it('+1 et −1 en un appui, avec les refus attendus', async () => {
    const taxi = await fx.taxi(LIGNE, 0);
    const [client] = await fx.clients(1);
    const moins = await http()
      .patch('/services/courant/places')
      .set(bearer(taxi.chauffeur))
      .send({ delta: -1 });
    expect(moins.status).toBe(409);
    const plus = await http()
      .patch('/services/courant/places')
      .set(bearer(taxi.chauffeur))
      .send({ delta: 1 });
    expect(plus.status).toBe(200);
    expect(plus.body).toMatchObject({ placesOccupees: 1, placesReservees: 0, placesLibres: 5 });
    await pool.query('UPDATE service_taxi SET places_occupees = 4 WHERE id = $1', [taxi.serviceId]);
    await demander(client, taxi, 2);
    const refus = await http()
      .patch('/services/courant/places')
      .set(bearer(taxi.chauffeur))
      .send({ delta: 1 });
    expect(refus.status).toBe(409);
    expect(refus.body.code).toBe('PLACES_RESERVEES');
    const mauvais = await http()
      .patch('/services/courant/places')
      .set(bearer(taxi.chauffeur))
      .send({ delta: 2 });
    expect(mauvais.status).toBe(400);
  });
});

describe('concurrence (ENF-01, D9c)', () => {
  it('ENF-01 : 50 clients simultanés sur la dernière place, une seule demande créée', async () => {
    const taxi = await fx.taxi(LIGNE);
    const clients = await fx.clients(50);
    const r = await tourDernierePlace(urlApi, pool, redis, taxi, clients, points);
    expect(r).toEqual({
      crees: 1,
      refus409: 49,
      autres: [],
      placesAccordees: 1,
      surreservations: 0,
      compteursCoherents: true,
    });
  });

  it('+1 du chauffeur et demande d’un client sur la dernière place : un seul passe (10 essais)', async () => {
    const taxi = await fx.taxi(LIGNE, 5);
    const clients = await fx.clients(10);
    for (const client of clients) {
      await pool.query(
        'UPDATE service_taxi SET places_occupees = 5, places_reservees = 0 WHERE id = $1',
        [taxi.serviceId],
      );
      const [plus, demande] = await Promise.all([
        http().patch('/services/courant/places').set(bearer(taxi.chauffeur)).send({ delta: 1 }),
        http().post('/reservations').set(bearer(client)).send(corps(taxi)),
      ]);
      const reussites = [plus.status === 200, demande.status === 201].filter(Boolean).length;
      expect(reussites).toBe(1);
      const c = await fx.compteurs(taxi.serviceId);
      expect(c.places_occupees + c.places_reservees).toBe(6);
      if (demande.status === 201) {
        await reservations.appliquer(demande.body.id, 'refuser', {
          id: taxi.chauffeur.id,
          role: 'CHAUFFEUR',
        });
      }
    }
  });

  it('le CHECK SQL bloque une écriture qui contourne le service (dernier rempart)', async () => {
    const taxi = await fx.taxi(LIGNE, 5);
    await expect(
      pool.query('UPDATE service_taxi SET places_reservees = 2 WHERE id = $1', [taxi.serviceId]),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
