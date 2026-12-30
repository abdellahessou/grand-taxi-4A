import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { AttenteStore, CLE_ATTENTES } from '../../src/propositions/attente.store';
import { CLE_EXPIRATIONS_PROPOSITIONS } from '../../src/propositions/cloture.service';
import { PropositionsService } from '../../src/propositions/propositions.service';
import { REDIS } from '../../src/redis/redis.module';
import { CLE_EXPIRATIONS } from '../../src/reservations/reservations.service';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';

/*
 * ENF-01 étendu aux propositions (EF-88) : sur la dernière place d'un taxi, 50 clients réservent
 * pendant que le chauffeur propose à plusieurs clients en attente. Places accordées = réservations
 * actives + proposition en attente. Attendu : une seule place accordée, 0 surréservation.
 * Second test : Oui, Non, expiration, retrait et fin de l'attente au même instant ; les places
 * sont rendues ou transmises une seule fois.
 * ENF01_ESSAIS et ENF01_CLIENTS changent les volumes (100 et 50 par défaut).
 */

const ESSAIS = Number(process.env.ENF01_ESSAIS ?? 100);
const CLIENTS = Number(process.env.ENF01_CLIENTS ?? 50);
/** Clients en attente à qui le chauffeur propose en même temps (double appui, requêtes rejouées). */
const PROPOSITIONS = 5;

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let url: string;
let attentes: AttenteStore;
let taxi: Taxi;
let points: Points;

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  attentes = app.get(AttenteStore, { strict: false });
  fx = new Fixtures(pool, app.get(JetonsService));
  taxi = await fx.taxi('Agdal → Hay Riad');
  points = await fx.points(taxi.ligneId);
});

afterAll(async () => {
  try {
    if (redis) await redis.del(CLE_ATTENTES, CLE_EXPIRATIONS_PROPOSITIONS);
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function envoyer(c: Compte, methode: string, chemin: string, corps?: unknown) {
  const r = await fetch(`${url}${chemin}`, {
    method: methode,
    headers: { Authorization: `Bearer ${c.jeton}`, 'Content-Type': 'application/json' },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  await r.arrayBuffer();
  return r.status;
}

/** Taxi vide de toute réservation, avec [libres] places, au début de la ligne. */
async function preparer(libres: number): Promise<void> {
  const r = await pool.query<{ id: string }>(
    'DELETE FROM reservation WHERE service_id = $1 RETURNING id',
    [taxi.serviceId],
  );
  if (r.rows.length > 0) await redis.zrem(CLE_EXPIRATIONS, ...r.rows.map((x) => x.id));
  await pool.query('DELETE FROM proposition WHERE service_id = $1', [taxi.serviceId]);
  await pool.query(
    'UPDATE service_taxi SET places_occupees = capacite - $2, places_reservees = 0 WHERE id = $1',
    [taxi.serviceId, libres],
  );
  await redis.hset(cleTaxi(taxi.serviceId), {
    ligne_id: taxi.ligneId,
    lat: points.pec.lat,
    lon: points.pec.lon,
    vitesse: 30,
    horodatage: Date.now(),
    last_seen: Date.now(),
    abscisse: 100,
  });
}

/** Places promises (réservations actives et propositions en attente) et compteurs du taxi. */
async function bilan() {
  const r = await pool.query<{ reservations: number; propositions: number }>(
    `SELECT (SELECT coalesce(sum(nb_places), 0)::int FROM reservation WHERE service_id = $1
              AND etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')) AS reservations,
            (SELECT coalesce(sum(nb_places), 0)::int FROM proposition WHERE service_id = $1
              AND etat = 'EN_ATTENTE') AS propositions`,
    [taxi.serviceId],
  );
  const c = await fx.compteurs(taxi.serviceId);
  const promises = r.rows[0].reservations + r.rows[0].propositions;
  return {
    ...r.rows[0],
    promises,
    coherents:
      c.places_reservees === promises && c.places_occupees + c.places_reservees <= c.capacite,
  };
}

it(`${ESSAIS} essais : ${CLIENTS} réservations et ${PROPOSITIONS} propositions sur la dernière place`, async () => {
  const clients = await fx.clients(CLIENTS);
  const enAttente = await fx.clients(PROPOSITIONS);
  let surreservations = 0;
  let gagneesParProposition = 0;
  const incorrects: unknown[] = [];
  const debut = Date.now();
  for (let i = 1; i <= ESSAIS; i++) {
    await preparer(1);
    const ids: string[] = [];
    for (const c of enAttente) {
      const a = { nbPlaces: 1, position: points.pec, destination: points.depose };
      ids.push((await attentes.poser(c.id, a, 60)).id);
    }
    const proposer = () =>
      ids.map((attenteId) => envoyer(taxi.chauffeur, 'POST', '/propositions', { attenteId }));
    // Un essai sur deux, les propositions partent en premier, avec une avance de 0 à 45 ms : elles
    // font plus de lectures avant le verrou, et sans avance les réservations gagnent toujours.
    const avant = i % 2 === 0 ? proposer() : [];
    if (i % 2 === 0) await pause((i * 5) % 50);
    const demandes = clients.map((c) =>
      envoyer(c, 'POST', '/reservations', {
        serviceId: taxi.serviceId,
        nbPlaces: 1,
        priseEnCharge: points.pec,
        depose: points.depose,
        cleIdempotence: randomUUID(),
      }),
    );
    const statuts = await Promise.all([...demandes, ...avant, ...(i % 2 === 0 ? [] : proposer())]);
    const b = await bilan();
    surreservations += Math.max(0, b.promises - 1);
    if (b.propositions === 1) gagneesParProposition++;
    const crees = statuts.filter((s) => s === 201).length;
    const refus = statuts.filter((s) => s === 409).length;
    if (crees !== 1 || crees + refus !== statuts.length || b.promises !== 1 || !b.coherents) {
      incorrects.push({ i, crees, refus, ...b });
    }
  }
  process.stdout.write(
    `\nDernière place : ${ESSAIS} essais x (${CLIENTS} réservations + ${PROPOSITIONS} propositions) ` +
      `en ${((Date.now() - debut) / 1000).toFixed(1)} s\n` +
      `  surréservations : ${surreservations} (attendu : 0)\n` +
      `  place obtenue par une proposition : ${gagneesParProposition} fois\n` +
      `  essais incorrects : ${incorrects.length} (attendu : 0)\n\n`,
  );
  expect(surreservations).toBe(0);
  expect(incorrects).toEqual([]);
  // Les deux chemins doivent avoir été éprouvés, sinon le test ne prouve rien.
  expect(gagneesParProposition).toBeGreaterThan(0);
  expect(gagneesParProposition).toBeLessThan(ESSAIS);
});

it(`${ESSAIS} essais : réponses, expiration et annulations simultanées`, async () => {
  const [client] = await fx.clients(1);
  const propositions = app.get(PropositionsService);
  const issues: Record<string, number> = {};
  const incorrects: unknown[] = [];
  for (let i = 1; i <= ESSAIS; i++) {
    await preparer(2);
    const a = { nbPlaces: 2, position: points.pec, destination: points.depose };
    const { id: attenteId } = await attentes.poser(client.id, a, 60);
    const { proposition } = await propositions.proposer(taxi.chauffeur.id, attenteId);
    const repondre = (r: string) => envoyer(client, 'POST', `/propositions/${proposition.id}/${r}`);
    // Un essai sur trois, l'échéance tombe pendant les réponses.
    const echeance = async () => {
      if (i % 3 !== 0) return 0;
      await pool.query('UPDATE proposition SET expire_le = now() WHERE id = $1', [proposition.id]);
      await propositions.expirer(proposition.id);
      return 0;
    };
    const actions = [
      () => repondre('accepter'),
      () => repondre('accepter'),
      () => repondre('refuser'),
      () => envoyer(taxi.chauffeur, 'POST', `/propositions/${proposition.id}/annuler`),
      () => envoyer(client, 'DELETE', '/attente'),
      echeance,
    ];
    // Ordre différent à chaque essai : chaque action part tantôt la première, tantôt la dernière.
    // La première a une avance de 0 à 24 ms, pour que chaque issue se produise vraiment.
    const [premiere, ...autres] = actions.map((_, k) => actions[(k + i) % actions.length]);
    const enCours = premiere();
    await pause((i * 7) % 25);
    const statuts = await Promise.all([enCours, ...autres.map((f) => f())]);
    const etat = (
      await pool.query<{ etat: string }>('SELECT etat FROM proposition WHERE id = $1', [
        proposition.id,
      ])
    ).rows[0].etat;
    issues[etat] = (issues[etat] ?? 0) + 1;
    const b = await bilan();
    const attendu = etat === 'ACCEPTEE' ? 2 : 0;
    if (
      etat === 'EN_ATTENTE' ||
      b.reservations !== attendu ||
      b.propositions !== 0 ||
      !b.coherents ||
      statuts.some((s) => s >= 500)
    ) {
      incorrects.push({ i, etat, statuts, ...b });
    }
  }
  process.stdout.write(
    `\nRéponses simultanées : ${ESSAIS} essais, issues ${JSON.stringify(issues)}, ` +
      `essais incorrects : ${incorrects.length} (attendu : 0)\n\n`,
  );
  expect(incorrects).toEqual([]);
  expect(Object.keys(issues).length).toBeGreaterThan(1);
});
