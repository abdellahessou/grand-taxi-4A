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

/**
 * RM-11, modifiée par l'encadrant (6-0) : un client est « à la station » d'une ligne quand il
 * se trouve à moins de station_rayon_m du premier point du tracé (distance à vol d'oiseau, D1).
 * Seul un tel client voit les taxis encore à la station : le chauffeur l'a à côté de lui et
 * peut accepter tout de suite. Le même seuil sert à dire quand le taxi quitte la station.
 */
export function clientALaStation(
  distanceStationM: number,
  seuils: Pick<Seuils, 'station_rayon_m'>,
): boolean {
  return distanceStationM <= seuils.station_rayon_m;
}
/** 5B-bis, D1 (a) : recul toléré (bruit GPS, manœuvre) derrière la dernière abscisse. */
export const RECUL_MAX_M = 100;
/** 5B-bis, D1 (a) : avance minimale de la fenêtre, et vitesse maximale crédible (108 km/h). */
export const AVANCE_MIN_M = 300;
export const VITESSE_MAX_M_S = 30;

/**
 * 5B-bis : au-delà de cette distance entre la position et sa projection dans la fenêtre, le
 * taxi n'est pas dans la fenêtre (simulateur accéléré au-delà de ×10, position rejouée après
 * une coupure courte, tests qui « téléportent » le taxi) : on reprend le tracé entier, en
 * gardant l'abscisse attendue pour départager deux passages. 100 m couvre l'erreur GPS
 * (15 m) et l'écart entre deux chaussées (40 m).
 */
export const SORTIE_FENETRE_M = 100;

/** Dernière position connue du taxi, lue dans Redis avant la projection. */
export interface PositionPrecedente {
  ligneId: string;
  abscisse: number;
  /** km/h. */
  vitesse: number;
  /** Horodatage de la mesure (ms). */
  horodatage: number;
}

/** Arguments de projeter_sur_ligne pour une position du taxi (NULL : tracé entier). */
export interface FenetreTaxi {
  min: number | null;
  max: number | null;
  attendue: number | null;
}

/**
 * 5B-bis, D1 (a). Fenêtre de projection du taxi autour de sa dernière abscisse :
 * [dernière − 100 m, dernière + max(300 m, 30 m/s × Δt)], et abscisse attendue
 * = dernière + dernière vitesse × Δt, qui départage deux passages indiscernables.
 * Sans position précédente sur cette ligne, ou après plus de position_retrait_s sans
 * position, tracé entier comme au démarrage du service.
 */
export function fenetreTaxi(
  precedente: PositionPrecedente | null,
  ligneId: string,
  horodatage: number,
  seuils: Pick<Seuils, 'position_retrait_s'>,
): FenetreTaxi {
  if (!precedente || precedente.ligneId !== ligneId)
    return { min: null, max: null, attendue: null };
  const dtS = (horodatage - precedente.horodatage) / 1000;
  if (dtS < 0 || dtS > seuils.position_retrait_s) return { min: null, max: null, attendue: null };
  return {
    min: precedente.abscisse - RECUL_MAX_M,
    max: precedente.abscisse + Math.max(AVANCE_MIN_M, VITESSE_MAX_M_S * dtS),
    attendue: precedente.abscisse + (precedente.vitesse / 3.6) * dtS,
  };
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

/** Abscisses le long de la ligne : celle du taxi et celles de la réservation (5B-bis). */
export interface AbscissesDetection {
  taxi: number;
  pec: number;
  depose: number;
}

/**
 * D9d / RM-06 / séquence 08, pour une réservation et une position :
 * - ACCEPTEE → EN_APPROCHE à moins de approche_distance_m, ou ETA ≤ approche_eta_s ;
 * - début de l'attente à moins de attente_distance_m (y compris juste après l'approche) ;
 * - A_BORD → TERMINEE à moins de depose_distance_m de la dépose.
 * 5B-bis : l'arrivée au point et la dépose demandent aussi que le taxi soit arrivé à ce point
 * le long de la ligne (abscisse du taxi ≥ abscisse du point − même seuil). Sur une avenue
 * empruntée deux fois, le taxi passe à moins de 100 m d'un point situé sur l'autre chaussée
 * bien avant d'y arriver : sans cette condition, TERMINEE partirait avec le client à bord.
 * L'approche n'a pas cette condition : un déclenchement un peu tôt n'a pas de conséquence.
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
  abscisses: AbscissesDetection,
): ActionsDetection {
  const approcher =
    etat === 'ACCEPTEE' &&
    (distancePecM <= seuils.approche_distance_m ||
      (etaS !== null && distancePecM <= DISTANCE_ETA_APPROCHE_M && etaS <= seuils.approche_eta_s));
  const enApproche = etat === 'EN_APPROCHE' || approcher;
  return {
    approcher,
    debuterAttente:
      enApproche &&
      distancePecM <= seuils.attente_distance_m &&
      abscisses.taxi >= abscisses.pec - seuils.attente_distance_m,
    deposer:
      etat === 'A_BORD' &&
      distanceDeposeM <= seuils.depose_distance_m &&
      abscisses.taxi >= abscisses.depose - seuils.depose_distance_m,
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

export type AvertissementPosition = 'taxi:non-a-jour' | 'taxi:position-indisponible';

/**
 * Avertissement en cours pour un taxi dont la dernière position a ageS secondes (ENF-05, RM-18),
 * avec les mêmes seuils que la surveillance. Un seul est renvoyé, le plus grave : l'app affiche
 * déjà les deux messages quand elle reçoit « taxi:position-indisponible ».
 */
export function avertissementPosition(
  ageS: number,
  seuils: Pick<Seuils, 'position_non_a_jour_s' | 'avertissement_position_s'>,
): AvertissementPosition | null {
  if (ageS >= seuils.avertissement_position_s) return 'taxi:position-indisponible';
  return ageS >= seuils.position_non_a_jour_s ? 'taxi:non-a-jour' : null;
}

/** RM-16 (6-C) : état « hors tracé » gardé dans le hash du taxi entre deux positions. */
export interface EtatHorsTrace {
  /** Heure de réception (ms) de la première position hors corridor, null sur le tracé. */
  horsTraceDepuis: number | null;
  deviation: boolean;
}

export interface DecisionDeviation extends EtatHorsTrace {
  /** Passage en déviation à cette position (effets à faire une fois). */
  entrer: boolean;
  /** Retour sur le tracé après une déviation (effets à faire une fois). */
  sortir: boolean;
  /** Position hors corridor : l'abscisse ne bouge pas et la détection est suspendue. */
  geler: boolean;
}

/**
 * RM-16, déviation imposée (partie 6-C). Un taxi à plus de corridor_m de son tracé (distance
 * au tracé entier) depuis au moins deviation_s est « en déviation » ; il redevient normal à la
 * première position revenue dans le corridor. La durée se mesure avec l'heure de réception du
 * serveur (comme la surveillance) : une position perdue n'interrompt pas le compte.
 * Dès la première position hors corridor, avant même deviation_s, l'abscisse est gelée : la
 * projection d'un point loin du tracé n'a pas de sens et pourrait sauter vers un autre passage.
 * Exemption (station, ou terminus passé sans réservation active) : pas de détection.
 */
export function etatDeviation(
  distanceM: number,
  precedent: EtatHorsTrace,
  maintenant: number,
  seuils: Pick<Seuils, 'corridor_m' | 'deviation_s'>,
  exempte = false,
): DecisionDeviation {
  if (exempte || distanceM <= seuils.corridor_m) {
    return {
      horsTraceDepuis: null,
      deviation: false,
      entrer: false,
      sortir: precedent.deviation,
      geler: false,
    };
  }
  const depuis = precedent.horsTraceDepuis ?? maintenant;
  const deviation = maintenant - depuis >= seuils.deviation_s * 1000;
  return {
    horsTraceDepuis: depuis,
    deviation,
    entrer: deviation && !precedent.deviation,
    sortir: false,
    geler: true,
  };
}

/**
 * RM-16 : pas de détection à la station (positions de stations approximatives, HR-10) ni après
 * le terminus quand le taxi n'a plus de réservation active (il fait demi-tour ou rentre).
 */
export function exempteDeDeviation(
  aLaStation: boolean,
  abscisse: number,
  longueurM: number,
  reservationActive: boolean,
  seuils: Pick<Seuils, 'terminus_distance_m'>,
): boolean {
  if (aLaStation) return true;
  return !reservationActive && abscisse >= longueurM - seuils.terminus_distance_m;
}

/** RM-07 : secondes avant que « client absent » soit possible, 0 si l'attente est finie. */
export function absentPossibleDansS(
  debutAttente: number,
  maintenant: number,
  s: Pick<Seuils, 'attente_absent_s'>,
): number {
  return Math.max(0, Math.ceil((debutAttente + s.attente_absent_s * 1000 - maintenant) / 1000));
}
