import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { Role } from '../../src/auth/types';
import { cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import type { TaxiDisponible } from '../../src/recherche/taxis-disponibles.service';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Taxi } from '../support/fixtures';

/*
 * EF-84, carte du client : GET /taxis/disponibles (contenu, exclusions, droits, données
 * personnelles) et RM-11 vérifiée par POST /reservations (409).
 * L'état vivant est écrit directement dans Redis : la route le lit, elle ne reçoit pas de
 * position. Les autres fichiers laissent des taxis dans la base : on ne regarde que les nôtres.
 */

const LIGNE = 'Agdal → Hay Riad';
const AUTRE_LIGNE = 'Bab Chellah → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let client: Compte;

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

/** Point du tracé d'une ligne à l'abscisse m. */
async function pointA(ligneId: string, m: number) {
  const r = await pool.query<{ lon: number; lat: number }>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [ligneId, m],
  );
  return r.rows[0];
}

/** État vivant d'un taxi à l'abscisse m, reçu il y a ageS secondes. */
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

async function disponibles(): Promise<TaxiDisponible[]> {
  const r = await http().get('/taxis/disponibles').set(bearer(client));
  expect(r.status).toBe(200);
  return r.body as TaxiDisponible[];
}
const trouver = async (taxi: Taxi) =>
  (await disponibles()).find((x) => x.serviceId === taxi.serviceId);

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  [client] = await fx.clients(1);
});

afterAll(async () => {
  try {
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('GET /taxis/disponibles (EF-84)', () => {
  it('donne les taxis de toutes les lignes, avec leurs places, leur note et leur position', async () => {
    const a = await fx.taxi(LIGNE, 4);
    const b = await fx.taxi(AUTRE_LIGNE, 0);
    await fx.noter(a, 4.5);
    await vivant(a, 1200);
    await vivant(b, 800);
    const p = await pointA(a.ligneId, 1200);
    expect(await trouver(a)).toEqual({
      serviceId: a.serviceId,
      numeroTaxi: '999',
      ligne: { id: a.ligneId, nom: LIGNE },
      placesLibres: 2,
      note: 4.5,
      position: { lat: p.lat, lon: p.lon },
      abscisseM: 1200,
      aLaStation: false,
      nonAJour: false,
    });
    expect(await trouver(b)).toMatchObject({
      ligne: { id: b.ligneId, nom: AUTRE_LIGNE },
      placesLibres: 6,
      note: null,
    });
  });

  it('montre un taxi à la station, en le signalant', async () => {
    const t = await fx.taxi(LIGNE, 0, 6, true);
    await vivant(t, 40);
    expect(await trouver(t)).toMatchObject({ aLaStation: true, placesLibres: 6 });
  });

  it('ne montre pas un taxi plein, et compte les places réservées', async () => {
    const t = await fx.taxi(LIGNE, 5);
    await vivant(t, 900);
    expect(await trouver(t)).toMatchObject({ placesLibres: 1 });
    await pool.query('UPDATE service_taxi SET places_reservees = 1 WHERE id = $1', [t.serviceId]);
    expect(await trouver(t)).toBeUndefined();
  });

  it('garde le taxi dont la fiche est ouverte, même complet, et lui seul', async () => {
    const ouvert = await fx.taxi(LIGNE, 6);
    const autre = await fx.taxi(LIGNE, 6);
    await vivant(ouvert, 900);
    await vivant(autre, 950);
    const lire = async () => {
      const r = await http()
        .get(`/taxis/disponibles?ouvert=${ouvert.serviceId}`)
        .set(bearer(client));
      expect(r.status).toBe(200);
      return r.body as TaxiDisponible[];
    };
    const liste = await lire();
    expect(liste.find((x) => x.serviceId === ouvert.serviceId)).toMatchObject({ placesLibres: 0 });
    expect(liste.some((x) => x.serviceId === autre.serviceId)).toBe(false);
    // Service terminé : il n'est plus renvoyé, même si sa fiche est ouverte.
    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [ouvert.serviceId]);
    expect((await lire()).some((x) => x.serviceId === ouvert.serviceId)).toBe(false);
    const faux = await http().get('/taxis/disponibles?ouvert=abc').set(bearer(client));
    expect(faux.status).toBe(400);
  });

  it('grise à 20 s, retire à 60 s (ENF-05), et ne montre pas un taxi sans position', async () => {
    const t = await fx.taxi(LIGNE);
    expect(await trouver(t)).toBeUndefined();
    await vivant(t, 900, 15);
    expect(await trouver(t)).toMatchObject({ nonAJour: false });
    await vivant(t, 900, 30);
    expect(await trouver(t)).toMatchObject({ nonAJour: true });
    await vivant(t, 900, 65);
    expect(await trouver(t)).toBeUndefined();
  });

  it('ne montre pas un taxi en déviation, hors service, ou dont la position est d’une autre ligne', async () => {
    const devie = await fx.taxi(LIGNE);
    await vivant(devie, 900, 0, { deviation: '1' });
    expect(await trouver(devie)).toBeUndefined();

    const fini = await fx.taxi(LIGNE);
    await vivant(fini, 900);
    expect(await trouver(fini)).toBeDefined();
    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [fini.serviceId]);
    expect(await trouver(fini)).toBeUndefined();

    const change = await fx.taxi(LIGNE);
    await vivant(change, 900, 0, { ligne_id: await fx.ligneId(AUTRE_LIGNE) });
    expect(await trouver(change)).toBeUndefined();
  });

  it('est réservée au CLIENT', async () => {
    expect((await http().get('/taxis/disponibles')).status).toBe(401);
    for (const role of ['CHAUFFEUR', 'ADMIN', 'SUPPORT'] as Role[]) {
      const c = await fx.compte(role);
      expect((await http().get('/taxis/disponibles').set(bearer(c))).status).toBe(403);
    }
  });

  it('ne contient ni le nom du chauffeur, ni son téléphone, ni l’immatriculation', async () => {
    const t = await fx.taxi(LIGNE);
    await vivant(t, 900);
    await pool.query(`UPDATE utilisateur SET prenom = 'Prenomsecret' WHERE id = $1`, [
      t.chauffeur.id,
    ]);
    const perso = await pool.query<{ telephone: string; numero_permis: string; immat: string }>(
      `SELECT u.telephone, c.numero_permis, v.immatriculation AS immat
         FROM service_taxi s
         JOIN chauffeur c ON c.id = s.chauffeur_id
         JOIN utilisateur u ON u.id = c.utilisateur_id
         JOIN vehicule v ON v.id = s.vehicule_id
        WHERE s.id = $1`,
      [t.serviceId],
    );
    const r = await http().get('/taxis/disponibles').set(bearer(client));
    const nous = (r.body as TaxiDisponible[]).find((x) => x.serviceId === t.serviceId)!;
    expect(Object.keys(nous).sort()).toEqual(
      [
        'serviceId',
        'numeroTaxi',
        'ligne',
        'placesLibres',
        'note',
        'position',
        'abscisseM',
        'aLaStation',
        'nonAJour',
      ].sort(),
    );
    const { telephone, numero_permis, immat } = perso.rows[0];
    for (const secret of [
      'Prenomsecret',
      telephone,
      numero_permis,
      immat,
      t.chauffeur.id,
      t.chauffeurId,
    ]) {
      expect(r.text).not.toContain(secret);
    }
  });
});

describe('RM-11 dans POST /reservations', () => {
  const demander = async (c: Compte, taxi: Taxi, m: number) =>
    http()
      .post('/reservations')
      .set(bearer(c))
      .send({
        serviceId: taxi.serviceId,
        nbPlaces: 1,
        priseEnCharge: await pointA(taxi.ligneId, m),
        depose: await pointA(taxi.ligneId, 4000),
        cleIdempotence: randomUUID(),
      });

  it('refuse (409) un taxi à la station demandé d’ailleurs, sans bloquer de place', async () => {
    const taxi = await fx.taxi(LIGNE, 0, 6, true);
    await vivant(taxi, 40);
    const [c] = await fx.clients(1);
    const r = await demander(c, taxi, 1500);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'TAXI_A_LA_STATION' });
    expect(r.body.message).toContain('station');
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({ places_reservees: 0 });
  });

  it('accepte le client de la station, puis tout client une fois le taxi parti', async () => {
    const taxi = await fx.taxi(LIGNE, 0, 6, true);
    await vivant(taxi, 40);
    const [pres, loin] = await fx.clients(2);
    expect((await demander(pres, taxi, 60)).status).toBe(201);
    expect((await demander(loin, taxi, 1500)).status).toBe(409);
    await pool.query('UPDATE service_taxi SET a_la_station = false WHERE id = $1', [
      taxi.serviceId,
    ]);
    expect((await demander(loin, taxi, 1500)).status).toBe(201);
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({ places_reservees: 2 });
  });
});
