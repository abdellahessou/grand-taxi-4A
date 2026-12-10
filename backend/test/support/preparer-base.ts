import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { Client, Pool } from 'pg';
import { importerDossier, lireBbox } from '../../scripts/importer-geojson';
import { nomBase, verifierUrlBaseTest, verifierUrlRedisTest } from './base-test';

const RACINE = path.join(__dirname, '..', '..');

/**
 * globalSetup de Jest (D8c), exécuté une fois avant tous les tests :
 * 1. refuse une base dont le nom ne finit pas par _test ;
 * 2. crée la base si elle n'existe pas (même serveur, connexion à la base postgres) ;
 * 3. applique les migrations avec le vrai script, puis importe les 4 lignes.
 */
export default async function preparerBase(): Promise<void> {
  const url = verifierUrlBaseTest(process.env.TEST_DATABASE_URL);
  verifierUrlRedisTest(process.env.TEST_REDIS_URL);
  const nom = nomBase(url);

  const admin = new URL(url.toString());
  admin.pathname = '/postgres';
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const existe = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [nom]);
    if (existe.rowCount === 0) {
      // Le nom est validé par verifierUrlBaseTest ([a-z0-9_]+_test) : pas d'injection possible.
      await client.query(`CREATE DATABASE ${nom}`);
      console.log(`\nBase de test ${nom} créée.`);
    }
  } finally {
    await client.end();
  }

  const env = { ...process.env, DATABASE_URL: url.toString() };
  execFileSync(
    process.execPath,
    [path.join(RACINE, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/migrer.ts'],
    { cwd: RACINE, env, stdio: 'inherit' },
  );
  const pool = new Pool({ connectionString: url.toString() });
  try {
    await importerDossier(
      pool,
      path.join(RACINE, 'data', 'geojson'),
      lireBbox(process.env.RABAT_BBOX),
    );
  } finally {
    await pool.end();
  }
}
