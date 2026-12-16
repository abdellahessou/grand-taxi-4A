import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.module';

/** 5E (D4 a) : canaux Android créés par l'app. « demandes » sonne avec demande.wav. */
export type Canal = 'demandes' | 'reservations';

export interface Notification {
  titre: string;
  corps: string;
  /** Données lues par l'app quand l'utilisateur touche la notification (ex. reservationId). */
  donnees: Record<string, string>;
  /** Canal Android ; « reservations » par défaut. */
  canal?: Canal;
  /**
   * 5E : les notifications d'une même course se remplacent (tag Android et collapse_key FCM).
   * En général l'id de la réservation.
   */
  regroupement?: string;
  /**
   * 5E : au-delà, la notification n'a plus de sens (demande expirée) : FCM ne la livre plus
   * (android.ttl = temps restant) et elle n'est pas envoyée si l'échéance est passée.
   */
  expireLe?: string;
}

/**
 * D12d (a) : point d'extension des notifications push. L'étape 5 fournira un adaptateur
 * firebase-admin (FCM) ; en 4D, l'adaptateur « journal » écrit dans les logs. Le reste du code
 * ne dépend que de cette classe abstraite, donc le changement d'adaptateur ne touche qu'un module.
 */
export abstract class Notificateur {
  abstract envoyer(utilisateurId: string, n: Notification): Promise<void>;
}

export interface NotificationJournalisee extends Notification {
  utilisateurId: string;
  /** Nombre d'appareils enregistrés (POST /appareils) qui l'auraient reçue par FCM. */
  appareils: number;
  le: number;
}

const TAILLE_HISTORIQUE = 200;

@Injectable()
export class JournalNotificateur extends Notificateur {
  private readonly logger = new Logger('Notifications');
  /** Les 200 dernières notifications, pour les tests et la démo. */
  readonly historique: NotificationJournalisee[] = [];

  constructor(private readonly db: DatabaseService) {
    super();
  }

  async envoyer(utilisateurId: string, n: Notification): Promise<void> {
    const r = await this.db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM appareil_notification WHERE utilisateur_id = $1',
      [utilisateurId],
    );
    const appareils = r.rows[0].n;
    this.historique.push({ ...n, utilisateurId, appareils, le: Date.now() });
    if (this.historique.length > TAILLE_HISTORIQUE) this.historique.shift();
    this.logger.log(`→ ${utilisateurId} (${appareils} appareil(s)) : ${n.titre} | ${n.corps}`);
  }
}
