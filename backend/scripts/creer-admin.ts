import { Pool } from 'pg';
import { hacherMotDePasse } from '../src/auth/mot-de-passe';
import { normaliserTelephone } from '../src/commun/telephone';

/*
 * D6a. Crée (ou met à jour) un compte du back-office :
 *   npm run creer:admin -- ADMIN
 *   npm run creer:admin -- SUPPORT 0611223344 "mot de passe"
 * Sans téléphone ni mot de passe en argument, lit ADMIN_TELEPHONE et ADMIN_MOT_DE_PASSE.
 */

const ROLES_BACKOFFICE = ['ADMIN', 'SUPPORT'] as const;
type RoleBackoffice = (typeof ROLES_BACKOFFICE)[number];

export function lireArguments(
  args: string[],
  env: NodeJS.ProcessEnv,
): { role: RoleBackoffice; telephone: string; motDePasse: string } {
  const role = (args[0] ?? '').toUpperCase();
  if (!ROLES_BACKOFFICE.includes(role as RoleBackoffice)) {
    throw new Error('Usage : npm run creer:admin -- ADMIN|SUPPORT [telephone] [mot de passe]');
  }
  const telephone = normaliserTelephone(args[1] ?? env.ADMIN_TELEPHONE ?? '');
  if (!telephone) {
    throw new Error('Téléphone absent ou invalide (argument ou ADMIN_TELEPHONE)');
  }
  const motDePasse = args[2] ?? env.ADMIN_MOT_DE_PASSE ?? '';
  if (motDePasse.length < 8) {
    throw new Error(
      'Mot de passe absent ou trop court, 8 caractères minimum (argument ou ADMIN_MOT_DE_PASSE)',
    );
  }
  return { role: role as RoleBackoffice, telephone, motDePasse };
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL manquante (voir .env.example)');
  const { role, telephone, motDePasse } = lireArguments(process.argv.slice(2), process.env);
  const hash = await hacherMotDePasse(motDePasse);
  const pool = new Pool({ connectionString: url });
  try {
    const r = await pool.query<{ cree: boolean }>(
      `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role) VALUES ($1, $2, $3)
       ON CONFLICT (telephone) DO UPDATE
         SET mot_de_passe_hash = EXCLUDED.mot_de_passe_hash, role = EXCLUDED.role, suspendu = false
       RETURNING (xmax = 0) AS cree`,
      [telephone, hash, role],
    );
    console.log(`${r.rows[0].cree ? 'Compte créé' : 'Compte mis à jour'} : ${telephone} (${role})`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
