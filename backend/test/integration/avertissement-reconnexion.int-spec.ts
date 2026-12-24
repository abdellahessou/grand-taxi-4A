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
import { CLE_TAXIS_VUS, cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { REDIS } from '../../src/redis/redis.module';
import { SurveillanceService } from '../../src/temps-reel/surveillance.service';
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
 * Défaut n° 12 : un client qui se reconnecte pendant que son taxi est perdu doit retrouver
 * l'avertissement en cours (ENF-05 à 20 s, RM-18 à 60 s), et pas seulement l'ancienne position.
 * Contre PostGIS, Redis et de vrais clients socket.io.
 */

const LIGNE = 'Agdal → Hay Riad';
const AVERTISSEMENTS = ['taxi:non-a-jour', 'taxi:position-indisponible'];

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

async function demandee() {
  const taxi = await fx.taxi(LIGNE);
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
  return { taxi, ws, client, id: r.body.id as string };
}

async function acceptee() {
  const c = await demandee();
  expect((await action(c.taxi.chauffeur, c.id, 'accepter')).status).toBe(200);
  await pause(200); // position envoyée à l'acceptation : elle ne doit pas arriver plus tard
  return c;
}

/** Fait comme si la dernière position du taxi avait ageS secondes ; renvoie son heure (ms). */
async function vieillir(taxi: Taxi, ageS: number): Promise<number> {
  const t = Date.now() - ageS * 1000;
  await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', t);
  await redis.zadd(CLE_TAXIS_VUS, t, taxi.serviceId);
  return t;
}

/** Ce que reçoit le client à une nouvelle connexion : positions et avertissements, en ordre. */
async function reconnecter(client: Compte): Promise<[string, Record<string, unknown>][]> {
  const s = ouvrir(client);
  const recus = toutNoter(s);
  await connecte(s);
  await pause(200);
  return recus.filter(([nom]) => nom === 'taxi:position' || AVERTISSEMENTS.includes(nom)) as [
    string,
    Record<string, unknown>,
  ][];
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  // Les tests lancent eux-mêmes la surveillance : son tour de 5 s doublerait les avertissements.
  app.get(SurveillanceService).onModuleDestroy();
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

describe('reconnexion du client pendant que le taxi est perdu (n° 12)', () => {
  it.each([
    [25, 'taxi:non-a-jour'],
    [70, 'taxi:position-indisponible'],
  ])('après %i s : la dernière position, puis « %s »', async (age, evenement) => {
    const { taxi, client } = await acceptee();
    const recuLe = await vieillir(taxi, age);
    const recus = await reconnecter(client);

    expect(recus.map(([nom]) => nom)).toEqual(['taxi:position', evenement]);
    // L'app reconnaît une ancienne position à son heure et au jugement du serveur.
    expect(recus[0][1]).toMatchObject({ recuLe, etatPosition: 'non_a_jour' });
    expect(recus[1][1]).toMatchObject({ serviceId: taxi.serviceId, recuLe });
    expect(recus[1][1].depuisS).toBeGreaterThanOrEqual(age);
    expect(recus[1][1].depuisS).toBeLessThanOrEqual(age + 2);
  });

  it('taxi à jour : la position seule, sans avertissement', async () => {
    const { taxi, client } = await acceptee();
    await vieillir(taxi, 10);
    const recus = await reconnecter(client);
    expect(recus.map(([nom]) => nom)).toEqual(['taxi:position']);
    expect(recus[0][1]).toMatchObject({ etatPosition: 'ok' });
  });

  it('après le retour du taxi, une reconnexion ne montre plus d’avertissement', async () => {
    const { taxi, ws, client } = await acceptee();
    await vieillir(taxi, 70);
    await app.get(SurveillanceService).verifier();
    await envoyerPosition(ws, pool, redis, taxi, 400);
    const recus = await reconnecter(client);
    expect(recus.map(([nom]) => nom)).toEqual(['taxi:position']);
    expect(recus[0][1]).toMatchObject({ etatPosition: 'ok' });
  });

  it('client à bord ou demande en attente : ni position, ni avertissement', async () => {
    const aBord = await acceptee();
    await envoyerPosition(aBord.ws, pool, redis, aBord.taxi, 900);
    expect((await action(aBord.taxi.chauffeur, aBord.id, 'prise-en-charge')).status).toBe(200);
    const enAttente = await demandee();
    for (const { taxi, client } of [aBord, enAttente]) {
      await vieillir(taxi, 70);
      expect(await reconnecter(client)).toEqual([]);
    }
  });

  it('état du taxi expiré dans Redis : rien à renvoyer, la connexion reste ouverte', async () => {
    const { taxi, client } = await acceptee();
    await redis.del(cleTaxi(taxi.serviceId));
    expect(await reconnecter(client)).toEqual([]);
  });

  it('acceptation par un chauffeur dont la position date déjà de 25 s : même ordre', async () => {
    const { taxi, client, id } = await demandee();
    const s = await connecte(ouvrir(client));
    const recus = toutNoter(s);
    const recuLe = await vieillir(taxi, 25);
    const averti = attendre<{ recuLe: number }>(s, 'taxi:non-a-jour');
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    expect((await averti).recuLe).toBe(recuLe);
    const noms = recus.map(([nom]) => nom);
    expect(noms.indexOf('taxi:position')).toBeGreaterThan(-1);
    expect(noms.indexOf('taxi:position')).toBeLessThan(noms.indexOf('taxi:non-a-jour'));
  });

  it('la surveillance date aussi ses avertissements (heure de la dernière position)', async () => {
    const { taxi, client } = await acceptee();
    const s = await connecte(ouvrir(client));
    const recuLe = await vieillir(taxi, 70);
    const recus = AVERTISSEMENTS.map((nom) => attendre<{ recuLe: number }>(s, nom));
    await app.get(SurveillanceService).verifier();
    for (const a of await Promise.all(recus)) expect(a.recuLe).toBe(recuLe);
  });
});
