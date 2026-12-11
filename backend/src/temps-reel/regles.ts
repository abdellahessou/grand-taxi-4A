/*
 * Règles pures du temps réel, sans base ni Redis, testées unitairement.
 * Les seuils viennent de la table parametre (migrations 004, 007, 008).
 */
import type { Bbox } from '../lignes/geojson';
import type { Seuils } from '../parametres/parametres.service';

export interface Position {
  lat: number;
  lon: number;
  /** km/h, 0 si absente. */
  vitesse: number;
  /** Horodatage de la mesure sur le téléphone (ms depuis 1970). */
  horodatage: number;
}

/** Tolérance sur l'horloge du téléphone (D6d). */
export const AVANCE_MAX_MS = 5_000;
/** Au plus une position par seconde et par taxi (D6d). */
export const INTERVALLE_MIN_MS = 1_000;
/** Au-delà, l'ETA d'approche n'est pas demandée à OSRM (D9d). */
export const DISTANCE_ETA_APPROCHE_M = 1_000;
/** Repli de l'ETA le long du tracé : 20 km/h (D8d). */
export const VITESSE_REPLI_M_S = 20_000 / 3600;

export type Validation = { ok: true; position: Position } | { ok: false; raison: string };

/** D6d : forme, rectangle de la ville, horodatage pas dans le futur. */
export function validerPosition(brut: unknown, bbox: Bbox, maintenant: number): Validation {
  const b = (brut ?? {}) as Record<string, unknown>;
  const lat = b.lat;
  const lon = b.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !isFinite(lat) || !isFinite(lon)) {
    return { ok: false, raison: 'lat et lon numériques obligatoires' };
  }
  if (lon < bbox[0] || lat < bbox[1] || lon > bbox[2] || lat > bbox[3]) {
    return { ok: false, raison: 'position hors de la ville' };
  }
  const vitesse = b.vitesse === undefined ? 0 : b.vitesse;
  if (typeof vitesse !== 'number' || !isFinite(vitesse) || vitesse < 0 || vitesse > 200) {
    return { ok: false, raison: 'vitesse invalide (km/h, 0 à 200)' };
  }
  const horodatage = b.horodatage === undefined ? maintenant : b.horodatage;
  if (typeof horodatage !== 'number' || !Number.isInteger(horodatage)) {
    return { ok: false, raison: 'horodatage invalide (ms depuis 1970)' };
  }
  if (horodatage > maintenant + AVANCE_MAX_MS) {
    return { ok: false, raison: 'horodatage dans le futur' };
  }
  return { ok: true, position: { lat, lon, vitesse, horodatage } };
}

/** D6d : une position plus ancienne que la dernière, ou trop rapprochée, est ignorée. */
export function raisonIgnorer(
  position: Position,
  precedente: { horodatage: number; recu: number } | null,
  maintenant: number,
): 'ancienne' | 'trop-frequente' | null {
  if (!precedente) return null;
  if (position.horodatage <= precedente.horodatage) return 'ancienne';
  if (maintenant - precedente.recu < INTERVALLE_MIN_MS) return 'trop-frequente';
  return null;
}

/** D7d / RM-11 : le taxi quitte la station quand son abscisse dépasse station_rayon_m. */
export function aQuitteLaStation(
  abscisse: number,
  seuils: Pick<Seuils, 'station_rayon_m'>,
): boolean {
  return abscisse > seuils.station_rayon_m;
}

export type EtatSuivi = 'ACCEPTEE' | 'EN_APPROCHE' | 'A_BORD';

/** D9d : faut-il demander l'ETA à OSRM pour décider de l'approche ? */
export function besoinEtaApproche(
  etat: EtatSuivi,
  distancePecM: number,
  seuils: Pick<Seuils, 'approche_distance_m'>,
): boolean {
  return (
    etat === 'ACCEPTEE' &&
    distancePecM > seuils.approche_distance_m &&
    distancePecM <= DISTANCE_ETA_APPROCHE_M
  );
}

export interface ActionsDetection {
  approcher: boolean;
  debuterAttente: boolean;
  deposer: boolean;
}

/**
 * D9d / RM-06 / séquence 08, pour une réservation et une position :
 * - ACCEPTEE → EN_APPROCHE à moins de approche_distance_m, ou ETA ≤ approche_eta_s ;
 * - début de l'attente à moins de attente_distance_m (y compris juste après l'approche) ;
 * - A_BORD → TERMINEE à moins de depose_distance_m de la dépose.
 */
export function actionsDetection(
  etat: EtatSuivi,
  distancePecM: number,
  distanceDeposeM: number,
  etaS: number | null,
  seuils: Pick<
    Seuils,
    'approche_distance_m' | 'approche_eta_s' | 'attente_distance_m' | 'depose_distance_m'
  >,
): ActionsDetection {
  const approcher =
    etat === 'ACCEPTEE' &&
    (distancePecM <= seuils.approche_distance_m ||
      (etaS !== null && distancePecM <= DISTANCE_ETA_APPROCHE_M && etaS <= seuils.approche_eta_s));
  const enApproche = etat === 'EN_APPROCHE' || approcher;
  return {
    approcher,
    debuterAttente: enApproche && distancePecM <= seuils.attente_distance_m,
    deposer: etat === 'A_BORD' && distanceDeposeM <= seuils.depose_distance_m,
  };
}

export interface ActionsSurveillance {
  marquerNonAJour: boolean;
  avertir: boolean;
  retirer: boolean;
  annuler: boolean;
}

/**
 * D11d / ENF-05 / séquences 07 et 08, selon l'âge de la dernière position. Chaque étape
 * n'est faite qu'une fois (drapeaux dans le hash du taxi, remis à zéro à la position suivante).
 */
export function actionsSurveillance(
  ageS: number,
  deja: { nonAJour: boolean; averti: boolean; retire: boolean },
  seuils: Pick<
    Seuils,
    | 'position_non_a_jour_s'
    | 'avertissement_position_s'
    | 'position_retrait_s'
    | 'annulation_systeme_s'
  >,
): ActionsSurveillance {
  return {
    marquerNonAJour: ageS >= seuils.position_non_a_jour_s && !deja.nonAJour,
    avertir: ageS >= seuils.avertissement_position_s && !deja.averti,
    retirer: ageS >= seuils.position_retrait_s && !deja.retire,
    annuler: ageS >= seuils.annulation_systeme_s,
  };
}
