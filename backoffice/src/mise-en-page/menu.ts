import type { Role } from '../api/client';
import type { NomIcone } from '../commun/Icone';

/**
 * Entrées du menu selon le rôle (HR-9 / P5) : le support voit la modération, l'administrateur
 * voit tout (il hérite des droits du support, diagramme 02). L'API refuse de toute façon une
 * route hors du rôle (403) : le menu n'est pas une sécurité, il évite seulement les impasses.
 */
export interface EntreeMenu {
  chemin: string;
  libelle: string;
  icone: NomIcone;
  roles: Role[];
}

export interface GroupeMenu {
  titre: string;
  entrees: EntreeMenu[];
}

const ADMIN: Role[] = ['ADMIN'];
const TOUS: Role[] = ['ADMIN', 'SUPPORT'];

const GROUPES: GroupeMenu[] = [
  {
    titre: 'Exploitation',
    entrees: [
      { chemin: '/carte', libelle: 'Carte en direct', icone: 'carte', roles: ADMIN },
      { chemin: '/statistiques', libelle: 'Statistiques', icone: 'statistiques', roles: ADMIN },
    ],
  },
  {
    titre: 'Flotte',
    entrees: [
      { chemin: '/chauffeurs', libelle: 'Chauffeurs', icone: 'chauffeurs', roles: ADMIN },
      { chemin: '/echeances', libelle: 'Échéances', icone: 'echeances', roles: ADMIN },
      { chemin: '/lignes', libelle: 'Lignes et villes', icone: 'lignes', roles: ADMIN },
    ],
  },
  {
    titre: 'Modération',
    entrees: [
      { chemin: '/signalements', libelle: 'Signalements', icone: 'signalements', roles: TOUS },
      { chemin: '/comptes', libelle: 'Comptes', icone: 'comptes', roles: TOUS },
      { chemin: '/evaluations', libelle: 'Évaluations', icone: 'evaluations', roles: TOUS },
      { chemin: '/annulations', libelle: 'Annulations répétées', icone: 'annulations', roles: TOUS },
    ],
  },
  {
    titre: 'Réglages',
    entrees: [
      { chemin: '/parametres', libelle: 'Paramètres', icone: 'parametres', roles: ADMIN },
      { chemin: '/profil', libelle: 'Mon profil', icone: 'profil', roles: TOUS },
    ],
  },
];

/** Groupes du menu pour ce rôle ; un groupe sans page pour lui n'apparaît pas. */
export const groupesPour = (role: Role): GroupeMenu[] =>
  GROUPES.map((g) => ({ ...g, entrees: g.entrees.filter((e) => e.roles.includes(role)) })).filter(
    (g) => g.entrees.length > 0,
  );

/** Pages ouvertes à ce rôle, à plat. */
export const menuPour = (role: Role): EntreeMenu[] => groupesPour(role).flatMap((g) => g.entrees);

/**
 * Première page après la connexion : la validation des chauffeurs pour l'administrateur, les
 * signalements pour le support. Écrite ici, elle ne dépend plus de l'ordre du menu.
 */
export const accueil = (role: Role) => (role === 'ADMIN' ? '/chauffeurs' : '/signalements');
