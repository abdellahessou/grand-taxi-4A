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
import { cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import type { Candidat } from '../../src/recherche/classement';
import { REDIS } from '../../src/redis/redis.module';
import { INTERVALLE_MIN_MS } from '../../src/temps-reel/regles';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';

/*
 * Partie 6-0, RM-11 modifiée par l'encadrant : « Réservation possible si le client est à côté
 * du chauffeur, dans la station, pour que le chauffeur puisse l'accepter immédiatement. »
 * Un taxi encore à la station n'est proposé qu'aux clients situés à moins de station_rayon_m
 * (150 m) du premier point du tracé ; ailleurs, la règle ne change pas.
 *
 * Contre PostGIS et Redis réels, sans OSRM (ETA par repli le long du tracé). Les autres
 * fichiers de test laissent des taxis sur la même ligne : on ne regarde que les nôtres.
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

/** Point du tracé à l'abscisse m. */
async function pointA(m: number) {
  const r = await pool.query<{ lon: number; lat: number }>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [ligneId, m],
  );
  return r.rows[0];
}

/** Distance à vol d'oiseau entre un point et le premier point du tracé (la station). */
async function distanceStation(pt: { lon: number; lat: number }) {
  const r = await pool.query<{ d: number }>(
    `SELECT ST_Distance(ST_StartPoint(trace)::geography,
                        ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography)::float8 AS d
       FROM ligne WHERE id = $1`,
    [ligneId, pt.lon, pt.lat],
  );
  return r.rows[0].d;
}

let dernierHorodatage = 0;

/** Position du taxi à l'abscisse m (même astuce que 4D : last_seen reculé d'une seconde). */
async function position(s: Socket, taxi: Taxi, m: number) {
  const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
  if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  dernierHorodatage = Math.max(Date.now(), dernierHorodatage + 1);
  return s.timeout(5000).emitWithAck('position', {
    ...(await pointA(m)),
    vitesse: 0,
    horodatage: dernierHorodatage,
  }) as Promise<{ ok: boolean; aLaStation?: boolean }>;
}

/** Taxi en service, chauffeur connecté, dernière position à l'abscisse m. */
async function taxiA(m: number, occupees = 0) {
  const taxi = await fx.taxi(LIGNE, occupees, 6, true);
  const ws = await connecter(taxi.chauffeur);
  expect(await position(ws, taxi, m)).toMatchObject({ ok: true, aLaStation: m <= 150 });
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

describe('RM-11 (6-0) : taxi encore à la station', () => {
  let client: Compte;
  let aLaStation: Taxi;
  let stationPresquePlein: Taxi;
  let enRoute: Taxi;
  let ids: Set<string>;
  let prochePt: { lon: number; lat: number };
  let loinPt: { lon: number; lat: number };

  const chercher = (position: { lon: number; lat: number }, nbPlaces = 1) =>
    http()
      .post('/recherches')
      .set(bearer(client))
      .send({ position, destination: points.depose, nbPlaces });
  const nos = (candidats: Candidat[]) =>
    candidats.filter((c) => ids.has(c.serviceId)).map((c) => c.serviceId);

  beforeAll(async () => {
    [client] = await fx.clients(1);
    aLaStation = (await taxiA(120)).taxi;
    stationPresquePlein = (await taxiA(60, 5)).taxi;
    enRoute = (await taxiA(300)).taxi;
    ids = new Set([aLaStation, stationPresquePlein, enRoute].map((t) => t.serviceId));
    prochePt = await pointA(100);
    loinPt = await pointA(500);
    // Garde-fous sur la géométrie de la base de test.
    expect(await distanceStation(prochePt)).toBeLessThanOrEqual(150);
    expect(await distanceStation(loinPt)).toBeGreaterThan(150);
  });

  it('est proposé au client à 100 m de la station, même s’il est un peu derrière lui', async () => {
    const r = await chercher(prochePt);
    expect(r.status).toBe(200);
    const c = nos(r.body.candidats);
    // Le taxi en route (300 m) a déjà dépassé ce client ; le taxi à 120 m ne compte pas comme
    // « passé » parce qu'il est encore à la station.
    expect(c).toEqual(
      expect.arrayContaining([aLaStation.serviceId, stationPresquePlein.serviceId]),
    );
    expect(c).not.toContain(enRoute.serviceId);
    // D4 : la réponse ne contient pas le champ interne de RM-11. Les champs de RM-09 (6-C)
    // s'ajoutent à ceux d'avant.
    expect(Object.keys(r.body.lignes[0]).sort()).toEqual(
      [
        'abscisseClientM',
        'abscisseDestinationM',
        'id',
        'nom',
        'pointMontee',
        'pointDescente',
        'marcheDepartM',
        'marcheArriveeM',
        'trajetCroise',
      ].sort(),
    );
  });

  it('n’est pas proposé au client à 500 m ; le taxi parti de la station l’est toujours', async () => {
    const r = await chercher(loinPt);
    expect(r.status).toBe(200);
    expect(nos(r.body.candidats)).toEqual([enRoute.serviceId]);
  });

  it('exclut un taxi à la station qui n’a pas assez de places (RM-01, RM-05)', async () => {
    const r = await chercher(prochePt, 2);
    const c = nos(r.body.candidats);
    expect(c).toContain(aLaStation.serviceId);
    expect(c).not.toContain(stationPresquePlein.serviceId);
  });
});

describe('RM-11 (6-0) : réservation à la station, acceptée tout de suite', () => {
  it('la demande arrive au chauffeur par le WebSocket et il l’accepte aussitôt', async () => {
    const { taxi, ws } = await taxiA(120);
    const [client] = await fx.clients(1);
    const sc = await connecter(client);
    const pec = await pointA(100);

    const r = await http()
      .post('/recherches')
      .set(bearer(client))
      .send({ position: pec, destination: points.depose, nbPlaces: 2 });
    const candidat = (r.body.candidats as Candidat[]).find((c) => c.serviceId === taxi.serviceId);
    expect(candidat).toBeDefined();

    const demande = attendre<{ id: string; etat: string; nbPlaces: number }>(ws, 'demande');
    const res = await http().post('/reservations').set(bearer(client)).send({
      serviceId: taxi.serviceId,
      nbPlaces: 2,
      priseEnCharge: pec,
      depose: points.depose,
      cleIdempotence: randomUUID(),
    });
    expect(res.status).toBe(201);
    const id = res.body.id as string;
    expect(await demande).toMatchObject({ id, etat: 'DEMANDEE' });

    const acceptee = attendre<{ id: string; etat: string }>(
      sc,
      'reservation',
      (x) => x.id === id && x.etat === 'ACCEPTEE',
    );
    const a = await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur));
    expect(a.status).toBe(200);
    expect(a.body.etat).toBe('ACCEPTEE');
    await acceptee;

    const compteurs = await fx.compteurs(taxi.serviceId);
    expect(compteurs).toMatchObject({ places_reservees: 2 });
  });
});
