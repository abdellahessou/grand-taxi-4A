import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { Public } from '../auth/decorateurs';
import { DatabaseService } from '../database/database.module';
import { REDIS } from '../redis/redis.module';

export interface EtatSante {
  postgres: 'ok';
  postgis: string;
  redis: 'ok';
}

@Public()
@Controller('sante')
export class SanteController {
  constructor(
    private readonly db: DatabaseService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Utilisé par le healthcheck Docker : 200 si PostgreSQL, PostGIS et Redis répondent, sinon 503. */
  @Get()
  async verifier(): Promise<EtatSante> {
    try {
      const r = await this.db.query<{ version: string }>('SELECT postgis_lib_version() AS version');
      const pong = await this.redis.ping();
      if (pong !== 'PONG') {
        throw new Error(`Redis a répondu ${pong}`);
      }
      return { postgres: 'ok', postgis: r.rows[0].version, redis: 'ok' };
    } catch (err) {
      throw new ServiceUnavailableException(`Dépendance indisponible : ${(err as Error).message}`);
    }
  }
}
