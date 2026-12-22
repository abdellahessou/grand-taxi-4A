import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { concatMap, from, Subscription } from 'rxjs';
import { DatabaseService } from '../database/database.module';
import { cleTaxi } from '../etat-taxi/etat-taxi.store';
import { NotificationsService } from '../notifications/notifications.service';
import { REDIS } from '../redis/redis.module';
import { EvenementReservation, ReservationsService } from '../reservations/reservations.service';
import { DiffusionService, salleUtilisateur } from './diffusion.service';

/**
 * RM-16, déviation imposée (partie 6-C) : effets du passage en déviation et du retour sur le
 * tracé. La règle elle-même est dans regles.ts (etatDeviation) ; PositionsService l'applique à
 * chaque position. Chaque effet n'a lieu qu'une fois, même avec plusieurs instances de l'API :
 * HSETNX sur le drapeau « deviation » à l'entrée, HDEL qui renvoie 1 au retour.
 *
 * Pas d'annulation automatique : RM-16 ne la prévoit pas, et l'encadrant présente la déviation
 * comme rare (travaux, incendie). Les clients sont prévenus et peuvent annuler sans que cela
 * compte pour RM-08 (colonne pendant_deviation). Les demandes encore en attente restent
 * ouvertes : le chauffeur peut répondre, et elles expirent de toute façon en 30 s (D6).
 */
@Injectable()
export class DeviationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeviationService.name);
  private abonnement: Subscription | null = null;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly db: DatabaseService,
    private readonly diffusion: DiffusionService,
    private readonly notifications: NotificationsService,
    private readonly reservations: ReservationsService,
  ) {}

  /**
   * Course entre une création de réservation et l'entrée en déviation : la création lit l'état
   * du taxi avant sa transaction, et l'entrée cherche les réservations actives juste après
   * avoir posé le drapeau. Une réservation validée entre les deux échapperait aux deux
   * contrôles. Après chaque création (publiée après le COMMIT), on relit donc le drapeau : s'il
   * est posé, le client est prévenu. Si le drapeau est posé plus tard, la recherche des
   * réservations actives de entrer() voit la réservation déjà validée. Un client peut, au pire,
   * être prévenu deux fois.
   */
  onModuleInit(): void {
    this.abonnement = this.reservations.evenements$
      .pipe(concatMap((e) => from(this.apresCreation(e))))
      .subscribe();
  }

  onModuleDestroy(): void {
    this.abonnement?.unsubscribe();
  }

  private async apresCreation(e: EvenementReservation): Promise<void> {
    if (e.de !== null) return;
    try {
      const r = e.reservation;
      if (!(await this.enDeviation(r.serviceId))) return;
      await this.prevenirClient(r.serviceId, r.id, r.clientId, r.etat, true);
    } catch (err) {
      this.logger.error(`Contrôle de déviation en échec : ${(err as Error).message}`);
    }
  }

  /** Le taxi est-il en déviation ? (lu dans Redis, comme le reste de l'état vivant) */
  async enDeviation(serviceId: string): Promise<boolean> {
    return (await this.redis.hget(cleTaxi(serviceId), 'deviation')) === '1';
  }

  async entrer(serviceId: string): Promise<boolean> {
    if ((await this.redis.hsetnx(cleTaxi(serviceId), 'deviation', 1)) !== 1) return false;
    await this.prevenir(serviceId, true);
    return true;
  }

  async sortir(serviceId: string): Promise<boolean> {
    if ((await this.redis.hdel(cleTaxi(serviceId), 'deviation')) !== 1) return false;
    await this.prevenir(serviceId, false);
    return true;
  }

  /**
   * Clients des réservations actives (événement WebSocket dans leur salle personnelle, pour
   * que le client à bord le reçoive aussi) et, sauf à bord, notification push ; chauffeur :
   * événement pour le bandeau de l'app (aucun geste demandé, ENF-09).
   */
  private async prevenir(serviceId: string, entree: boolean): Promise<void> {
    const r = await this.db.query<{ id: string; etat: string; client_id: string; uid: string }>(
      `SELECT r.id, r.etat, r.client_id, ch.utilisateur_id AS uid
         FROM service_taxi s
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
         LEFT JOIN reservation r
           ON r.service_id = s.id AND r.etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')
        WHERE s.id = $1`,
      [serviceId],
    );
    if (r.rows.length === 0) return;
    await this.diffusion.emettre(salleUtilisateur(r.rows[0].uid), 'deviation', {
      serviceId,
      enDeviation: entree,
    });
    for (const x of r.rows) {
      if (x.id) await this.prevenirClient(serviceId, x.id, x.client_id, x.etat, entree);
    }
    this.logger.log(`Taxi ${serviceId} ${entree ? 'en déviation' : 'de retour sur sa ligne'}`);
  }

  private async prevenirClient(
    serviceId: string,
    reservationId: string,
    clientId: string,
    etat: string,
    entree: boolean,
  ): Promise<void> {
    await this.diffusion.emettre(
      salleUtilisateur(clientId),
      entree ? 'taxi:deviation' : 'taxi:retour-ligne',
      { serviceId, reservationId },
    );
    if (etat === 'A_BORD') return;
    await this.notifications.envoyer(clientId, {
      titre: entree ? 'Votre taxi a quitté sa ligne' : 'Votre taxi a repris sa ligne',
      corps: entree
        ? 'Travaux ou imprévu : vous pouvez annuler sans que cela compte contre vous'
        : 'Il revient vers vous sur son trajet habituel',
      donnees: { reservationId, serviceId },
      regroupement: reservationId,
    });
  }
}
