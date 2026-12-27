import { motifLike, motifsTelephone } from '../../src/commun/recherche';

describe('recherche du back-office', () => {
  it('traite %, _ et la barre oblique inverse comme du texte', () => {
    expect(motifLike('100%')).toBe('%100\\%%');
    expect(motifLike('a_b\\c')).toBe('%a\\_b\\\\c%');
  });

  it('cherche un numéro national aussi sous sa forme internationale', () => {
    expect(motifsTelephone('0612')).toEqual(['%0612%', '+212612%']);
    expect(motifsTelephone('+212612')).toEqual(['%+212612%']);
    expect(motifsTelephone('3344')).toEqual(['%3344%']);
  });

  it('un zéro seul ne prend pas tous les numéros en +212', () => {
    expect(motifsTelephone('0')).toEqual(['%0%']);
  });

  it('sans saisie, pas de filtre', () => {
    expect(motifsTelephone(undefined)).toBeNull();
    expect(motifsTelephone('')).toBeNull();
  });
});
