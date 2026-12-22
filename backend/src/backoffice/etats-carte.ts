import type { Seuils } from '../parametres/parametres.service';

/*
 * EF-70 (6-D) : états d'un taxi sur la carte en direct. Fonctions pures, sans base ni Redis.
 */

export type EtatCarte = 'NON_A_JOUR' | 'EN_DEVIATION' | 'A_LA_STATION' | 'PLEIN' | 'EN_ROUTE';

export interface FaitsTaxi {
  /** Âge de la dernière position, en s ; null si Redis n'a aucune position pour ce service. */
  agePositionS: number | null;
  enDeviation: boolean;
  aLaStation: boolean;
  placesLibres: number;
}

/**
 * Tous les états vrais du taxi, du plus prioritaire au moins prioritaire. Le premier donne le
 * marqueur, la liste entière va dans la fiche : un taxi plein et en déviation est montré « en
 * déviation », et la fiche dit aussi « plein ». « Position non à jour » passe avant tout : sans
 * position récente, le reste n'est plus sûr. EN_ROUTE est l'état par défaut.
 */
export function etatsCarte(
  t: FaitsTaxi,
  seuils: Pick<Seuils, 'position_non_a_jour_s'>,
): [EtatCarte, ...EtatCarte[]] {
  const etats: EtatCarte[] = [];
  if (t.agePositionS === null || t.agePositionS >= seuils.position_non_a_jour_s) {
    etats.push('NON_A_JOUR');
  }
  if (t.enDeviation) etats.push('EN_DEVIATION');
  if (t.aLaStation) etats.push('A_LA_STATION');
  if (t.placesLibres <= 0) etats.push('PLEIN');
  const [premier, ...autres] = etats;
  return premier === undefined ? ['EN_ROUTE'] : [premier, ...autres];
}
