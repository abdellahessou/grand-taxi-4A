import net from 'node:net';
import type { Client } from 'pg';
import {
  CibleInterdite,
  verifierBasesOuvertes,
  verifierCibles,
  verifierPortLibre,
} from '../e2e/garde';

const env = {
  DATABASE_URL: 'postgres://u:p@localhost:5433/grandtaxi',
  REDIS_URL: 'redis://localhost:6379',
  TEST_DATABASE_URL: 'postgres://u:p@localhost:5433/grandtaxi_test',
};

describe('protection des tests de bout en bout', () => {
  it('accepte par défaut une base, un Redis et des ports à part', () => {
    const c = verifierCibles(env);
    expect(c.base.toString()).toBe('postgres://u:p@localhost:5433/grandtaxi_e2e_test');
    expect(c.redis.toString()).toBe('redis://127.0.0.1:6390/1');
    expect(c.ports).toEqual({ api: 3100, relais: 3101, pilote: 3102 });
  });

  it.each([
    ['la base de développement', { E2E_DATABASE_URL: env.DATABASE_URL }, /finit par _test/],
    [
      'la base de développement, même si son nom finit par _test',
      {
        DATABASE_URL: 'postgres://u:p@localhost:5433/perso_test',
        E2E_DATABASE_URL: 'postgres://u:p@127.0.0.1:5433/perso_test',
      },
      /base de développement/,
    ],
    ['la base de test:int', { E2E_DATABASE_URL: env.TEST_DATABASE_URL }, /test:int/],
    ['un nom injecté', { E2E_DATABASE_URL: 'postgres://u:p@h/a_test;DROP' }, /finit par _test/],
    ['le Redis de développement', { E2E_REDIS_URL: 'redis://127.0.0.1:6379/5' }, /développement/],
    ['la base Redis 0', { E2E_REDIS_URL: 'redis://127.0.0.1:6390/0' }, /à partir de 1/],
    ['le port 3000', { E2E_PORT_API: '3000' }, /API de développement/],
    ['le port de PORT', { PORT: '3500', E2E_PORT_RELAIS: '3500' }, /API de développement/],
    ['deux ports égaux', { E2E_PORT_API: '3102' }, /différents/],
    ['un .env sans DATABASE_URL', { DATABASE_URL: '' }, /impossible de vérifier/],
  ])('refuse %s', (_, change, message) => {
    const essai = () => verifierCibles({ ...env, ...change });
    expect(essai).toThrow(CibleInterdite);
    expect(essai).toThrow(message);
  });

  it('refuse un port où un autre programme répond, accepte un port libre', async () => {
    const autre = net.createServer().listen(0, '127.0.0.1');
    await new Promise((ok) => autre.once('listening', ok));
    const { port } = autre.address() as net.AddressInfo;
    await expect(verifierPortLibre(port)).rejects.toThrow(/déjà occupé/);
    await new Promise((ok) => autre.close(ok));
    await expect(verifierPortLibre(port)).resolves.toBeUndefined();
  });

  it.each([
    ['la base de test', ['grandtaxi_e2e_test'], true],
    ['la base de développement', ['grandtaxi'], false],
    ['les deux', ['grandtaxi', 'grandtaxi_e2e_test'], false],
    ['aucune base', [], false],
  ])('API connectée à %s', async (_, bases, accepte) => {
    const client = {
      query: async () => ({ rows: bases.map((datname) => ({ datname })) }),
    } as unknown as Client;
    const essai = verifierBasesOuvertes(client, 'e2e-1', verifierCibles(env).base);
    if (accepte) await expect(essai).resolves.toBeUndefined();
    else await expect(essai).rejects.toThrow(CibleInterdite);
  });
});
