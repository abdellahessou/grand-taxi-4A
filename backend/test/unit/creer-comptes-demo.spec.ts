import { lireComptesDemo } from '../../scripts/creer-comptes-demo';

describe('creer:comptes-demo (5A) : lecture du .env', () => {
  const env = {
    DEMO_CLIENT_MOT_DE_PASSE: 'client-demo-mdp',
    DEMO_CLIENT2_MOT_DE_PASSE: 'client2-demo-mdp',
    DEMO_CHAUFFEUR_MOT_DE_PASSE: 'chauffeur-demo-mdp',
  };

  it('prend les téléphones par défaut et normalise au format international', () => {
    expect(lireComptesDemo(env)).toEqual({
      client: { telephone: '+212610000001', motDePasse: 'client-demo-mdp' },
      client2: { telephone: '+212610000003', motDePasse: 'client2-demo-mdp' },
      chauffeur: { telephone: '+212610000002', motDePasse: 'chauffeur-demo-mdp' },
    });
  });

  it('accepte des téléphones choisis dans le .env', () => {
    const r = lireComptesDemo({
      ...env,
      DEMO_CLIENT_TELEPHONE: '0711223344',
      DEMO_CHAUFFEUR_TELEPHONE: '+212622334455',
    });
    expect(r.client.telephone).toBe('+212711223344');
    expect(r.chauffeur.telephone).toBe('+212622334455');
  });

  it('refuse un mot de passe absent ou trop court', () => {
    expect(() => lireComptesDemo({ ...env, DEMO_CLIENT_MOT_DE_PASSE: undefined })).toThrow(
      /DEMO_CLIENT_MOT_DE_PASSE/,
    );
    expect(() => lireComptesDemo({ ...env, DEMO_CHAUFFEUR_MOT_DE_PASSE: 'court' })).toThrow(
      /trop court/,
    );
  });

  it('refuse deux fois le même téléphone', () => {
    expect(() =>
      lireComptesDemo({
        ...env,
        DEMO_CLIENT_TELEPHONE: '0611111111',
        DEMO_CHAUFFEUR_TELEPHONE: '0611111111',
      }),
    ).toThrow(/différents/);
    expect(() => lireComptesDemo({ ...env, DEMO_CLIENT2_TELEPHONE: '0610000001' })).toThrow(
      /différents/,
    );
  });

  it('5B : exige aussi le mot de passe du second client', () => {
    const { DEMO_CLIENT2_MOT_DE_PASSE: _, ...sans } = env;
    void _;
    expect(() => lireComptesDemo(sans)).toThrow(/DEMO_CLIENT2_MOT_DE_PASSE/);
  });

  it('refuse le préfixe des comptes du simulateur, supprimés par --nettoyer', () => {
    expect(() => lireComptesDemo({ ...env, DEMO_CLIENT_TELEPHONE: '+212699910000' })).toThrow(
      /simulateur/,
    );
  });

  it('refuse un téléphone invalide', () => {
    expect(() => lireComptesDemo({ ...env, DEMO_CLIENT_TELEPHONE: '12' })).toThrow(/invalide/);
  });
});
