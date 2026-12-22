import { lireClassement, lirePoidsClassement } from '../../src/config/configuration';

/* 6-C : variables réservées aux mesures du simulateur (comparaison V1 / V2, sensibilité). */

describe('CLASSEMENT', () => {
  it('v2 par défaut, v1 ou v2 acceptés, le reste refusé', () => {
    expect(lireClassement(undefined)).toBe('v2');
    expect(lireClassement('')).toBe('v2');
    expect(lireClassement('v1')).toBe('v1');
    expect(() => lireClassement('v3')).toThrow('CLASSEMENT invalide');
  });
});

describe('POIDS_CLASSEMENT', () => {
  it('trois nombres positifs, ou rien', () => {
    expect(lirePoidsClassement(undefined)).toBeNull();
    expect(lirePoidsClassement('2,1,2')).toEqual({ attente: 2, aBord: 1, marche: 2 });
    expect(lirePoidsClassement('1.5,1,1.5')).toEqual({ attente: 1.5, aBord: 1, marche: 1.5 });
    expect(() => lirePoidsClassement('1,1')).toThrow('POIDS_CLASSEMENT invalide');
    expect(() => lirePoidsClassement('1,-1,1')).toThrow('POIDS_CLASSEMENT invalide');
    expect(() => lirePoidsClassement('a,1,1')).toThrow('POIDS_CLASSEMENT invalide');
  });
});
