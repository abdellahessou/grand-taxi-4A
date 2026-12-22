import type { Role } from '../api/client';

/**
 * Entrées du menu selon le rôle (HR-9 / P5) : le support voit la modération, l'administrateur
 * voit tout (il hérite des droits du support, diagramme 02). L'API refuse de toute façon une
 * route hors du rôle (403) : le menu n'est pas une sécurité, il évite seulement les impasses.
 */
export interface EntreeMenu {
  chemin: string;
  libelle: string;
  roles: Role[];
}

export const MENU: EntreeMenu[] = [
  { chemin: '/chauffeurs', libelle: 'Chauffeurs', roles: ['ADMIN'] },
  { chemin: '/carte', libelle: 'Carte en direct', roles: ['ADMIN'] },
  { chemin: '/echeances', libelle: 'Échéances', roles: ['ADMIN'] },
  { chemin: '/lignes', libelle: 'Lignes et villes', roles: ['ADMIN'] },
  { chemin: '/parametres', libelle: 'Paramètres', roles: ['ADMIN'] },
  { chemin: '/statistiques', libelle: 'Statistiques', roles: ['ADMIN'] },
  { chemin: '/signalements', libelle: 'Signalements', roles: ['ADMIN', 'SUPPORT'] },
  { chemin: '/comptes', libelle: 'Comptes', roles: ['ADMIN', 'SUPPORT'] },
  { chemin: '/evaluations', libelle: 'Évaluations', roles: ['ADMIN', 'SUPPORT'] },
  { chemin: '/annulations', libelle: 'Annulations répétées', roles: ['ADMIN', 'SUPPORT'] },
  // 6-B : en dernier, pour que la première entrée reste la page d'accueil du rôle.
  { chemin: '/profil', libelle: 'Mon profil', roles: ['ADMIN', 'SUPPORT'] },
];

export const menuPour = (role: Role) => MENU.filter((e) => e.roles.includes(role));
