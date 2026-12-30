import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { CreationChauffeurService } from './creation-chauffeur.service';
import { ClotureModule } from '../propositions/cloture.service';
import { ComptesModule } from '../comptes/comptes.module';

@Module({
  imports: [ComptesModule, ClotureModule],
  controllers: [AdminController],
  providers: [AdminService, CreationChauffeurService],
})
export class ChauffeursModule {}
