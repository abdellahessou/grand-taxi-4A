import { verifierUrlBaseTest, verifierUrlRedisTest } from './base-test';

/*
 * setupFiles de Jest (intégration et concurrence) : exécuté avant chaque fichier de test.
 * Redirige DATABASE_URL et REDIS_URL vers les bases de test (D8c). Les scripts lancés par
 * les tests (migrer, creer-admin) héritent de ces valeurs, et ConfigModule ne les écrase
 * pas avec celles du .env (les variables déjà présentes dans process.env sont prioritaires).
 */
process.env.DATABASE_URL = verifierUrlBaseTest(process.env.TEST_DATABASE_URL).toString();
process.env.REDIS_URL = verifierUrlRedisTest(process.env.TEST_REDIS_URL).toString();

/*
 * 4D : les tests ne dépendent pas d'un OSRM lancé sur le poste. Sans OSRM_URL, l'ETA prend le
 * repli le long du tracé, ce qui rend la détection de l'approche et le classement prévisibles.
 * Une chaîne vide (et non un delete) : ConfigModule ne remplace pas une variable déjà présente
 * par la valeur du .env. Le chemin OSRM est testé à part (osrm.spec.ts, et la recherche avec
 * OsrmService.durees remplacé).
 */
process.env.OSRM_URL = '';
