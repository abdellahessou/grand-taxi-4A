import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { concatMap, from, Subscription } from 'rxjs';
import { cleResa, EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { NotificationsService } from '../notifications/notifications.service';
import { ParametresService } from '../parametres/parametres.service';
import { REDIS } from '../redis/redis.module';
import type { Etat } from '../reservations/etats';
import { EvenementReservation, ReservationsService } from '../reservations/reservations.service';
import { DiffusionService, salleSuivi, salleUtilisateur } from './diffusion.service';
import { reprisePosition } from './reprise-position';

/** D3d : états où le client reçoit la position du taxi. */
export const ETATS_SUIVI: Etat[] = ['ACCEPTEE', 'EN_APPROCHE'];

/**
 * D5d. Écoute les transitions publiées par ReservationsService après chaque COMMIT et :
 * - prévient client et chauffeur par WebSocket (« demande » pour une nouvelle demande,
 *   « reservation » pour tout changement d'état) ;
 * - abonne le client à la position du taxi en ACCEPTEE / EN_APPROCHE, et l'en retire ensuite ;
 * - efface resa:{id} quand la réservation quitte EN_APPROCHE ;
 * - envoie les notifications push (D12d).
 * concatMap traite les événements un par un, dans l'ordre : « acceptée » ne peut pas
 * arriver au client après « en approche ».
 */
@Injectable()
export class SuiviService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SuiviService.name);
  private abonnement: Subscription | null = null;

  constructor(
    private readonly reservations: ReservationsService,
    private readonly diffusion: DiffusionService,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly notifications: NotificationsService,
    private readonly parametres: ParametresService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit(): void {
    this.abonnement = this.reservations.evenements$
      .pipe(concatMap((e) => from(this.traiterSansErreur(e))))
      .subscribe();
  }

  onModuleDestroy(): void {
    this.abonnement?.unsubscribe();
  }

  /** Une erreur ici ne doit ni arrêter le flux ni remonter dans la requête qui a publié. */
  private async traiterSansErreur(e: EvenementReservation): Promise<void> {
    try {
      await this.traiter(e);
    } catch (err) {
      this.logger.error(`Suivi de ${e.reservation.id} en échec : ${(err as Error).message}`);
    }
  }

  async traiter(e: EvenementReservation): Promise<void> {
    const r = e.reservation;
    const client = salleUtilisateur(r.clientId);
    const suivi = salleSuivi(r.serviceId);

    // EF-65 (6-D) : l'immatriculation ne part que dans la salle personnelle du client.
    await this.diffusion.emettre(client, 'reservation', await this.reservations.pourClient(r));
    await this.diffusion.emettre(
      salleUtilisateur(e.chauffeurUtilisateurId),
      // EF-89 : une réservation née d'une proposition n'attend pas de réponse du chauffeur.
      e.de === null && r.etat === 'DEMANDEE' ? 'demande' : 'reservation',
      await this.reservations.pourChauffeur(r),
    );

    const suiviAvant = e.de !== null && ETATS_SUIVI.includes(e.de);
    const suiviApres = ETATS_SUIVI.includes(r.etat);
    if (suiviApres && !suiviAvant) {
      await this.diffusion.rejoindre(client, suivi);
      // Sans attendre la prochaine position (jusqu'à 5 s), le client voit le taxi tout de suite.
      const seuils = await this.parametres.seuils();
      const taxi = await this.etatTaxi.lire(r.serviceId);
      for (const [nom, charge] of taxi ? reprisePosition(taxi, seuils) : []) {
        await this.diffusion.emettre(client, nom, charge);
      }
    }
    if (suiviAvant && !suiviApres) await this.diffusion.quitter(client, suivi);
    if (e.de === 'EN_APPROCHE') await this.redis.del(cleResa(r.id));

    await this.notifications.surTransition(e);
  }
}
