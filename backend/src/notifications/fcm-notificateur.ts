import { Logger } from '@nestjs/common';
import type { BatchResponse, MulticastMessage } from 'firebase-admin/messaging';
import { DatabaseService } from '../database/database.module';
import { Notification, Notificateur } from './notificateur';

/** Ce que FcmNotificateur utilise de firebase-admin : remplaçable par un double en test. */
export interface EnvoiFcm {
  sendEachForMulticast(message: MulticastMessage): Promise<BatchResponse>;
}

/** Sans échéance, une notification de course reste utile une heure au plus. */
export const TTL_PAR_DEFAUT_MS = 3_600_000;

/** Jetons que FCM déclare définitivement invalides (D2 a) : la ligne est supprimée. */
const JETONS_MORTS = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/**
 * 5E (D1 a, D3 a) : message FCM d'une notification. notification + data : en arrière-plan,
 * Android l'affiche seul sur le canal demandé ; app ouverte, l'app ne l'affiche pas (le
 * WebSocket et les alertes sonores de 5C s'en chargent). Renvoie null si l'échéance est passée.
 */
export function messageFcm(
  jetons: string[],
  n: Notification,
  maintenant = Date.now(),
): MulticastMessage | null {
  let ttl = TTL_PAR_DEFAUT_MS;
  if (n.expireLe) {
    ttl = Date.parse(n.expireLe) - maintenant;
    if (!(ttl > 0)) return null;
  }
  const canal = n.canal ?? 'reservations';
  return {
    tokens: jetons,
    notification: { title: n.titre, body: n.corps },
    data: n.donnees,
    android: {
      priority: 'high',
      ttl,
      ...(n.regroupement ? { collapseKey: n.regroupement } : {}),
      notification: {
        channelId: canal,
        ...(n.regroupement ? { tag: n.regroupement } : {}),
        // Android 7 (sans canaux) : le son est porté par le message.
        ...(canal === 'demandes' ? { sound: 'demande' } : {}),
      },
    },
  };
}

/** D1 a : envoi par Firebase Cloud Messaging à tous les appareils de l'utilisateur. */
export class FcmNotificateur extends Notificateur {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly db: DatabaseService,
    private readonly fcm: EnvoiFcm,
    private readonly maintenant: () => number = Date.now,
  ) {
    super();
  }

  async envoyer(utilisateurId: string, n: Notification): Promise<void> {
    const r = await this.db.query<{ jeton_fcm: string }>(
      'SELECT jeton_fcm FROM appareil_notification WHERE utilisateur_id = $1',
      [utilisateurId],
    );
    if (r.rows.length === 0) return;
    const jetons = r.rows.map((x) => x.jeton_fcm);
    const message = messageFcm(jetons, n, this.maintenant());
    if (!message) {
      this.logger.debug(`Non envoyée (échéance passée) : ${n.titre}`);
      return;
    }
    const reponse = await this.fcm.sendEachForMulticast(message);
    const morts = reponse.responses
      .map((x, i) => (!x.success && x.error && JETONS_MORTS.has(x.error.code) ? jetons[i] : null))
      .filter((j): j is string => j !== null);
    if (morts.length > 0) {
      await this.db.query('DELETE FROM appareil_notification WHERE jeton_fcm = ANY($1)', [morts]);
    }
    this.logger.log(
      `→ ${utilisateurId} : ${n.titre} (${reponse.successCount}/${jetons.length} appareil(s)` +
        `${morts.length ? `, ${morts.length} jeton(s) supprimé(s)` : ''})`,
    );
  }
}
