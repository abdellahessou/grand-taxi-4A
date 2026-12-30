import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { concatMap, from, Subscription } from 'rxjs';
import { NotificationsService } from '../notifications/notifications.service';
import { DiffusionService, salleUtilisateur } from '../temps-reel/diffusion.service';
import { ClotureService, EvenementProposition } from './cloture.service';
import { PropositionsService } from './propositions.service';

/**
 * EF-88 / EF-89 : après chaque création ou fermeture, l'événement « proposition » part au client et
 * au chauffeur, chacun avec sa vue. Notification push au client à la création seulement : c'est la
 * seule étape où il doit agir, peut-être avec l'écran éteint. L'accord est annoncé au chauffeur
 * avec la réservation (NotificationsService). Un refus ou une expiration ne lui envoie pas de
 * push : il n'a rien à faire, et il conduit (ENF-09).
 */
@Injectable()
export class SuiviPropositionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SuiviPropositionsService.name);
  private abonnement: Subscription | null = null;

  constructor(
    private readonly cloture: ClotureService,
    private readonly propositions: PropositionsService,
    private readonly diffusion: DiffusionService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.abonnement = this.cloture.evenements$
      .pipe(concatMap((e) => from(this.traiterSansErreur(e))))
      .subscribe();
  }

  onModuleDestroy(): void {
    this.abonnement?.unsubscribe();
  }

  private async traiterSansErreur(e: EvenementProposition): Promise<void> {
    try {
      await this.traiter(e);
    } catch (err) {
      this.logger.error(`Proposition ${e.propositionId} : ${(err as Error).message}`);
    }
  }

  private async traiter(e: EvenementProposition): Promise<void> {
    const v = await this.propositions.vues(e.propositionId);
    // L'état relu est le plus récent : si la proposition a été fermée entre-temps, l'événement de
    // fermeture suit, et le client ne doit plus être dérangé par une notification.
    if (!v || (e.etat === 'EN_ATTENTE' && v.client.etat !== 'EN_ATTENTE')) return;
    await this.diffusion.emettre(salleUtilisateur(v.clientId), 'proposition', v.client);
    await this.diffusion.emettre(
      salleUtilisateur(v.chauffeurUtilisateurId),
      'proposition',
      v.chauffeur,
    );
    if (v.client.etat !== 'EN_ATTENTE') return;
    const n = v.client.nbPlaces;
    await this.notifications.envoyer(v.clientId, {
      titre: n === 1 ? 'Un taxi vous propose une place' : `Un taxi vous propose ${n} places`,
      corps: `Taxi n° ${v.client.numeroTaxi} · Répondez dans les ${v.client.expireDansS} s`,
      donnees: { propositionId: v.client.id, numeroTaxi: v.client.numeroTaxi },
      regroupement: v.client.id,
      expireLe: v.expireLe.toISOString(),
    });
  }
}
