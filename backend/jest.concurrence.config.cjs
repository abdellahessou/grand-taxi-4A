/**
 * ENF-01 répété : npm run test:concurrence (100 essais de 50 clients sur la dernière place).
 * Même base de test que les tests d'intégration (D8c).
 */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['<rootDir>/test/concurrence/**/*.conc-spec.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  globalSetup: '<rootDir>/test/support/preparer-base.ts',
  setupFiles: ['<rootDir>/test/support/env-test.ts'],
  testTimeout: 30 * 60 * 1000,
};
