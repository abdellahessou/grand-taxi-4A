import { destinationHorsCorridor } from '../../simulateur/client';
import type { ResultatDemande } from '../../simulateur/contexte';
import { abscisses, decaler, distanceAuTrace, distanceM, pointA } from '../../simulateur/geometrie';
import {
  generateur,
  HORS_CORRIDOR_MAX_M,
  HORS_CORRIDOR_MIN_M,
  planifierDemandes,
  porteAPorteS,
  tirerHorsCorridor,
} from '../../simulateur/modele';
import { DEFAUTS, lireOptions } from '../../simulateur/options';

/* Simulateur, partie 6-C : destinations hors corridor (HR-23), déviations, mesures V1 / V2. */

// Tracé droit vers l'est, 3 km, près de Rabat.
const KX = 111_195 * Math.cos((34 * Math.PI) / 180);
const A = { lon: -6.85, lat: 34.0 };
const B = { lon: -6.85 + 3000 / KX, lat: 34.0 };
const DROIT = [A, B];
// Tracé en U : 1 km vers l'est, 400 m vers le nord, 1 km vers l'ouest (branches à 400 m).
const U = [
  A,
  { lon: A.lon + 1000 / KX, lat: 34.0 },
  { lon: A.lon + 1000 / KX, lat: 34.0 + 400 / 111_195 },
  { lon: A.lon, lat: 34.0 + 400 / 111_195 },
];

describe('simulateur 6-C : géométrie', () => {
  it('decaler place un point à d mètres, à gauche (nord) ou à droite (sud) d’un tracé vers l’est', () => {
    const cumul = abscisses(DROIT);
    const g = decaler(DROIT, cumul, 1000, 400, 1);
    const d = decaler(DROIT, cumul, 1000, 400, -1);
    expect(g.lat).toBeGreaterThan(A.lat);
    expect(d.lat).toBeLessThan(A.lat);
    expect(distanceM(g, pointA(DROIT, cumul, 1000))).toBeCloseTo(400, -1);
    expect(distanceAuTrace(DROIT, g)).toBeCloseTo(400, -1);
    expect(distanceAuTrace(DROIT, d)).toBeCloseTo(400, -1);
  });

  it('distanceAuTrace mesure au tracé entier, pas au segment du point de départ', () => {
    const cumul = abscisses(U);
    // À 500 m de la première branche vers le nord : à 100 m de la branche du retour.
    const p = decaler(U, cumul, 500, 500, 1);
    expect(distanceAuTrace(U, p)).toBeCloseTo(100, -1);
  });

  it('destinationHorsCorridor : 300 à 500 m du tracé, autre côté si le premier retombe près de la ligne', () => {
    const cumul = abscisses(U);
    // Côté nord (gauche) refusé : il retombe à 50 m de la branche du retour. Côté sud retenu.
    const p = destinationHorsCorridor({ trace: U, cumul }, 500, { distanceM: 450, cote: 1 });
    expect(p).not.toBeNull();
    expect(p!.lat).toBeLessThan(A.lat);
    expect(distanceAuTrace(U, p!)).toBeCloseTo(450, -1);
  });
});

describe('simulateur 6-C : plan et mesures', () => {
  it('tirerHorsCorridor ne change pas les demandes de 6-0 et touche environ la part voulue', () => {
    const plan = () => planifierDemandes(7 * 60, 4 * 3600, 4, 5, false, 0.05, generateur(43));
    const avant = plan();
    const apres = plan();
    tirerHorsCorridor(apres, 0.2, generateur(44));
    expect(apres.map(({ horsCorridor: _h, ...d }) => d)).toEqual(avant);
    const hors = apres.filter((d) => d.horsCorridor);
    expect(hors.length / apres.length).toBeGreaterThan(0.1);
    expect(hors.length / apres.length).toBeLessThan(0.3);
    for (const d of hors) {
      expect(d.horsCorridor!.distanceM).toBeGreaterThanOrEqual(HORS_CORRIDOR_MIN_M);
      expect(d.horsCorridor!.distanceM).toBeLessThanOrEqual(HORS_CORRIDOR_MAX_M);
    }
    const zero = plan();
    tirerHorsCorridor(zero, 0, generateur(44));
    expect(zero.every((d) => d.horsCorridor === undefined)).toBe(true);
  });

  it('porte-à-porte : marche de départ pendant l’attente, marche d’arrivée ajoutée', () => {
    const r = (x: Partial<ResultatDemande>): ResultatDemande => ({
      tS: 0,
      pointe: false,
      issue: 'servi',
      attenteS: 300,
      trajetS: 600,
      ...x,
    });
    expect(porteAPorteS(r({}))).toBe(900);
    // 420 m à 1,2 m/s = 350 s après la dépose.
    expect(porteAPorteS(r({ marcheArriveeM: 420 }))).toBe(1250);
    // 120 m (100 s) de marche au départ : couverts par l'attente de 300 s.
    expect(porteAPorteS(r({ marcheDepartM: 120 }))).toBe(900);
    // 480 m (400 s) : plus long que l'attente, c'est la marche qui compte.
    expect(porteAPorteS(r({ marcheDepartM: 480 }))).toBe(1000);
    expect(porteAPorteS(r({ trajetS: undefined }))).toBeNull();
    expect(porteAPorteS(r({ issue: 'abandon' }))).toBeNull();
  });

  it('options : --hors-corridor, --choix, --deviation', () => {
    expect(DEFAUTS).toMatchObject({ horsCorridor: 0, choix: 'meme-ligne', deviation: 0 });
    expect(
      lireOptions(['--hors-corridor', '0.2', '--choix', 'premier', '--deviation', '30']),
    ).toMatchObject({ horsCorridor: 0.2, choix: 'premier', deviation: 30 });
    expect(() => lireOptions(['--hors-corridor', '2'])).toThrow('entre 0 et 1');
    expect(() => lireOptions(['--choix', 'meilleur'])).toThrow('meme-ligne ou premier');
    expect(() => lireOptions(['--deviation', '-1'])).toThrow('entre 0 et 120');
  });
});
