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
import { JournalNotificateur, Notificateur } from '../../src/notifications/notificateur';
import { REDIS } from '../../src/redis/redis.module';
import { ReservationsService } from '../../src/reservations/reservations.service';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';
import { connecte, envoyerPosition, ouvrir, pause, toutNoter } from '../support/socket-test';

/*
 * Partie 6-E, minimisation (loi 09-08) : le chauffeur, l'ADMIN et le SUPPORT reçoivent les points
 * de montée et de descente sur le tracé, jamais la position ni la destination exactes du client.
 * Chaque canal est vérifié par une liste blanche : un champ ajouté plus tard à Reservation ne leur
 * est pas envoyé sans que ce test échoue.
 */

const LIGNE = 'Agdal → Hay Riad';

/** Ce que lit l'app chauffeur (Reservation.fromJson et ses écrans). */
const CHAMPS_CHAUFFEUR = [
  'abscisseDeposeM',
  'abscissePecM',
  'demandeeLe',
  'depose',
  'etat',
  'expireLe',
  'id',
  'ligneNom',
  'motifAnnulation',
  'nbPlaces',
  'numeroTaxi',
  'prenomClient',
  'priseEnCharge',
  'serviceId',
  'termineeLe',
  'trajetCroise',
];

/** Ce que l'ADMIN et le SUPPORT ont en plus du chauffeur. */
const CHAMPS_ADMINISTRATION_EN_PLUS = [
  'clientId',
  'montantDh',
  'montantDuDh',
  'noteChauffeur',
  'noteDonnee',
  'tarifNuit',
  'tarifPlaceDh',
];

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let url: string;
let points: Points;
/** Position et destination du client, à l'écart du tracé. */
let position: { lon: number; lat: number };
let destination: { lon: number; lat: number };
const sockets: Socket[] = [];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

const action = (c: Compte, id: string, nom: string) =>
  http().post(`/reservations/${id}/${nom}`).set(bearer(c));

async function demander(client: Compte, taxi: Taxi): Promise<string> {
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces: 1,
    priseEnCharge: position,
    depose: destination,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

/** Aucune trace des points exacts, sous quelque nom que ce soit, et seulement les champs prévus. */
function verifierVueChauffeur(recu: object, champsEnPlus: string[] = []) {
  expect(Object.keys(recu).sort()).toEqual([...CHAMPS_CHAUFFEUR, ...champsEnPlus].sort());
  verifierSansPoint(recu);
}

function verifierSansPoint(recu: unknown) {
  const texte = JSON.stringify(recu);
  for (const p of [position, destination]) {
    expect(texte).not.toContain(p.lon.toFixed(6));
    expect(texte).not.toContain(p.lat.toFixed(6));
  }
  expect(texte).not.toMatch(/positionClient|destinationClient|marcheDepartM|marcheArriveeM/);
}

/** Avant 6-C, le point envoyé par le client était enregistré tel quel. */
const commeAvant6C = (id: string) =>
  pool.query(
    `UPDATE reservation SET point_prise_en_charge = position_client,
            point_depose = destination_client, position_client = NULL, destination_client = NULL,
            marche_depart_m = NULL, marche_arrivee_m = NULL WHERE id = $1`,
    [id],
  );

/** Distance d'un point au tracé de la ligne, en mètres. */
async function ecartAuTrace(p: { lon: number; lat: number }): Promise<number> {
  const d = await pool.query<{ m: number }>(
    `SELECT ST_Distance(trace::geography, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography) AS m
       FROM ligne WHERE nom = $1`,
    [LIGNE, p.lon, p.lat],
  );
  return d.rows[0].m;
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
  // Environ 100 m au nord des arrêts : dans le corridor, hors du tracé.
  const ecarter = (p: { lon: number; lat: number }) => ({
    lon: Number(p.lon.toFixed(6)),
    lat: Number((p.lat + 0.0009).toFixed(6)),
  });
  position = ecarter(points.pec);
  destination = ecarter(points.depose);
  expect(await ecartAuTrace(position)).toBeGreaterThan(30);
  expect(await ecartAuTrace(destination)).toBeGreaterThan(30);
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

describe('points exacts du client (6-E)', () => {
  it('REST : liste, détail et réponses aux actions du chauffeur', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [a, b, d] = await fx.clients(3);
    const id = await demander(a, taxi);
    const refusee = await demander(b, taxi);

    const liste = await http().get('/services/courant/reservations').set(bearer(taxi.chauffeur));
    expect(liste.body).toHaveLength(2);
    liste.body.forEach((r: object) => verifierVueChauffeur(r));

    verifierVueChauffeur((await action(taxi.chauffeur, refusee, 'refuser').expect(200)).body);
    verifierVueChauffeur((await action(taxi.chauffeur, id, 'accepter').expect(200)).body);
    // Double appui : la réponse rejouée suit la même règle.
    verifierVueChauffeur((await action(taxi.chauffeur, id, 'accepter').expect(200)).body);
    // Le taxi arrive au point (transition du système, déclenchée d'habitude par la position).
    await app.get(ReservationsService).passerEnApproche(id);
    verifierVueChauffeur((await action(taxi.chauffeur, id, 'prise-en-charge').expect(200)).body);
    const detail = await http().get(`/reservations/${id}`).set(bearer(taxi.chauffeur));
    expect(detail.status).toBe(200);
    verifierVueChauffeur(detail.body, ['transitions']);
    verifierVueChauffeur((await action(taxi.chauffeur, id, 'depose').expect(200)).body);

    const abandonnee = await demander(d, taxi);
    await action(taxi.chauffeur, abandonnee, 'accepter').expect(200);
    verifierVueChauffeur((await action(taxi.chauffeur, abandonnee, 'abandonner').expect(200)).body);
  });

  it('REST : client absent, puis historique du service', async () => {
    const taxi = await fx.taxi(LIGNE);
    const ws = ouvrir(url, taxi.chauffeur);
    sockets.push(ws);
    await connecte(ws);
    await envoyerPosition(ws, pool, redis, taxi, 300);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);
    await action(taxi.chauffeur, id, 'accepter').expect(200);
    await envoyerPosition(ws, pool, redis, taxi, 900);
    await redis.hset(cleResa(id), 'attente_debut', Date.now() - 121_000);
    verifierVueChauffeur((await action(taxi.chauffeur, id, 'absent').expect(200)).body);

    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [taxi.serviceId]);
    const passe = await http().get(`/services/${taxi.serviceId}`).set(bearer(taxi.chauffeur));
    expect(passe.status).toBe(200);
    expect(passe.body.reservations).toHaveLength(1);
    verifierSansPoint(passe.body);
  });

  it('WebSocket et notifications', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const ws = ouvrir(url, taxi.chauffeur);
    sockets.push(ws);
    const recus = toutNoter(ws);
    await connecte(ws);
    const id = await demander(client, taxi);
    await action(taxi.chauffeur, id, 'accepter').expect(200);
    await http().post(`/reservations/${id}/annuler`).set(bearer(client)).expect(200);
    await pause(500);

    const vues = recus.filter(([nom]) => ['demande', 'reservation'].includes(nom));
    expect(vues.map(([nom]) => nom)).toEqual(['demande', 'reservation', 'reservation']);
    vues.forEach(([, r]) => verifierVueChauffeur(r as object));
    verifierSansPoint(recus);

    const push = app
      .get<JournalNotificateur>(Notificateur)
      .historique.filter((n) => n.utilisateurId === taxi.chauffeur.id);
    expect(push.length).toBeGreaterThan(0);
    verifierSansPoint(push);
  });

  it('les points du tracé restent : le chauffeur sait où prendre et déposer le client', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    await demander(client, taxi);
    const [r] = (await http().get('/services/courant/reservations').set(bearer(taxi.chauffeur)))
      .body as { priseEnCharge: { lon: number; lat: number }; abscissePecM: number }[];
    expect(await ecartAuTrace(r.priseEnCharge)).toBeLessThan(1);
    expect(r.abscissePecM).toBeGreaterThan(0);
  });

  it.each(['ADMIN', 'SUPPORT'] as const)(
    '%s : détail d’une réservation sans les points exacts, avant et après 6-C',
    async (role) => {
      const taxi = await fx.taxi(LIGNE);
      const [client] = await fx.clients(1);
      const compte = await fx.compte(role);
      const id = await demander(client, taxi);
      const lire = async () => {
        const r = await http().get(`/reservations/${id}`).set(bearer(compte));
        expect(r.status).toBe(200);
        return r.body;
      };

      const recente = await lire();
      verifierSansPoint(recente);
      // Le reste du détail sert au traitement d'un signalement (EF-31).
      expect(Object.keys(recente).sort()).toEqual(
        [...CHAMPS_CHAUFFEUR, ...CHAMPS_ADMINISTRATION_EN_PLUS, 'transitions'].sort(),
      );
      expect(recente).toMatchObject({ id, clientId: client.id, etat: 'DEMANDEE', nbPlaces: 1 });
      expect(recente.transitions).toHaveLength(1);

      await commeAvant6C(id);
      const ancienne = await lire();
      verifierSansPoint(ancienne);
      expect(await ecartAuTrace(ancienne.priseEnCharge)).toBeLessThan(1);
      expect(await ecartAuTrace(ancienne.depose)).toBeLessThan(1);
    },
  );

  it('réservation d’avant 6-C (point du client enregistré tel quel) : point du tracé envoyé', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const id = await demander(client, taxi);
    await commeAvant6C(id);
    const r = await http().get(`/reservations/${id}`).set(bearer(taxi.chauffeur));
    expect(r.status).toBe(200);
    verifierVueChauffeur(r.body, ['transitions']);
    expect(await ecartAuTrace(r.body.priseEnCharge)).toBeLessThan(1);
    expect(await ecartAuTrace(r.body.depose)).toBeLessThan(1);
  });

  it('le client, lui, garde ses points et ses distances de marche ; un autre client a 404', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client, autre] = await fx.clients(2);
    const id = await demander(client, taxi);
    const r = await http().get(`/reservations/${id}`).set(bearer(client));
    expect(r.body.destinationClient.lat).toBeCloseTo(destination.lat, 6);
    expect(r.body.positionClient.lat).toBeCloseTo(position.lat, 6);
    expect(r.body.marcheArriveeM).toBeGreaterThan(30);
    expect(r.body.marcheDepartM).toBeGreaterThan(30);
    expect((await http().get(`/reservations/${id}`).set(bearer(autre))).status).toBe(404);
  });
});
