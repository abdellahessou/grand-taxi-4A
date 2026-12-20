import { Pool, PoolClient } from 'pg';
import { hacherMotDePasse } from '../src/auth/mot-de-passe';
import { normaliserTelephone } from '../src/commun/telephone';
import { VERSION_CONFIDENTIALITE } from '../src/comptes/confidentialite';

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
/**
 * D12 a : CIN fictif, au format accepté (2 lettres, 6 chiffres). Tiré du téléphone pour rester
 * unique (index chauffeur_cin_unique) si le chauffeur de démo change de numéro dans le .env.
 */
export const cinDemo = (telephone: string): string => `ZZ${telephone.slice(-6)}`;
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
  identite: { prenom: string; nom: string | null },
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
    // D12 a (6-A) : identité fictive. Le consentement est enregistré pour les clients comme à
    // l'inscription (EF-60). Le mot de passe donné n'est jamais temporaire : la démo se
    // connecte directement.
    `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role, prenom, nom,
                             consentement_le, consentement_version)
     VALUES ($1, $2, $3::role, $4, $5,
             CASE WHEN $3::role = 'CLIENT' THEN now() END,
             CASE WHEN $3::role = 'CLIENT' THEN $6 END)
     ON CONFLICT (telephone) DO UPDATE
       SET mot_de_passe_hash = EXCLUDED.mot_de_passe_hash, suspendu = false,
           prenom = EXCLUDED.prenom, nom = EXCLUDED.nom,
           consentement_le = COALESCE(utilisateur.consentement_le, EXCLUDED.consentement_le),
           consentement_version = COALESCE(utilisateur.consentement_version,
                                           EXCLUDED.consentement_version),
           mot_de_passe_temporaire = false, mdp_temporaire_expire_le = NULL
     RETURNING id, (xmax = 0) AS cree`,
    [compte.telephone, hash, role, identite.prenom, identite.nom, VERSION_CONFIDENTIALITE],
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

    // Option B : prénom seul pour les clients.
    const client = await utilisateur(c, comptes.client, 'CLIENT', { prenom: 'Salma', nom: null });
    const client2 = await utilisateur(
      c,
      comptes.client2,
      'CLIENT',
      { prenom: 'Youssef', nom: null },
      'CLIENT2',
    );
    const u = await utilisateur(c, comptes.chauffeur, 'CHAUFFEUR', {
      prenom: 'Hassan',
      nom: 'Démo',
    });

    // D12 a : CIN et fin du permis de confiance fictifs (D3 a : numero_permis = permis de confiance).
    const ch = await c.query<{ id: string }>(
      `INSERT INTO chauffeur (utilisateur_id, numero_permis, statut, cin, permis_fin)
       VALUES ($1, $2, 'VALIDE', $3, '2030-12-31')
       ON CONFLICT (utilisateur_id) DO UPDATE
         SET statut = 'VALIDE', cin = EXCLUDED.cin, permis_fin = EXCLUDED.permis_fin
       RETURNING id`,
      [u.id, PERMIS_DEMO, cinDemo(comptes.chauffeur.telephone)],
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
