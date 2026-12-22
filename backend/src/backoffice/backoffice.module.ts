import { Module } from '@nestjs/common';
import { BackofficeController } from './backoffice.controller';
import { BackofficeService } from './backoffice.service';
import { CarteService } from './carte.service';

/** Partie 5D : routes du back-office ajoutées à celles d'AdminController (4B). */
@Module({
  controllers: [BackofficeController],
  providers: [BackofficeService, CarteService],
})
export class BackofficeModule {}
