import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { importerDossier, lireBbox } from '../../scripts/importer-geojson';
import { AGREMENT_DEMO, IMMATRICULATION_DEMO } from '../../scripts/creer-comptes-demo';

/*
 * 5A : npm run creer:comptes-demo, lancé comme en vrai (tsx, variables d'environnement),
 * deux fois de suite, puis connexion par l'API avec les mots de passe donnés.
 */

const RACINE = path.join(__dirname, '..', '..');
const TSX = path.join(RACINE, 'node_modules', 'tsx', 'dist', 'cli.mjs');

const tel = () => `06${String(randomInt(0, 1e8)).padStart(8, '0')}`;
const international = (t: string) => `+212${t.slice(1)}`;
const CLIENT = tel();
const CHAUFFEUR = tel();
const CLIENT2 = tel();
const ADMIN = tel();

let pool: Pool;
let app: INestApplication;

function lancer(env: Record<string, string>): string {
  return execFileSync(process.execPath, [TSX, 'scripts/creer-comptes-demo.ts'], {
    cwd: RACINE,
    env: { ...process.env, ...env },
    stdio: 'pipe',
    encoding: 'utf8',
  });
}

const envDemo = (mdpClient: string, mdpChauffeur: string) => ({
  DEMO_CLIENT_TELEPHONE: CLIENT,
  DEMO_CLIENT_MOT_DE_PASSE: mdpClient,
  DEMO_CLIENT2_TELEPHONE: CLIENT2,
  DEMO_CLIENT2_MOT_DE_PASSE: `${mdpClient}-bis`,
  DEMO_CHAUFFEUR_TELEPHONE: CHAUFFEUR,
  DEMO_CHAUFFEUR_MOT_DE_PASSE: mdpChauffeur,
});

const connexion = (telephone: string, motDePasse: string) =>
  request(app.getHttpServer()).post('/auth/connexion').send({ telephone, motDePasse });

async function compter(sql: string, params: unknown[]): Promise<number> {
  const r = await pool.query<{ n: string }>(sql, params);
  return Number(r.rows[0].n);
}

beforeAll(async () => {
  execFileSync(process.execPath, [TSX, 'scripts/migrer.ts'], {
    cwd: RACINE,
    env: process.env,
    stdio: 'pipe',
  });
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await importerDossier(
    pool,
    path.join(RACINE, 'data', 'geojson'),
    lireBbox(process.env.RABAT_BBOX),
  );
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideGuard(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.init();
});

afterAll(async () => {
  const tels = [CLIENT, CLIENT2, CHAUFFEUR, ADMIN].map(international);
  const u = await pool.query<{ id: string }>(
    'SELECT id FROM utilisateur WHERE telephone = ANY($1)',
    [tels],
  );
  const ids = u.rows.map((r) => r.id);
  const jetons = app.get(JetonsService);
  for (const id of ids) await jetons.revoquerTout(id);
  await app.close();
  const ch = await pool.query<{ id: string }>(
    'SELECT id FROM chauffeur WHERE utilisateur_id = ANY($1)',
    [ids],
  );
  const chIds = ch.rows.map((r) => r.id);
  await pool.query('DELETE FROM chauffeur_vehicule WHERE chauffeur_id = ANY($1)', [chIds]);
  await pool.query('DELETE FROM chauffeur WHERE id = ANY($1)', [chIds]);
  await pool.query('DELETE FROM vehicule WHERE immatriculation = $1', [IMMATRICULATION_DEMO]);
  const ag = await pool.query<{ titulaire_id: string }>(
    'DELETE FROM agrement WHERE numero = $1 RETURNING titulaire_id',
    [AGREMENT_DEMO],
  );
  await pool.query('DELETE FROM titulaire_agrement WHERE id = ANY($1)', [
    ag.rows.map((r) => r.titulaire_id),
  ]);
  await pool.query('DELETE FROM utilisateur WHERE id = ANY($1)', [ids]);
  await pool.end();
});

describe('npm run creer:comptes-demo (5A)', () => {
  it('crée deux CLIENT et un CHAUFFEUR validé, avec véhicule et agrément validés', async () => {
    const sortie = lancer(envDemo('client-demo-1', 'chauffeur-demo-1'));
    expect(sortie).toMatch(/CLIENT .* créé/);
    expect(sortie).toMatch(/CLIENT 2 .* créé/);
    expect(sortie).toMatch(/CHAUFFEUR .* créé, VALIDE/);
    expect(sortie).not.toMatch(/client-demo-1|chauffeur-demo-1/);

    const r = await pool.query<{ chauffeur: string; vehicule: string; agrement: string }>(
      `SELECT c.statut AS chauffeur, v.statut AS vehicule, a.statut AS agrement
         FROM utilisateur u JOIN chauffeur c ON c.utilisateur_id = u.id
         JOIN chauffeur_vehicule cv ON cv.chauffeur_id = c.id
         JOIN vehicule v ON v.id = cv.vehicule_id JOIN agrement a ON a.id = v.agrement_id
        WHERE u.telephone = $1`,
      [international(CHAUFFEUR)],
    );
    expect(r.rows).toEqual([{ chauffeur: 'VALIDE', vehicule: 'VALIDE', agrement: 'VALIDE' }]);

    const c = await connexion(CLIENT, 'client-demo-1');
    expect(c.status).toBe(200);
    expect(c.body.utilisateur.role).toBe('CLIENT');
    const c2 = await connexion(CLIENT2, 'client-demo-1-bis');
    expect(c2.status).toBe(200);
    expect(c2.body.utilisateur.role).toBe('CLIENT');
    const ch = await connexion(CHAUFFEUR, 'chauffeur-demo-1');
    expect(ch.status).toBe(200);
    expect(ch.body.utilisateur.role).toBe('CHAUFFEUR');
  });

  it('relancé, ne crée aucun doublon et applique le nouveau mot de passe du .env', async () => {
    lancer(envDemo('client-demo-1', 'chauffeur-demo-1'));
    const sortie = lancer(envDemo('client-demo-2', 'chauffeur-demo-2'));
    expect(sortie).toMatch(/CLIENT .* mis à jour/);

    expect(sortie).toMatch(/CLIENT 2 .* mis à jour/);
    const tels = [CLIENT, CLIENT2, CHAUFFEUR].map(international);
    expect(
      await compter('SELECT count(*) AS n FROM utilisateur WHERE telephone = ANY($1)', [tels]),
    ).toBe(3);
    expect(
      await compter(
        'SELECT count(*) AS n FROM chauffeur c JOIN utilisateur u ON u.id = c.utilisateur_id WHERE u.telephone = $1',
        [international(CHAUFFEUR)],
      ),
    ).toBe(1);
    expect(
      await compter('SELECT count(*) AS n FROM agrement WHERE numero = $1', [AGREMENT_DEMO]),
    ).toBe(1);
    expect(
      await compter('SELECT count(*) AS n FROM vehicule WHERE immatriculation = $1', [
        IMMATRICULATION_DEMO,
      ]),
    ).toBe(1);
    expect(
      await compter(
        `SELECT count(*) AS n FROM titulaire_agrement t JOIN agrement a ON a.titulaire_id = t.id
          WHERE a.numero = $1`,
        [AGREMENT_DEMO],
      ),
    ).toBe(1);
    expect(
      await compter(
        `SELECT count(*) AS n FROM chauffeur_vehicule cv JOIN vehicule v ON v.id = cv.vehicule_id
          WHERE v.immatriculation = $1`,
        [IMMATRICULATION_DEMO],
      ),
    ).toBe(1);

    expect((await connexion(CLIENT, 'client-demo-1')).status).toBe(401);
    expect((await connexion(CLIENT, 'client-demo-2')).status).toBe(200);
  });

  it("refuse un téléphone qui appartient à un compte d'un autre rôle, sans rien modifier", async () => {
    execFileSync(
      process.execPath,
      [TSX, 'scripts/creer-admin.ts', 'ADMIN', ADMIN, 'admin-demo-mdp'],
      {
        cwd: RACINE,
        env: process.env,
        stdio: 'pipe',
      },
    );
    expect(() =>
      lancer({ ...envDemo('client-demo-3', 'chauffeur-demo-3'), DEMO_CLIENT_TELEPHONE: ADMIN }),
    ).toThrow();
    const r = await pool.query<{ role: string }>(
      'SELECT role FROM utilisateur WHERE telephone = $1',
      [international(ADMIN)],
    );
    expect(r.rows[0].role).toBe('ADMIN');
    // Transaction annulée : le chauffeur garde le mot de passe du lancement précédent.
    expect((await connexion(CHAUFFEUR, 'chauffeur-demo-2')).status).toBe(200);
  });
});
