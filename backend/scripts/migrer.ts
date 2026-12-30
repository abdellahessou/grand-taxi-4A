import path from 'node:path';
import { Client } from 'pg';
import Postgrator from 'postgrator';

/**
 * Applique les migrations SQL de backend/migrations dans l'ordre (001, 002...).
 * Postgrator note chaque version appliquée dans la table schemaversion, avec une
 * somme de contrôle : un fichier déjà appliqué puis modifié est refusé.
 * version : numéro à atteindre ; par défaut, la dernière. Un numéro plus petit que la version de
 * la base exécute les retours en arrière (fichiers NNN.undo.*.sql), du plus récent au plus ancien.
 */
export async function migrer(databaseUrl: string, version?: string): Promise<string[]> {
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
    const appliquees = await postgrator.migrate(version);
    return appliquees.map((m) => `${m.version} ${m.name}`);
  } finally {
    await client.end();
  }
}

/**
 * « npm run migrer » va à la dernière version. « npm run migrer -- --revenir 19 » revient à la
 * version 19 : seule la migration 020 a un retour en arrière. L'API doit être arrêtée et la base
 * sauvegardée avant, car les tables ajoutées depuis sont supprimées.
 */
function versionDemandee(args: string[]): string | undefined {
  if (args.length === 0) return undefined;
  if (args.length === 2 && args[0] === '--revenir' && /^\d+$/.test(args[1])) return args[1];
  throw new Error('Usage : npm run migrer [-- --revenir <version>]');
}

async function main(): Promise<void> {
  const version = versionDemandee(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL manquante (voir .env.example)');
  }
  const appliquees = await migrer(url, version);
  console.log(
    appliquees.length === 0
      ? 'Base déjà à jour.'
      : `${version === undefined ? 'Migrations appliquées' : 'Retour en arrière'} : ${appliquees.join(', ')}`,
  );
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
