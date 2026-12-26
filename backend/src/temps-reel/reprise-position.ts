import { EtatTaxi, versDiffusion } from '../etat-taxi/etat-taxi.store';
import type { Seuils } from '../parametres/parametres.service';
import { avertissementPosition } from './regles';

/**
 * Ce qu'il faut envoyer à un client qui commence ou reprend le suivi d'un taxi (acceptation,
 * reconnexion) : la dernière position connue, PUIS l'avertissement en cours s'il y en a un.
 * La surveillance n'émet chaque avertissement qu'une fois : sans ce rappel, un client qui se
 * reconnecte pendant que le taxi est perdu ne le saurait pas (défaut n° 12).
 *
 * L'âge est calculé ici, entre deux heures du serveur, et non lu dans le drapeau
 * etat_position, qui peut avoir jusqu'à 5 s de retard (un tour de surveillance).
 * recuLe date l'avertissement : si une position plus récente arrive par un autre chemin juste
 * avant lui (autre instance, canal Redis), l'app l'ignore.
 */
export function reprisePosition(
  taxi: EtatTaxi,
  seuils: Seuils,
  maintenant = Date.now(),
): [evenement: string, charge: object][] {
  const ageS = (maintenant - taxi.lastSeen) / 1000;
  const avertissement = avertissementPosition(ageS, seuils);
  const position = versDiffusion({ ...taxi, etatPosition: avertissement ? 'non_a_jour' : 'ok' });
  if (!avertissement) return [['taxi:position', position]];
  return [
    ['taxi:position', position],
    [
      avertissement,
      { serviceId: taxi.serviceId, depuisS: Math.floor(ageS), recuLe: taxi.lastSeen },
    ],
  ];
}
