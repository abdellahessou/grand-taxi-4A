import type { ReactNode } from 'react';
import { Avatar, initiales } from './Avatar';
import { nomComplet, telephoneLisible, type Personne } from './format';

/**
 * Personne dans une liste : initiales, nom et téléphone. Sans nom, le téléphone prend la première
 * ligne. [detail] remplace le téléphone de la deuxième ligne (la moyenne d'un chauffeur, par exemple).
 */
export function Identite({
  personne,
  detail,
  sansAvatar = false,
}: {
  personne: Personne;
  detail?: ReactNode;
  /** Pour une seconde personne sur la même ligne : un seul rond suffit. */
  sansAvatar?: boolean;
}) {
  const nom = nomComplet(personne);
  const telephone = personne.telephone ? telephoneLisible(personne.telephone) : 'compte supprimé';
  const seconde = detail ?? (nom ? telephone : null);
  return (
    <span className="identite">
      {!sansAvatar && <Avatar texte={initiales(personne.prenom, personne.nom)} />}
      <span>
        <span className={nom ? 'nom' : 'nom numero'}>{nom || telephone}</span>
        {seconde && <span className="detail">{seconde}</span>}
      </span>
    </span>
  );
}
