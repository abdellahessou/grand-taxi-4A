import net from 'node:net';
import type { Client } from 'pg';
import { nomBase, verifierUrlBaseTest, verifierUrlRedisTest } from '../support/base-test';

/*
 * Protection des tests de bout en bout : ils créent des comptes, des courses et des positions,
 * ils ne doivent donc jamais viser la base de développement.
 *
 * 1. verifierCibles : avant toute connexion, à partir des seules adresses (fonction pure).
 * 2. verifierPortLibre : personne d'autre ne doit répondre à la place de l'API de test.
 * 3. verifierBasesOuvertes : une fois l'API lancée, PostgreSQL dit sur quelle base elle écrit.
 *
 * L'app a sa propre garde (mobile/integration_test/support/garde.dart).
 */

export const BASE_E2E = 'grandtaxi_e2e_test';
export const PORT_DEVELOPPEMENT = 3000;

export interface Cibles {
  /** Base de test, créée par le lanceur. */
  base: URL;
  /** Redis de test : un serveur à part, pas une base numérotée du Redis de développement. */
  redis: URL;
  /** API de test, relais réseau (adresse donnée à l'app) et pilote des scénarios. */
  ports: { api: number; relais: number; pilote: number };
}

export class CibleInterdite extends Error {}

const LOCAL = ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'];
const hote = (u: URL) => (LOCAL.includes(u.hostname) ? 'localhost' : u.hostname);

function lirePort(env: NodeJS.ProcessEnv, cle: string, defaut: number): number {
  const n = Number(env[cle] || defaut);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) {
    throw new CibleInterdite(`${cle} invalide : ${env[cle]}`);
  }
  if (n === PORT_DEVELOPPEMENT || n === Number(env.PORT || PORT_DEVELOPPEMENT)) {
    throw new CibleInterdite(`${cle}=${n} est le port de l'API de développement`);
  }
  return n;
}

export function verifierCibles(env: NodeJS.ProcessEnv): Cibles {
  if (!env.DATABASE_URL || !env.REDIS_URL) {
    throw new CibleInterdite(
      'DATABASE_URL ou REDIS_URL absente : impossible de vérifier que la cible est différente',
    );
  }
  const baseDev = new URL(env.DATABASE_URL);
  const redisDev = new URL(env.REDIS_URL);

  // Sans E2E_DATABASE_URL : même serveur PostgreSQL, autre base.
  const defaut = new URL(baseDev);
  defaut.pathname = `/${BASE_E2E}`;
  let base: URL;
  let redis: URL;
  try {
    base = verifierUrlBaseTest(env.E2E_DATABASE_URL || defaut.toString());
    redis = verifierUrlRedisTest(env.E2E_REDIS_URL || 'redis://127.0.0.1:6390/1');
  } catch (err) {
    throw new CibleInterdite((err as Error).message.replace(/TEST_/g, 'E2E_'));
  }

  // Le nom suffit, quel que soit l'hôte : localhost et 127.0.0.1 désignent le même serveur.
  if (nomBase(base) === nomBase(baseDev)) {
    throw new CibleInterdite(`${nomBase(base)} est la base de développement (DATABASE_URL)`);
  }
  if (env.TEST_DATABASE_URL && nomBase(base) === nomBase(new URL(env.TEST_DATABASE_URL))) {
    throw new CibleInterdite(`${nomBase(base)} est la base de test:int (TEST_DATABASE_URL)`);
  }
  // Un autre numéro de base ne suffit pas : les messages publiés (positions, réservations)
  // passent d'une base Redis à l'autre, un taxi de test s'afficherait dans le back-office.
  if (hote(redis) === hote(redisDev) && (redis.port || '6379') === (redisDev.port || '6379')) {
    throw new CibleInterdite(
      `Redis ${redis.host} est celui de développement : ses messages sont communs à toutes ses bases`,
    );
  }

  const ports = {
    api: lirePort(env, 'E2E_PORT_API', 3100),
    relais: lirePort(env, 'E2E_PORT_RELAIS', 3101),
    pilote: lirePort(env, 'E2E_PORT_PILOTE', 3102),
  };
  if (new Set(Object.values(ports)).size !== 3) {
    throw new CibleInterdite('Les trois ports des tests de bout en bout doivent être différents');
  }
  return { base, redis, ports };
}

/** Un programme déjà en écoute répondrait à la place de l'API de test. */
export async function verifierPortLibre(port: number): Promise<void> {
  for (const h of ['127.0.0.1', '::1']) {
    const occupe = await new Promise<boolean>((ok) => {
      const s = net.connect({ port, host: h });
      const fin = (v: boolean) => {
        s.destroy();
        ok(v);
      };
      s.once('connect', () => fin(true)).once('error', () => fin(false));
      s.setTimeout(1000, () => fin(false));
    });
    if (occupe) {
      throw new CibleInterdite(`Port ${port} déjà occupé : l'app parlerait à un autre programme`);
    }
  }
}

/**
 * L'API de test signe ses connexions d'un nom unique (PGAPPNAME). PostgreSQL doit les montrer
 * sur la base de test, et sur aucune autre.
 */
export async function verifierBasesOuvertes(c: Client, nomApp: string, base: URL): Promise<void> {
  const r = await c.query<{ datname: string }>(
    'SELECT DISTINCT datname FROM pg_stat_activity WHERE application_name = $1',
    [nomApp],
  );
  const bases = r.rows.map((x) => x.datname);
  if (bases.length !== 1 || bases[0] !== nomBase(base)) {
    throw new CibleInterdite(
      `L'API lancée est connectée à ${bases.join(', ') || 'aucune base'}, pas à ${nomBase(base)}`,
    );
  }
}
