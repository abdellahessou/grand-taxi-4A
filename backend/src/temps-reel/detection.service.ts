import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import Redis from 'ioredis';
import { DatabaseService } from '../database/database.module';
import { cleResa } from '../etat-taxi/etat-taxi.store';
import { OsrmService } from '../osrm/osrm.service';
import type { Seuils } from '../parametres/parametres.service';
import { REDIS } from '../redis/redis.module';
import { ReservationsService } from '../reservations/reservations.service';
import { DiffusionService, salleUtilisateur } from './diffusion.service';
import { actionsDetection, besoinEtaApproche, EtatSuivi, Position } from './regles';

/** Le début d'attente n'a plus de sens au bout d'une heure : la clé disparaît d'elle-même. */
const DUREE_CLE_RESA_S = 3600;

@Injectable()
export class DetectionService {
  private readonly logger = new Logger(DetectionService.name);

  constructor(
    private readonly db: DatabaseService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly osrm: OsrmService,
    private readonly reservations: ReservationsService,
    private readonly diffusion: DiffusionService,
  ) {}

  /**
   * D9d. Pour chaque réservation suivie de ce taxi, compare la position aux points de prise en
   * charge et de dépose (distances géodésiques PostGIS), puis déclenche :
   * - ACCEPTEE → EN_APPROCHE (EF-40, séquence 08) ;
   * - le début de l'attente (RM-07), qui ouvre le délai avant « client absent » ;
   * - A_BORD → TERMINEE par le système (RM-06 / EF-42).
   * L'attente et la dépose vérifient aussi l'abscisse du taxi (5B-bis, regles.ts).
   * Les transitions passent par ReservationsService : même verrou, même table d'états que REST.
   */
  async surPosition(
    serviceId: string,
    p: Position,
    abscisseTaxi: number,
    seuils: Seuils,
  ): Promise<void> {
    const r = await this.db.query<{
      id: string;
      etat: EtatSuivi;
      client_id: string;
      chauffeur_uid: string;
      lon_pec: number;
      lat_pec: number;
      dist_pec: number;
      dist_dep: number;
      tolerance_depose_m: number | null;
      abscisse_pec_m: number;
      abscisse_depose_m: number;
    }>(
      `SELECT r.id, r.etat, r.client_id, ch.utilisateur_id AS chauffeur_uid,
              ST_X(r.point_prise_en_charge) AS lon_pec, ST_Y(r.point_prise_en_charge) AS lat_pec,
              ST_Distance(r.point_prise_en_charge::geography, pos::geography) AS dist_pec,
              ST_Distance(r.point_depose::geography, pos::geography) AS dist_dep,
              r.tolerance_depose_m, r.abscisse_pec_m, r.abscisse_depose_m
         FROM reservation r
         JOIN service_taxi s ON s.id = r.service_id
         JOIN chauffeur ch ON ch.id = s.chauffeur_id,
              ST_SetSRID(ST_MakePoint($2, $3), 4326) AS pos
        WHERE r.service_id = $1 AND r.etat IN ('ACCEPTEE', 'EN_APPROCHE', 'A_BORD')`,
      [serviceId, p.lon, p.lat],
    );
    for (const resa of r.rows) {
      let etaS: number | null = null;
      if (besoinEtaApproche(resa.etat, resa.dist_pec, seuils)) {
        const d = await this.osrm.durees([p], { lon: resa.lon_pec, lat: resa.lat_pec });
        etaS = d?.[0] ?? null;
      }
      // A5 / RM-17 : après « Je descends ici », tolérance propre à la réservation.
      const s = resa.tolerance_depose_m
        ? { ...seuils, depose_distance_m: resa.tolerance_depose_m }
        : seuils;
      const a = actionsDetection(resa.etat, resa.dist_pec, resa.dist_dep, etaS, s, {
        taxi: abscisseTaxi,
        pec: resa.abscisse_pec_m,
        depose: resa.abscisse_depose_m,
      });
      if (a.approcher) await this.tenter(() => this.reservations.passerEnApproche(resa.id));
      if (a.debuterAttente) {
        await this.debuterAttente(resa.id, resa.client_id, resa.chauffeur_uid, seuils);
      }
      if (a.deposer) await this.tenter(() => this.reservations.deposerAutomatiquement(resa.id));
    }
  }

  /**
   * Séquence 08 : première position à moins de attente_distance_m du point. HSETNX ne garde
   * que la première heure d'arrivée, même si plusieurs positions (ou instances) la détectent.
   */
  private async debuterAttente(
    reservationId: string,
    clientId: string,
    chauffeurUid: string,
    seuils: Seuils,
  ): Promise<void> {
    const cle = cleResa(reservationId);
    const nouveau = await this.redis.hsetnx(cle, 'attente_debut', Date.now());
    if (nouveau !== 1) return;
    await this.redis.expire(cle, DUREE_CLE_RESA_S);
    await this.diffusion.emettre(salleUtilisateur(chauffeurUid), 'attente', {
      reservationId,
      absentPossibleDansS: seuils.attente_absent_s,
    });
    await this.diffusion.emettre(salleUtilisateur(clientId), 'taxi:au-point', { reservationId });
  }

  /**
   * 409 ou 404 : la réservation a changé entre la lecture et la transition (annulation du
   * client, appui du chauffeur, autre instance). Ce n'est pas une erreur de la détection.
   */
  private async tenter(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (err) {
      if (err instanceof ConflictException || err instanceof NotFoundException) return;
      this.logger.error(`Transition automatique en échec : ${(err as Error).message}`);
    }
  }
}
