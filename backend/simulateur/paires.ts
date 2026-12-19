/**
 * 6-0 : comparaison par paires de deux simulations jumelles (même graine, même --date), l'une
 * en --mode app, l'autre en --mode signe, à partir de leurs fichiers --sortie.
 *
 *   npm run simulateur:paires -- app-x5.json signe-x5.json
 *
 * Les demandes sont appariées par leur instant tS (unique dans le plan). Un abandon compte pour
 * 30 min, comme dans « Moyenne, abandons à 30 min » ; un client absent sort de la comparaison.
 */
import { readFileSync } from 'node:fs';
import type { ResultatDemande } from './contexte';
import { ABANDON_S } from './modele';

interface Sortie {
  mode: string;
  acceleration: number;
  dureeSimMin: number;
  resultats: ResultatDemande[];
}

function lire(fichier: string): Sortie {
  return JSON.parse(readFileSync(fichier, 'utf8')) as Sortie;
}

/** Attente comptée pour la comparaison, en secondes simulées ; null si hors mesure. */
function attente(r: ResultatDemande): number | null {
  if (r.issue === 'servi') return r.attenteS ?? null;
  if (r.issue === 'abandon') return ABANDON_S;
  return null;
}

function comparer(app: Sortie, signe: Sortie, pointeSeule: boolean): string {
  const garder = (s: Sortie) =>
    s.resultats.filter((r) => r.tS <= s.dureeSimMin * 60 - ABANDON_S && (!pointeSeule || r.pointe));
  const parInstant = new Map(garder(signe).map((r) => [r.tS, r]));
  const diffs: number[] = [];
  for (const a of garder(app)) {
    const s = parInstant.get(a.tS);
    const wa = attente(a);
    const ws = s ? attente(s) : null;
    if (wa !== null && ws !== null) diffs.push((wa - ws) / 60);
  }
  const mieux = diffs.filter((d) => d < -1).length;
  const pire = diffs.filter((d) => d > 1).length;
  const tri = [...diffs].sort((x, y) => x - y);
  const moyenne = diffs.reduce((x, y) => x + y, 0) / (diffs.length || 1);
  const m = Math.floor(tri.length / 2);
  const mediane = tri.length === 0 ? 0 : tri.length % 2 ? tri[m] : (tri[m - 1] + tri[m]) / 2;
  const f = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;
  return (
    `${pointeSeule ? 'pointe' : 'toutes'} : ${diffs.length} paires, app mieux ${mieux}, ` +
    `moins bien ${pire}, égalité (± 1 min) ${diffs.length - mieux - pire} ; ` +
    `différence app − signe : moyenne ${f(moyenne)} min, médiane ${f(mediane)} min`
  );
}

const [fApp, fSigne] = process.argv.slice(2);
if (!fApp || !fSigne) {
  console.error('Usage : npm run simulateur:paires -- app.json signe.json');
  process.exit(1);
}
const app = lire(fApp);
const signe = lire(fSigne);
if (app.mode !== 'app' || signe.mode !== 'signe') {
  console.error('Le premier fichier doit venir de --mode app, le second de --mode signe.');
  process.exit(1);
}
console.log(
  `Comparaison par paires, ×${app.acceleration} (app) contre ×${signe.acceleration} (signe)`,
);
console.log(`  ${comparer(app, signe, false)}`);
console.log(`  ${comparer(app, signe, true)}`);
