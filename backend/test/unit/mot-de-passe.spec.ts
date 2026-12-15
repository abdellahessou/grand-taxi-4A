import { hacherMotDePasse, verifierMotDePasse } from '../../src/auth/mot-de-passe';

// scrypt avec N = 131 072 (minimum recommandé par l'OWASP) : environ 1 s par hachage sur un
// poste calme. Chaque test en calcule 3 ou 4 ; les 5 s par défaut de Jest sont dépassées dès que
// la machine est chargée (workers Jest en parallèle, build Docker). Le paramètre de sécurité ne
// change pas : seul le délai accordé au test augmente.
jest.setTimeout(30_000);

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
