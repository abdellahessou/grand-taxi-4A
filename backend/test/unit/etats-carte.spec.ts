import { etatsCarte, FaitsTaxi } from '../../src/backoffice/etats-carte';

const SEUILS = { position_non_a_jour_s: 20 };
const ROULE: FaitsTaxi = {
  agePositionS: 3,
  enDeviation: false,
  aLaStation: false,
  placesLibres: 2,
};
const etats = (t: Partial<FaitsTaxi>) => etatsCarte({ ...ROULE, ...t }, SEUILS);

describe('etatsCarte (EF-70, 6-D)', () => {
  it.each([
    ['en route par défaut', {}, ['EN_ROUTE']],
    ['plein', { placesLibres: 0 }, ['PLEIN']],
    ['à la station', { aLaStation: true }, ['A_LA_STATION']],
    ['en déviation', { enDeviation: true }, ['EN_DEVIATION']],
    ['non à jour dès le seuil', { agePositionS: 20 }, ['NON_A_JOUR']],
    ['encore à jour juste avant le seuil', { agePositionS: 19 }, ['EN_ROUTE']],
    ['aucune position', { agePositionS: null }, ['NON_A_JOUR']],
    ['plein et en déviation', { placesLibres: 0, enDeviation: true }, ['EN_DEVIATION', 'PLEIN']],
    ['plein à la station', { placesLibres: 0, aLaStation: true }, ['A_LA_STATION', 'PLEIN']],
    [
      'tout à la fois : ordre de priorité complet',
      { agePositionS: 45, enDeviation: true, aLaStation: true, placesLibres: 0 },
      ['NON_A_JOUR', 'EN_DEVIATION', 'A_LA_STATION', 'PLEIN'],
    ],
  ])('%s', (_nom, faits, attendu) => {
    expect(etats(faits)).toEqual(attendu);
  });

  it('suit le seuil reçu, sans valeur en dur', () => {
    const t = { ...ROULE, agePositionS: 30 };
    expect(etatsCarte(t, { position_non_a_jour_s: 20 })).toEqual(['NON_A_JOUR']);
    expect(etatsCarte(t, { position_non_a_jour_s: 60 })).toEqual(['EN_ROUTE']);
  });
});
