export type Role = 'CLIENT' | 'CHAUFFEUR' | 'ADMIN' | 'SUPPORT';
export const ROLES: Role[] = ['CLIENT', 'CHAUFFEUR', 'ADMIN', 'SUPPORT'];

/** Ce que le garde JWT attache à la requête après vérification du jeton d'accès. */
export interface UtilisateurConnecte {
  id: string;
  role: Role;
}

export interface Jetons {
  acces: string;
  refresh: string;
  accesExpireDansS: number;
}
