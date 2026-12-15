import { lireTrustProxy } from '../../src/config/proxy';

describe('TRUST_PROXY (5D)', () => {
  it('vide ou absente : aucune confiance', () => {
    expect(lireTrustProxy(undefined)).toBeNull();
    expect(lireTrustProxy('')).toBeNull();
    expect(lireTrustProxy('  ')).toBeNull();
  });

  it('un nombre de proxys entre 1 et 5', () => {
    expect(lireTrustProxy('1')).toBe(1);
    expect(lireTrustProxy(' 2 ')).toBe(2);
  });

  it('refuse true, une adresse, 0 ou un nombre trop grand (démarrage impossible)', () => {
    for (const v of ['true', '10.0.0.1', '0', '6', '1.5', '-1']) {
      expect(() => lireTrustProxy(v)).toThrow(/TRUST_PROXY invalide/);
    }
  });
});
