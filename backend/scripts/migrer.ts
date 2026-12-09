import path from 'node:path';
import { Client } from 'pg';
import Postgrator from 'postgrator';

/**
 * Applique les migrations SQL de backend/migrations dans l'ordre (001, 002...).
 * Postgrator note chaque version appliquée dans la table schemaversion, avec une
 * somme de contrôle : un fichier déjà appliqué puis modifié est refusé.
 */
export async function migrer(databaseUrl: string): Promise<string[]> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const postgrator = new Postgrator({
      // glob (utilisé par postgrator) lit « \ » comme un caractère d'échappement : sous
      // Windows, il faut lui donner un chemin avec des « / », sinon il ne trouve aucun fichier.
      migrationPattern: path.join(__dirname, '..', 'migrations', '*.sql').split(path.sep).join('/'),
      driver: 'pg',
      database: client.database ?? '',
      schemaTable: 'schemaversion',
      // Sous Windows, Git peut convertir les fins de ligne : on calcule la somme
      // de contrôle en LF pour qu'elle soit la même sur tous les postes.
      newline: 'LF',
      execQuery: (query) => client.query(query),
    });
    const appliquees = await postgrator.migrate();
    return appliquees.map((m) => `${m.version} ${m.name}`);
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL manquante (voir .env.example)');
  }
  const appliquees = await migrer(url);
  console.log(
    appliquees.length === 0
      ? 'Base déjà à jour.'
      : `Migrations appliquées : ${appliquees.join(', ')}`,
  );
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
