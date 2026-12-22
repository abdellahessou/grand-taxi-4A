import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import type { Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { ParametresService } from '../../src/parametres/parametres.service';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';
import {
  attendre,
  connecte,
  envoyerPosition,
  ouvrir as ouvrirSocket,
} from '../support/socket-test';

/*
 * Partie 6-E, oubli de 6-D : le bandeau de déviation (RM-16) de l'app client après une
 * reconnexion. « taxi:deviation » et « taxi:retour-ligne » ne partent qu'une fois : un client
 * coupé à ce moment doit retrouver l'état du taxi en se reconnectant.
 */

const LIGNE = 'Agdal → Hay Riad';
/** Environ 1,1 km au nord : hors du corridor. */
const HORS_TRACE = 0.01;

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let url: string;
let points: Points;
const sockets: Socket[] = [];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

function ouvrir(c: Compte): Socket {
  const s = ouvrirSocket(url, c);
  sockets.push(s);
  return s;
}

const action = (c: Compte, id: string, nom: string) =>
  http().post(`/reservations/${id}/${nom}`).set(bearer(c));

/** Réservation acceptée ; le client n'a aucune connexion ouverte (app coupée du réseau). */
async function acceptee() {
  const taxi = await fx.taxi(LIGNE);
  await pool.query('UPDATE service_taxi SET a_la_station = false WHERE id = $1', [taxi.serviceId]);
  const ws = await connecte(ouvrir(taxi.chauffeur));
  await envoyerPosition(ws, pool, redis, taxi, 300);
  const [client] = await fx.clients(1);
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces: 1,
    priseEnCharge: points.pec,
    depose: points.depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  const id = r.body.id as string;
  expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
  return { taxi, ws, client, id };
}

/** Le taxi quitte sa ligne près de l'abscisse m et y reste plus longtemps que deviation_s. */
async function devier(taxi: Taxi, ws: Socket, m: number): Promise<void> {
  const cle = cleTaxi(taxi.serviceId);
  await envoyerPosition(ws, pool, redis, taxi, m, HORS_TRACE);
  const { deviation_s } = await app.get(ParametresService).seuils();
  const depuis = Number(await redis.hget(cle, 'hors_trace_depuis'));
  await redis.hset(cle, 'hors_trace_depuis', depuis - deviation_s * 1000);
  await envoyerPosition(ws, pool, redis, taxi, m, HORS_TRACE);
  expect(await redis.hget(cle, 'deviation')).toBe('1');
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
  points = await fx.points(await fx.ligneId(LIGNE));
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

describe('bandeau de déviation après une reconnexion du client (défaut d’avant 6-E)', () => {
  it('taxi entré en déviation pendant la coupure : « taxi:deviation » à la reconnexion', async () => {
    const { taxi, ws, client, id } = await acceptee();
    await devier(taxi, ws, 400);

    const s = ouvrir(client);
    const deviation = attendre(s, 'taxi:deviation');
    await connecte(s);
    expect(await deviation).toEqual({ serviceId: taxi.serviceId, reservationId: id });
  });

  it('client déjà à bord : « taxi:deviation » à la reconnexion', async () => {
    const { taxi, ws, client, id } = await acceptee();
    await envoyerPosition(ws, pool, redis, taxi, 900);
    expect((await action(taxi.chauffeur, id, 'prise-en-charge')).status).toBe(200);
    await devier(taxi, ws, 1000);

    const s = ouvrir(client);
    const deviation = attendre(s, 'taxi:deviation');
    await connecte(s);
    expect(await deviation).toEqual({ serviceId: taxi.serviceId, reservationId: id });
  });

  it('taxi revenu sur sa ligne pendant la coupure : « taxi:retour-ligne » à la reconnexion', async () => {
    const { taxi, ws, client, id } = await acceptee();
    await devier(taxi, ws, 400);
    await envoyerPosition(ws, pool, redis, taxi, 450);
    expect(await redis.hget(cleTaxi(taxi.serviceId), 'deviation')).toBeNull();

    // Sans cet événement, l'app garderait un bandeau affiché avant la coupure.
    const s = ouvrir(client);
    const retour = attendre(s, 'taxi:retour-ligne');
    await connecte(s);
    expect(await retour).toEqual({ serviceId: taxi.serviceId, reservationId: id });
  });
});
