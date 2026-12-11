import { Global, Injectable, Module } from '@nestjs/common';
import { DatabaseService } from '../database/database.module';

/** Seuils de la table parametre utilisés par le temps réel (migrations 004, 007 et 008). */
export interface Seuils {
  corridor_m: number;
  station_rayon_m: number;
  arret_vitesse_kmh: number;
  approche_distance_m: number;
  approche_eta_s: number;
  depose_distance_m: number;
  attente_distance_m: number;
  attente_absent_s: number;
  position_non_a_jour_s: number;
  position_retrait_s: number;
  avertissement_position_s: number;
  annulation_systeme_s: number;
}

const DUREE_CACHE_MS = 5_000;

/**
 * EF-29 : les seuils sont lus en base, avec un cache de 5 s. Les positions arrivent toutes les
 * 5 s par taxi : sans cache, chaque position relirait la table. Un seuil modifié par
 * l'administrateur s'applique donc au plus 5 s plus tard.
 */
@Injectable()
export class ParametresService {
  private cache: { valeurs: Seuils; lu: number } | null = null;

  constructor(private readonly db: DatabaseService) {}

  async seuils(): Promise<Seuils> {
    if (this.cache && Date.now() - this.cache.lu < DUREE_CACHE_MS) return this.cache.valeurs;
    const r = await this.db.query<{ cle: string; valeur: string }>(
      'SELECT cle, valeur FROM parametre',
    );
    const valeurs = Object.fromEntries(
      r.rows.map((x) => [x.cle, Number(x.valeur)]),
    ) as unknown as Seuils;
    this.cache = { valeurs, lu: Date.now() };
    return valeurs;
  }

  /** Après une modification (tests, futur écran d'administration). */
  invalider(): void {
    this.cache = null;
  }
}

@Global()
@Module({ providers: [ParametresService], exports: [ParametresService] })
export class ParametresModule {}
