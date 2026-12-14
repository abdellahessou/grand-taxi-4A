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
import { CLE_TAXIS_VUS, cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { REDIS } from '../../src/redis/redis.module';
import { INTERVALLE_MIN_MS } from '../../src/temps-reel/regles';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';

/*
 * Partie 5C (extensions de l'API pour l'app chauffeur) contre PostGIS et Redis réels :
 * D1 a GET /services/vehicules, D6 a POST /services/courant/terminus (migration 013), clé
 * publique terminus_distance_m. Mêmes repères que temps-reel-4d : sur LIGNE (6 313 m), prise
 * en charge à l'arrêt 2 (912 m) et dépose à l'arrêt 4 (5231 m).
 */

const LIGNE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let urlApi: string;
let ligneId: string;
let points: Points;
const sockets: Socket[] = [];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function connecter(c: Compte): Promise<Socket> {
  const s = io(urlApi, {
    auth: { token: c.jeton },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(s);
  await new Promise<void>((ok, ko) => {
    s.once('connect', () => ok());
    s.once('connect_error', (e) => ko(e));
  });
  await pause(100);
  return s;
}

async function pointA(m: number) {
  const r = await pool.query<{ lon: number; lat: number }>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [ligneId, m],
  );
  return r.rows[0];
}

let dernierHorodatage = 0;

/** Position du taxi à l'abscisse m (même procédé que temps-reel-4d). */
async function position(s: Socket, taxi: Taxi, m: number, vitesse = 0) {
  const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
  if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  dernierHorodatage = Math.max(Date.now(), dernierHorodatage + 1);
  const a = (await s.timeout(5000).emitWithAck('position', {
    ...(await pointA(m)),
    vitesse,
    horodatage: dernierHorodatage,
  })) as { ok: boolean };
  expect(a.ok).toBe(true);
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
  return r.body as { id: string } & Record<string, unknown>;
}

const action = (c: Compte, id: string, nom: string) =>
  http().post(`/reservations/${id}/${nom}`).set(bearer(c));

async function etat(id: string): Promise<string> {
  const r = await pool.query<{ etat: string }>('SELECT etat FROM reservation WHERE id = $1', [id]);
  return r.rows[0].etat;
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

describe('D1 a : GET /services/vehicules', () => {
  it('renvoie le véhicule validé du chauffeur, refusé au client (403)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const r = await http().get('/services/vehicules').set(bearer(taxi.chauffeur));
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      expect.objectContaining({ id: taxi.vehiculeId, numeroTaxi: '999', capacite: 6 }),
    ]);
    const [client] = await fx.clients(1);
    expect((await http().get('/services/vehicules').set(bearer(client))).status).toBe(403);
  });

  it('écarte un véhicule dont l’agrément est expiré', async () => {
    const taxi = await fx.taxi(LIGNE);
    await pool.query('UPDATE agrement SET date_fin = current_date - 1 WHERE id = $1', [
      taxi.agrementId,
    ]);
    const r = await http().get('/services/vehicules').set(bearer(taxi.chauffeur));
    expect(r.body).toEqual([]);
  });
});

describe('migration 013 et A6', () => {
  it('terminus_distance_m vaut 300 et fait partie des paramètres publics', async () => {
    const [client] = await fx.clients(1);
    const r = await http().get('/parametres/publics').set(bearer(client));
    expect(r.body).toMatchObject({ terminus_distance_m: 300 });
  });
});

describe('D6 a : POST /services/courant/terminus', () => {
  const terminus = (c: Compte) => http().post('/services/courant/terminus').set(bearer(c));

  /** Taxi avec 2 passagers hors app et une réservation de 2 places À bord. */
  async function aBord() {
    const taxi = await fx.taxi(LIGNE, 2);
    const ws = await connecter(taxi.chauffeur);
    await position(ws, taxi, 300);
    const [client] = await fx.clients(1);
    const { id } = await demander(client, taxi, 2);
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await position(ws, taxi, 900);
    expect((await action(taxi.chauffeur, id, 'prise-en-charge')).status).toBe(200);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({ places_occupees: 4 });
    return { taxi, ws, client, id };
  }

  it('refusé loin de la fin du tracé (409), avec la distance restante', async () => {
    const { taxi, ws, id } = await aBord();
    await position(ws, taxi, 3000, 30);
    const r = await terminus(taxi.chauffeur);
    expect(r.status).toBe(409);
    expect(r.body.message).toMatch(/^Terminus à 33\d\d m : pas encore arrivé$/);
    expect(await etat(id)).toBe('A_BORD');
  });

  it('refusé si la position du taxi n’est pas à jour (409)', async () => {
    const { taxi, ws } = await aBord();
    await position(ws, taxi, 6200);
    const t = Date.now() - 25_000;
    await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', t);
    await redis.zadd(CLE_TAXIS_VUS, t, taxi.serviceId);
    const r = await terminus(taxi.chauffeur);
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Position du taxi non à jour, réessayez');
  });

  it('refusé tant qu’une réservation attend sa prise en charge (409)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const ws = await connecter(taxi.chauffeur);
    await position(ws, taxi, 300);
    const [client] = await fx.clients(1);
    const { id } = await demander(client, taxi);
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await position(ws, taxi, 6200);
    const r = await terminus(taxi.chauffeur);
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Une réservation attend encore sa prise en charge');
    expect(await etat(id)).toBe('ACCEPTEE');
  });

  it('termine les réservations À bord (acteur CHAUFFEUR) et remet les places occupées à 0', async () => {
    const { taxi, ws, client, id } = await aBord();
    const sc = await connecter(client);
    const recue = new Promise<{ etat: string }>((ok) =>
      sc.on('reservation', (r: { id: string; etat: string }) => {
        if (r.id === id && r.etat === 'TERMINEE') ok(r);
      }),
    );
    await position(ws, taxi, 6200);
    const r = await terminus(taxi.chauffeur);
    expect(r.status).toBe(200);
    expect(r.body.terminees).toEqual([id]);
    expect(r.body.service).toMatchObject({
      placesOccupees: 0,
      placesReservees: 0,
      placesLibres: 6,
    });
    expect(await etat(id)).toBe('TERMINEE');
    const t = await pool.query<{ acteur: string }>(
      "SELECT acteur FROM transition_etat WHERE reservation_id = $1 AND vers = 'TERMINEE'",
      [id],
    );
    expect(t.rows).toEqual([{ acteur: 'CHAUFFEUR' }]);
    await recue;

    // RM-13 : juste après, la ligne du sens inverse est acceptée (aucune réservation en cours).
    const inverse = await fx.ligneId('Hay Riad → Agdal');
    const c = await http()
      .patch('/services/courant/ligne')
      .set(bearer(taxi.chauffeur))
      .send({ ligneId: inverse });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ ligneId: inverse, aLaStation: true });
  });

  it('sans réservation : remet seulement les passagers hors app à 0', async () => {
    const taxi = await fx.taxi(LIGNE, 5);
    const ws = await connecter(taxi.chauffeur);
    await position(ws, taxi, 300);
    await position(ws, taxi, 6250);
    const r = await terminus(taxi.chauffeur);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ terminees: [], service: { placesOccupees: 0 } });
  });

  it('refusé au client (403) et sans service ouvert (404)', async () => {
    const [client] = await fx.clients(1);
    expect((await terminus(client)).status).toBe(403);
    const sans = await fx.compte('CHAUFFEUR');
    expect((await terminus(sans)).status).toBe(404);
  });
});
