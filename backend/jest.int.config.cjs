/**
 * Tests d'intégration : demandent PostgreSQL + PostGIS et Redis (docker compose ou services CI).
 * D8c : ils tournent sur TEST_DATABASE_URL (base *_test) et TEST_REDIS_URL (base Redis >= 1),
 * jamais sur la base de développement.
 */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['<rootDir>/test/integration/**/*.int-spec.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  globalSetup: '<rootDir>/test/support/preparer-base.ts',
  setupFiles: ['<rootDir>/test/support/env-test.ts'],
  testTimeout: 60000,
};
