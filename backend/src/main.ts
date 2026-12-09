import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configurerApp } from './app.setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  // Validation des DTO et fermeture propre du pool PostgreSQL et de Redis à l'arrêt.
  configurerApp(app);
  await app.listen(app.get(ConfigService).getOrThrow<number>('port'));
}

void bootstrap();
