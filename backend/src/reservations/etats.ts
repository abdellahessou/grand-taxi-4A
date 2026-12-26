/**
 * Machine à états de la réservation : traduction exacte du diagramme 03 de l'étape 3
 * (docs/uml/03_etats_reservation.puml). Le service refuse toute transition absente
 * de cette table. Les gardes qui dépendent des positions (distance, ETA, taxi à l'arrêt,
 * attente de 2 min à moins de 100 m) sont vérifiées par le service (gardes D10d) et la détection (D9d), avant l'appel à la table.
 */

export type Etat =
  | 'DEMANDEE'
  | 'ACCEPTEE'
  | 'EN_APPROCHE'
  | 'A_BORD'
  | 'TERMINEE'
  | 'REFUSEE'
  | 'ANNULEE'
  | 'EXPIREE'
  | 'NON_PRESENTE';

export const ETATS: Etat[] = [
  'DEMANDEE',
  'ACCEPTEE',
  'EN_APPROCHE',
  'A_BORD',
  'TERMINEE',
  'REFUSEE',
  'ANNULEE',
  'EXPIREE',
  'NON_PRESENTE',
];

/** Libellés des états dans les messages d'erreur, affichés tels quels par les apps. */
export const LIBELLES_ETAT: Record<Etat, string> = {
  DEMANDEE: 'demandée',
  ACCEPTEE: 'acceptée',
  EN_APPROCHE: 'en approche',
  A_BORD: 'à bord',
  TERMINEE: 'terminée',
  REFUSEE: 'refusée',
  ANNULEE: 'annulée',
  EXPIREE: 'expirée',
  NON_PRESENTE: 'client absent',
};

/** États où la réservation engage encore des places du taxi. */
export const ETATS_ACTIFS: Etat[] = ['DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD'];

/**
 * RM-23 : états où le client doit le prix. Il est monté dans le taxi, donc le prix entier est dû,
 * quel que soit son point de descente. Dans tous les autres états, il n'est jamais monté.
 */
export const ETATS_PRIX_DU: Etat[] = ['A_BORD', 'TERMINEE'];

export type Acteur = 'CLIENT' | 'CHAUFFEUR' | 'SYSTEME';
export type MotifAnnulation = Acteur;

export type Evenement =
  | 'accepter'
  | 'refuser'
  | 'expirer'
  | 'annulerClient'
  | 'abandonner'
  | 'annulerSysteme'
  | 'approcher'
  | 'prendreEnCharge'
  | 'marquerAbsent'
  | 'deposer';

export const EVENEMENTS: Evenement[] = [
  'accepter',
  'refuser',
  'expirer',
  'annulerClient',
  'abandonner',
  'annulerSysteme',
  'approcher',
  'prendreEnCharge',
  'marquerAbsent',
  'deposer',
];

/** Variation des compteurs de service_taxi, en multiples de nb_places. */
export interface EffetPlaces {
  reservees: -1 | 0 | 1;
  occupees: -1 | 0 | 1;
}

export interface Transition {
  vers: Etat;
  acteur: Acteur;
  /** Renseigné seulement pour ANNULEE (CHECK reservation_motif_si_annulee, migration 005). */
  motif?: MotifAnnulation;
  effet: EffetPlaces;
}

const LIBERE: EffetPlaces = { reservees: -1, occupees: 0 };
const AUCUN: EffetPlaces = { reservees: 0, occupees: 0 };

/** Effet de la création [*] → DEMANDEE : RM-03, les places sont bloquées dès la demande. */
export const EFFET_CREATION: EffetPlaces = { reservees: 1, occupees: 0 };

const TABLE: Partial<Record<Etat, Partial<Record<Evenement, Transition>>>> = {
  DEMANDEE: {
    // RM-15 : acceptation manuelle. Garde [maintenant < expire_le] vérifiée par le service.
    accepter: { vers: 'ACCEPTEE', acteur: 'CHAUFFEUR', effet: AUCUN },
    // RM-03 : refus, expiration ou annulation libèrent les places tout de suite.
    refuser: { vers: 'REFUSEE', acteur: 'CHAUFFEUR', effet: LIBERE },
    expirer: { vers: 'EXPIREE', acteur: 'SYSTEME', effet: LIBERE },
    annulerClient: { vers: 'ANNULEE', acteur: 'CLIENT', motif: 'CLIENT', effet: LIBERE },
  },
  ACCEPTEE: {
    // RM-06 : passage automatique à moins de 500 m ou 2 min (détection D9d).
    approcher: { vers: 'EN_APPROCHE', acteur: 'SYSTEME', effet: AUCUN },
    // RM-08 : annulation libre jusqu'à À bord.
    annulerClient: { vers: 'ANNULEE', acteur: 'CLIENT', motif: 'CLIENT', effet: LIBERE },
    abandonner: { vers: 'ANNULEE', acteur: 'CHAUFFEUR', motif: 'CHAUFFEUR', effet: LIBERE },
    annulerSysteme: { vers: 'ANNULEE', acteur: 'SYSTEME', motif: 'SYSTEME', effet: LIBERE },
  },
  EN_APPROCHE: {
    // RM-06 : un appui du chauffeur ; les places réservées deviennent occupées.
    prendreEnCharge: { vers: 'A_BORD', acteur: 'CHAUFFEUR', effet: { reservees: -1, occupees: 1 } },
    annulerClient: { vers: 'ANNULEE', acteur: 'CLIENT', motif: 'CLIENT', effet: LIBERE },
    abandonner: { vers: 'ANNULEE', acteur: 'CHAUFFEUR', motif: 'CHAUFFEUR', effet: LIBERE },
    annulerSysteme: { vers: 'ANNULEE', acteur: 'SYSTEME', motif: 'SYSTEME', effet: LIBERE },
    // RM-07 : client absent après 2 min d'attente (état ajouté, à valider par l'encadrant).
    marquerAbsent: { vers: 'NON_PRESENTE', acteur: 'CHAUFFEUR', effet: LIBERE },
  },
  A_BORD: {
    // RM-06 : dépose détectée ou confirmée ; les places occupées se libèrent.
    deposer: { vers: 'TERMINEE', acteur: 'CHAUFFEUR', effet: { reservees: 0, occupees: -1 } },
  },
};

/** Transition déclenchée par l'événement depuis l'état, ou null si le diagramme l'interdit. */
export function transition(de: Etat, evenement: Evenement): Transition | null {
  return TABLE[de]?.[evenement] ?? null;
}

/**
 * D5c : état atteint par un événement, pour reconnaître une requête rejouée après une
 * coupure (la transition a déjà eu lieu, on renvoie l'état courant au lieu d'un 409).
 */
export function cibleDe(evenement: Evenement): { vers: Etat; motif?: MotifAnnulation } {
  for (const de of ETATS) {
    const t = transition(de, evenement);
    if (t) return { vers: t.vers, motif: t.motif };
  }
  throw new Error(`Événement inconnu : ${evenement}`);
}
