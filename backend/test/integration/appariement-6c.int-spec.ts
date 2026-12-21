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
import { REDIS } from '../../src/redis/redis.module';
import { INTERVALLE_MIN_MS } from '../../src/temps-reel/regles';
import { Compte, Fixtures, Taxi } from '../support/fixtures';

/*
 * Partie 6-C : trajet croisé (RM-09), déviation imposée (RM-16) et appariement V2 (EF-40).
 * Contre PostGIS et Redis réels, sans OSRM (ETA par repli le long du tracé).
 *
 * Les points « décalés » sont pris à une distance donnée du tracé, perpendiculairement à
 * celui-ci ; pointDecale vérifie que la distance au tracé entier est bien celle voulue.
 */

const LIGNE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let urlApi: string;
let ligneId: string;
const sockets: Socket[] = [];

type Point = { lon: number; lat: number };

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
async function pointA(m: number, idLigne = ligneId): Promise<Point> {
  const r = await pool.query<Point>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [idLigne, m],
  );
  return r.rows[0];
}

/**
 * Point à d mètres du tracé, perpendiculairement au tracé à l'abscisse m. On essaie les deux
 * côtés et on garde celui dont la distance au tracé entier vaut d à 10 % près (de l'autre
 * côté, le tracé peut repasser plus près).
 */
async function pointDecale(m: number, d: number, idLigne = ligneId): Promise<Point> {
  const r = await pool.query<Point & { dist: number }>(
    `WITH l AS (SELECT trace, longueur_m FROM ligne WHERE id = $1),
          a AS (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p,
                       ST_LineInterpolatePoint(trace, LEAST(($2::float + 10) / longueur_m, 1)) AS q,
                       trace FROM l),
          c AS (SELECT ST_Project(p::geography, $3::float8, ST_Azimuth(p, q) + s * pi() / 2)::geometry AS x,
                       trace FROM a, (VALUES (1), (-1)) v(s))
     SELECT ST_X(x) AS lon, ST_Y(x) AS lat, ST_Distance(trace::geography, x::geography) AS dist
       FROM c`,
    [idLigne, m, d],
  );
  const bon = r.rows.find((x) => Math.abs(x.dist - d) <= d * 0.1);
  if (!bon) throw new Error(`Aucun point à ${d} m du tracé vers ${m} m`);
  return { lon: bon.lon, lat: bon.lat };
}

/** Abscisse (convention de projeter_sur_ligne) du premier passage du tracé près du point. */
async function abscisse(p: Point, apres: number | null = null): Promise<number> {
  const r = await pool.query<{ a: number }>(
    `SELECT round(abscisse_m)::int AS a
       FROM projeter_sur_ligne($1, ST_SetSRID(ST_MakePoint($2, $3), 4326), $4)`,
    [ligneId, p.lon, p.lat, apres],
  );
  return r.rows[0].a;
}

let dernierHorodatage = 0;

/** Envoie la position du taxi à l'abscisse m (même procédé que temps-reel-4d). */
async function position(s: Socket, taxi: Taxi, m: number, extra: Record<string, unknown> = {}) {
  const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
  if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  dernierHorodatage = Math.max(Date.now(), dernierHorodatage + 1);
  const pt = await pointA(m);
  return s.timeout(5000).emitWithAck('position', {
    ...pt,
    vitesse: 0,
    horodatage: dernierHorodatage,
    ...extra,
  }) as Promise<{ ok: boolean; abscisse?: number }>;
}

async function etat(id: string): Promise<string> {
  const r = await pool.query<{ etat: string }>('SELECT etat FROM reservation WHERE id = $1', [id]);
  return r.rows[0].etat;
}

async function taxiEnRoute(m = 300) {
  const taxi = await fx.taxi(LIGNE);
  const ws = await connecter(taxi.chauffeur);
  expect(await position(ws, taxi, m)).toMatchObject({ ok: true });
  return { taxi, ws };
}

async function demander(client: Compte, taxi: Taxi, priseEnCharge: Point, depose: Point) {
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces: 1,
    priseEnCharge,
    depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

const action = (c: Compte, id: string, nom: string) =>
  http().post(`/reservations/${id}/${nom}`).set(bearer(c));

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

/*
 * Défauts constatés en préparant 6-C (plan, section 0). Avant 6-C, point_prise_en_charge et
 * point_depose étaient les points envoyés par l'app, jusqu'à corridor_m (300 m) du tracé, alors
 * que l'attente et la dépose automatique se déclenchent à 100 m de ces points. Le taxi, qui
 * reste sur son tracé, n'en approchait donc jamais assez.
 */
describe('client et destination à 200 m du tracé (défauts d’avant 6-C)', () => {
  it('l’attente démarre quand le taxi arrive au droit du client', async () => {
    const { taxi, ws } = await taxiEnRoute(300);
    const [client] = await fx.clients(1);
    const pec = await pointDecale(1500, 200);
    const id = await demander(client, taxi, pec, await pointA(5231));
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);

    const aPec = await abscisse(pec);
    await position(ws, taxi, aPec - 400);
    const attente = attendre<{ reservationId: string }>(ws, 'attente');
    await position(ws, taxi, aPec);
    expect(await attente).toMatchObject({ reservationId: id });
  });

  it('la dépose automatique a lieu au droit de la destination', async () => {
    const { taxi, ws } = await taxiEnRoute(300);
    const [client] = await fx.clients(1);
    const depose = await pointDecale(5231, 200);
    const id = await demander(client, taxi, await pointA(900), depose);
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await position(ws, taxi, 900);
    expect((await action(taxi.chauffeur, id, 'prise-en-charge')).status).toBe(200);

    const aDep = await abscisse(depose, 900);
    await position(ws, taxi, 3000, { vitesse: 40 });
    await position(ws, taxi, aDep, { vitesse: 3 });
    expect(await etat(id)).toBe('TERMINEE');
  });
});
