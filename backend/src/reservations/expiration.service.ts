import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';
import { CLE_EXPIRATIONS, ReservationsService } from './reservations.service';

export const PERIODE_ECHEANCES_MS = 1_000;
export const PERIODE_BALAYAGE_MS = 10_000;

/**
 * D2c / RM-04 / EF-37. Deux mécanismes, sans dépendance de planification :
 * 1. toutes les secondes, les échéances passées du ZSET Redis (séquence 06) ;
 * 2. toutes les 10 s, un balayage SQL des demandes échues, au cas où Redis aurait perdu
 *    une échéance (redémarrage, ZADD manqué après une coupure).
 * Plusieurs instances de l'API peuvent tourner en même temps : expirer() verrouille la
 * réservation et revérifie son état, donc une demande n'expire qu'une fois.
 */
@Injectable()
export class ExpirationService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ExpirationService.name);
  private minuteries: NodeJS.Timeout[] = [];
  private echeancesEnCours = false;
  private balayageEnCours = false;

  constructor(
    private readonly reservations: ReservationsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onApplicationBootstrap(): void {
    this.minuteries = [
      setInterval(() => void this.traiterEcheances(), PERIODE_ECHEANCES_MS),
      setInterval(() => void this.balayer(), PERIODE_BALAYAGE_MS),
    ];
    // Les minuteries ne retiennent pas le processus (arrêt propre, tests Jest).
    this.minuteries.forEach((m) => m.unref());
  }

  onModuleDestroy(): void {
    this.minuteries.forEach((m) => clearInterval(m));
    this.minuteries = [];
  }

  /** Échéances Redis passées. Un tour qui déborde n'est pas relancé en parallèle. */
  async traiterEcheances(): Promise<number> {
    if (this.echeancesEnCours) return 0;
    this.echeancesEnCours = true;
    let n = 0;
    try {
      const ids = await this.redis.zrangebyscore(CLE_EXPIRATIONS, '-inf', Date.now());
      for (const id of ids) {
        if ((await this.reservations.expirer(id)) === 'expiree') n++;
      }
    } catch (err) {
      this.logger.error(`Échéances : ${(err as Error).message}`);
    } finally {
      this.echeancesEnCours = false;
    }
    return n;
  }

  /** Balayage SQL de secours : rattrape les demandes échues absentes de Redis. */
  async balayer(): Promise<number> {
    if (this.balayageEnCours) return 0;
    this.balayageEnCours = true;
    let n = 0;
    try {
      for (const id of await this.reservations.demandesEchues()) {
        if ((await this.reservations.expirer(id)) === 'expiree') n++;
      }
    } catch (err) {
      this.logger.error(`Balayage : ${(err as Error).message}`);
    } finally {
      this.balayageEnCours = false;
    }
    return n;
  }
}
