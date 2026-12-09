import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  // Ferme proprement le pool PostgreSQL et Redis quand Docker arrête le conteneur.
  app.enableShutdownHooks();
  await app.listen(app.get(ConfigService).getOrThrow<number>('port'));
}

void bootstrap();
