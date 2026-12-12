import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AdaptateurSocketIo, optionsCors } from './config/cors';

/** Réglages communs à main.ts et aux tests d'intégration, pour tester l'API telle qu'elle tourne. */
export function configurerApp(app: INestApplication): void {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  // 5A (D5) : CORS_ORIGINES vide ou absente, aucun en-tête CORS, ni en REST ni sur socket.io.
  const origines = app.get(ConfigService).get<string[]>('corsOrigines') ?? [];
  const cors = optionsCors(origines);
  if (cors !== false) app.enableCors(cors);
  app.useWebSocketAdapter(new AdaptateurSocketIo(app, origines));
  app.enableShutdownHooks();
}
