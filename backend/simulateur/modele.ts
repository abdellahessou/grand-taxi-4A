/*
 * Modèle du simulateur (EF-46, EF-47, EF-48) : fonctions pures, testées unitairement.
 * Toutes les valeurs chiffrées de ce fichier sont des HYPOTHÈSES de simulation, pas des
 * résultats de l'étude de terrain (étape 2B) : elles sont réunies ici pour être recalibrées.
 */

import type { ResultatDemande } from './contexte';
import { VITESSE_MARCHE_M_S } from '../src/recherche/classement';

/** Générateur pseudo-aléatoire reproductible (mulberry32) : même graine, même simulation. */
export function generateur(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function entre(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

/** Tirage de Poisson (méthode de Knuth, suffisante pour lambda < 50). */
export function poisson(lambda: number, rng: () => number): number {
  if (lambda <= 0) return 0;
  const l = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rng();
  } while (p > l);
  return k - 1;
}

/** HR-7 (hypothèse à confirmer) : pointes 07:30–09:30 et 17:30–19:30, d'après les GeoJSON. */
export const POINTES: [number, number][] = [
  [7 * 60 + 30, 9 * 60 + 30],
  [17 * 60 + 30, 19 * 60 + 30],
];

/** minutes : minutes depuis minuit (0 à 1439). */
export function estPointe(minutes: number): boolean {
  return POINTES.some(([d, f]) => minutes >= d && minutes < f);
}

/**
 * Vitesse d'un taxi sur sa ligne (D13d) : 20 à 40 km/h, plus lente en pointe.
 * Hypothèse : 20–30 km/h en pointe, 25–40 km/h hors pointe.
 */
export function vitesseKmh(minutes: number, rng: () => number): number {
  return estPointe(minutes) ? entre(rng, 20, 30) : entre(rng, 25, 40);
}

/**
 * Attente d'un taxi à la station avant de partir plein (étape 2B, remarques terrain C07) :
 * 3 à 5 min en pointe, 20 à 30 min en heure creuse. Résultat en secondes simulées.
 */
export function attenteStationS(minutes: number, rng: () => number): number {
  return estPointe(minutes) ? entre(rng, 180, 300) : entre(rng, 1200, 1800);
}

/**
 * Places laissées libres au départ de la station. 6-0 : le taxi part plein (0 place gardée),
 * parce que l'encadrant a rejeté HR-11 : « la priorité est toujours pour les clients de la
 * station ». `gardees` (option --places-gardees) ne sert qu'à rejouer le scénario écarté de
 * l'étape 4 (2 places gardées en pointe, docs/rapport/resultats-4d.md) ; hors pointe, le taxi
 * part toujours plein.
 */
export function placesGardeesDepart(minutes: number, gardees = 0): number {
  return estPointe(minutes) ? gardees : 0;
}

/**
 * Jours fériés nationaux à date fixe (mois-jour). Les fêtes religieuses (Aïd al-Fitr,
 * Aïd al-Adha, 1er Moharram, Aïd al-Mawlid) suivent le calendrier hégirien et changent chaque
 * année : elles ne sont pas dans cette liste, ce qui est une limite des données générées.
 */
export const FERIES_FIXES = [
  '01-01', // Nouvel An
  '01-11', // Manifeste de l'Indépendance
  '01-14', // Nouvel An amazigh
  '05-01', // Fête du Travail
  '07-30', // Fête du Trône
  '08-14', // Allégeance Oued Eddahab
  '08-20', // Révolution du Roi et du Peuple
  '08-21', // Fête de la Jeunesse
  '10-31', // Fête de l'Unité
  '11-06', // Marche Verte
  '11-18', // Fête de l'Indépendance
];

export function estFerie(date: Date): boolean {
  const md = `${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  return FERIES_FIXES.includes(md);
}

/**
 * EF-47 : demandes par heure et par ligne. Hypothèses de simulation :
 * - 4 demandes/h en journée (06:00–22:00), 0,5 la nuit ;
 * - × 3 aux heures de pointe (matin et sortie des bureaux) ;
 * - × 0,6 le samedi, × 0,4 le dimanche et les jours fériés (pas de pointe ces jours-là).
 * jourSemaine : 0 = dimanche … 6 = samedi.
 */
export function demandesParHeure(minutes: number, jourSemaine: number, ferie: boolean): number {
  const jour = minutes >= 6 * 60 && minutes < 22 * 60;
  let taux = jour ? 4 : 0.5;
  const repos = ferie || jourSemaine === 0;
  if (!repos && jourSemaine !== 6 && estPointe(minutes)) taux *= 3;
  if (jourSemaine === 6) taux *= 0.6;
  if (repos) taux *= 0.4;
  return taux;
}

/**
 * Issue d'une demande dans l'historique généré (EF-48). Hypothèse : 80 % acceptées (dont
 * 4 % de clients absents et 5 % d'annulations), 10 % refusées, 10 % expirées.
 */
export type Issue = 'TERMINEE' | 'REFUSEE' | 'EXPIREE' | 'ANNULEE' | 'NON_PRESENTE';

export function tirerIssue(rng: () => number): Issue {
  const x = rng();
  if (x < 0.1) return 'REFUSEE';
  if (x < 0.2) return 'EXPIREE';
  if (x < 0.25) return 'ANNULEE';
  if (x < 0.29) return 'NON_PRESENTE';
  return 'TERMINEE';
}

/** Places demandées : 1 le plus souvent (hypothèse : 70 % 1, 20 % 2, 10 % 3). */
export function tirerPlaces(rng: () => number): number {
  const x = rng();
  return x < 0.7 ? 1 : x < 0.9 ? 2 : 3;
}

/**
 * Heure légale du Maroc : retour définitif à GMT (UTC+0) le 20 septembre 2026, sans changement
 * pendant le ramadan (décret n° 2.26.530). À partir de cette date, l'heure locale est l'heure UTC :
 * le simulateur utilise les accesseurs UTC et ne dépend pas de la version tzdata du poste.
 */
export const DEBUT_GMT_MS = Date.UTC(2026, 8, 20);

/**
 * L'historique (EF-48) ne simule que la période GMT : avant le 20/09/2026, le Maroc était en
 * GMT+1 (GMT pendant le ramadan), et des horodatages écrits en UTC seraient décalés d'une heure.
 */
export function verifierPeriodeGmt(premierJourMs: number): void {
  if (premierJourMs < DEBUT_GMT_MS) {
    throw new Error(
      "l'historique doit commencer le 2026-09-20 ou après : avant le retour à GMT " +
        '(décret n° 2.26.530), le Maroc était en GMT+1, ce que le générateur ne simule pas',
    );
  }
}

/** "HH:MM" → minutes depuis minuit. */
export function lireHeure(texte: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(texte);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Error(`Heure invalide : ${texte}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Centile p (0–100) par la méthode du rang le plus proche ; null pour une liste vide. */
export function centile(valeurs: number[], p: number): number | null {
  if (valeurs.length === 0) return null;
  const tri = [...valeurs].sort((a, b) => a - b);
  const rang = Math.max(1, Math.ceil((p / 100) * tri.length));
  return tri[rang - 1];
}

/** Mode historique (EF-48). */
export interface TransitionSimulee {
  de: string | null;
  vers: string;
  acteur: string;
  t: number;
}

/**
 * Transitions plausibles d'une issue (diagramme 03), à partir de la demande à t0 (ms).
 * Délais en secondes : acceptation 3–15, approche 2–10 min, attente 30–90 s, absence
 * 120–180 s (RM-07), annulation 1–5 min, trajet longueurM à 20–40 km/h.
 */
export function transitions(
  issue: Issue,
  t0: number,
  trajetM: number,
  rng: () => number,
): { liste: TransitionSimulee[]; termineeLe: number | null } {
  const s = (a: number, b: number) => entre(rng, a, b) * 1000;
  const liste: TransitionSimulee[] = [{ de: null, vers: 'DEMANDEE', acteur: 'CLIENT', t: t0 }];
  const ajouter = (vers: string, acteur: string, t: number) =>
    liste.push({ de: liste[liste.length - 1].vers, vers, acteur, t });
  if (issue === 'REFUSEE') ajouter('REFUSEE', 'CHAUFFEUR', t0 + s(3, 15));
  if (issue === 'EXPIREE') ajouter('EXPIREE', 'SYSTEME', t0 + 30_000);
  if (issue === 'REFUSEE' || issue === 'EXPIREE') return { liste, termineeLe: null };

  const acceptee = t0 + s(3, 15);
  ajouter('ACCEPTEE', 'CHAUFFEUR', acceptee);
  if (issue === 'ANNULEE') {
    ajouter('ANNULEE', 'CLIENT', acceptee + s(60, 300));
    return { liste, termineeLe: null };
  }
  const approche = acceptee + s(120, 600);
  ajouter('EN_APPROCHE', 'SYSTEME', approche);
  const arrivee = approche + s(30, 90);
  if (issue === 'NON_PRESENTE') {
    ajouter('NON_PRESENTE', 'CHAUFFEUR', arrivee + s(120, 180));
    return { liste, termineeLe: null };
  }
  ajouter('A_BORD', 'CHAUFFEUR', arrivee);
  const fin = arrivee + (trajetM / (entre(rng, 20, 40) / 3.6)) * 1000;
  ajouter('TERMINEE', 'SYSTEME', fin);
  return { liste, termineeLe: fin };
}

/**
 * 6-0, D2 : demande planifiée à l'avance, avec son propre générateur, pour que deux
 * simulations jumelles (--mode app et --mode signe, même graine) voient exactement les mêmes
 * clients aux mêmes instants. Les positions sont des fractions, converties par le client
 * selon la longueur de la ligne.
 */
export interface DemandePlanifiee {
  /** Secondes simulées depuis le lancement. */
  tS: number;
  /** Indice de la ligne dans la liste des lignes actives. */
  ligne: number;
  /** Tirages uniformes (0–1) de la prise en charge et de la dépose. */
  uPec: number;
  uDepose: number;
  nbPlaces: number;
  /** Le client sera-t-il au point de prise en charge ? (probabilité d'absence) */
  present: boolean;
  /**
   * 6-C (HR-23) : destination à cette distance du tracé (300 à 500 m), du côté donné ; absent
   * pour une destination sur le tracé. Tiré par tirerHorsCorridor, après le plan.
   */
  horsCorridor?: { distanceM: number; cote: 1 | -1 };
}

/** 6-C (HR-23) : distances d'une destination hors corridor (m), autour de corridor_m = 300. */
export const HORS_CORRIDOR_MIN_M = 300;
export const HORS_CORRIDOR_MAX_M = 500;

/**
 * 6-C (HR-23) : une part p des demandes du plan reçoit une destination hors corridor. Le
 * tirage a son propre générateur (graine + 2) et se fait après planifierDemandes : les
 * demandes de 6-0 (instants, lignes, places) restent les mêmes pour une même graine.
 */
export function tirerHorsCorridor(plan: DemandePlanifiee[], p: number, rng: () => number): void {
  for (const d of plan) {
    const u = rng();
    const distanceM = entre(rng, HORS_CORRIDOR_MIN_M, HORS_CORRIDOR_MAX_M);
    const cote = rng() < 0.5 ? 1 : -1;
    if (u < p) d.horsCorridor = { distanceM, cote };
  }
}

/**
 * EF-47 : planning des demandes de Poisson, minute simulée par minute simulée, au taux de
 * demandesParHeure (pointes HR-7). Le tirage ne dépend pas de la vitesse de la machine.
 */
export function planifierDemandes(
  debutMinutes: number,
  dureeS: number,
  nbLignes: number,
  jourSemaine: number,
  ferie: boolean,
  absence: number,
  rng: () => number,
): DemandePlanifiee[] {
  const plan: DemandePlanifiee[] = [];
  for (let m = 0; m * 60 < dureeS; m++) {
    const taux = demandesParHeure((debutMinutes + m) % 1440, jourSemaine, ferie);
    for (let ligne = 0; ligne < nbLignes; ligne++) {
      const n = poisson(taux / 60, rng);
      for (let k = 0; k < n; k++) {
        plan.push({
          tS: m * 60 + rng() * 60,
          ligne,
          uPec: rng(),
          uDepose: rng(),
          nbPlaces: tirerPlaces(rng),
          present: rng() >= absence,
        });
      }
    }
  }
  return plan.filter((d) => d.tS < dureeS).sort((a, b) => a.tS - b.tS);
}

/** 6-0, D3 : le client relance sa recherche toutes les 30 s et abandonne après 30 min. */
export const RELANCE_S = 30;
export const ABANDON_S = 30 * 60;

/** Résumé d'une série d'attentes (en secondes) : moyenne, médiane et p90 en minutes. */
export function resumer(valeursS: number[]): {
  n: number;
  moyenneMin: number | null;
  medianeMin: number | null;
  p90Min: number | null;
} {
  const min = (s: number | null) => (s === null ? null : Math.round((s / 60) * 10) / 10);
  const moyenne =
    valeursS.length === 0 ? null : valeursS.reduce((a, b) => a + b, 0) / valeursS.length;
  return {
    n: valeursS.length,
    moyenneMin: min(moyenne),
    medianeMin: min(centile(valeursS, 50)),
    p90Min: min(centile(valeursS, 90)),
  };
}

/**
 * 6-C : temps porte-à-porte d'un client servi dont la course est terminée, en s simulées. La
 * marche jusqu'au point de montée se fait pendant l'attente du taxi ; elle ne compte que si
 * elle dure plus longtemps. La marche après la dépose s'ajoute (HR-20 : vol d'oiseau, 1,2 m/s).
 */
export function porteAPorteS(r: ResultatDemande): number | null {
  if (r.issue !== 'servi' || r.attenteS === undefined || r.trajetS === undefined) return null;
  const departS = (r.marcheDepartM ?? 0) / VITESSE_MARCHE_M_S;
  const arriveeS = (r.marcheArriveeM ?? 0) / VITESSE_MARCHE_M_S;
  return Math.max(r.attenteS, departS) + r.trajetS + arriveeS;
}
