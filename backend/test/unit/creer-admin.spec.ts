import { lireArguments } from '../../scripts/creer-admin';

describe('creer:admin (D6a)', () => {
  const env = { ADMIN_TELEPHONE: '0600000001', ADMIN_MOT_DE_PASSE: 'motdepasse-env' };

  it('prend le rôle en argument et le reste dans .env', () => {
    expect(lireArguments(['admin'], env)).toEqual({
      role: 'ADMIN',
      telephone: '+212600000001',
      motDePasse: 'motdepasse-env',
    });
  });

  it('préfère le téléphone et le mot de passe passés en argument', () => {
    expect(lireArguments(['SUPPORT', '0711223344', 'autre-motdepasse'], env)).toEqual({
      role: 'SUPPORT',
      telephone: '+212711223344',
      motDePasse: 'autre-motdepasse',
    });
  });

  it('refuse un rôle hors back-office', () => {
    expect(() => lireArguments(['CLIENT'], env)).toThrow(/ADMIN\|SUPPORT/);
    expect(() => lireArguments([], env)).toThrow(/ADMIN\|SUPPORT/);
  });

  it('refuse un mot de passe trop court', () => {
    expect(() => lireArguments(['ADMIN', '0600000001', 'court'], {})).toThrow(/trop court/);
  });
});
