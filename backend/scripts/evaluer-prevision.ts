import path from 'node:path';
import { Client, Pool } from 'pg';
import { HEURES_SERVIES, heureDe, JOUR_MS, Observation, Prevoir } from '../src/prevision/creneaux';
import { evaluer, Evaluation, mae } from '../src/prevision/evaluation';
import { lireHistorique } from '../src/prevision/historique';
import { PREFIXE_HISTORIQUE } from '../simulateur/comptes';
import { genererHistorique } from '../simulateur/historique';
import { demandesParHeure, estFerie } from '../simulateur/modele';
import { DEFAUTS } from '../simulateur/options';
import { importerDossier, lireBbox } from './importer-geojson';
import { migrer } from './migrer';

/*
 * EF-45 (6-E) : évaluation du modèle sur 10 graines fixées d'avance, aucune retirée.
 *   npm run prevision:evaluer
 * L'historique sort du vrai générateur du simulateur, écrit dans des bases temporaires créées
 * puis supprimées ici. La base de DATABASE_URL n'est ni lue ni modifiée : seul son serveur sert.
 *
 * « Erreur minimale possible » : même en connaissant le taux exact, on ne devine pas un tirage de
 * Poisson. Elle est calculée avec les taux du simulateur, dans ce script seulement : le modèle ne
 * les reçoit jamais. Elle n'est calculable que parce que les données sont simulées.
 */

const GRAINES = [42, 43, 44, 45, 46, 47, 48, 49, 50, 51];
/** Graines générées en même temps, chacune dans sa base. */
const PARALLELE = 5;
const DEBUT = '2026-09-21';
const JOURS = 91;

const TESTS = [
  { nom: 'Test principal, 14/12 au 20/12', debut: '2026-12-14' },
  { nom: 'Second test, 16/11 au 22/11 (férié le 18/11)', debut: '2026-11-16' },
];

const MINUTES = 60;
const QUART = 15;

/** Taux vrai d'un créneau : demandesParHeure intégré par quart d'heure (pointes à la demie). */
export const tauxVrai: Prevoir = ({ debutMs }) => {
  const date = new Date(debutMs);
  let somme = 0;
  for (let m = 0; m < MINUTES; m += QUART) {
    const minutes = date.getUTCHours() * MINUTES + m;
    somme += (demandesParHeure(minutes, date.getUTCDay(), estFerie(date)) * QUART) / MINUTES;
  }
  return somme;
};

/** Médiane d'une loi de Poisson : plus petit k tel que P(Y <= k) >= 0,5. Elle minimise la MAE. */
export function medianePoisson(lambda: number): number {
  let k = 0;
  let p = Math.exp(-lambda);
  let cumul = p;
  while (cumul < 0.5) {
    k++;
    p *= lambda / k;
    cumul += p;
  }
  return k;
}

const mediane: Prevoir = (c) => medianePoisson(tauxVrai(c));

interface Ligne {
  modele: number;
  referenceJour: number;
  referenceType: number;
  taux: number;
  mediane: number;
}

const COLONNES: [keyof Ligne, string][] = [
  ['modele', 'Modèle'],
  ['referenceJour', 'Réf. 1 (jour de semaine)'],
  ['referenceType', 'Réf. 2 (type de jour)'],
  ['taux', 'Taux vrai'],
  ['mediane', 'Médiane'],
];

interface Resultat {
  graine: number;
  reservations: number;
  evaluations: Evaluation[];
  lignes: { id: string; nom: string }[];
}

const mesurer = (test: Observation[], e: Evaluation): Ligne => ({
  modele: mae(test, e.previsions.modele),
  referenceJour: mae(test, e.previsions.referenceJour),
  referenceType: mae(test, e.previsions.referenceType),
  taux: mae(test, tauxVrai),
  mediane: mae(test, mediane),
});

const f = (x: number) => x.toFixed(3).replace('.', ',');
const tableau = (entete: string[], lignes: string[][]) =>
  [entete, entete.map(() => '---'), ...lignes].map((l) => `| ${l.join(' | ')} |`).join('\n');
const valeurs = (l: Ligne) => COLONNES.map(([c]) => f(l[c]));

function afficher(resultats: Resultat[]): void {
  const titres = COLONNES.map(([, t]) => t);
  TESTS.forEach((t, i) => {
    const parGraine = resultats.map((r) => ({
      graine: r.graine,
      ...mesurer(r.evaluations[i].test, r.evaluations[i]),
    }));
    const colonne = (c: keyof Ligne) => parGraine.map((g) => g[c]);
    const resume = (nom: string, calcul: (v: number[]) => number) => [
      nom,
      ...COLONNES.map(([c]) => f(calcul(colonne(c)))),
    ];
    const pertes = (c: keyof Ligne) =>
      parGraine.filter((g) => g.modele >= g[c]).map((g) => g.graine);
    const e = resultats[0].evaluations[i];
    console.log(`\n### ${t.nom}\n`);
    console.log(`${e.apprentissage.length} créneaux appris, ${e.test.length} créneaux testés.\n`);
    console.log(
      tableau(
        ['MAE sur 10 graines', ...titres],
        [
          resume('Moyenne', (v) => v.reduce((a, b) => a + b, 0) / v.length),
          resume('Minimum', (v) => Math.min(...v)),
          resume('Maximum', (v) => Math.max(...v)),
        ],
      ),
    );
    for (const [c, nom] of COLONNES.slice(1, 3)) {
      const p = pertes(c);
      console.log(
        `\nDéfaites du modèle contre ${nom} : ${p.length} sur ${parGraine.length}` +
          (p.length > 0 ? ` (graines ${p.join(', ')})` : ''),
      );
    }
    console.log(
      `\n${tableau(
        ['Graine', ...titres],
        parGraine.map((g) => [String(g.graine), ...valeurs(g)]),
      )}`,
    );

    const r42 = resultats[0];
    const e42 = r42.evaluations[i];
    console.log(`\nGraine ${r42.graine}, par ligne :\n`);
    console.log(
      tableau(
        ['Ligne', ...titres],
        r42.lignes.map((l) => [
          l.nom,
          ...valeurs(
            mesurer(
              e42.test.filter((o) => o.ligneId === l.id),
              e42,
            ),
          ),
        ]),
      ),
    );
    console.log(`\nGraine ${r42.graine}, par heure :\n`);
    console.log(
      tableau(
        ['Heure', 'Demandes par créneau', ...titres],
        HEURES_SERVIES.map((h) => {
          const obs = e42.test.filter((o) => heureDe(o.debutMs) === h);
          const moyenne = obs.reduce((s, o) => s + o.demandes, 0) / obs.length;
          return [`${String(h).padStart(2, '0')} h`, f(moyenne), ...valeurs(mesurer(obs, e42))];
        }),
      ),
    );
  });
}

async function mesurerGraine(url: string, graine: number): Promise<Resultat> {
  const pool = new Pool({ connectionString: url });
  try {
    await genererHistorique(pool, {
      ...DEFAUTS,
      mode: 'historique',
      debut: DEBUT,
      jours: JOURS,
      graine,
    });
    const h = await lireHistorique(pool, PREFIXE_HISTORIQUE);
    if (!h) throw new Error('Historique vide');
    return {
      graine,
      reservations: h.observations.reduce((s, o) => s + o.demandes, 0),
      lignes: h.lignes,
      evaluations: TESTS.map((t) => {
        const debut = Date.parse(`${t.debut}T00:00:00Z`);
        return evaluer(h.observations, debut, debut + 7 * JOUR_MS, estFerie);
      }),
    };
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error('DATABASE_URL manquante (voir .env.example)');
  // Le générateur efface aussi l'état vivant dans Redis : sans objet ici, et le Redis du poste
  // est celui du développement.
  process.env.REDIS_URL = '';
  const urlDe = (nom: string) => {
    const u = new URL(base);
    u.pathname = `/${nom}`;
    return u.toString();
  };
  const modele = `prevision_eval_${process.pid}_modele`;
  const creees: string[] = [];
  const admin = new Client({ connectionString: urlDe('postgres') });
  await admin.connect();
  const creer = async (nom: string, source?: string) => {
    await admin.query(`CREATE DATABASE ${nom}${source ? ` TEMPLATE ${source}` : ''}`);
    creees.push(nom);
  };
  // Le générateur affiche un bilan par graine : seuls les tableaux sont utiles ici.
  const afficherLigne = console.log;
  const chrono = Date.now();
  const resultats: Resultat[] = [];
  try {
    console.log = () => undefined;
    await creer(modele);
    await migrer(urlDe(modele));
    const pool = new Pool({ connectionString: urlDe(modele) });
    try {
      const dossier = path.join(__dirname, '..', 'data', 'geojson');
      await importerDossier(pool, dossier, lireBbox(process.env.RABAT_BBOX));
    } finally {
      await pool.end();
    }
    for (let i = 0; i < GRAINES.length; i += PARALLELE) {
      const lot = GRAINES.slice(i, i + PARALLELE);
      const noms = lot.map((g) => `prevision_eval_${process.pid}_${g}`);
      for (const nom of noms) await creer(nom, modele);
      resultats.push(...(await Promise.all(lot.map((g, j) => mesurerGraine(urlDe(noms[j]), g)))));
      console.error(`Graines ${lot.join(', ')} : ${((Date.now() - chrono) / 1000).toFixed(0)} s`);
    }
  } finally {
    console.log = afficherLigne;
    for (const nom of creees) await admin.query(`DROP DATABASE IF EXISTS ${nom} WITH (FORCE)`);
    await admin.end();
  }
  console.log(`Historique du ${DEBUT} sur ${JOURS} jours, graines ${GRAINES.join(', ')}.`);
  console.log(`Réservations par graine : ${resultats.map((r) => r.reservations).join(', ')}.`);
  afficher(resultats);
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
