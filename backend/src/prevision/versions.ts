/**
 * EF-45 (6-E) : valeurs de prevision_demande.version_modele. Les deux références sont écrites à
 * côté du modèle, sous leur propre version, pour être comparées à lui sur les mêmes créneaux.
 * Toute lecture de la table filtre sur une version : additionner les trois n'aurait pas de sens.
 */
export const VERSION_MODELE = 'poisson-v1';
/** Moyenne par ligne, jour de la semaine et heure. */
export const VERSION_REFERENCE_JOUR = 'reference-jour-semaine-v1';
/** Moyenne par ligne, type de jour (ouvré, samedi, dimanche ou férié) et heure. */
export const VERSION_REFERENCE_TYPE = 'reference-type-jour-v1';
