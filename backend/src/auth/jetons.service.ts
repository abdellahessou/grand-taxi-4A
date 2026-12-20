import { randomUUID } from 'node:crypto';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';
import { Jetons, Role, ROLES, UtilisateurConnecte } from './types';

interface ChargeJeton {
  sub: string;
  role: Role;
  typ: 'acces' | 'refresh';
  jti?: string;
  /** D4 a (6-A) : présent et vrai seulement pour un mot de passe temporaire. */
  mdpTemp?: boolean;
  /** Ajouté par jsonwebtoken : expiration en secondes depuis 1970. */
  exp?: number;
}

const cleRefresh = (jti: string) => `refresh:${jti}`;
const cleRefreshUtilisateur = (id: string) => `refresh-utilisateur:${id}`;

/**
 * D2a / D3a. Le jeton d'accès est un JWT court (15 min) vérifié sans état.
 * Le refresh token est aussi un JWT, mais son identifiant (jti) doit exister dans Redis :
 * chaque usage le supprime et en émet un nouveau (rotation), la déconnexion et la
 * suspension le suppriment. Un refresh token volé puis rejoué après usage est refusé.
 */
@Injectable()
export class JetonsService {
  private readonly dureeAccesS: number;
  private readonly dureeRefreshS: number;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    this.dureeAccesS = config.getOrThrow<number>('jwtAccesDureeS');
    this.dureeRefreshS = config.getOrThrow<number>('jwtRefreshDureeS');
  }

  async emettre(utilisateur: UtilisateurConnecte): Promise<Jetons> {
    const jti = randomUUID();
    const acces = await this.jwt.signAsync(
      {
        sub: utilisateur.id,
        role: utilisateur.role,
        typ: 'acces',
        ...(utilisateur.mdpTemp ? { mdpTemp: true } : {}),
      } satisfies ChargeJeton,
      { expiresIn: this.dureeAccesS },
    );
    const refresh = await this.jwt.signAsync(
      { sub: utilisateur.id, role: utilisateur.role, typ: 'refresh', jti } satisfies ChargeJeton,
      { expiresIn: this.dureeRefreshS },
    );
    await this.redis
      .multi()
      .set(cleRefresh(jti), utilisateur.id, 'EX', this.dureeRefreshS)
      .sadd(cleRefreshUtilisateur(utilisateur.id), jti)
      .expire(cleRefreshUtilisateur(utilisateur.id), this.dureeRefreshS)
      .exec();
    return { acces, refresh, accesExpireDansS: this.dureeAccesS };
  }

  async verifierAcces(jeton: string): Promise<UtilisateurConnecte> {
    const charge = await this.decoder(jeton);
    if (charge.typ !== 'acces') throw new UnauthorizedException("Jeton d'accès invalide");
    return { id: charge.sub, role: charge.role, ...(charge.mdpTemp ? { mdpTemp: true } : {}) };
  }

  /**
   * 4D-2 : même contrôle que verifierAcces, avec l'heure d'expiration du jeton (ms). La
   * passerelle WebSocket s'en sert pour fermer la connexion quand le jeton expire.
   */
  async verifierAccesAvecExpiration(
    jeton: string,
  ): Promise<{ utilisateur: UtilisateurConnecte; expireLe: number }> {
    const charge = await this.decoder(jeton);
    if (charge.typ !== 'acces' || typeof charge.exp !== 'number') {
      throw new UnauthorizedException("Jeton d'accès invalide");
    }
    // D4 a (6-A) : pas de temps réel avant le remplacement du mot de passe temporaire.
    if (charge.mdpTemp) {
      throw new UnauthorizedException('Changez votre mot de passe temporaire avant de continuer');
    }
    return { utilisateur: { id: charge.sub, role: charge.role }, expireLe: charge.exp * 1000 };
  }

  /**
   * Consomme un refresh token : GETDEL est atomique, donc deux appels simultanés avec le
   * même jeton ne peuvent pas obtenir chacun une nouvelle paire.
   */
  async consommerRefresh(jeton: string): Promise<UtilisateurConnecte> {
    const charge = await this.decoder(jeton);
    if (charge.typ !== 'refresh' || !charge.jti) {
      throw new UnauthorizedException('Refresh token invalide');
    }
    const proprietaire = await this.redis.getdel(cleRefresh(charge.jti));
    await this.redis.srem(cleRefreshUtilisateur(charge.sub), charge.jti);
    if (proprietaire !== charge.sub) {
      throw new UnauthorizedException('Refresh token déjà utilisé ou révoqué');
    }
    return { id: charge.sub, role: charge.role };
  }

  /** Déconnexion : idempotente, un jeton invalide ou déjà révoqué ne lève pas d'erreur. */
  async revoquer(jeton: string): Promise<void> {
    try {
      const charge = await this.decoder(jeton);
      if (charge.jti) {
        await this.redis.del(cleRefresh(charge.jti));
        await this.redis.srem(cleRefreshUtilisateur(charge.sub), charge.jti);
      }
    } catch {
      return;
    }
  }

  /** Suspension (EF-32) : supprime tous les refresh tokens de l'utilisateur. */
  async revoquerTout(utilisateurId: string): Promise<void> {
    const jtis = await this.redis.smembers(cleRefreshUtilisateur(utilisateurId));
    const multi = this.redis.multi();
    for (const jti of jtis) multi.del(cleRefresh(jti));
    multi.del(cleRefreshUtilisateur(utilisateurId));
    await multi.exec();
  }

  private async decoder(jeton: string): Promise<ChargeJeton> {
    try {
      const charge = await this.jwt.verifyAsync<ChargeJeton>(jeton);
      if (typeof charge.sub !== 'string' || !ROLES.includes(charge.role)) {
        throw new Error('charge incomplète');
      }
      return charge;
    } catch {
      throw new UnauthorizedException('Jeton invalide ou expiré');
    }
  }
}
