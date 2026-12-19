import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role, UtilisateurConnecte } from './types';

export const CLE_PUBLIC = 'public';
export const CLE_ROLES = 'roles';
export const CLE_MDP_TEMPORAIRE = 'mdp-temporaire';

/** Route accessible sans jeton (inscription, connexion, santé). */
export const Public = () => SetMetadata(CLE_PUBLIC, true);

/**
 * D4 a (6-A) : route permise à un utilisateur qui n'a pas encore remplacé son mot de passe
 * temporaire (GET /moi, PATCH /moi/mot-de-passe). Toutes les autres lui répondent 403.
 */
export const PermisAvecMotDePasseTemporaire = () => SetMetadata(CLE_MDP_TEMPORAIRE, true);

/** Rôles autorisés ; sans ce décorateur, tout utilisateur connecté passe. */
export const Roles = (...roles: Role[]) => SetMetadata(CLE_ROLES, roles);

export const UtilisateurCourant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UtilisateurConnecte =>
    ctx.switchToHttp().getRequest<{ utilisateur: UtilisateurConnecte }>().utilisateur,
);
