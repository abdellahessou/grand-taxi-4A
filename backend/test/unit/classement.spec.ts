import type { EtatTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { Candidat, classer, etaParTrace, exclusion } from '../../src/recherche/classement';

/* Recherche V1 (D8d) : exclusions, repli de l'ETA et classement. */

const T = 1_800_000_000_000;
const SEUILS = { position_retrait_s: 60 };

function etat(p: Partial<EtatTaxi> = {}): EtatTaxi {
  return {
    serviceId: 's',
    ligneId: 'L1',
    lat: 33.99,
    lon: -6.85,
    vitesse: 30,
    horodatage: T,
    lastSeen: T,
    abscisse: 500,
    etatPosition: 'ok',
    ...p,
  };
}

describe('exclusion', () => {
  it('garde un taxi frais, sur sa ligne, avant le client', () => {
    expect(exclusion(etat(), 'L1', 900, T, SEUILS)).toBeNull();
  });

  it('garde une position de 60 s (grisée), exclut au-delà (précision 1)', () => {
    expect(exclusion(etat({ lastSeen: T - 60_000 }), 'L1', 900, T, SEUILS)).toBeNull();
    expect(exclusion(etat({ lastSeen: T - 60_001 }), 'L1', 900, T, SEUILS)).toBe(
      'position-perimee',
    );
  });

  it('exclut un taxi sans position, sur une autre ligne, ou qui a dépassé le client', () => {
    expect(exclusion(undefined, 'L1', 900, T, SEUILS)).toBe('sans-position');
    expect(exclusion(etat({ ligneId: 'L2' }), 'L1', 900, T, SEUILS)).toBe('autre-ligne');
    expect(exclusion(etat({ abscisse: 900 }), 'L1', 900, T, SEUILS)).toBe('deja-passe');
  });

  it('RM-11 (6-0) : pas de contrôle « déjà passé » pour un taxi encore à la station', () => {
    expect(exclusion(etat({ abscisse: 120 }), 'L1', 100, T, SEUILS, true)).toBeNull();
    expect(exclusion(etat({ abscisse: 120 }), 'L1', 100, T, SEUILS)).toBe('deja-passe');
    // Les autres exclusions restent valables à la station.
    expect(exclusion(etat({ lastSeen: T - 60_001 }), 'L1', 100, T, SEUILS, true)).toBe(
      'position-perimee',
    );
    expect(exclusion(undefined, 'L1', 100, T, SEUILS, true)).toBe('sans-position');
  });
});

describe('etaParTrace', () => {
  it('distance restante à 20 km/h', () => {
    expect(etaParTrace(0, 1000)).toBe(180);
    expect(etaParTrace(400, 900)).toBe(90);
    expect(etaParTrace(900, 900)).toBe(0);
  });
});

describe('classer', () => {
  const c = (serviceId: string, etaS: number, noteChauffeur: number | null): Candidat => ({
    serviceId,
    ligneId: 'L1',
    ligneNom: 'Ligne',
    numeroTaxi: '1',
    placesLibres: 2,
    noteChauffeur,
    etaS,
    etaSource: 'trace',
    nonAJour: false,
    ageS: 0,
    position: { lat: 0, lon: 0 },
  });

  it('trie par ETA puis par note, sans note en dernier', () => {
    const r = classer([c('a', 120, 5), c('b', 60, 3), c('c', 60, null), c('d', 60, 4.5)]);
    expect(r.map((x) => x.serviceId)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('ne modifie pas le tableau reçu', () => {
    const entree = [c('a', 120, 5), c('b', 60, 3)];
    classer(entree);
    expect(entree.map((x) => x.serviceId)).toEqual(['a', 'b']);
  });
});
