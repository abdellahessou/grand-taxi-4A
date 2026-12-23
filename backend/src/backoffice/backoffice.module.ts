import { Module } from '@nestjs/common';
import { BackofficeController } from './backoffice.controller';
import { BackofficeService } from './backoffice.service';
import { CarteService } from './carte.service';
import { PrevisionService } from './prevision.service';

/** Partie 5D : routes du back-office ajoutées à celles d'AdminController (4B). */
@Module({
  controllers: [BackofficeController],
  providers: [BackofficeService, CarteService, PrevisionService],
})
export class BackofficeModule {}
