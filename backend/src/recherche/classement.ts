/*
 * Règles pures de la recherche, testées unitairement : exclusions et ETA (V1, D8d), trajet
 * croisé (RM-09) et score à poids fixes (appariement V2, EF-40, partie 6-C).
 */
import type { EtatTaxi } from '../etat-taxi/etat-taxi.store';
import type { Seuils } from '../parametres/parametres.service';
import { VITESSE_REPLI_M_S } from '../temps-reel/regles';

export type SourceEta = 'osrm' | 'trace';

/** Point WGS 84 renvoyé aux apps. */
export interface PointGeo {
  lat: number;
  lon: number;
}

/** Détail du coût V2 (EF-40), en secondes ; renvoyé pour l'explication et le rapport. */
export interface DetailCout {
  attenteS: number;
  aBordS: number;
  marcheS: number;
  penaliteNoteS: number;
}

export interface Candidat {
  serviceId: string;
  ligneId: string;
  ligneNom: string;
  numeroTaxi: string;
  placesLibres: number;
  noteChauffeur: number | null;
  etaS: number;
  etaSource: SourceEta;
  /** Précision 1 : position reçue il y a plus de position_non_a_jour_s (taxi grisé). */
  nonAJour: boolean;
  ageS: number;
  position: PointGeo;
  /** RM-09 : point de montée et point de descente sur le tracé de la ligne du taxi. */
  pointMontee: PointGeo;
  pointDescente: PointGeo;
  /** RM-09 : marche à vol d'oiseau (HR-20) jusqu'à la montée et depuis la descente, en m. */
  marcheDepartM: number;
  marcheArriveeM: number;
  /** RM-09 : descente à plus de corridor_m de la destination (fin à pied). */
  trajetCroise: boolean;
  /** V2 : temps à bord estimé (HR-22) et coût total, en secondes. */
  aBordS: number;
  coutS: number;
  detailCout: DetailCout;
}

export type Exclusion =
  'sans-position' | 'position-perimee' | 'autre-ligne' | 'deja-passe' | 'deviation';

/**
 * Un taxi de la bonne ligne reste candidat si sa position est connue, date de moins de
 * position_retrait_s (60 s), est sur la même ligne que son service et s'il n'a pas encore
 * dépassé le client (EF-39, « le client est devant lui »). Sinon, la raison de l'exclusion.
 * RM-11 (6-0) : un taxi encore à la station n'est passé ici que pour un client à la station
 * (filtre SQL de la recherche). Le client est alors à côté du taxi, parfois un peu derrière
 * le premier point du tracé : le contrôle « déjà passé » ne s'applique pas.
 */
export function exclusion(
  etat: EtatTaxi | undefined,
  ligneId: string,
  abscisseClient: number,
  maintenant: number,
  seuils: Pick<Seuils, 'position_retrait_s'>,
  taxiALaStation = false,
): Exclusion | null {
  if (!etat) return 'sans-position';
  if (maintenant - etat.lastSeen > seuils.position_retrait_s * 1000) return 'position-perimee';
  if (etat.ligneId !== ligneId) return 'autre-ligne';
  // RM-16 (6-C) : un taxi en déviation imposée n'est proposé à personne.
  if (etat.deviation) return 'deviation';
  if (!taxiALaStation && etat.abscisse >= abscisseClient) return 'deja-passe';
  return null;
}

/** Repli sans OSRM : distance restante le long du tracé à 20 km/h (D8d). */
export function etaParTrace(abscisseTaxi: number, abscisseClient: number): number {
  return Math.round(Math.max(0, abscisseClient - abscisseTaxi) / VITESSE_REPLI_M_S);
}

/**
 * Classement V1 (D8d, RM-10) : le plus tôt arrivé d'abord ; à ETA égale, la meilleure note
 * (un chauffeur sans note passe après). Gardé pour la comparaison V1 / V2 du simulateur
 * (CLASSEMENT=v1), plus utilisé en fonctionnement normal.
 */
export function classerV1<T extends Pick<Candidat, 'etaS' | 'noteChauffeur'>>(candidats: T[]): T[] {
  return [...candidats].sort(
    (a, b) => a.etaS - b.etaS || (b.noteChauffeur ?? -1) - (a.noteChauffeur ?? -1),
  );
}

/** RM-09 : vitesse de marche (1,2 m/s, HR-20). */
export const VITESSE_MARCHE_M_S = 1.2;

/**
 * EF-40, appariement V2 : poids du coût (HR-21). L'attente et la marche comptent 1,5 fois le
 * temps à bord ; 1,5 est une valeur de départ, justifiée par l'étude de sensibilité de la
 * partie 6-C (jeux 1, 1,5 et 2). Constantes et non paramètres du back-office (D7).
 */
export interface Poids {
  attente: number;
  aBord: number;
  marche: number;
}
export const POIDS_V2: Poids = { attente: 1.5, aBord: 1, marche: 1.5 };
/** HR-21 : une étoile de moins coûte 30 s ; un chauffeur sans note compte pour 4. */
export const PENALITE_ETOILE_S = 30;
export const NOTE_NEUTRE = 4;

/**
 * RM-09 : un trajet est « croisé » quand la descente est à plus de corridor_m de la
 * destination. En dessous, il reste quelques mètres à pied, mais c'est un trajet ordinaire.
 */
export function estTrajetCroise(marcheArriveeM: number, corridorM: number): boolean {
  return marcheArriveeM > corridorM;
}

/**
 * D4 (6-C) : une ligne ne fait rien gagner si aller à pied directement est au moins aussi court
 * que marcher jusqu'au taxi puis depuis le taxi. Distances à vol d'oiseau, sans paramètre.
 */
export function faitGagner(
  distanceDirecteM: number,
  marcheDepartM: number,
  marcheArriveeM: number,
): boolean {
  return distanceDirecteM > marcheDepartM + marcheArriveeM;
}

/** HR-22 : temps à bord = distance le long du tracé à la vitesse commerciale (20 km/h). */
export function tempsABord(abscisseMontee: number, abscisseDescente: number): number {
  return Math.round(Math.max(0, abscisseDescente - abscisseMontee) / VITESSE_REPLI_M_S);
}

/**
 * EF-40 : coût d'un candidat, en secondes équivalentes de temps à bord.
 *   coût = pa × attente + pb × temps à bord + pm × marche + 30 s × (5 − note)
 * Le terme « détour imposé aux passagers » du sujet vaut zéro par construction : le taxi ne
 * fait jamais de détour (RM-09), et l'arrêt pour un nouveau client est le même quel que soit
 * le taxi choisi, donc sans effet sur l'ordre.
 */
export function detailCout(
  c: { etaS: number; aBordS: number; marcheDepartM: number; marcheArriveeM: number },
  note: number | null,
  poids: Poids = POIDS_V2,
): DetailCout & { coutS: number } {
  const marcheS = (c.marcheDepartM + c.marcheArriveeM) / VITESSE_MARCHE_M_S;
  const penaliteNoteS = PENALITE_ETOILE_S * (5 - (note ?? NOTE_NEUTRE));
  const coutS =
    poids.attente * c.etaS + poids.aBord * c.aBordS + poids.marche * marcheS + penaliteNoteS;
  return {
    attenteS: c.etaS,
    aBordS: c.aBordS,
    marcheS: Math.round(marcheS),
    penaliteNoteS: Math.round(penaliteNoteS),
    coutS: Math.round(coutS),
  };
}

/** V2 : le plus petit coût d'abord ; à coût égal, la plus petite ETA. */
export function classerV2<T extends Pick<Candidat, 'coutS' | 'etaS'>>(candidats: T[]): T[] {
  return [...candidats].sort((a, b) => a.coutS - b.coutS || a.etaS - b.etaS);
}

export type VersionClassement = 'v1' | 'v2';

export function classer(candidats: Candidat[], version: VersionClassement = 'v2'): Candidat[] {
  return version === 'v1' ? classerV1(candidats) : classerV2(candidats);
}
