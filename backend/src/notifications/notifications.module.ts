import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { cert, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { lireIdentifiantsFirebase } from '../config/firebase';
import { DatabaseService } from '../database/database.module';
import { AppareilsController } from './appareils.controller';
import { FcmNotificateur } from './fcm-notificateur';
import { JournalNotificateur, Notificateur } from './notificateur';
import { NotificationsService } from './notifications.service';

/**
 * D12d (a) puis 5E (D1 a) : FCM si FIREBASE_IDENTIFIANTS désigne une clé de compte de
 * service, sinon le journal (tests, CI, poste sans Firebase). Le reste du code ne voit que
 * Notificateur.
 */
@Module({
  controllers: [AppareilsController],
  providers: [
    JournalNotificateur,
    {
      provide: Notificateur,
      inject: [ConfigService, DatabaseService, JournalNotificateur],
      useFactory: (
        config: ConfigService,
        db: DatabaseService,
        journal: JournalNotificateur,
      ): Notificateur => {
        const logger = new Logger('Notifications');
        const id = lireIdentifiantsFirebase(config.get<string | null>('firebaseIdentifiants'));
        if (!id) {
          logger.log('FIREBASE_IDENTIFIANTS absente : notifications écrites dans le journal');
          return journal;
        }
        // Nom d'application propre : plusieurs instances Nest dans un même processus (tests).
        const app = initializeApp(
          {
            credential: cert({
              projectId: id.project_id,
              clientEmail: id.client_email,
              privateKey: id.private_key,
            }),
          },
          `grandtaxi-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        );
        logger.log(`FCM actif (projet ${id.project_id})`);
        return new FcmNotificateur(db, getMessaging(app));
      },
    },
    NotificationsService,
  ],
  exports: [NotificationsService, JournalNotificateur],
})
export class NotificationsModule {}
