import { etatDeviation, exempteDeDeviation } from '../../src/temps-reel/regles';

/* RM-16, déviation imposée (partie 6-C) : règle pure, sans base ni Redis. */

const T = 1_800_000_000_000;
const SEUILS = { corridor_m: 300, deviation_s: 30, terminus_distance_m: 300 };
const SUR_TRACE = { horsTraceDepuis: null, deviation: false };

describe('etatDeviation', () => {
  it('dans le corridor : rien à faire', () => {
    expect(etatDeviation(300, SUR_TRACE, T, SEUILS)).toEqual({
      horsTraceDepuis: null,
      deviation: false,
      entrer: false,
      sortir: false,
      geler: false,
    });
  });

  it('première position hors corridor : abscisse gelée, pas encore de déviation', () => {
    expect(etatDeviation(301, SUR_TRACE, T, SEUILS)).toEqual({
      horsTraceDepuis: T,
      deviation: false,
      entrer: false,
      sortir: false,
      geler: true,
    });
  });

  it('entre en déviation à 30 s exactement, pas avant, et une seule fois', () => {
    const p = { horsTraceDepuis: T - 29_999, deviation: false };
    expect(etatDeviation(500, p, T, SEUILS)).toMatchObject({ deviation: false, entrer: false });
    const q = { horsTraceDepuis: T - 30_000, deviation: false };
    expect(etatDeviation(500, q, T, SEUILS)).toMatchObject({
      horsTraceDepuis: T - 30_000,
      deviation: true,
      entrer: true,
      geler: true,
    });
    const deja = { horsTraceDepuis: T - 60_000, deviation: true };
    expect(etatDeviation(500, deja, T, SEUILS)).toMatchObject({ deviation: true, entrer: false });
  });

  it('une position perdue n’interrompt pas le compte (heure de la première sortie gardée)', () => {
    const p = { horsTraceDepuis: T - 45_000, deviation: false };
    expect(etatDeviation(800, p, T, SEUILS)).toMatchObject({ entrer: true });
  });

  it('retour dans le corridor : sortie de la déviation, une seule fois', () => {
    const dev = { horsTraceDepuis: T - 90_000, deviation: true };
    expect(etatDeviation(120, dev, T, SEUILS)).toEqual({
      horsTraceDepuis: null,
      deviation: false,
      entrer: false,
      sortir: true,
      geler: false,
    });
    // Revenu avant 30 s : pas de sortie à annoncer.
    const court = { horsTraceDepuis: T - 10_000, deviation: false };
    expect(etatDeviation(120, court, T, SEUILS)).toMatchObject({ sortir: false, geler: false });
  });

  it('exemption : jamais de déviation, et sortie si elle était en cours', () => {
    expect(
      etatDeviation(900, { horsTraceDepuis: T - 60_000, deviation: false }, T, SEUILS, true),
    ).toMatchObject({ deviation: false, entrer: false, geler: false });
    expect(
      etatDeviation(900, { horsTraceDepuis: T - 60_000, deviation: true }, T, SEUILS, true),
    ).toMatchObject({ sortir: true });
  });

  it('suit deviation_s et corridor_m modifiés dans le back-office', () => {
    const p = { horsTraceDepuis: T - 15_000, deviation: false };
    expect(etatDeviation(500, p, T, { corridor_m: 300, deviation_s: 15 })).toMatchObject({
      entrer: true,
    });
    expect(etatDeviation(500, SUR_TRACE, T, { corridor_m: 600, deviation_s: 30 })).toMatchObject({
      geler: false,
    });
  });
});

describe('exempteDeDeviation', () => {
  it('à la station', () => {
    expect(exempteDeDeviation(true, 0, 6313, true, SEUILS)).toBe(true);
  });

  it('après le terminus sans réservation active, pas avec une réservation', () => {
    expect(exempteDeDeviation(false, 6013, 6313, false, SEUILS)).toBe(true);
    expect(exempteDeDeviation(false, 6012, 6313, false, SEUILS)).toBe(false);
    expect(exempteDeDeviation(false, 6200, 6313, true, SEUILS)).toBe(false);
  });

  it('en ligne : pas d’exemption', () => {
    expect(exempteDeDeviation(false, 2000, 6313, false, SEUILS)).toBe(false);
  });
});
