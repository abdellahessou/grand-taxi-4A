import { verifierUrlBaseTest, verifierUrlRedisTest } from '../support/base-test';

describe('garde-fous de la base de test (D8c)', () => {
  it('accepte une base dont le nom finit par _test', () => {
    const u = verifierUrlBaseTest('postgres://u:p@localhost:5433/grandtaxi_test');
    expect(u.pathname).toBe('/grandtaxi_test');
  });

  it.each([
    undefined,
    'postgres://u:p@localhost:5433/grandtaxi',
    'postgres://u:p@localhost:5433/',
    'postgres://u:p@localhost:5433/grandtaxi_test;DROP',
    'postgres://u:p@localhost:5433/Grandtaxi_test',
  ])('refuse %s', (url) => {
    expect(() => verifierUrlBaseTest(url)).toThrow();
  });

  it('exige une base Redis numérotée à partir de 1', () => {
    expect(verifierUrlRedisTest('redis://localhost:6379/1').pathname).toBe('/1');
    expect(() => verifierUrlRedisTest('redis://localhost:6379')).toThrow();
    expect(() => verifierUrlRedisTest('redis://localhost:6379/0')).toThrow();
    expect(() => verifierUrlRedisTest(undefined)).toThrow();
  });
});
