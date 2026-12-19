export type Role = 'CLIENT' | 'CHAUFFEUR' | 'ADMIN' | 'SUPPORT';
export const ROLES: Role[] = ['CLIENT', 'CHAUFFEUR', 'ADMIN', 'SUPPORT'];

/** Ce que le garde JWT attache à la requête après vérification du jeton d'accès. */
export interface UtilisateurConnecte {
  id: string;
  role: Role;
  /**
   * RM-20 / EF-51 (D4 a) : vrai tant que l'utilisateur n'a pas remplacé son mot de passe
   * temporaire. La garde globale ne laisse alors passer que les routes marquées
   * @PermisAvecMotDePasseTemporaire().
   */
  mdpTemp?: boolean;
}

export interface Jetons {
  acces: string;
  refresh: string;
  accesExpireDansS: number;
}
