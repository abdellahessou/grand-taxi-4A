/*
 * Règles pures de la recherche V1 (D8d), testées unitairement.
 */
import type { EtatTaxi } from '../etat-taxi/etat-taxi.store';
import type { Seuils } from '../parametres/parametres.service';
import { VITESSE_REPLI_M_S } from '../temps-reel/regles';

export type SourceEta = 'osrm' | 'trace';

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
  position: { lat: number; lon: number };
}

export type Exclusion = 'sans-position' | 'position-perimee' | 'autre-ligne' | 'deja-passe';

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
  if (!taxiALaStation && etat.abscisse >= abscisseClient) return 'deja-passe';
  return null;
}

/** Repli sans OSRM : distance restante le long du tracé à 20 km/h (D8d). */
export function etaParTrace(abscisseTaxi: number, abscisseClient: number): number {
  return Math.round(Math.max(0, abscisseClient - abscisseTaxi) / VITESSE_REPLI_M_S);
}

/**
 * D8d : le plus tôt arrivé d'abord ; à ETA égale, la meilleure note (un chauffeur sans note
 * passe après). Le score pondéré (attente, détour, note) est prévu en S11–S12.
 */
export function classer(candidats: Candidat[]): Candidat[] {
  return [...candidats].sort(
    (a, b) => a.etaS - b.etaS || (b.noteChauffeur ?? -1) - (a.noteChauffeur ?? -1),
  );
}
