import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration, { validerEnvironnement } from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { RedisModule } from './redis/redis.module';
import { SanteController } from './sante/sante.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Le .env est à la racine du dépôt ; dans Docker, compose fournit les variables.
      envFilePath: ['../.env'],
      load: [configuration],
      validate: validerEnvironnement,
    }),
    DatabaseModule,
    RedisModule,
  ],
  controllers: [SanteController],
})
export class AppModule {}
