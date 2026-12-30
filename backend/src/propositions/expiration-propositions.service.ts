import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';
import { PERIODE_BALAYAGE_MS, PERIODE_ECHEANCES_MS } from '../reservations/expiration.service';
import { CLE_EXPIRATIONS_PROPOSITIONS } from './cloture.service';
import { PropositionsService } from './propositions.service';

/**
 * RM-26 : expiration des propositions, avec les deux mécanismes des demandes (D2c) : les échéances
 * du ZSET Redis chaque seconde, et un balayage SQL toutes les 10 s si Redis en a perdu une ou si
 * l'API a redémarré. Le ZSET est séparé de celui des demandes, qui contient des identifiants de
 * réservation. expirer() revérifie l'état sous verrou : les places ne sont rendues qu'une fois.
 */
@Injectable()
export class ExpirationPropositionsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ExpirationPropositionsService.name);
  private minuteries: NodeJS.Timeout[] = [];
  private enCours = false;

  constructor(
    private readonly propositions: PropositionsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onApplicationBootstrap(): void {
    this.minuteries = [
      setInterval(() => void this.traiterEcheances(), PERIODE_ECHEANCES_MS),
      setInterval(() => void this.balayer(), PERIODE_BALAYAGE_MS),
    ];
    this.minuteries.forEach((m) => m.unref());
  }

  onModuleDestroy(): void {
    this.minuteries.forEach((m) => clearInterval(m));
    this.minuteries = [];
  }

  traiterEcheances(): Promise<number> {
    return this.expirer(() =>
      this.redis.zrangebyscore(CLE_EXPIRATIONS_PROPOSITIONS, '-inf', Date.now()),
    );
  }

  balayer(): Promise<number> {
    return this.expirer(() => this.propositions.echues());
  }

  /** Un tour qui déborde n'est pas doublé ; le suivant reprendra les propositions restantes. */
  private async expirer(lire: () => Promise<string[]>): Promise<number> {
    if (this.enCours) return 0;
    this.enCours = true;
    let n = 0;
    try {
      for (const id of await lire()) {
        if ((await this.propositions.expirer(id)) === 'expiree') n++;
      }
    } catch (err) {
      this.logger.error(`Expiration des propositions : ${(err as Error).message}`);
    } finally {
      this.enCours = false;
    }
    return n;
  }
}
