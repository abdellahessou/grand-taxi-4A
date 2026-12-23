import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { REDIS } from '../../src/redis/redis.module';
import { Bilan, prevoirDemande } from '../../scripts/prevoir-demande';
import { nettoyer, PREFIXE_HISTORIQUE } from '../../simulateur/comptes';
import { genererHistorique } from '../../simulateur/historique';
import { DEFAUTS } from '../../simulateur/options';
import { Compte, Fixtures } from '../support/fixtures';

/* EF-45 (6-E) : GET /admin/previsions, prévision comparée à la demande de l'historique simulé. */

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let admin: Compte;
let bilan: Bilan;

const lire = (c: Compte) =>
  request(app.getHttpServer())
    .get('/admin/previsions')
    .set({ Authorization: `Bearer ${c.jeton}` });

const generer = (jours: number) =>
  genererHistorique(pool, { ...DEFAUTS, mode: 'historique', debut: '2026-09-21', jours });

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.init();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  admin = await fx.compte('ADMIN');
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  await nettoyer(pool, PREFIXE_HISTORIQUE);
  await pool.query('DELETE FROM prevision_demande');
});

afterAll(async () => {
  try {
    await nettoyer(pool, PREFIXE_HISTORIQUE);
    await pool.query('DELETE FROM prevision_demande');
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

it('mêmes droits que les statistiques : ADMIN seulement', async () => {
  const taxi = await fx.taxi('Agdal → Hay Riad');
  const [client] = await fx.clients(1);
  expect((await lire(await fx.compte('SUPPORT'))).status).toBe(403);
  expect((await lire(client)).status).toBe(403);
  expect((await lire(taxi.chauffeur)).status).toBe(403);
  expect((await request(app.getHttpServer()).get('/admin/previsions')).status).toBe(401);
});

it('base sans prévision, avec ou sans historique : AUCUNE', async () => {
  expect((await lire(admin)).body).toEqual({ etat: 'AUCUNE' });
  await generer(21);
  expect((await lire(admin)).body).toEqual({ etat: 'AUCUNE' });
});

describe('après npm run prevision', () => {
  beforeAll(async () => {
    bilan = await prevoirDemande(pool);
  });

  it('MAE calculées depuis la base : celles du script, globale et par ligne', async () => {
    const r = await lire(admin);
    expect(r.status).toBe(200);
    expect(r.body.etat).toBe('PRETE');
    // La base garde 4 décimales par prévision : l'écart ne dépasse pas l'arrondi.
    for (const k of ['modele', 'referenceJour', 'referenceType'] as const) {
      expect(Math.abs(r.body.mae.global[k] - bilan.global[k])).toBeLessThan(0.0001);
    }
    expect(r.body.mae.parLigne).toHaveLength(4);
    const nom = new Map(r.body.lignes.map((l: { id: string; nom: string }) => [l.id, l.nom]));
    for (const l of r.body.mae.parLigne) {
      const attendu = bilan.parLigne.find((x) => x.nom === nom.get(l.ligneId))!.erreurs;
      expect(Math.abs(l.modele - attendu.modele)).toBeLessThan(0.0001);
      expect(Math.abs(l.referenceType - attendu.referenceType)).toBeLessThan(0.0001);
    }
  });

  it('semaine de test avec le réel, zéros compris ; 7 jours suivants sans champ « reelles »', async () => {
    const { test, suivante } = (await lire(admin)).body;
    expect([test.du, test.au]).toEqual(['2026-10-05', '2026-10-11']);
    expect([suivante.du, suivante.au]).toEqual(['2026-10-12', '2026-10-18']);
    expect(test.creneaux).toHaveLength(4 * 20 * 7);
    expect(suivante.creneaux).toHaveLength(4 * 20 * 7);
    expect(test.creneaux.some((c: { reelles: number }) => c.reelles === 0)).toBe(true);
    expect(suivante.creneaux.every((c: object) => !('reelles' in c))).toBe(true);
  });

  it('une réservation d’un autre compte ne change rien', async () => {
    const avant = (await lire(admin)).body;
    const taxi = await fx.taxi('Agdal → Hay Riad');
    const [client] = await fx.clients(1);
    await pool.query(
      `INSERT INTO reservation (client_id, service_id, nb_places, etat, point_prise_en_charge,
                                point_depose, abscisse_pec_m, abscisse_depose_m, cle_idempotence,
                                demandee_le, expire_le, terminee_le)
       SELECT $1, s.id, 1, 'TERMINEE', ST_StartPoint(l.trace), ST_EndPoint(l.trace), 0,
              l.longueur_m::int, gen_random_uuid(), '2026-10-07T10:10:00Z',
              '2026-10-07T10:10:30Z', '2026-10-07T10:40:00Z'
         FROM service_taxi s JOIN ligne l ON l.id = s.ligne_id WHERE s.id = $2`,
      [client.id, taxi.serviceId],
    );
    expect((await lire(admin)).body).toEqual(avant);
  });

  it('historique régénéré sans relancer la prévision : PERIMEE, aucune MAE fausse', async () => {
    await generer(22);
    expect((await lire(admin)).body).toEqual({ etat: 'PERIMEE' });
    await nettoyer(pool, PREFIXE_HISTORIQUE);
    expect((await lire(admin)).body).toEqual({ etat: 'PERIMEE' });
  });
});
