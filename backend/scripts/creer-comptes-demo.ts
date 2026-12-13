import { Pool, PoolClient } from 'pg';
import { hacherMotDePasse } from '../src/auth/mot-de-passe';
import { normaliserTelephone } from '../src/commun/telephone';

/*
 * 5A. Comptes de démonstration pour les apps Flutter :
 *   npm run creer:comptes-demo
 * - deux CLIENT (le second sert au test de la dernière place disputée, 5B) ;
 * - un CHAUFFEUR déjà VALIDE, relié à un véhicule VALIDE dont l'agrément est VALIDE (Rabat).
 * Téléphones et mots de passe lus dans le .env (DEMO_CLIENT_*, DEMO_CLIENT2_*, DEMO_CHAUFFEUR_*).
 * Relançable : chaque ligne est retrouvée par sa clé unique (téléphone, utilisateur, numéro
 * d'agrément, immatriculation) puis mise à jour, jamais dupliquée. Un nouveau mot de passe
 * dans le .env remplace l'ancien. Le script ne touche à aucun compte ADMIN ou SUPPORT.
 */

/** Clés fixes du taxi de démonstration (uniques en base, d'où l'absence de doublon). */
export const AGREMENT_DEMO = 'AG-DEMO-0001';
export const IMMATRICULATION_DEMO = 'DEMO-0001-A';
const TITULAIRE_DEMO = 'Titulaire démo';
const PERMIS_DEMO = 'DEMO-PERMIS-0001';
const NUMERO_TAXI_DEMO = '901';
const VILLE = 'Rabat';

/** Préfixe des comptes du simulateur (simulateur/comptes.ts), supprimés par --nettoyer. */
const PREFIXE_SIMULATEUR = '+21269991';

export interface CompteDemo {
  telephone: string;
  motDePasse: string;
}

/** Préfixe des variables du .env : DEMO_CLIENT_*, DEMO_CLIENT2_*, DEMO_CHAUFFEUR_*. */
type CleDemo = 'CLIENT' | 'CLIENT2' | 'CHAUFFEUR';

function lireCompte(env: NodeJS.ProcessEnv, role: CleDemo, defaut: string): CompteDemo {
  const brut = env[`DEMO_${role}_TELEPHONE`] ?? defaut;
  const telephone = normaliserTelephone(brut);
  if (!telephone) throw new Error(`DEMO_${role}_TELEPHONE invalide : ${brut}`);
  if (telephone.startsWith(PREFIXE_SIMULATEUR)) {
    throw new Error(
      `DEMO_${role}_TELEPHONE utilise le préfixe du simulateur (${PREFIXE_SIMULATEUR}) : ` +
        'le compte serait supprimé par npm run simulateur -- --nettoyer',
    );
  }
  const motDePasse = env[`DEMO_${role}_MOT_DE_PASSE`] ?? '';
  if (motDePasse.length < 8) {
    throw new Error(`DEMO_${role}_MOT_DE_PASSE absent ou trop court (8 caractères minimum)`);
  }
  return { telephone, motDePasse };
}

export interface ComptesDemo {
  client: CompteDemo;
  client2: CompteDemo;
  chauffeur: CompteDemo;
}

/** Lit et contrôle les trois comptes ; erreur explicite plutôt qu'un compte à moitié créé. */
export function lireComptesDemo(env: NodeJS.ProcessEnv): ComptesDemo {
  const client = lireCompte(env, 'CLIENT', '0610000001');
  const client2 = lireCompte(env, 'CLIENT2', '0610000003');
  const chauffeur = lireCompte(env, 'CHAUFFEUR', '0610000002');
  const telephones = new Set([client.telephone, client2.telephone, chauffeur.telephone]);
  if (telephones.size !== 3) {
    throw new Error(
      'DEMO_CLIENT_TELEPHONE, DEMO_CLIENT2_TELEPHONE et DEMO_CHAUFFEUR_TELEPHONE doivent être différents',
    );
  }
  return { client, client2, chauffeur };
}

/**
 * Crée ou met à jour l'utilisateur. Refuse un téléphone déjà pris par un autre rôle : sans
 * ce contrôle, le script pourrait transformer un compte ADMIN en CLIENT.
 */
async function utilisateur(
  c: PoolClient,
  compte: CompteDemo,
  role: 'CLIENT' | 'CHAUFFEUR',
  cle: CleDemo = role,
): Promise<{ id: string; cree: boolean }> {
  const existant = await c.query<{ role: string }>(
    'SELECT role FROM utilisateur WHERE telephone = $1',
    [compte.telephone],
  );
  if (existant.rows.length > 0 && existant.rows[0].role !== role) {
    throw new Error(
      `Le téléphone ${compte.telephone} appartient déjà à un compte ${existant.rows[0].role} : ` +
        `choisir un autre DEMO_${cle}_TELEPHONE`,
    );
  }
  const hash = await hacherMotDePasse(compte.motDePasse);
  const r = await c.query<{ id: string; cree: boolean }>(
    `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role) VALUES ($1, $2, $3)
     ON CONFLICT (telephone) DO UPDATE
       SET mot_de_passe_hash = EXCLUDED.mot_de_passe_hash, suspendu = false
     RETURNING id, (xmax = 0) AS cree`,
    [compte.telephone, hash, role],
  );
  return r.rows[0];
}

export interface ResultatDemo {
  client: { telephone: string; cree: boolean };
  client2: { telephone: string; cree: boolean };
  chauffeur: { telephone: string; cree: boolean };
}

/** Tout dans une transaction : en cas d'erreur, la base reste comme avant. */
export async function creerComptesDemo(pool: Pool, comptes: ComptesDemo): Promise<ResultatDemo> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    // Deux lancements simultanés passent l'un après l'autre (titulaire sans clé unique).
    await c.query("SELECT pg_advisory_xact_lock(hashtext('creer-comptes-demo'))");

    const ville = await c.query<{ id: string }>('SELECT id FROM ville WHERE nom = $1', [VILLE]);
    if (ville.rows.length === 0) {
      throw new Error(`Ville ${VILLE} absente : lancer d'abord npm run importer:geojson`);
    }

    const client = await utilisateur(c, comptes.client, 'CLIENT');
    const client2 = await utilisateur(c, comptes.client2, 'CLIENT', 'CLIENT2');
    const u = await utilisateur(c, comptes.chauffeur, 'CHAUFFEUR');

    const ch = await c.query<{ id: string }>(
      `INSERT INTO chauffeur (utilisateur_id, numero_permis, statut) VALUES ($1, $2, 'VALIDE')
       ON CONFLICT (utilisateur_id) DO UPDATE SET statut = 'VALIDE'
       RETURNING id`,
      [u.id, PERMIS_DEMO],
    );

    const titulaire = await c.query<{ id: string }>(
      `SELECT t.id FROM titulaire_agrement t JOIN agrement a ON a.titulaire_id = t.id
        WHERE a.numero = $1`,
      [AGREMENT_DEMO],
    );
    const titulaireId =
      titulaire.rows[0]?.id ??
      (
        await c.query<{ id: string }>(
          'INSERT INTO titulaire_agrement (nom) VALUES ($1) RETURNING id',
          [TITULAIRE_DEMO],
        )
      ).rows[0].id;

    const ag = await c.query<{ id: string }>(
      `INSERT INTO agrement (numero, titulaire_id, ville_id, statut, date_fin)
       VALUES ($1, $2, $3, 'VALIDE', '2030-12-31')
       ON CONFLICT (numero) DO UPDATE SET statut = 'VALIDE', date_fin = '2030-12-31'
       RETURNING id`,
      [AGREMENT_DEMO, titulaireId, ville.rows[0].id],
    );

    const v = await c.query<{ id: string }>(
      `INSERT INTO vehicule (immatriculation, numero_taxi, capacite, agrement_id, statut)
       VALUES ($1, $2, 6, $3, 'VALIDE')
       ON CONFLICT (immatriculation) DO UPDATE SET statut = 'VALIDE'
       RETURNING id`,
      [IMMATRICULATION_DEMO, NUMERO_TAXI_DEMO, ag.rows[0].id],
    );

    await c.query(
      `INSERT INTO chauffeur_vehicule (chauffeur_id, vehicule_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [ch.rows[0].id, v.rows[0].id],
    );

    await c.query('COMMIT');
    return {
      client: { telephone: comptes.client.telephone, cree: client.cree },
      client2: { telephone: comptes.client2.telephone, cree: client2.cree },
      chauffeur: { telephone: comptes.chauffeur.telephone, cree: u.cree },
    };
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL manquante (voir .env.example)');
  const comptes = lireComptesDemo(process.env);
  const pool = new Pool({ connectionString: url });
  try {
    const r = await creerComptesDemo(pool, comptes);
    const etat = (cree: boolean) => (cree ? 'créé' : 'mis à jour');
    console.log(`CLIENT    ${r.client.telephone} : ${etat(r.client.cree)}`);
    console.log(`CLIENT 2  ${r.client2.telephone} : ${etat(r.client2.cree)}`);
    console.log(
      `CHAUFFEUR ${r.chauffeur.telephone} : ${etat(r.chauffeur.cree)}, VALIDE, ` +
        `véhicule ${IMMATRICULATION_DEMO} et agrément ${AGREMENT_DEMO} VALIDES`,
    );
    console.log(
      'Mots de passe : DEMO_CLIENT_MOT_DE_PASSE, DEMO_CLIENT2_MOT_DE_PASSE et ' +
        'DEMO_CHAUFFEUR_MOT_DE_PASSE du .env',
    );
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
