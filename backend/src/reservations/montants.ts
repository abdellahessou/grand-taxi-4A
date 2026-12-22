import { ETATS_PRIX_DU } from './etats';

const SQL_PRIX_DU = `(${ETATS_PRIX_DU.map((e) => `'${e}'`).join(', ')})`;

/**
 * Colonnes SQL des deux montants d'une réservation, partagées par l'historique du client et le
 * détail d'un service du chauffeur pour que la règle RM-23 ne soit écrite qu'une fois :
 * - montantDh : prix annoncé à la réservation (places × tarif figé, 6-B), dans tous les états ;
 * - montantDuDh : ce que le client doit, égal à montantDh dès À bord, 0 s'il n'est pas monté.
 *
 * @param r alias de la table reservation dans la requête
 */
export const sqlMontants = (r: string): string =>
  `(${r}.nb_places * ${r}.tarif_place_dh)::float AS "montantDh",
  (CASE WHEN ${r}.etat IN ${SQL_PRIX_DU} THEN ${r}.nb_places * ${r}.tarif_place_dh
        ELSE 0 END)::float AS "montantDuDh"`;
