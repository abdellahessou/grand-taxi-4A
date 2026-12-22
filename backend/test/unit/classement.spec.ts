import type { EtatTaxi } from '../../src/etat-taxi/etat-taxi.store';
import {
  Candidat,
  classer,
  classerV1,
  detailCout,
  estTrajetCroise,
  etaParTrace,
  exclusion,
  faitGagner,
  POIDS_V2,
  tempsABord,
} from '../../src/recherche/classement';

/* Recherche : exclusions et repli de l'ETA (V1, D8d), trajet croisé (RM-09), score V2 (EF-40). */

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
    deviation: false,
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

  it('RM-16 (6-C) : exclut un taxi en déviation, même à la station', () => {
    expect(exclusion(etat({ deviation: true }), 'L1', 900, T, SEUILS)).toBe('deviation');
    expect(exclusion(etat({ deviation: true, abscisse: 120 }), 'L1', 100, T, SEUILS, true)).toBe(
      'deviation',
    );
  });
});

describe('etaParTrace', () => {
  it('distance restante à 20 km/h', () => {
    expect(etaParTrace(0, 1000)).toBe(180);
    expect(etaParTrace(400, 900)).toBe(90);
    expect(etaParTrace(900, 900)).toBe(0);
  });
});

describe('classerV1 (RM-10, gardé pour la comparaison)', () => {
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
    pointMontee: { lat: 0, lon: 0 },
    pointDescente: { lat: 0, lon: 0 },
    marcheDepartM: 0,
    marcheArriveeM: 0,
    trajetCroise: false,
    aBordS: 0,
    coutS: 0,
    detailCout: { attenteS: etaS, aBordS: 0, marcheS: 0, penaliteNoteS: 0 },
  });

  it('trie par ETA puis par note, sans note en dernier', () => {
    const r = classerV1([c('a', 120, 5), c('b', 60, 3), c('c', 60, null), c('d', 60, 4.5)]);
    expect(r.map((x) => x.serviceId)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('ne modifie pas le tableau reçu', () => {
    const entree = [c('a', 120, 5), c('b', 60, 3)];
    classerV1(entree);
    classer(entree, 'v1');
    classer(entree);
    expect(entree.map((x) => x.serviceId)).toEqual(['a', 'b']);
  });
});

describe('RM-09 : trajet croisé et gain minimal (D4)', () => {
  it('croisé seulement au-delà du corridor', () => {
    expect(estTrajetCroise(300, 300)).toBe(false);
    expect(estTrajetCroise(301, 300)).toBe(true);
    expect(estTrajetCroise(0, 300)).toBe(false);
  });

  it('écarte une ligne quand aller à pied directement est aussi court', () => {
    expect(faitGagner(2000, 150, 400)).toBe(true);
    expect(faitGagner(550, 150, 400)).toBe(false);
    expect(faitGagner(500, 150, 400)).toBe(false);
  });

  it('temps à bord à 20 km/h le long du tracé (HR-22)', () => {
    expect(tempsABord(1000, 2000)).toBe(180);
    expect(tempsABord(2000, 1000)).toBe(0);
  });
});

describe('score V2 à poids fixes (EF-40)', () => {
  const base = { etaS: 120, aBordS: 600, marcheDepartM: 60, marcheArriveeM: 0 };

  it('calcule chaque terme en secondes', () => {
    expect(detailCout(base, 5)).toEqual({
      attenteS: 120,
      aBordS: 600,
      marcheS: 50,
      penaliteNoteS: 0,
      // 1,5 × 120 + 600 + 1,5 × 50 + 0
      coutS: 855,
    });
    expect(POIDS_V2).toEqual({ attente: 1.5, aBord: 1, marche: 1.5 });
  });

  it('30 s par étoile manquante, un chauffeur sans note compte pour 4', () => {
    expect(detailCout(base, 3).penaliteNoteS).toBe(60);
    expect(detailCout(base, null).penaliteNoteS).toBe(30);
    expect(detailCout(base, 4.5).penaliteNoteS).toBe(15);
  });

  it('accepte d’autres poids (étude de sensibilité)', () => {
    expect(detailCout(base, 5, { attente: 1, aBord: 1, marche: 1 }).coutS).toBe(770);
    expect(detailCout(base, 5, { attente: 2, aBord: 1, marche: 2 }).coutS).toBe(940);
  });

  describe('classer (V2)', () => {
    const cand = (
      serviceId: string,
      etaS: number,
      aBordS: number,
      marcheArriveeM: number,
      note: number | null,
    ): Candidat => {
      const { coutS, ...detail } = detailCout(
        { etaS, aBordS, marcheDepartM: 0, marcheArriveeM },
        note,
      );
      return {
        serviceId,
        ligneId: 'L',
        ligneNom: 'L',
        numeroTaxi: '1',
        placesLibres: 1,
        noteChauffeur: note,
        etaS,
        etaSource: 'trace',
        nonAJour: false,
        ageS: 0,
        position: { lat: 0, lon: 0 },
        pointMontee: { lat: 0, lon: 0 },
        pointDescente: { lat: 0, lon: 0 },
        marcheDepartM: 0,
        marcheArriveeM,
        trajetCroise: marcheArriveeM > 300,
        aBordS,
        coutS,
        detailCout: detail,
      };
    };

    it('un taxi un peu plus lent mais sans marche passe devant un trajet croisé', () => {
      // croisé : 1,5 × 60 + 600 + 1,5 × 400 / 1,2 = 1190 ; direct : 1,5 × 180 + 600 = 870
      const croise = cand('croise', 60, 600, 400, 5);
      const direct = cand('direct', 180, 600, 0, 5);
      expect(classer([croise, direct]).map((x) => x.serviceId)).toEqual(['direct', 'croise']);
      // En V1, seule l'ETA comptait.
      expect(classer([croise, direct], 'v1').map((x) => x.serviceId)).toEqual(['croise', 'direct']);
    });

    it('la note ne départage que des taxis proches', () => {
      expect(
        classer([cand('a', 100, 600, 0, 3), cand('b', 120, 600, 0, 5)]).map((x) => x.serviceId),
      ).toEqual(['b', 'a']);
      expect(
        classer([cand('a', 100, 600, 0, 3), cand('b', 200, 600, 0, 5)]).map((x) => x.serviceId),
      ).toEqual(['a', 'b']);
    });

    it('à coût égal, la plus petite ETA', () => {
      const a = { ...cand('a', 100, 600, 0, 5), coutS: 900 };
      const b = { ...cand('b', 90, 600, 0, 5), coutS: 900 };
      expect(classer([a, b]).map((x) => x.serviceId)).toEqual(['b', 'a']);
    });
  });
});
