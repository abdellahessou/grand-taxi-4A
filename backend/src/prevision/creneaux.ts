/*
 * EF-45 (6-E) : créneaux d'une heure et types de jour, partagés par le modèle, les références et
 * l'évaluation. Heure de Rabat = UTC depuis le 20/09/2026 (décision de 4D) : accesseurs UTC.
 */

export const HEURE_MS = 3_600_000;
export const JOUR_MS = 24 * HEURE_MS;

/**
 * Heures où des taxis sont en service dans l'historique : 05 h à 23 h, et 00 h (fin du service de
 * la veille). De 01 h à 05 h, aucune demande n'est générée : prévoir 0 à ces heures-là
 * améliorerait la MAE sans rien prouver, elles sont donc exclues.
 */
export const HEURES_SERVIES: readonly number[] = [
  0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
];

export type TypeJour = 'OUVRE' | 'SAMEDI' | 'DIMANCHE_FERIE';

/**
 * Le calendrier des jours fériés est passé en paramètre : la seule liste du dépôt est celle du
 * simulateur, et src/ ne peut pas l'importer (tsconfig.build.json ne compile que src/).
 */
export type EstFerie = (date: Date) => boolean;

/** Demandes d'une ligne pendant une heure. debutMs : début du créneau. */
export interface Observation {
  ligneId: string;
  debutMs: number;
  demandes: number;
}

export type Creneau = Omit<Observation, 'demandes'>;

/** Fonction de prévision : nombre de demandes attendu sur un créneau (jamais négatif). */
export type Prevoir = (c: Creneau) => number;

export const heureDe = (debutMs: number): number => new Date(debutMs).getUTCHours();

/** Type du jour réel du créneau : 00 h appartient au jour qui commence. Un férié l'emporte. */
export function typeJour(debutMs: number, estFerie: EstFerie): TypeJour {
  const date = new Date(debutMs);
  if (estFerie(date) || date.getUTCDay() === 0) return 'DIMANCHE_FERIE';
  return date.getUTCDay() === 6 ? 'SAMEDI' : 'OUVRE';
}

/** Tous les créneaux servis de [debutMs, finMs[, pour chaque ligne. debutMs : heure pile. */
export function creneauxEntre(ligneIds: string[], debutMs: number, finMs: number): Creneau[] {
  const res: Creneau[] = [];
  for (const ligneId of ligneIds) {
    for (let t = debutMs; t < finMs; t += HEURE_MS) {
      if (HEURES_SERVIES.includes(heureDe(t))) res.push({ ligneId, debutMs: t });
    }
  }
  return res;
}

const cle = (ligneId: string, debutMs: number) => `${ligneId} ${debutMs}`;

/**
 * Ajoute les créneaux sans aucune demande, absents d'un GROUP BY en SQL. Sans eux, la moyenne des
 * heures creuses serait surestimée.
 */
export function completer(creneaux: Creneau[], comptes: Observation[]): Observation[] {
  const n = new Map(comptes.map((c) => [cle(c.ligneId, c.debutMs), c.demandes]));
  return creneaux.map((c) => ({ ...c, demandes: n.get(cle(c.ligneId, c.debutMs)) ?? 0 }));
}

/**
 * Séparation chronologique : apprentissage strictement avant le premier jour du test. Les
 * créneaux postérieurs au test ne servent à rien : le modèle ne doit pas voir l'avenir.
 */
export function separer(
  observations: Observation[],
  debutTestMs: number,
  finTestMs: number,
): { apprentissage: Observation[]; test: Observation[] } {
  return {
    apprentissage: observations.filter((o) => o.debutMs < debutTestMs),
    test: observations.filter((o) => o.debutMs >= debutTestMs && o.debutMs < finTestMs),
  };
}
