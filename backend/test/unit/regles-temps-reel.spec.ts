import type { Bbox } from '../../src/lignes/geojson';
import {
  absentPossibleDansS,
  actionsDetection,
  fenetreTaxi,
  actionsSurveillance,
  aQuitteLaStation,
  clientALaStation,
  AVANCE_MAX_MS,
  avertissementPosition,
  besoinEtaApproche,
  raisonIgnorer,
  validerPosition,
} from '../../src/temps-reel/regles';

/* Règles pures de 4D (D6d, D7d, D9d, D11d), avec les seuils des migrations 004, 007 et 008. */

const BBOX: Bbox = [-6.98, 33.88, -6.72, 34.08];
const T = 1_800_000_000_000;
const SEUILS = {
  station_rayon_m: 150,
  approche_distance_m: 500,
  approche_eta_s: 120,
  attente_distance_m: 100,
  depose_distance_m: 100,
  position_non_a_jour_s: 20,
  avertissement_position_s: 60,
  position_retrait_s: 60,
  annulation_systeme_s: 180,
};
const AGDAL = { lat: 33.99, lon: -6.85 };

describe('validerPosition (D6d)', () => {
  it('accepte une position complète dans Rabat', () => {
    expect(validerPosition({ ...AGDAL, vitesse: 30, horodatage: T - 500 }, BBOX, T)).toEqual({
      ok: true,
      position: { ...AGDAL, vitesse: 30, horodatage: T - 500 },
    });
  });

  it('met la vitesse à 0 et l’horodatage à maintenant quand ils manquent', () => {
    expect(validerPosition(AGDAL, BBOX, T)).toEqual({
      ok: true,
      position: { ...AGDAL, vitesse: 0, horodatage: T },
    });
  });

  it.each([
    [null, 'lat et lon numériques obligatoires'],
    [{ lat: '33.99', lon: -6.85 }, 'lat et lon numériques obligatoires'],
    [{ lat: NaN, lon: -6.85 }, 'lat et lon numériques obligatoires'],
    [{ lat: 34.02, lon: -6.6 }, 'position hors de la ville'],
    [{ lat: 33.5, lon: -7.6 }, 'position hors de la ville'],
    [{ ...AGDAL, vitesse: -1 }, 'vitesse invalide (km/h, 0 à 200)'],
    [{ ...AGDAL, vitesse: 250 }, 'vitesse invalide (km/h, 0 à 200)'],
    [{ ...AGDAL, horodatage: 1.5 }, 'horodatage invalide (ms depuis 1970)'],
    [{ ...AGDAL, horodatage: T + AVANCE_MAX_MS + 1 }, 'horodatage dans le futur'],
  ])('refuse %j', (brut, raison) => {
    expect(validerPosition(brut, BBOX, T)).toEqual({ ok: false, raison });
  });

  it('tolère 5 s d’avance de l’horloge du téléphone', () => {
    expect(validerPosition({ ...AGDAL, horodatage: T + AVANCE_MAX_MS }, BBOX, T).ok).toBe(true);
  });
});

describe('raisonIgnorer (D6d)', () => {
  const p = { ...AGDAL, vitesse: 0, horodatage: T };

  it('accepte la première position', () => {
    expect(raisonIgnorer(p, null, T)).toBeNull();
  });

  it('ignore une position pas plus récente que la dernière', () => {
    expect(raisonIgnorer(p, { horodatage: T, recu: T - 5000 }, T)).toBe('ancienne');
    expect(raisonIgnorer(p, { horodatage: T + 1, recu: T - 5000 }, T)).toBe('ancienne');
  });

  it('ignore une position reçue moins d’une seconde après la précédente', () => {
    expect(raisonIgnorer(p, { horodatage: T - 1, recu: T - 999 }, T)).toBe('trop-frequente');
    expect(raisonIgnorer(p, { horodatage: T - 1, recu: T - 1000 }, T)).toBeNull();
  });
});

describe('aQuitteLaStation (D7d)', () => {
  it('au-delà de station_rayon_m seulement', () => {
    expect(aQuitteLaStation(150, SEUILS)).toBe(false);
    expect(aQuitteLaStation(151, SEUILS)).toBe(true);
  });
});

describe('clientALaStation (RM-11, 6-0)', () => {
  it('jusqu’à station_rayon_m inclus, à vol d’oiseau du premier point du tracé', () => {
    expect(clientALaStation(0, SEUILS)).toBe(true);
    expect(clientALaStation(150, SEUILS)).toBe(true);
    expect(clientALaStation(150.5, SEUILS)).toBe(false);
  });
});

/** Taxi déjà arrivé aux deux points le long de la ligne : seules les distances décident. */
const ARRIVE = { taxi: 5000, pec: 1000, depose: 5000 };

describe('besoinEtaApproche et actionsDetection (D9d)', () => {
  it('ne demande l’ETA qu’entre 500 m et 1 km, en ACCEPTEE', () => {
    expect(besoinEtaApproche('ACCEPTEE', 500, SEUILS)).toBe(false);
    expect(besoinEtaApproche('ACCEPTEE', 501, SEUILS)).toBe(true);
    expect(besoinEtaApproche('ACCEPTEE', 1000, SEUILS)).toBe(true);
    expect(besoinEtaApproche('ACCEPTEE', 1001, SEUILS)).toBe(false);
    expect(besoinEtaApproche('EN_APPROCHE', 700, SEUILS)).toBe(false);
  });

  it('approche à moins de 500 m', () => {
    expect(actionsDetection('ACCEPTEE', 500, 4000, null, SEUILS, ARRIVE)).toEqual({
      approcher: true,
      debuterAttente: false,
      deposer: false,
    });
  });

  it('approche quand l’ETA est sous 120 s, même à plus de 500 m', () => {
    expect(actionsDetection('ACCEPTEE', 800, 4000, 120, SEUILS, ARRIVE).approcher).toBe(true);
    expect(actionsDetection('ACCEPTEE', 800, 4000, 121, SEUILS, ARRIVE).approcher).toBe(false);
    expect(actionsDetection('ACCEPTEE', 800, 4000, null, SEUILS, ARRIVE).approcher).toBe(false);
  });

  it('commence l’attente à moins de 100 m, y compris dans la même position que l’approche', () => {
    expect(actionsDetection('ACCEPTEE', 80, 4000, null, SEUILS, ARRIVE)).toEqual({
      approcher: true,
      debuterAttente: true,
      deposer: false,
    });
    expect(actionsDetection('EN_APPROCHE', 100, 4000, null, SEUILS, ARRIVE).debuterAttente).toBe(
      true,
    );
    expect(actionsDetection('EN_APPROCHE', 101, 4000, null, SEUILS, ARRIVE).debuterAttente).toBe(
      false,
    );
  });

  it('dépose seulement en A_BORD, à moins de 100 m de la destination', () => {
    expect(actionsDetection('A_BORD', 3000, 100, null, SEUILS, ARRIVE)).toEqual({
      approcher: false,
      debuterAttente: false,
      deposer: true,
    });
    expect(actionsDetection('A_BORD', 3000, 101, null, SEUILS, ARRIVE).deposer).toBe(false);
    expect(actionsDetection('EN_APPROCHE', 3000, 50, null, SEUILS, ARRIVE).deposer).toBe(false);
  });

  // 5B-bis : avenue empruntée deux fois, le point est sur l'autre chaussée, 300 m plus loin.
  it('ne dépose pas un taxi encore en amont de la dépose, même à moins de 100 m', () => {
    const avant = { taxi: 4600, pec: 1000, depose: 5000 };
    expect(actionsDetection('A_BORD', 3000, 40, null, SEUILS, avant).deposer).toBe(false);
    expect(
      actionsDetection('A_BORD', 3000, 40, null, SEUILS, { ...avant, taxi: 4900 }).deposer,
    ).toBe(true);
  });

  it('ne commence pas l’attente avant d’être arrivé au point le long de la ligne', () => {
    const avant = { taxi: 600, pec: 1000, depose: 5000 };
    const a = actionsDetection('EN_APPROCHE', 40, 4000, null, SEUILS, avant);
    expect(a.debuterAttente).toBe(false);
    expect(
      actionsDetection('EN_APPROCHE', 40, 4000, null, SEUILS, { ...avant, taxi: 900 })
        .debuterAttente,
    ).toBe(true);
  });

  it('l’approche reste sur la seule distance', () => {
    const avant = { taxi: 0, pec: 1000, depose: 5000 };
    expect(actionsDetection('ACCEPTEE', 400, 4000, null, SEUILS, avant).approcher).toBe(true);
  });
});

describe('fenetreTaxi (5B-bis, D1 a)', () => {
  const prec = { ligneId: 'l', abscisse: 1000, vitesse: 36, horodatage: 0 };

  it('fenêtre autour de la dernière abscisse et abscisse attendue', () => {
    expect(fenetreTaxi(prec, 'l', 5000, SEUILS)).toEqual({ min: 900, max: 1300, attendue: 1050 });
    expect(fenetreTaxi(prec, 'l', 20000, SEUILS)).toEqual({ min: 900, max: 1600, attendue: 1200 });
  });

  it('tracé entier sans position précédente, sur une autre ligne ou après 60 s', () => {
    const entier = { min: null, max: null, attendue: null };
    expect(fenetreTaxi(null, 'l', 5000, SEUILS)).toEqual(entier);
    expect(fenetreTaxi(prec, 'autre', 5000, SEUILS)).toEqual(entier);
    expect(fenetreTaxi(prec, 'l', 60000, SEUILS)).not.toEqual(entier);
    expect(fenetreTaxi(prec, 'l', 60001, SEUILS)).toEqual(entier);
  });
});

describe('avertissementPosition (n° 12)', () => {
  it.each([
    [0, null],
    [19.9, null],
    [20, 'taxi:non-a-jour'],
    [59.9, 'taxi:non-a-jour'],
    [60, 'taxi:position-indisponible'],
    [179, 'taxi:position-indisponible'],
  ])('à %d s : %s', (ageS, attendu) => {
    expect(avertissementPosition(ageS, SEUILS)).toBe(attendu);
  });
});

describe('actionsSurveillance (D11d)', () => {
  const rien = { nonAJour: false, averti: false, retire: false };

  it('ne fait rien avant 20 s', () => {
    expect(actionsSurveillance(19.9, rien, SEUILS)).toEqual({
      marquerNonAJour: false,
      avertir: false,
      retirer: false,
      annuler: false,
    });
  });

  it('marque non à jour à 20 s, avertit et retire à 60 s, annule à 180 s', () => {
    expect(actionsSurveillance(20, rien, SEUILS)).toMatchObject({
      marquerNonAJour: true,
      avertir: false,
    });
    expect(actionsSurveillance(60, rien, SEUILS)).toEqual({
      marquerNonAJour: true,
      avertir: true,
      retirer: true,
      annuler: false,
    });
    expect(actionsSurveillance(180, rien, SEUILS).annuler).toBe(true);
  });

  it('ne refait pas une étape déjà faite', () => {
    expect(actionsSurveillance(70, { nonAJour: true, averti: true, retire: true }, SEUILS)).toEqual(
      { marquerNonAJour: false, avertir: false, retirer: false, annuler: false },
    );
  });
});

describe('RM-07 (6-D) : temps qui reste avant « client absent »', () => {
  const s = { attente_absent_s: 120 };
  it.each([
    [0, 120],
    [40_000, 80],
    [119_001, 1],
    [120_000, 0],
    [500_000, 0],
  ])('après %i ms d’attente : %i s', (ecoule, reste) => {
    expect(absentPossibleDansS(1_000_000, 1_000_000 + ecoule, s)).toBe(reste);
  });
});
