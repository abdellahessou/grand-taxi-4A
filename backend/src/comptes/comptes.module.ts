import { Module } from '@nestjs/common';
import { ClotureModule } from '../propositions/cloture.service';
import { MoiController } from './moi.controller';
import { MoiService } from './moi.service';
import { MotDePasseTemporaireService } from './mot-de-passe-temporaire.service';

/** Partie 6-A : profil (GET/PATCH/DELETE /moi) et mots de passe temporaires (RM-20). */
@Module({
  imports: [ClotureModule],
  controllers: [MoiController],
  providers: [MoiService, MotDePasseTemporaireService],
  exports: [MotDePasseTemporaireService],
})
export class ComptesModule {}
