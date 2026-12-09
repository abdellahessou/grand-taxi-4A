import { hacherMotDePasse, verifierMotDePasse } from '../../src/auth/mot-de-passe';

describe('mot de passe (D1a, scrypt)', () => {
  it('produit un hash différent à chaque appel grâce au sel', async () => {
    const a = await hacherMotDePasse('motdepasse-1');
    const b = await hacherMotDePasse('motdepasse-1');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$131072$8$1$')).toBe(true);
  });

  it('accepte le bon mot de passe et refuse un mauvais', async () => {
    const h = await hacherMotDePasse('motdepasse-1');
    await expect(verifierMotDePasse('motdepasse-1', h)).resolves.toBe(true);
    await expect(verifierMotDePasse('motdepasse-2', h)).resolves.toBe(false);
  });

  it('refuse un hash mal formé sans lever d’erreur', async () => {
    await expect(verifierMotDePasse('x', 'bcrypt$abc')).resolves.toBe(false);
    await expect(verifierMotDePasse('x', '')).resolves.toBe(false);
  });
});
