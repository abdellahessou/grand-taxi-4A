import type { BatchResponse, MulticastMessage } from 'firebase-admin/messaging';
import type { DatabaseService } from '../../src/database/database.module';
import {
  EnvoiFcm,
  FcmNotificateur,
  messageFcm,
  TTL_PAR_DEFAUT_MS,
} from '../../src/notifications/fcm-notificateur';
import type { Notification } from '../../src/notifications/notificateur';

/* 5E (D1 a à D4 a) : forme des messages FCM et nettoyage des jetons morts. */

const T0 = Date.parse('2026-12-16T10:00:00Z');

const demande: Notification = {
  titre: 'Nouvelle demande',
  corps: 'Taxi n° 142 · Ouvrez l’app pour accepter ou refuser',
  donnees: { reservationId: 'r-1', etat: 'DEMANDEE', numeroTaxi: '142' },
  canal: 'demandes',
  regroupement: 'r-1',
  expireLe: '2026-12-16T10:00:30Z',
};

describe('messageFcm', () => {
  it('demande au chauffeur : TTL = temps restant avant expire_le, canal et son « demandes »', () => {
    const m = messageFcm(['j1'], demande, T0 + 12_000)!;
    expect(m.android).toEqual({
      priority: 'high',
      ttl: 18_000,
      collapseKey: 'r-1',
      notification: { channelId: 'demandes', tag: 'r-1', sound: 'demande' },
    });
    expect(m.notification).toEqual({ title: demande.titre, body: demande.corps });
    expect(m.data).toEqual(demande.donnees);
    expect(m.tokens).toEqual(['j1']);
  });

  it('échéance passée ou atteinte : rien à envoyer', () => {
    expect(messageFcm(['j1'], demande, T0 + 30_000)).toBeNull();
    expect(messageFcm(['j1'], demande, T0 + 31_000)).toBeNull();
  });

  it('sans échéance : TTL d’une heure, canal « reservations » sans son particulier', () => {
    const m = messageFcm(['j1'], {
      titre: 'Demande acceptée',
      corps: 'Taxi n° 142 · Le chauffeur vous attend sur la ligne',
      donnees: { reservationId: 'r-1', etat: 'ACCEPTEE', numeroTaxi: '142' },
      regroupement: 'r-1',
    })!;
    expect(m.android).toEqual({
      priority: 'high',
      ttl: TTL_PAR_DEFAUT_MS,
      collapseKey: 'r-1',
      notification: { channelId: 'reservations', tag: 'r-1' },
    });
  });

  it('même tag pour toutes les notifications d’une course (elles se remplacent)', () => {
    const a = messageFcm(['j'], { ...demande, expireLe: undefined, canal: undefined });
    const b = messageFcm(['j'], { ...demande, titre: 'Course terminée', expireLe: undefined });
    expect(a!.android!.notification!.tag).toBe(b!.android!.notification!.tag);
  });
});

function doublures(jetons: string[], resultats: (string | null)[]) {
  const requetes: { sql: string; params: unknown[] }[] = [];
  const db = {
    query: jest.fn(async (sql: string, params: unknown[]) => {
      requetes.push({ sql, params });
      return { rows: sql.startsWith('SELECT') ? jetons.map((j) => ({ jeton_fcm: j })) : [] };
    }),
  } as unknown as DatabaseService;
  const envoyes: MulticastMessage[] = [];
  const fcm: EnvoiFcm = {
    sendEachForMulticast: jest.fn(async (m: MulticastMessage) => {
      envoyes.push(m);
      return {
        successCount: resultats.filter((r) => r === null).length,
        failureCount: resultats.filter((r) => r !== null).length,
        responses: resultats.map((code) =>
          code === null
            ? { success: true, messageId: 'm' }
            : { success: false, error: { code, message: code } },
        ),
      } as unknown as BatchResponse;
    }),
  };
  return { db, fcm, requetes, envoyes };
}

describe('FcmNotificateur', () => {
  it('envoie à tous les appareils et supprime seulement les jetons morts (D2 a)', async () => {
    const d = doublures(
      ['ok', 'mort', 'invalide', 'panne'],
      [
        null,
        'messaging/registration-token-not-registered',
        'messaging/invalid-registration-token',
        'messaging/internal-error',
      ],
    );
    await new FcmNotificateur(d.db, d.fcm, () => T0).envoyer('u-1', demande);
    expect(d.envoyes[0]!.tokens).toEqual(['ok', 'mort', 'invalide', 'panne']);
    const suppression = d.requetes.find((r) => r.sql.startsWith('DELETE'))!;
    expect(suppression.params).toEqual([['mort', 'invalide']]);
  });

  it('aucun appareil : aucun appel à FCM', async () => {
    const d = doublures([], []);
    await new FcmNotificateur(d.db, d.fcm, () => T0).envoyer('u-1', demande);
    expect(d.fcm.sendEachForMulticast).not.toHaveBeenCalled();
  });

  it('demande déjà expirée : aucun appel à FCM', async () => {
    const d = doublures(['ok'], [null]);
    await new FcmNotificateur(d.db, d.fcm, () => T0 + 60_000).envoyer('u-1', demande);
    expect(d.fcm.sendEachForMulticast).not.toHaveBeenCalled();
  });

  it('tous les jetons valides : aucune suppression', async () => {
    const d = doublures(['a', 'b'], [null, null]);
    await new FcmNotificateur(d.db, d.fcm, () => T0).envoyer('u-1', demande);
    expect(d.requetes.some((r) => r.sql.startsWith('DELETE'))).toBe(false);
  });
});
