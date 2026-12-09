import { INestApplication, ValidationPipe } from '@nestjs/common';

/** Réglages communs à main.ts et aux tests d'intégration, pour tester l'API telle qu'elle tourne. */
export function configurerApp(app: INestApplication): void {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();
}
