import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JetonsService } from './jetons.service';
import { CLE_MDP_TEMPORAIRE, CLE_PUBLIC, CLE_ROLES } from './decorateurs';
import { Role, UtilisateurConnecte } from './types';

interface RequeteAuth {
  headers: Record<string, string | undefined>;
  utilisateur?: UtilisateurConnecte;
}

/**
 * Garde global : toute route exige un jeton d'accès valide, sauf celles marquées @Public().
 * La vérification est sans état (signature + expiration) : un compte suspendu garde l'accès
 * jusqu'à l'expiration de son jeton (15 min au plus), limite acceptée et notée dans le README.
 */
@Injectable()
export class JwtGarde implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jetons: JetonsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    // Le WebSocket (4D) authentifie la connexion elle-même, au handshake (D3d).
    if (ctx.getType() !== 'http') return true;
    const estPublic = this.reflector.getAllAndOverride<boolean>(CLE_PUBLIC, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (estPublic) return true;

    const req = ctx.switchToHttp().getRequest<RequeteAuth>();
    const [schema, jeton] = (req.headers.authorization ?? '').split(' ');
    if (schema !== 'Bearer' || !jeton) {
      throw new UnauthorizedException("Jeton d'accès manquant");
    }
    req.utilisateur = await this.jetons.verifierAcces(jeton);
    // RM-20 / EF-51 (D4 a) : avec un mot de passe temporaire, seul son remplacement est permis.
    // La déconnexion est publique, elle reste donc possible.
    if (req.utilisateur.mdpTemp) {
      const permis = this.reflector.getAllAndOverride<boolean>(CLE_MDP_TEMPORAIRE, [
        ctx.getHandler(),
        ctx.getClass(),
      ]);
      if (!permis) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'MOT_DE_PASSE_A_CHANGER',
          message: 'Changez votre mot de passe temporaire avant de continuer',
        });
      }
    }
    return true;
  }
}

/** Garde global, après JwtGarde : compare le rôle du jeton à ceux déclarés par @Roles(). */
@Injectable()
export class RolesGarde implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.getType() !== 'http') return true;
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(CLE_ROLES, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const utilisateur = ctx.switchToHttp().getRequest<RequeteAuth>().utilisateur;
    if (!utilisateur || !roles.includes(utilisateur.role)) {
      throw new ForbiddenException('Rôle non autorisé pour cette action');
    }
    return true;
  }
}
