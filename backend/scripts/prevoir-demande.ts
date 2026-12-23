import { Pool } from 'pg';
import { creneauxEntre, JOUR_MS } from '../src/prevision/creneaux';
import { entrainer, Erreurs, evaluer, Previsions } from '../src/prevision/evaluation';
import { lireHistorique } from '../src/prevision/historique';
import {
  VERSION_MODELE,
  VERSION_REFERENCE_JOUR,
  VERSION_REFERENCE_TYPE,
} from '../src/prevision/versions';
import { PREFIXE_HISTORIQUE } from '../simulateur/comptes';
import { estFerie } from '../simulateur/modele';

/*
 * EF-45 (6-E) : prévision de la demande par ligne et par heure.
 *   npm run prevision
 * 1. lit l'historique généré par le simulateur ;
 * 2. évalue le modèle sur les 7 derniers jours complets, sans les avoir appris ;
 * 3. écrit, en une transaction, les prévisions de ces 7 jours (par le modèle qui ne les a pas vus)
 *    et celles des 7 jours suivants (par le modèle réentraîné sur tout l'historique).
 * Relancer le script remplace les prévisions : jamais de doublons.
 */

const SEMAINE_MS = 7 * JOUR_MS;
/** Une semaine pour apprendre au moins une fois chaque jour, une semaine pour mesurer. */
const JOURS_MIN = 14;

export const MESSAGE_SANS_HISTORIQUE =
  'Aucun historique à lire : rien n’a été écrit. Générez-le d’abord, dans backend/ :\n' +
  '  npm run simulateur -- --historique --debut 2026-09-21 --jours 91';

/** Situation attendue et expliquée à l'utilisateur, sans pile d'appels. */
export class HistoriqueInsuffisant extends Error {}

export interface Bilan {
  global: Erreurs;
  parLigne: { nom: string; erreurs: Erreurs }[];
  debutTest: string;
  finTest: string;
  finPrevision: string;
  /** Lignes écrites par version du modèle. */
  ecrites: Record<string, number>;
}

const jour = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function prevoirDemande(pool: Pool): Promise<Bilan> {
  const h = await lireHistorique(pool, PREFIXE_HISTORIQUE);
  if (!h) throw new HistoriqueInsuffisant(MESSAGE_SANS_HISTORIQUE);
  const debutMs = Math.min(...h.observations.map((o) => o.debutMs));
  // Le premier jour commence à 05 h : il compte comme un jour.
  const jours = Math.round((h.finMs - Math.floor(debutMs / JOUR_MS) * JOUR_MS) / JOUR_MS);
  if (jours < JOURS_MIN) {
    throw new HistoriqueInsuffisant(
      `Historique trop court (${jours} jours, il en faut ${JOURS_MIN}) : rien n’a été écrit.\n` +
        '  npm run simulateur -- --historique --debut 2026-09-21 --jours 91',
    );
  }

  const debutTestMs = h.finMs - SEMAINE_MS;
  const evaluation = evaluer(h.observations, debutTestMs, h.finMs, estFerie);
  const complet = entrainer(h.observations, estFerie);
  const ligneIds = h.lignes.map((l) => l.id);
  const semaines: [Previsions, number][] = [
    [evaluation.previsions, debutTestMs],
    [complet, h.finMs],
  ];
  const versions: [string, keyof Previsions][] = [
    [VERSION_MODELE, 'modele'],
    [VERSION_REFERENCE_JOUR, 'referenceJour'],
    [VERSION_REFERENCE_TYPE, 'referenceType'],
  ];

  const ecrites: Record<string, number> = {};
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    for (const [version, quoi] of versions) {
      const lignes = semaines.flatMap(([p, debut]) =>
        creneauxEntre(ligneIds, debut, debut + SEMAINE_MS).map((x) => ({
          ...x,
          prevues: Number(p[quoi](x).toFixed(4)),
        })),
      );
      await c.query('DELETE FROM prevision_demande WHERE version_modele = $1', [version]);
      // La contrainte unique (migration 019) refuse un doublon si deux lancements se croisent.
      await c.query(
        `INSERT INTO prevision_demande (ligne_id, creneau_debut, demandes_prevues, version_modele)
         SELECT x.ligne, x.debut, x.prevues, $4
           FROM unnest($1::uuid[], $2::timestamptz[], $3::numeric[]) AS x(ligne, debut, prevues)`,
        [
          lignes.map((l) => l.ligneId),
          lignes.map((l) => new Date(l.debutMs).toISOString()),
          lignes.map((l) => l.prevues),
          version,
        ],
      );
      ecrites[version] = lignes.length;
    }
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }

  return {
    global: evaluation.global,
    parLigne: h.lignes.map((l) => ({ nom: l.nom, erreurs: evaluation.parLigne.get(l.id)! })),
    debutTest: jour(debutTestMs),
    finTest: jour(h.finMs - 1),
    finPrevision: jour(h.finMs + SEMAINE_MS - 1),
    ecrites,
  };
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL manquante (voir .env.example)');
  const pool = new Pool({ connectionString: url });
  try {
    const b = await prevoirDemande(pool);
    const f = (e: Erreurs) =>
      `modèle ${e.modele.toFixed(3)} | réf. jour de semaine ${e.referenceJour.toFixed(3)} | ` +
      `réf. type de jour ${e.referenceType.toFixed(3)}`;
    console.log(`Test du ${b.debutTest} au ${b.finTest}, MAE en demandes par heure et par ligne :`);
    console.log(`  toutes les lignes : ${f(b.global)}`);
    for (const l of b.parLigne) console.log(`  ${l.nom} : ${f(l.erreurs)}`);
    console.log(`Prévisions écrites du ${b.debutTest} au ${b.finPrevision} :`);
    for (const [version, n] of Object.entries(b.ecrites)) console.log(`  ${version} : ${n}`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err instanceof HistoriqueInsuffisant ? err.message : err);
    process.exit(1);
  });
}
