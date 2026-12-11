import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface Coord {
  lon: number;
  lat: number;
}

export const DELAI_OSRM_MS = 1_000;

/**
 * Construit l'URL du service /table d'OSRM : toutes les sources (taxis) vers une seule
 * destination (le client), en une requête (précision 2 du plan 4D).
 */
export function urlTable(base: string, sources: Coord[], destination: Coord): string {
  const points = [...sources, destination].map((c) => `${c.lon},${c.lat}`).join(';');
  const idxSources = sources.map((_, i) => i).join(';');
  return `${base}/table/v1/driving/${points}?sources=${idxSources}&destinations=${sources.length}&annotations=duration`;
}

/** durations[i][0] = durée en secondes de la source i vers la destination, ou null. */
export function lireDurees(corps: unknown, n: number): (number | null)[] {
  const c = corps as { code?: string; durations?: (number | null)[][] };
  if (c?.code !== 'Ok' || !Array.isArray(c.durations) || c.durations.length !== n) {
    throw new Error(`Réponse OSRM inattendue : ${c?.code ?? 'sans code'}`);
  }
  return c.durations.map((ligne) =>
    Array.isArray(ligne) && typeof ligne[0] === 'number' ? ligne[0] : null,
  );
}

@Injectable()
export class OsrmService {
  private readonly logger = new Logger(OsrmService.name);
  private readonly base: string | null;

  constructor(config: ConfigService) {
    this.base = config.get<string | null>('osrmUrl') ?? null;
  }

  /**
   * Durées (s) de chaque source vers la destination. Renvoie null si OSRM n'est pas configuré,
   * ne répond pas en 1 s ou répond mal : l'appelant prend alors le repli le long du tracé.
   */
  async durees(sources: Coord[], destination: Coord): Promise<(number | null)[] | null> {
    if (!this.base || sources.length === 0) return null;
    try {
      const r = await fetch(urlTable(this.base, sources, destination), {
        signal: AbortSignal.timeout(DELAI_OSRM_MS),
      });
      return lireDurees(await r.json(), sources.length);
    } catch (err) {
      this.logger.warn(`OSRM indisponible, repli sur le tracé : ${(err as Error).message}`);
      return null;
    }
  }
}

@Global()
@Module({ providers: [OsrmService], exports: [OsrmService] })
export class OsrmModule {}
