import { abscisses, distanceM, pointA, projeter } from '../../simulateur/geometrie';

/* Déplacement le long d'un tracé (simulateur, D13d). */

// Tracé en L près de Rabat : ~1000 m vers l'est puis ~1000 m vers le nord.
const A = { lon: -6.85, lat: 34.0 };
const B = { lon: -6.85 + 1000 / (111_195 * Math.cos((34 * Math.PI) / 180)), lat: 34.0 };
const C = { lon: B.lon, lat: 34.0 + 1000 / 111_195 };
const TRACE = [A, B, C];
const CUMUL = abscisses(TRACE);

describe('géométrie du simulateur', () => {
  it('distance haversine et abscisses cumulées', () => {
    expect(distanceM(A, B)).toBeCloseTo(1000, -1);
    expect(CUMUL[0]).toBe(0);
    expect(CUMUL[2]).toBeCloseTo(2000, -1);
  });

  it('pointA interpole et reste borné au tracé', () => {
    const m = pointA(TRACE, CUMUL, CUMUL[1] / 2);
    expect(distanceM(A, m)).toBeCloseTo(CUMUL[1] / 2, 0);
    expect(pointA(TRACE, CUMUL, -50)).toEqual(A);
    expect(pointA(TRACE, CUMUL, 99_999)).toEqual(C);
  });

  it('projeter retrouve l’abscisse d’un point du tracé, ou du point le plus proche', () => {
    for (const m of [0, 250, 999, 1500, CUMUL[2]]) {
      expect(projeter(TRACE, CUMUL, pointA(TRACE, CUMUL, m))).toBeCloseTo(m, 0);
    }
    // Point à ~50 m au sud du premier segment, à 400 m du départ.
    const p = pointA(TRACE, CUMUL, 400);
    expect(projeter(TRACE, CUMUL, { lon: p.lon, lat: p.lat - 50 / 111_195 })).toBeCloseTo(400, 0);
  });
});
