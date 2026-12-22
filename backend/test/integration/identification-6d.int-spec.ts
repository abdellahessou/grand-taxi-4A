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
import { cleResa } from '../../src/etat-taxi/etat-taxi.store';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';
import {
  attendre,
  connecte,
  envoyerPosition,
  ouvrir as ouvrirSocket,
  pause,
  toutNoter,
} from '../support/socket-test';

/*
 * Partie 6-D, identification du taxi (EF-65), contre PostGIS, Redis et de vrais clients
 * socket.io. Prise en charge à l'arrêt 2 (912 m) : à 900 m, le taxi est au point.
 */

const LIGNE = 'Agdal → Hay Riad';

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

async function demander(client: Compte, taxi: Taxi): Promise<string> {
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces: 1,
    priseEnCharge: points.pec,
    depose: points.depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

/** Réservation acceptée, avec le chauffeur connecté et le taxi à l'abscisse m. */
async function acceptee(m: number) {
  const taxi = await fx.taxi(LIGNE);
  const ws = await connecte(ouvrir(taxi.chauffeur));
  await envoyerPosition(ws, pool, redis, taxi, 300);
  const [client] = await fx.clients(1);
  const id = await demander(client, taxi);
  expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
  if (m !== 300) await envoyerPosition(ws, pool, redis, taxi, m);
  return { taxi, ws, client, id };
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

describe('taxi au point, après une reconnexion (défaut d’avant 6-D)', () => {
  it('le client reçoit de nouveau « taxi:au-point »', async () => {
    const { client, id } = await acceptee(900);
    expect(await redis.hget(cleResa(id), 'attente_debut')).not.toBeNull();

    const s = ouvrir(client);
    const auPoint = attendre<{ reservationId: string }>(s, 'taxi:au-point');
    await connecte(s);
    expect(await auPoint).toEqual({ reservationId: id });
  });

  it('le compte à rebours du chauffeur reprend à sa vraie valeur', async () => {
    const { taxi, id } = await acceptee(900);
    // Le taxi attend depuis 40 s : il reste 80 s sur les 120 de attente_absent_s.
    await redis.hset(cleResa(id), 'attente_debut', Date.now() - 40_000);

    const s = ouvrir(taxi.chauffeur);
    const attente = attendre<{ reservationId: string; absentPossibleDansS: number }>(s, 'attente');
    await connecte(s);
    const a = await attente;
    expect(a.reservationId).toBe(id);
    expect(a.absentPossibleDansS).toBeGreaterThanOrEqual(78);
    expect(a.absentPossibleDansS).toBeLessThanOrEqual(80);
  });

  it('après 2 min d’attente, « client absent » est possible tout de suite', async () => {
    const { taxi, id } = await acceptee(900);
    await redis.hset(cleResa(id), 'attente_debut', Date.now() - 121_000);

    const s = ouvrir(taxi.chauffeur);
    const attente = attendre<{ absentPossibleDansS: number }>(s, 'attente');
    await connecte(s);
    expect(await attente).toEqual({ reservationId: id, absentPossibleDansS: 0 });
    expect((await action(taxi.chauffeur, id, 'absent')).status).toBe(200);
  });

  it('rien n’est renvoyé tant que le taxi n’est pas au point', async () => {
    const { taxi, client } = await acceptee(300);
    const sc = ouvrir(client);
    const sch = ouvrir(taxi.chauffeur);
    const recus = [toutNoter(sc), toutNoter(sch)];
    await Promise.all([connecte(sc), connecte(sch)]);
    await pause(300);
    expect(recus.flat().map(([nom]) => nom)).toEqual(['taxi:position']);
  });
});
