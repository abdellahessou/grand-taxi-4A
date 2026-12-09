export interface Configuration {
  port: number;
  databaseUrl: string;
  redisUrl: string;
}

/**
 * Contrôle les variables d'environnement au démarrage : l'API refuse de démarrer
 * avec une configuration incomplète plutôt que d'échouer à la première requête.
 */
export function validerEnvironnement(env: Record<string, unknown>): Record<string, unknown> {
  const manquantes = ['DATABASE_URL', 'REDIS_URL'].filter(
    (cle) => typeof env[cle] !== 'string' || (env[cle] as string).length === 0,
  );
  if (manquantes.length > 0) {
    throw new Error(`Variables d'environnement manquantes : ${manquantes.join(', ')}`);
  }
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`PORT invalide : ${String(env.PORT)}`);
  }
  return env;
}

export default (): Configuration => ({
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL as string,
  redisUrl: process.env.REDIS_URL as string,
});
