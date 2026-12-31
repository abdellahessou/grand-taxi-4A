import { Controller, Get, Global, Injectable, Module } from '@nestjs/common';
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
  terminus_distance_m: number;
  /** RM-22 (6-A, migration 016) : alerte d'échéance, en jours. */
  alerte_echeance_j: number;
  /** D6 a (6-A, migration 016) : validité d'un mot de passe temporaire, en heures. */
  mdp_temporaire_duree_h: number;
  /** RM-09 (6-C, migration 018) : marche maximale de la descente à la destination, en m. */
  marche_max_m: number;
  /** RM-16 (6-C, migration 018) : durée hors corridor avant la déviation, en s. */
  deviation_s: number;
  /** EF-86 (migration 020) : durée d'une attente sans renouvellement, en s. */
  attente_client_s: number;
  /** RM-28 (migration 020) : délai du même chauffeur après un refus du client, en s. */
  proposition_delai_refus_s: number;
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

/**
 * A6 (5B) : seuils dont les apps ont besoin. Liste blanche : seules ces clés sortent, jamais la
 * table entière (délais d'expiration, seuils de détection et de surveillance restent internes).
 * - corridor_m : l'app client refuse un départ trop loin de toute ligne (D1 b) ;
 * - marche_max_m : l'app client accepte une destination jusqu'à cette distance d'un tracé (RM-09) ;
 * - position_mouvement_s, position_arret_s : cadence d'envoi de l'app chauffeur (ENF-04, 5C) ;
 * - arret_vitesse_kmh : en dessous, le taxi est « à l'arrêt » ; l'app chauffeur choisit sa
 *   cadence (position_arret_s) et ne montre l'abandon d'une course qu'à l'arrêt (5C) ;
 * - station_rayon_m : la carte du client explique pourquoi un taxi à la station ne peut pas être
 *   demandé par un client qui est ailleurs (RM-11, EF-84) ;
 * - terminus_distance_m : l'app chauffeur ne montre le bouton du terminus qu'à cette distance de
 *   la fin du tracé (D6 a, 5C).
 */
export const CLES_PUBLIQUES = [
  'corridor_m',
  'marche_max_m',
  'station_rayon_m',
  'position_mouvement_s',
  'position_arret_s',
  'arret_vitesse_kmh',
  'terminus_distance_m',
] as const;

export type ParametresPublics = Record<(typeof CLES_PUBLIQUES)[number], number>;

@Controller('parametres')
export class ParametresController {
  constructor(private readonly db: DatabaseService) {}

  /** Tout utilisateur connecté (pas de @Public, pas de @Roles). */
  @Get('publics')
  async publics(): Promise<ParametresPublics> {
    const r = await this.db.query<{ cle: string; valeur: string }>(
      'SELECT cle, valeur FROM parametre WHERE cle = ANY($1)',
      [CLES_PUBLIQUES],
    );
    return Object.fromEntries(r.rows.map((x) => [x.cle, Number(x.valeur)])) as ParametresPublics;
  }
}

@Global()
@Module({
  controllers: [ParametresController],
  providers: [ParametresService],
  exports: [ParametresService],
})
export class ParametresModule {}
