import {
  completer,
  Creneau,
  creneauxEntre,
  HEURE_MS,
  heureDe,
  HEURES_SERVIES,
  JOUR_MS,
  Observation,
  separer,
  typeJour,
} from '../../src/prevision/creneaux';
import { evaluer, mae } from '../../src/prevision/evaluation';
import { ajusterPoisson, resoudre } from '../../src/prevision/modele-poisson';
import { referenceJourSemaine, referenceTypeJour } from '../../src/prevision/references';
import { medianePoisson, tauxVrai } from '../../scripts/evaluer-prevision';
import { estFerie, generateur, poisson } from '../../simulateur/modele';

/* Prévision de la demande (6-E, EF-45) : fonctions pures. */

const LUNDI = Date.parse('2026-09-21T00:00:00Z');
const LIGNES = ['a', 'b', 'c', 'd'];
const t = (iso: string) => Date.parse(iso);

/** Coefficients inventés pour les tests, sans rapport avec les taux du simulateur. */
const COEFFICIENTS = [
  ...HEURES_SERVIES.map((_, i) => 0.6 + 0.9 * Math.sin(i / 3)), // jours ouvrés
  ...HEURES_SERVIES.map((_, i) => 0.3 + 0.5 * Math.cos(i / 4)), // samedi, dimanche, férié
  0.35, // samedi
  -0.4, // lignes b, c, d par rapport à a
  0.2,
  0.55,
];

function muConnu(c: Creneau): number {
  const type = typeJour(c.debutMs, estFerie);
  const h = HEURES_SERVIES.indexOf(heureDe(c.debutMs));
  const l = LIGNES.indexOf(c.ligneId);
  return Math.exp(
    COEFFICIENTS[type === 'OUVRE' ? h : 20 + h] +
      (type === 'SAMEDI' ? COEFFICIENTS[40] : 0) +
      (l > 0 ? COEFFICIENTS[40 + l] : 0),
  );
}

const creneaux = (jours: number) => creneauxEntre(LIGNES, LUNDI, LUNDI + jours * JOUR_MS);

describe('créneaux et types de jour', () => {
  it('20 heures servies par jour et par ligne, sans 01 h à 04 h', () => {
    const c = creneaux(1);
    expect(c).toHaveLength(80);
    expect(c.some((x) => [1, 2, 3, 4].includes(heureDe(x.debutMs)))).toBe(false);
  });

  it.each([
    ['2026-11-17T12:00:00Z', 'OUVRE'],
    ['2026-11-18T12:00:00Z', 'DIMANCHE_FERIE'], // mercredi férié
    ['2026-11-21T12:00:00Z', 'SAMEDI'],
    ['2026-11-22T00:00:00Z', 'DIMANCHE_FERIE'], // 00 h appartient au dimanche qui commence
    ['2026-10-31T12:00:00Z', 'DIMANCHE_FERIE'], // samedi férié : le férié l'emporte
  ])('%s : %s', (iso, type) => {
    expect(typeJour(t(iso), estFerie)).toBe(type);
  });

  it('un créneau sans demande devient une observation à zéro', () => {
    const obs = completer(creneauxEntre(['a'], LUNDI + 6 * HEURE_MS, LUNDI + 9 * HEURE_MS), [
      { ligneId: 'a', debutMs: LUNDI + 7 * HEURE_MS, demandes: 5 },
    ]);
    expect(obs.map((o) => o.demandes)).toEqual([0, 5, 0]);
  });

  it('séparation chronologique : rien du test ni d’après dans l’apprentissage', () => {
    const obs = creneaux(21).map((c) => ({ ...c, demandes: 1 }));
    const debut = LUNDI + 7 * JOUR_MS;
    const { apprentissage, test } = separer(obs, debut, debut + 7 * JOUR_MS);
    expect(Math.max(...apprentissage.map((o) => o.debutMs))).toBeLessThan(debut);
    expect(Math.min(...test.map((o) => o.debutMs))).toBe(debut);
    expect(Math.max(...test.map((o) => o.debutMs))).toBeLessThan(debut + 7 * JOUR_MS);
    expect([apprentissage.length, test.length]).toEqual([560, 560]);
  });

  it('changer les demandes du test ne change aucune prévision', () => {
    const rng = generateur(3);
    const obs = creneaux(28).map((c) => ({ ...c, demandes: poisson(muConnu(c), rng) }));
    const debut = LUNDI + 21 * JOUR_MS;
    const fausses = obs.map((o) => (o.debutMs >= debut ? { ...o, demandes: 99 } : o));
    const fin = debut + 7 * JOUR_MS;
    const a = evaluer(obs, debut, fin, estFerie);
    const b = evaluer(fausses, debut, fin, estFerie);
    for (const quoi of ['modele', 'referenceJour', 'referenceType'] as const) {
      expect(b.test.map(b.previsions[quoi])).toEqual(a.test.map(a.previsions[quoi]));
    }
  });
});

describe('régression de Poisson', () => {
  it('résout un système symétrique', () => {
    const d = resoudre(
      [
        [4, 2],
        [2, 3],
      ],
      [2, 5],
    );
    expect(d[0]).toBeCloseTo(-0.5, 12);
    expect(d[1]).toBeCloseTo(2, 12);
  });

  it('cas exact (Y = mu) : retrouve les 44 coefficients', () => {
    const m = ajusterPoisson(
      creneaux(84).map((c) => ({ ...c, demandes: muConnu(c) })),
      estFerie,
    );
    expect(m.coefficients).toHaveLength(44);
    // Il ne reste que l'effet de la régularisation, 0,001 × coefficient sur le total observé.
    m.coefficients.forEach((c, j) => expect(Math.abs(c - COEFFICIENTS[j])).toBeLessThan(1e-4));
  });

  it('tirages de Poisson : retrouve les coefficients à 4 écarts-types près', () => {
    const rng = generateur(2026);
    const c = creneaux(84);
    const m = ajusterPoisson(
      c.map((x) => ({ ...x, demandes: poisson(muConnu(x), rng) })),
      estFerie,
    );
    // Écart-type d'un écart entre deux totaux de Poisson, sur l'échelle du log :
    // racine(1/D1 + 1/D2), où D1 et D2 sont les demandes attendues dans les deux groupes.
    const attendues = (garder: (x: Creneau) => boolean) =>
      c.filter(garder).reduce((s, x) => s + muConnu(x), 0);
    const type = (x: Creneau) => typeJour(x.debutMs, estFerie);
    const ligneA = attendues((x) => x.ligneId === 'a');
    const samedi = attendues((x) => type(x) === 'SAMEDI');
    const dimanche = attendues((x) => type(x) === 'DIMANCHE_FERIE');
    m.coefficients.forEach((estime, j) => {
      let variance: number;
      if (j < 40) {
        const h = HEURES_SERVIES[j % 20];
        const total = attendues(
          (x) => heureDe(x.debutMs) === h && (type(x) === 'OUVRE') === j < 20,
        );
        variance = 1 / total + 1 / ligneA + (j < 20 ? 0 : 1 / dimanche);
      } else if (j === 40) {
        variance = 1 / samedi + 1 / dimanche;
      } else {
        variance = 1 / attendues((x) => x.ligneId === LIGNES[j - 40]) + 1 / ligneA;
      }
      expect(Math.abs(estime - COEFFICIENTS[j])).toBeLessThan(4 * Math.sqrt(variance));
    });
  });

  it('une heure jamais demandée : prévision finie et proche de 0, les autres intactes', () => {
    const sans05h = (c: Creneau) => (heureDe(c.debutMs) === 5 ? 0 : muConnu(c));
    const m = ajusterPoisson(
      creneaux(84).map((c) => ({ ...c, demandes: sans05h(c) })),
      estFerie,
    );
    for (const c of creneaux(7)) {
      const p = m.prevoir(c);
      expect(Number.isFinite(p)).toBe(true);
      if (heureDe(c.debutMs) === 5) {
        expect(p).toBeGreaterThan(0);
        expect(p).toBeLessThan(0.001);
      } else {
        expect(Math.abs(p - muConnu(c))).toBeLessThan(0.001);
      }
    }
  });

  it('aucune demande du tout : converge vers des prévisions proches de 0', () => {
    const m = ajusterPoisson(
      creneaux(14).map((c) => ({ ...c, demandes: 0 })),
      estFerie,
    );
    for (const c of creneaux(7)) expect(m.prevoir(c)).toBeLessThan(0.01);
  });

  it('refuse une ligne inconnue, une heure hors service et un apprentissage vide', () => {
    const m = ajusterPoisson(
      creneaux(7).map((c) => ({ ...c, demandes: 1 })),
      estFerie,
    );
    expect(() => m.prevoir({ ligneId: 'z', debutMs: LUNDI })).toThrow('Ligne absente');
    expect(() => m.prevoir({ ligneId: 'a', debutMs: LUNDI + 3 * HEURE_MS })).toThrow(
      'hors service',
    );
    expect(() => ajusterPoisson([], estFerie)).toThrow('Aucune observation');
  });
});

describe('références', () => {
  // 8 semaines, ligne a : 10 demandes par heure les jours ouvrés, 4 le samedi, 2 le dimanche.
  const obs: Observation[] = creneauxEntre(['a'], LUNDI, LUNDI + 56 * JOUR_MS).map((c) => ({
    ...c,
    demandes: { OUVRE: 10, SAMEDI: 4, DIMANCHE_FERIE: 2 }[typeJour(c.debutMs, estFerie)],
  }));
  const ferie = { ligneId: 'a', debutMs: t('2026-11-18T12:00:00Z') };
  const mercredi = { ligneId: 'a', debutMs: t('2026-11-25T12:00:00Z') };

  it('un férié en semaine : la référence 1 prévoit un mercredi, la référence 2 un dimanche', () => {
    expect(referenceJourSemaine(obs)(ferie)).toBe(10);
    expect(referenceTypeJour(obs, estFerie)(ferie)).toBe(2);
    expect(referenceTypeJour(obs, estFerie)(mercredi)).toBe(10);
  });

  it('case jamais observée : repli sur la moyenne de la ligne à cette heure', () => {
    const unJour = obs.filter((o) => o.debutMs < LUNDI + JOUR_MS);
    expect(referenceJourSemaine(unJour)(mercredi)).toBe(10);
  });
});

describe('métrique et erreur minimale', () => {
  it('MAE : moyenne des écarts absolus', () => {
    const o = [1, 4, 6].map((demandes, i) => ({ ligneId: 'a', debutMs: i, demandes }));
    expect(mae(o, () => 3)).toBeCloseTo((2 + 1 + 3) / 3, 12);
    expect(() => mae([], () => 0)).toThrow('Aucun créneau');
  });

  it('taux vrai : la pointe commence à 07 h 30, donc 07 h vaut (4 + 12) / 2', () => {
    const taux = (iso: string) => tauxVrai({ ligneId: 'a', debutMs: t(iso) });
    expect(taux('2026-12-14T07:00:00Z')).toBeCloseTo(8, 10);
    expect(taux('2026-12-14T08:00:00Z')).toBeCloseTo(12, 10);
    expect(taux('2026-11-18T08:00:00Z')).toBeCloseTo(1.6, 10);
    expect(taux('2026-12-19T08:00:00Z')).toBeCloseTo(2.4, 10);
  });

  it.each([
    [0.2, 0],
    [1.6, 1],
    [4, 4],
    [12, 12],
  ])('médiane de Poisson(%d) = %d', (lambda, attendu) => {
    expect(medianePoisson(lambda)).toBe(attendu);
  });
});
