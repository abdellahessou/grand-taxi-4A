import { EstFerie, heureDe, HEURES_SERVIES, Observation, Prevoir, typeJour } from './creneaux';

/*
 * EF-45 (6-E) : régression de Poisson à lien logarithmique, écrite sans bibliothèque.
 *
 *   Y ~ Poisson(mu),  log(mu) = profil[type][heure] + samedi + ligne
 *
 * - profil : un coefficient par heure servie, pour les jours ouvrés d'une part, pour les samedis,
 *   dimanches et fériés de l'autre (2 × 20) ;
 * - samedi : un écart constant du samedi par rapport au dimanche ;
 * - ligne : un écart par ligne ; la première ligne (ordre des identifiants) sert de référence.
 * Soit 40 + 1 + 3 = 44 coefficients pour 4 lignes.
 *
 * Poisson, parce que la cible est un petit nombre entier dont la variance suit la moyenne : une
 * régression linéaire donnerait le même poids à toutes les heures et pourrait prévoir un nombre
 * négatif. Le modèle ne lit aucun taux du simulateur : il ne reçoit que des comptes.
 */

const H = HEURES_SERVIES.length;
const SAMEDI = 2 * H;

/**
 * Régularisation L2 très légère. Une heure sans aucune demande dans l'apprentissage aurait un
 * coefficient de maximum de vraisemblance égal à moins l'infini ; avec elle, la prévision reste
 * finie et proche de 0. Son effet est de l'ordre de 0,001 demande sur le total d'un profil horaire.
 */
export const REGULARISATION = 1e-3;
const ITERATIONS_MAX = 100;
const TOLERANCE = 1e-9;

export interface ModelePoisson {
  /** Lignes de l'apprentissage ; la première est la référence. */
  ligneIds: string[];
  /** 20 profils ouvrés, 20 profils samedi/dimanche/férié, samedi, puis lignes 2, 3, 4… */
  coefficients: number[];
  iterations: number;
  prevoir: Prevoir;
}

/** Indices des coefficients qui valent 1 pour ce créneau (les autres variables valent 0). */
function variables(
  ligneIds: string[],
  ligneId: string,
  debutMs: number,
  estFerie: EstFerie,
): number[] {
  const h = HEURES_SERVIES.indexOf(heureDe(debutMs));
  if (h < 0) throw new Error(`Créneau hors service : ${new Date(debutMs).toISOString()}`);
  const l = ligneIds.indexOf(ligneId);
  if (l < 0) throw new Error(`Ligne absente de l'apprentissage : ${ligneId}`);
  const type = typeJour(debutMs, estFerie);
  const res = [type === 'OUVRE' ? h : H + h];
  if (type === 'SAMEDI') res.push(SAMEDI);
  if (l > 0) res.push(SAMEDI + l);
  return res;
}

const lineaire = (x: number[], b: number[]) => x.reduce((s, j) => s + b[j], 0);

/** Log-vraisemblance pénalisée, sans le terme log(y!) qui ne dépend pas des coefficients. */
function vraisemblance(x: number[][], y: number[], b: number[]): number {
  let v = 0;
  for (let i = 0; i < x.length; i++) {
    const eta = lineaire(x[i], b);
    v += y[i] * eta - Math.exp(eta);
  }
  return v - (REGULARISATION / 2) * b.reduce((s, c) => s + c * c, 0);
}

/** Résout A·d = g, A symétrique définie positive (Cholesky). Modifie A. */
export function resoudre(a: number[][], g: number[]): number[] {
  const n = g.length;
  for (let j = 0; j < n; j++) {
    for (let i = j; i < n; i++) {
      let s = a[i][j];
      for (let k = 0; k < j; k++) s -= a[i][k] * a[j][k];
      if (i === j) {
        if (s <= 0) throw new Error('Matrice non définie positive');
        a[j][j] = Math.sqrt(s);
      } else {
        a[i][j] = s / a[j][j];
      }
    }
  }
  const d = [...g];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) d[i] -= a[i][k] * d[k];
    d[i] /= a[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) d[i] -= a[k][i] * d[k];
    d[i] /= a[i][i];
  }
  return d;
}

/**
 * Maximum de vraisemblance par la méthode de Newton (équivalente aux moindres carrés repondérés,
 * IRLS, pour ce lien). La fonction est strictement concave : le maximum est unique. Le pas est
 * divisé par deux tant qu'il fait baisser la vraisemblance.
 */
export function ajusterPoisson(observations: Observation[], estFerie: EstFerie): ModelePoisson {
  if (observations.length === 0) throw new Error('Aucune observation pour apprendre');
  const ligneIds = [...new Set(observations.map((o) => o.ligneId))].sort();
  const p = SAMEDI + ligneIds.length;
  const x = observations.map((o) => variables(ligneIds, o.ligneId, o.debutMs, estFerie));
  const y = observations.map((o) => o.demandes);

  // Départ : la moyenne générale pour chaque heure, aucun écart de samedi ni de ligne.
  const moyenne = y.reduce((s, v) => s + v, 0) / y.length;
  let b = Array.from({ length: p }, (_, j) => (j < SAMEDI ? Math.log(moyenne + 0.01) : 0));
  let v = vraisemblance(x, y, b);

  for (let it = 1; it <= ITERATIONS_MAX; it++) {
    const g = b.map((c) => -REGULARISATION * c);
    const a = b.map((_, i) => b.map((__, j) => (i === j ? REGULARISATION : 0)));
    for (let i = 0; i < x.length; i++) {
      const mu = Math.exp(lineaire(x[i], b));
      for (const j of x[i]) {
        g[j] += y[i] - mu;
        for (const k of x[i]) a[j][k] += mu;
      }
    }
    const d = resoudre(a, g);
    let pas = 1;
    let suivant = b.map((c, j) => c + d[j]);
    let vSuivant = vraisemblance(x, y, suivant);
    while (!(vSuivant >= v - 1e-9 * Math.abs(v)) && pas > 1e-6) {
      pas /= 2;
      suivant = b.map((c, j) => c + pas * d[j]);
      vSuivant = vraisemblance(x, y, suivant);
    }
    const ecart = Math.max(...d.map((e) => Math.abs(pas * e)));
    b = suivant;
    v = vSuivant;
    if (ecart < TOLERANCE) {
      const coefficients = b;
      return {
        ligneIds,
        coefficients,
        iterations: it,
        prevoir: (c) =>
          Math.exp(lineaire(variables(ligneIds, c.ligneId, c.debutMs, estFerie), coefficients)),
      };
    }
  }
  throw new Error(`La régression n'a pas convergé en ${ITERATIONS_MAX} itérations`);
}
