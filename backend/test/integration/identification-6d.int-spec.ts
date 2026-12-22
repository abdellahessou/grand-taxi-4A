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
import { Notificateur } from '../../src/notifications/notificateur';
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
    const noms = recus.flat().map(([nom]) => nom);
    expect(noms).toContain('taxi:position');
    expect(noms).not.toContain('taxi:au-point');
    expect(noms).not.toContain('attente');
  });
});

describe('EF-65 : immatriculation visible par le seul client, de l’acceptation à la dépose', () => {
  async function immatriculation(taxi: Taxi): Promise<string> {
    const r = await pool.query<{ immatriculation: string }>(
      'SELECT immatriculation FROM vehicule WHERE id = $1',
      [taxi.vehiculeId],
    );
    return r.rows[0].immatriculation;
  }
  const lire = (c: Compte, id: string) => http().get(`/reservations/${id}`).set(bearer(c));
  const courante = (c: Compte) => http().get('/reservations/courante').set(bearer(c));

  it('REST : null avant l’acceptation, puis visible, puis null après la dépose', async () => {
    const taxi = await fx.taxi(LIGNE);
    const plaque = await immatriculation(taxi);
    const ws = await connecte(ouvrir(taxi.chauffeur));
    await envoyerPosition(ws, pool, redis, taxi, 300);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);

    const avant = await courante(client);
    expect(avant.body).toMatchObject({
      etat: 'DEMANDEE',
      numeroTaxi: '999',
      immatriculation: null,
    });

    await action(taxi.chauffeur, id, 'accepter');
    for (const etat of ['ACCEPTEE', 'EN_APPROCHE', 'A_BORD']) {
      if (etat === 'EN_APPROCHE') await envoyerPosition(ws, pool, redis, taxi, 900);
      if (etat === 'A_BORD') await action(taxi.chauffeur, id, 'prise-en-charge');
      expect((await courante(client)).body).toMatchObject({ etat, immatriculation: plaque });
      expect((await lire(client, id)).body).toMatchObject({ etat, immatriculation: plaque });
    }

    await action(taxi.chauffeur, id, 'depose');
    const apres = await lire(client, id);
    expect(apres.body).toMatchObject({ etat: 'TERMINEE', immatriculation: null });
    const historique = await http().get('/reservations').set(bearer(client));
    expect(historique.body).toHaveLength(1);
    expect(JSON.stringify(historique.body)).not.toContain(plaque);
  });

  it('null après un refus, et dans la réponse à une annulation', async () => {
    const taxi = await fx.taxi(LIGNE);
    const ws = await connecte(ouvrir(taxi.chauffeur));
    await envoyerPosition(ws, pool, redis, taxi, 300);
    const [a, b] = await fx.clients(2);
    const refusee = await demander(a, taxi);
    await action(taxi.chauffeur, refusee, 'refuser');
    expect((await lire(a, refusee)).body).toMatchObject({ etat: 'REFUSEE', immatriculation: null });
    const annulee = await demander(b, taxi);
    await action(taxi.chauffeur, annulee, 'accepter');
    const r = await action(b, annulee, 'annuler');
    expect(r.body).toMatchObject({ etat: 'ANNULEE', immatriculation: null });
  });

  it('un autre client reçoit 404 ; chauffeur, ADMIN et SUPPORT n’ont pas le champ', async () => {
    const { taxi, id } = await acceptee(300);
    const plaque = await immatriculation(taxi);
    const [autre] = await fx.clients(1);
    expect((await lire(autre, id)).status).toBe(404);
    expect((await http().get(`/reservations/${id}`)).status).toBe(401);
    for (const c of [taxi.chauffeur, await fx.compte('ADMIN'), await fx.compte('SUPPORT')]) {
      const r = await lire(c, id);
      expect(r.status).toBe(200);
      expect(r.body).not.toHaveProperty('immatriculation');
      expect(JSON.stringify(r.body)).not.toContain(plaque);
    }
    const actives = await http().get('/services/courant/reservations').set(bearer(taxi.chauffeur));
    expect(actives.body).toHaveLength(1);
    expect(JSON.stringify(actives.body)).not.toContain(plaque);
  });

  it('la liste des taxis de la recherche ne la contient pas', async () => {
    const taxi = await fx.taxi(LIGNE);
    const ws = await connecte(ouvrir(taxi.chauffeur));
    await envoyerPosition(ws, pool, redis, taxi, 300);
    const [client] = await fx.clients(1);
    const r = await http()
      .post('/recherches')
      .set(bearer(client))
      .send({ position: points.pec, destination: points.depose, nbPlaces: 1 });
    expect(JSON.stringify(r.body)).toContain(taxi.serviceId);
    expect(JSON.stringify(r.body)).not.toContain(await immatriculation(taxi));
  });

  it('WebSocket et notifications : seul le client la reçoit, et jamais par notification', async () => {
    const taxi = await fx.taxi(LIGNE);
    const plaque = await immatriculation(taxi);
    const [client, autre] = await fx.clients(2);
    const [ws, sc, sa] = await Promise.all(
      [taxi.chauffeur, client, autre].map((c) => connecte(ouvrir(c))),
    );
    const [chauffeur, duClient, deLAutre] = [ws, sc, sa].map(toutNoter);
    await envoyerPosition(ws, pool, redis, taxi, 300);
    const push = jest.spyOn(app.get(Notificateur), 'envoyer');

    const id = await demander(client, taxi);
    await action(taxi.chauffeur, id, 'accepter');
    await envoyerPosition(ws, pool, redis, taxi, 900);
    await action(taxi.chauffeur, id, 'prise-en-charge');
    const fin = attendre<{ etat: string }>(sc, 'reservation', (r) => r.etat === 'TERMINEE');
    await action(taxi.chauffeur, id, 'depose');
    await fin;
    await pause(200);

    const vues = duClient
      .filter(([nom]) => nom === 'reservation')
      .map(([, r]) => r as { etat: string; immatriculation: string | null })
      .map((r) => [r.etat, r.immatriculation]);
    expect(vues).toEqual([
      ['DEMANDEE', null],
      ['ACCEPTEE', plaque],
      ['EN_APPROCHE', plaque],
      ['A_BORD', plaque],
      ['TERMINEE', null],
    ]);
    expect(chauffeur.length).toBeGreaterThan(0);
    expect(JSON.stringify(chauffeur)).not.toContain('mmatriculation');
    expect(JSON.stringify(chauffeur)).not.toContain(plaque);
    expect(deLAutre).toEqual([]);
    expect(push.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(push.mock.calls)).not.toContain(plaque);
    push.mockRestore();
  });
});
