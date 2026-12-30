import { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

/*
 * 5A (D5). CORS pour le REST et pour socket.io, piloté par une seule variable :
 *   CORS_ORIGINES=http://localhost:5580,http://localhost:5173
 * Vide ou absente : CORS désactivé partout (aucun en-tête Access-Control-*), ce qui est le
 * cas en production et dans Docker. Les apps Android n'en ont pas besoin : seul un navigateur
 * applique CORS (Flutter sur Chrome pendant le développement, plus tard le back-office React).
 * L'authentification passe par le jeton Bearer, pas par un cookie : credentials reste à false.
 */

/** Origine exacte : schéma http(s), hôte, port facultatif, sans chemin ni joker. */
const ORIGINE = /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i;

/**
 * Lit CORS_ORIGINES. Renvoie une liste vide si la variable est vide ou absente.
 * Refuse « * » et toute valeur qui n'est pas une origine exacte : une faute de frappe
 * empêche le démarrage au lieu d'ouvrir l'API à tout le monde.
 */
export function lireOriginesCors(valeur: unknown): string[] {
  if (typeof valeur !== 'string' || valeur.trim() === '') return [];
  const origines = valeur
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
  for (const o of origines) {
    if (!ORIGINE.test(o)) {
      throw new Error(
        `CORS_ORIGINES invalide : « ${o} ». Attendu : origines exactes séparées par des virgules, ` +
          'par exemple http://localhost:5580 (pas de « * », pas de chemin, pas de / final)',
      );
    }
  }
  return [...new Set(origines)];
}

/** Options CORS communes au REST (enableCors) et à socket.io (engine.io), ou false. */
export function optionsCors(origines: string[]) {
  if (origines.length === 0) return false as const;
  return {
    origin: origines,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    credentials: false,
  };
}

/**
 * Adaptateur socket.io qui impose la configuration CORS de CORS_ORIGINES, quelle que soit
 * l'option cors du décorateur @WebSocketGateway. Les options du décorateur sont lues à
 * l'import du fichier, avant que ConfigModule n'ait chargé le .env : on ne peut pas y mettre
 * la variable, d'où ce passage par l'adaptateur, appelé après le chargement de la config.
 */
export class AdaptateurSocketIo extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origines: string[],
  ) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    const cors = optionsCors(this.origines);
    return super.createIOServer(port, {
      ...(options ?? {}),
      cors: cors === false ? undefined : cors,
    } as ServerOptions) as Server;
  }
}
