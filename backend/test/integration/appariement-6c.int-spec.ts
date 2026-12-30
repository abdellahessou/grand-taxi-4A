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
import { JournalNotificateur } from '../../src/notifications/notificateur';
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
let journal: JournalNotificateur;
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

type Accuse = { ok: boolean; abscisse?: number; horsTrace?: boolean; enDeviation?: boolean };

/** Envoie une position du taxi en un point (même procédé que temps-reel-4d pour le délai). */
async function positionEn(s: Socket, taxi: Taxi, pt: Point, extra: Record<string, unknown> = {}) {
  const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
  if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  dernierHorodatage = Math.max(Date.now(), dernierHorodatage + 1);
  return s.timeout(5000).emitWithAck('position', {
    ...pt,
    vitesse: 0,
    horodatage: dernierHorodatage,
    ...extra,
  }) as Promise<Accuse>;
}

/** Envoie la position du taxi à l'abscisse m. */
async function position(s: Socket, taxi: Taxi, m: number, extra: Record<string, unknown> = {}) {
  return positionEn(s, taxi, await pointA(m), extra);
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
  journal = app.get(JournalNotificateur);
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

describe('RM-09 : trajet croisé avec fin à pied', () => {
  let client: Compte;
  let taxi: Taxi;

  const chercher = (position: Point, destination: Point, nbPlaces = 1) =>
    http().post('/recherches').set(bearer(client)).send({ position, destination, nbPlaces });

  beforeAll(async () => {
    [client] = await fx.clients(1);
    ({ taxi } = await taxiEnRoute(300));
  });

  it('destination à 400 m du tracé : candidat en trajet croisé, avec la marche', async () => {
    const depart = await pointA(1500);
    const destination = await pointDecale(5600, 400);
    const r = await chercher(depart, destination);
    expect(r.status).toBe(200);
    const ligne = r.body.lignes.find((l: { id: string }) => l.id === ligneId);
    expect(ligne).toMatchObject({ trajetCroise: true, marcheDepartM: 0 });
    expect(Math.abs(ligne.marcheArriveeM - 400)).toBeLessThanOrEqual(40);
    // La descente est sur le tracé, au droit de la destination.
    expect(Math.abs(ligne.abscisseDestinationM - (await abscisse(destination, 1500)))).toBe(0);
    const c = r.body.candidats.find((x: { serviceId: string }) => x.serviceId === taxi.serviceId);
    expect(c).toMatchObject({ trajetCroise: true, marcheArriveeM: ligne.marcheArriveeM });
    expect(c.pointDescente).toEqual(ligne.pointDescente);
    // V2 : la marche (400 m / 1,2 m/s ≈ 333 s) entre dans le coût.
    expect(Math.abs(c.detailCout.marcheS - ligne.marcheArriveeM / 1.2)).toBeLessThanOrEqual(1);
  });

  it('destination à 250 m : trajet ordinaire (dans le corridor)', async () => {
    const r = await chercher(await pointA(1500), await pointDecale(5600, 250));
    const ligne = r.body.lignes.find((l: { id: string }) => l.id === ligneId);
    expect(ligne).toMatchObject({ trajetCroise: false });
    expect(ligne.marcheArriveeM).toBeGreaterThan(200);
  });

  it('destination à 600 m : la ligne n’est pas proposée', async () => {
    const r = await chercher(await pointA(1500), await pointDecale(5600, 600));
    expect(r.status).toBe(200);
    expect(r.body.lignes.map((l: { id: string }) => l.id)).not.toContain(ligneId);
  });

  it('D4 : écarte une ligne qui ne fait rien gagner (destination à côté du client)', async () => {
    // Client sur le tracé à 3 000 m, destination à 450 m du tracé, au droit d'un point situé
    // un peu plus loin. Selon le côté, aller à pied directement est plus court ou non : on
    // prend le côté où il l'est, et on vérifie que seule la règle D4 écarte la ligne.
    const depart = await pointA(3000);
    const cotes = await pool.query<Point & { montee: number; descente: number; gain: boolean }>(
      `WITH a AS (SELECT ST_LineInterpolatePoint(trace, 3100.0 / longueur_m) AS p,
                         ST_LineInterpolatePoint(trace, 3110.0 / longueur_m) AS q
                    FROM ligne WHERE id = $1),
            c AS (SELECT ST_Project(p::geography, 450::float8, ST_Azimuth(p, q) + s * pi() / 2)
                           ::geometry AS d
                    FROM a, (VALUES (1), (-1)) v(s))
       SELECT ST_X(d) AS lon, ST_Y(d) AS lat, t.abscisse_montee_m AS montee,
              t.abscisse_descente_m AS descente,
              t.distance_directe_m > t.marche_depart_m + t.marche_arrivee_m AS gain
         FROM c, points_trajet($1, ST_SetSRID(ST_MakePoint($2, $3), 4326), c.d) t`,
      [ligneId, depart.lon, depart.lat],
    );
    const sansGain = cotes.rows.find((x) => !x.gain && x.montee < x.descente);
    const avecGain = cotes.rows.find((x) => x.gain && x.montee < x.descente);
    expect(sansGain && avecGain).toBeTruthy();
    const ids = async (d: Point) =>
      (await chercher(depart, d)).body.lignes.map((l: { id: string }) => l.id);
    expect(await ids({ lon: sansGain!.lon, lat: sansGain!.lat })).not.toContain(ligneId);
    expect(await ids({ lon: avecGain!.lon, lat: avecGain!.lat })).toContain(ligneId);
  });

  it('la réservation garde les points du tracé et les points demandés', async () => {
    const [c2] = await fx.clients(1);
    const pec = await pointDecale(1500, 150);
    const destination = await pointDecale(5600, 400);
    const r = await http().post('/reservations').set(bearer(c2)).send({
      serviceId: taxi.serviceId,
      nbPlaces: 1,
      priseEnCharge: pec,
      depose: destination,
      cleIdempotence: randomUUID(),
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ trajetCroise: true });
    expect(r.body.positionClient.lon).toBeCloseTo(pec.lon, 6);
    expect(r.body.destinationClient.lat).toBeCloseTo(destination.lat, 6);
    expect(Math.abs(r.body.marcheDepartM - 150)).toBeLessThanOrEqual(15);
    expect(Math.abs(r.body.marcheArriveeM - 400)).toBeLessThanOrEqual(40);
    const d = await pool.query<{ pec: number; dep: number }>(
      `SELECT ST_Distance(l.trace::geography, r.point_prise_en_charge::geography) AS pec,
              ST_Distance(l.trace::geography, r.point_depose::geography) AS dep
         FROM reservation r JOIN service_taxi s ON s.id = r.service_id
         JOIN ligne l ON l.id = s.ligne_id WHERE r.id = $1`,
      [r.body.id],
    );
    expect(d.rows[0].pec).toBeLessThan(1);
    expect(d.rows[0].dep).toBeLessThan(1);
    await http().post(`/reservations/${r.body.id}/annuler`).set(bearer(c2));
  });

  it('refuse une destination à plus de marche_max_m (400)', async () => {
    const [c3] = await fx.clients(1);
    const r = await http()
      .post('/reservations')
      .set(bearer(c3))
      .send({
        serviceId: taxi.serviceId,
        nbPlaces: 1,
        priseEnCharge: await pointA(1500),
        depose: await pointDecale(5600, 600),
        cleIdempotence: randomUUID(),
      });
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('Destination à plus de 500 m de la ligne du taxi');
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({ places_reservees: 0 });
  });

  it('exemple du CDC : de Souissi vers une destination à 400 m du tronçon commun aux deux lignes', async () => {
    // Dans la base de test, Agdal → Hay Riad et Bab Chellah → Hay Riad se confondent entre
    // environ 600 m et 4 700 m du premier tracé (Ibn Sina → Souissi → Hay Riad).
    const bc = await fx.ligneId('Bab Chellah → Hay Riad');
    const souissi = await pool.query<Point>(
      `SELECT ST_X(position) AS lon, ST_Y(position) AS lat FROM arret
        WHERE ligne_id = $1 AND nom = 'Rond-point Souissi'`,
      [ligneId],
    );
    const r = await chercher(souissi.rows[0], await pointDecale(3900, 400));
    const lignes = r.body.lignes as { id: string; trajetCroise: boolean }[];
    expect(lignes.find((l) => l.id === ligneId)).toMatchObject({ trajetCroise: true });
    expect(lignes.find((l) => l.id === bc)).toMatchObject({ trajetCroise: true });
  });
});

describe('RM-16 : déviation imposée', () => {
  /** Fait comme si le taxi était hors corridor depuis ageS secondes. */
  const horsTraceDepuis = (taxi: Taxi, ageS: number) =>
    redis.hset(cleTaxi(taxi.serviceId), 'hors_trace_depuis', Date.now() - ageS * 1000);

  const chercher = async (client: Compte) =>
    (
      await http()
        .post('/recherches')
        .set(bearer(client))
        .send({ position: await pointA(3000), destination: await pointA(5600), nbPlaces: 1 })
    ).body.candidats.map((c: { serviceId: string }) => c.serviceId) as string[];

  it('exclusion à 30 s, avertissements, 409, annulation non comptée, puis retour', async () => {
    const { taxi, ws } = await taxiEnRoute(1500);
    const [reste, annule, autre] = await fx.clients(3);
    const sReste = await connecter(reste);
    const ids: string[] = [];
    for (const c of [reste, annule]) {
      const id = await demander(c, taxi, await pointA(3000), await pointA(5600));
      expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
      ids.push(id);
    }
    expect(await chercher(autre)).toContain(taxi.serviceId);

    // Première position à 400 m du tracé : abscisse gelée, pas encore de déviation.
    const loin = await pointDecale(2000, 400);
    expect(await positionEn(ws, taxi, loin)).toEqual({
      ok: true,
      abscisse: 1500,
      aLaStation: false,
      horsTrace: true,
      enDeviation: false,
    });
    expect(await chercher(autre)).toContain(taxi.serviceId);

    // 30 s plus tard (simulé) : déviation, avec les avertissements.
    await horsTraceDepuis(taxi, 31);
    const auClient = attendre<{ reservationId: string }>(sReste, 'taxi:deviation');
    const auChauffeur = attendre<{ enDeviation: boolean }>(ws, 'deviation');
    expect(await positionEn(ws, taxi, await pointDecale(2100, 450))).toMatchObject({
      abscisse: 1500,
      enDeviation: true,
    });
    expect(await auClient).toEqual({ serviceId: taxi.serviceId, reservationId: ids[0] });
    expect(await auChauffeur).toEqual({ serviceId: taxi.serviceId, enDeviation: true });
    expect(
      journal.historique.some(
        (n) => n.utilisateurId === reste.id && n.titre === 'Votre taxi a quitté sa ligne',
      ),
    ).toBe(true);
    expect(await chercher(autre)).not.toContain(taxi.serviceId);
    const refus = await http()
      .post('/reservations')
      .set(bearer(autre))
      .send({
        serviceId: taxi.serviceId,
        nbPlaces: 1,
        priseEnCharge: await pointA(3000),
        depose: await pointA(5600),
        cleIdempotence: randomUUID(),
      });
    expect(refus.status).toBe(409);
    expect(refus.body.code).toBe('TAXI_EN_DEVIATION');

    // Annulation pendant la déviation : ne compte pas pour RM-08.
    expect((await action(annule, ids[1], 'annuler')).status).toBe(200);
    const pd = await pool.query<{ pendant_deviation: boolean }>(
      'SELECT pendant_deviation FROM reservation WHERE id = $1',
      [ids[1]],
    );
    expect(pd.rows[0].pendant_deviation).toBe(true);

    // Retour sur le tracé, plus loin que l'abscisse gelée.
    const retour = attendre(sReste, 'taxi:retour-ligne');
    const a = await position(ws, taxi, 2500);
    expect(a).toMatchObject({ horsTrace: false, enDeviation: false });
    expect(Math.abs(a.abscisse! - 2500)).toBeLessThanOrEqual(5);
    expect(await retour).toEqual({ serviceId: taxi.serviceId, reservationId: ids[0] });
    expect(await chercher(autre)).toContain(taxi.serviceId);
    expect(await redis.hget(cleTaxi(taxi.serviceId), 'hors_trace_depuis')).toBeNull();
  });

  it('pas de déviation à la station', async () => {
    const taxi = await fx.taxi(LIGNE, 0, 6, true);
    const ws = await connecter(taxi.chauffeur);
    await position(ws, taxi, 50);
    await horsTraceDepuis(taxi, 60);
    expect(await positionEn(ws, taxi, await pointDecale(1000, 400))).toMatchObject({
      horsTrace: false,
      enDeviation: false,
    });
  });

  it('pas de déviation après le terminus sans réservation, mais bien avec une réservation', async () => {
    const libre = await taxiEnRoute(6100);
    await horsTraceDepuis(libre.taxi, 60);
    const dehors = await pointDecale(5600, 450);
    expect(await positionEn(libre.ws, libre.taxi, dehors)).toMatchObject({
      horsTrace: false,
      enDeviation: false,
    });

    const occupe = await taxiEnRoute(5000);
    const [client] = await fx.clients(1);
    const id = await demander(client, occupe.taxi, await pointA(5200), await pointA(6250));
    expect((await action(occupe.taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await position(occupe.ws, occupe.taxi, 6100);
    await horsTraceDepuis(occupe.taxi, 60);
    expect(await positionEn(occupe.ws, occupe.taxi, dehors)).toMatchObject({
      horsTrace: true,
      enDeviation: true,
    });
  });

  it('la dépose automatique ne part pas pendant la déviation ; « Je descends ici » garde la position réelle', async () => {
    const { taxi, ws } = await taxiEnRoute(800);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi, await pointA(900), await pointA(5600));
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await position(ws, taxi, 900);
    expect((await action(taxi.chauffeur, id, 'prise-en-charge')).status).toBe(200);
    await position(ws, taxi, 2000, { vitesse: 30 });
    const dehors = await pointDecale(2200, 450);
    await positionEn(ws, taxi, dehors);
    await horsTraceDepuis(taxi, 31);
    expect(await positionEn(ws, taxi, dehors)).toMatchObject({ enDeviation: true, abscisse: 2000 });
    expect(await etat(id)).toBe('A_BORD');

    const ici = await http().patch(`/reservations/${id}/point-depose`).set(bearer(client));
    expect(ici.status).toBe(200);
    expect(ici.body.depose.lon).toBeCloseTo(dehors.lon, 6);
    expect(ici.body.abscisseDeposeM).toBe(2000);
    expect(await etat(id)).toBe('A_BORD');
    expect((await action(taxi.chauffeur, id, 'depose')).status).toBe(200);
    expect(await etat(id)).toBe('TERMINEE');
  });

  it('concurrence : réservation contre entrée en déviation, 5 fois', async () => {
    const issues: number[] = [];
    for (let essai = 0; essai < 5; essai++) {
      const { taxi, ws } = await taxiEnRoute(1500);
      const [client] = await fx.clients(1);
      const sc = await connecter(client);
      const recus: unknown[] = [];
      sc.on('taxi:deviation', (d) => recus.push(d));
      const dehors = await pointDecale(2000, 400);
      await positionEn(ws, taxi, dehors);
      await horsTraceDepuis(taxi, 31);
      const [r, a] = await Promise.all([
        http()
          .post('/reservations')
          .set(bearer(client))
          .send({
            serviceId: taxi.serviceId,
            nbPlaces: 1,
            priseEnCharge: await pointA(3000),
            depose: await pointA(5600),
            cleIdempotence: randomUUID(),
          }),
        positionEn(ws, taxi, await pointDecale(2050, 420)),
      ]);
      expect(a).toMatchObject({ enDeviation: true });
      issues.push(r.status);
      const c = await fx.compteurs(taxi.serviceId);
      if (r.status === 201) {
        // Réservation validée juste avant la déviation : le client est prévenu.
        const fin = Date.now() + 3000;
        while (recus.length === 0 && Date.now() < fin) await pause(50);
        expect(recus.length).toBeGreaterThanOrEqual(1);
        expect(c).toMatchObject({ places_reservees: 1 });
      } else {
        expect(r.status).toBe(409);
        expect(r.body.code).toBe('TAXI_EN_DEVIATION');
        expect(c).toMatchObject({ places_reservees: 0 });
      }
      sc.disconnect();
    }
    process.stdout.write(`  issues des 5 essais : ${issues.join(', ')}\n`);
  });
});
