import { Module } from '@nestjs/common';
import { AppareilsController } from './appareils.controller';
import { JournalNotificateur, Notificateur } from './notificateur';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [AppareilsController],
  providers: [
    JournalNotificateur,
    // D12d (a) : en étape 5, seule cette ligne change (adaptateur FCM).
    { provide: Notificateur, useExisting: JournalNotificateur },
    NotificationsService,
  ],
  exports: [NotificationsService, JournalNotificateur],
})
export class NotificationsModule {}
