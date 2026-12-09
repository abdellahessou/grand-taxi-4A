import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import {
  analyserGeojson,
  Bbox,
  enregistrerLigne,
  lireBbox,
  obtenirVille,
} from '../src/lignes/geojson';

export { analyserGeojson, lireBbox };
export type { Bbox, LigneImport } from '../src/lignes/geojson';

/** Importe tous les .geojson d'un dossier dans une seule transaction. Rejouable sans doublon. */
export async function importerDossier(
  pool: Pool,
  dossier: string,
  bbox: Bbox,
): Promise<{ lignes: number; arrets: number }> {
  const fichiers = fs
    .readdirSync(dossier)
    .filter((f) => f.endsWith('.geojson'))
    .sort();
  if (fichiers.length === 0) {
    throw new Error(`Aucun fichier .geojson dans ${dossier}`);
  }
  const lignes = fichiers.map((f) =>
    analyserGeojson(JSON.parse(fs.readFileSync(path.join(dossier, f), 'utf8')), f),
  );

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const villes = new Map<string, string>();
    for (const l of lignes) {
      if (!villes.has(l.ville)) {
        villes.set(l.ville, await obtenirVille(client, l.ville, bbox));
      }
      await enregistrerLigne(client, villes.get(l.ville) as string, l);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return { lignes: lignes.length, arrets: lignes.reduce((n, l) => n + l.arrets.length, 0) };
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL manquante (voir .env.example)');
  }
  const bbox = lireBbox(process.env.RABAT_BBOX);
  const dossier = process.argv[2] ?? path.join(__dirname, '..', 'data', 'geojson');
  const pool = new Pool({ connectionString: url });
  try {
    const r = await importerDossier(pool, dossier, bbox);
    console.log(`Import terminé : ${r.lignes} lignes, ${r.arrets} arrêts.`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
