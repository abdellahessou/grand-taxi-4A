import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role, UtilisateurConnecte } from './types';

export const CLE_PUBLIC = 'public';
export const CLE_ROLES = 'roles';

/** Route accessible sans jeton (inscription, connexion, santé). */
export const Public = () => SetMetadata(CLE_PUBLIC, true);

/** Rôles autorisés ; sans ce décorateur, tout utilisateur connecté passe. */
export const Roles = (...roles: Role[]) => SetMetadata(CLE_ROLES, roles);

export const UtilisateurCourant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UtilisateurConnecte =>
    ctx.switchToHttp().getRequest<{ utilisateur: UtilisateurConnecte }>().utilisateur,
);
