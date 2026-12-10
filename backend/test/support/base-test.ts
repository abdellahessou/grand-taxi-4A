/**
 * D8c : garde-fous de la base de test. Les tests d'intégration créent et suppriment des
 * données : ils ne doivent jamais tourner sur la base de développement.
 */
export function verifierUrlBaseTest(url: string | undefined): URL {
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL manquante (voir .env.example) : les tests d'intégration ont leur propre base",
    );
  }
  const u = new URL(url);
  const nom = u.pathname.replace(/^\//, '');
  if (!/^[a-z0-9_]+_test$/.test(nom)) {
    throw new Error(
      `TEST_DATABASE_URL doit viser une base dont le nom finit par _test (reçu : ${nom || 'aucun'})`,
    );
  }
  return u;
}

/** Redis : base numérotée explicite et différente de 0, celle du développement. */
export function verifierUrlRedisTest(url: string | undefined): URL {
  if (!url) throw new Error('TEST_REDIS_URL manquante (voir .env.example)');
  const u = new URL(url);
  const base = u.pathname.replace(/^\//, '');
  if (!/^[1-9]\d*$/.test(base)) {
    throw new Error(
      `TEST_REDIS_URL doit viser une base Redis numérotée à partir de 1 (reçu : ${base || '0'})`,
    );
  }
  return u;
}

export function nomBase(u: URL): string {
  return u.pathname.replace(/^\//, '');
}
