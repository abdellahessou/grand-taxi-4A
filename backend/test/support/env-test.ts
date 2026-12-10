import { verifierUrlBaseTest, verifierUrlRedisTest } from './base-test';

/*
 * setupFiles de Jest (intégration et concurrence) : exécuté avant chaque fichier de test.
 * Redirige DATABASE_URL et REDIS_URL vers les bases de test (D8c). Les scripts lancés par
 * les tests (migrer, creer-admin) héritent de ces valeurs, et ConfigModule ne les écrase
 * pas avec celles du .env (les variables déjà présentes dans process.env sont prioritaires).
 */
process.env.DATABASE_URL = verifierUrlBaseTest(process.env.TEST_DATABASE_URL).toString();
process.env.REDIS_URL = verifierUrlRedisTest(process.env.TEST_REDIS_URL).toString();
