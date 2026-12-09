import { Module } from '@nestjs/common';
import { LignesController } from './lignes.controller';
import { LignesService } from './lignes.service';

@Module({
  controllers: [LignesController],
  providers: [LignesService],
})
export class LignesModule {}
