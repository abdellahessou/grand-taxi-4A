import {
  attenteStationS,
  centile,
  demandesParHeure,
  estFerie,
  estPointe,
  generateur,
  lireHeure,
  placesGardeesDepart,
  planifierDemandes,
  resumer,
  poisson,
  tirerIssue,
  tirerPlaces,
  verifierPeriodeGmt,
  transitions,
  vitesseKmh,
} from '../../simulateur/modele';

/* Modèle du simulateur (D13d, EF-47, EF-48) : hypothèses chiffrées et tirages. */

describe('générateur pseudo-aléatoire', () => {
  it('même graine, même suite ; valeurs dans [0, 1[', () => {
    const a = generateur(42);
    const b = generateur(42);
    const sa = Array.from({ length: 1000 }, a);
    expect(Array.from({ length: 1000 }, b)).toEqual(sa);
    expect(sa.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(generateur(43)()).not.toBe(sa[0]);
  });

  it('Poisson : moyenne proche de lambda, 0 pour lambda nul', () => {
    const rng = generateur(1);
    const n = 20_000;
    let somme = 0;
    for (let i = 0; i < n; i++) somme += poisson(3, rng);
    expect(somme / n).toBeGreaterThan(2.9);
    expect(somme / n).toBeLessThan(3.1);
    expect(poisson(0, rng)).toBe(0);
  });
});

describe('heures de pointe HR-7 (hypothèse)', () => {
  it.each([
    ['07:29', false],
    ['07:30', true],
    ['09:29', true],
    ['09:30', false],
    ['12:00', false],
    ['17:30', true],
    ['19:30', false],
  ])('%s → pointe %s', (h, attendu) => {
    expect(estPointe(lireHeure(h))).toBe(attendu);
  });

  it('vitesse 20–30 km/h en pointe, 25–40 km/h hors pointe', () => {
    const rng = generateur(7);
    for (let i = 0; i < 500; i++) {
      const vp = vitesseKmh(lireHeure('08:00'), rng);
      const vc = vitesseKmh(lireHeure('11:00'), rng);
      expect(vp).toBeGreaterThanOrEqual(20);
      expect(vp).toBeLessThanOrEqual(30);
      expect(vc).toBeGreaterThanOrEqual(25);
      expect(vc).toBeLessThanOrEqual(40);
    }
  });

  it('départ de la station : plein par défaut (HR-11 rejetée), scénario écarté rejouable', () => {
    expect(placesGardeesDepart(lireHeure('08:00'))).toBe(0);
    expect(placesGardeesDepart(lireHeure('11:00'))).toBe(0);
    expect(placesGardeesDepart(lireHeure('08:00'), 2)).toBe(2);
    expect(placesGardeesDepart(lireHeure('18:30'), 2)).toBe(2);
    expect(placesGardeesDepart(lireHeure('11:00'), 2)).toBe(0);
  });

  it('6-0 : planning des demandes reproductible, trié, au taux du modèle', () => {
    const a = planifierDemandes(lireHeure('07:00'), 3 * 3600, 4, 2, false, 0.05, generateur(43));
    const b = planifierDemandes(lireHeure('07:00'), 3 * 3600, 4, 2, false, 0.05, generateur(43));
    expect(a).toEqual(b);
    expect(a.every((d, i) => i === 0 || a[i - 1].tS <= d.tS)).toBe(true);
    expect(a.every((d) => d.tS >= 0 && d.tS < 3 * 3600 && d.ligne >= 0 && d.ligne < 4)).toBe(true);
    // Mardi 07:00–10:00 : 30 min à 4/h puis 2 h de pointe à 12/h puis 30 min à 4/h, par ligne,
    // soit 28 demandes attendues par ligne, 112 sur 4 lignes.
    expect(a.length).toBeGreaterThan(80);
    expect(a.length).toBeLessThan(145);
    const pointe = a.filter((d) => d.tS >= 1800 && d.tS < 9000).length;
    expect(pointe / a.length).toBeGreaterThan(0.7);
  });

  it('6-0 : résumé des attentes en minutes', () => {
    expect(resumer([])).toEqual({ n: 0, moyenneMin: null, medianeMin: null, p90Min: null });
    expect(resumer([60, 120, 180, 240, 1200])).toEqual({
      n: 5,
      moyenneMin: 6,
      medianeMin: 3,
      p90Min: 20,
    });
  });

  it('attente à la station : 3–5 min en pointe, 20–30 min en heure creuse (C07)', () => {
    const rng = generateur(8);
    for (let i = 0; i < 500; i++) {
      const p = attenteStationS(lireHeure('18:00'), rng);
      const c = attenteStationS(lireHeure('15:00'), rng);
      expect(p).toBeGreaterThanOrEqual(180);
      expect(p).toBeLessThanOrEqual(300);
      expect(c).toBeGreaterThanOrEqual(1200);
      expect(c).toBeLessThanOrEqual(1800);
    }
  });
});

describe('demandes par heure (EF-47)', () => {
  const MARDI = 2;
  it('pointes du matin et de la sortie des bureaux en semaine', () => {
    expect(demandesParHeure(lireHeure('08:00'), MARDI, false)).toBe(12);
    expect(demandesParHeure(lireHeure('18:00'), MARDI, false)).toBe(12);
    expect(demandesParHeure(lireHeure('11:00'), MARDI, false)).toBe(4);
    expect(demandesParHeure(lireHeure('02:00'), MARDI, false)).toBe(0.5);
  });

  it('samedi réduit, dimanche et jours fériés sans pointe', () => {
    expect(demandesParHeure(lireHeure('08:00'), 6, false)).toBeCloseTo(2.4);
    expect(demandesParHeure(lireHeure('08:00'), 0, false)).toBeCloseTo(1.6);
    expect(demandesParHeure(lireHeure('08:00'), MARDI, true)).toBeCloseTo(1.6);
  });

  it('jours fériés nationaux à date fixe ; fêtes religieuses non couvertes', () => {
    expect(estFerie(new Date('2026-11-18T10:00:00Z'))).toBe(true);
    expect(estFerie(new Date('2026-10-31T10:00:00Z'))).toBe(true);
    expect(estFerie(new Date('2026-11-17T10:00:00Z'))).toBe(false);
  });
});

describe('tirages des issues et des places', () => {
  it('fréquences proches des hypothèses', () => {
    const rng = generateur(3);
    const n = 50_000;
    const issues: Record<string, number> = {};
    const places: Record<number, number> = {};
    for (let i = 0; i < n; i++) {
      const x = tirerIssue(rng);
      issues[x] = (issues[x] ?? 0) + 1;
      const p = tirerPlaces(rng);
      places[p] = (places[p] ?? 0) + 1;
    }
    expect(issues.TERMINEE / n).toBeCloseTo(0.71, 1);
    expect(issues.REFUSEE / n).toBeCloseTo(0.1, 1);
    expect(issues.EXPIREE / n).toBeCloseTo(0.1, 1);
    expect(places[1] / n).toBeCloseTo(0.7, 1);
    expect(Object.keys(places).sort()).toEqual(['1', '2', '3']);
  });

  it('lireHeure refuse une heure invalide', () => {
    expect(() => lireHeure('24:00')).toThrow('Heure invalide');
    expect(() => lireHeure('8h')).toThrow('Heure invalide');
  });
});

describe('centile (mesure ENF-03)', () => {
  it('rang le plus proche', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(centile(v, 95)).toBe(95);
    expect(centile(v, 50)).toBe(50);
    expect(centile([5, 1, 3], 95)).toBe(5);
    expect(centile([], 95)).toBeNull();
  });
});

describe('heure légale GMT (décret n° 2.26.530)', () => {
  it('refuse un historique qui commence avant le 20/09/2026, accepte à partir de cette date', () => {
    expect(() => verifierPeriodeGmt(Date.UTC(2026, 8, 19))).toThrow(/2026-09-20/);
    expect(() => verifierPeriodeGmt(Date.UTC(2026, 8, 20))).not.toThrow();
    expect(() => verifierPeriodeGmt(Date.UTC(2026, 10, 2))).not.toThrow();
  });
});

describe('transitions de l’historique (diagramme 03)', () => {
  const t0 = Date.UTC(2026, 10, 2, 7, 0);
  it('TERMINEE : chemin complet, horodatages croissants, terminee_le renseigné', () => {
    const { liste, termineeLe } = transitions('TERMINEE', t0, 3000, generateur(1));
    expect(liste.map((x) => `${x.de ?? '*'}>${x.vers}:${x.acteur}`)).toEqual([
      '*>DEMANDEE:CLIENT',
      'DEMANDEE>ACCEPTEE:CHAUFFEUR',
      'ACCEPTEE>EN_APPROCHE:SYSTEME',
      'EN_APPROCHE>A_BORD:CHAUFFEUR',
      'A_BORD>TERMINEE:SYSTEME',
    ]);
    for (let i = 1; i < liste.length; i++) expect(liste[i].t).toBeGreaterThan(liste[i - 1].t);
    expect(termineeLe).toBe(liste[4].t);
  });

  it('EXPIREE au bout de 30 s (RM-04), NON_PRESENTE après au moins 120 s (RM-07)', () => {
    const e = transitions('EXPIREE', t0, 3000, generateur(2));
    expect(e.liste[1]).toMatchObject({ vers: 'EXPIREE', acteur: 'SYSTEME', t: t0 + 30_000 });
    expect(e.termineeLe).toBeNull();
    const n = transitions('NON_PRESENTE', t0, 3000, generateur(2)).liste;
    expect(n.map((x) => x.vers)).toEqual(['DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'NON_PRESENTE']);
    expect(n[3].t - n[2].t).toBeGreaterThanOrEqual(150_000);
  });

  it('ANNULEE par le client après acceptation, REFUSEE par le chauffeur', () => {
    expect(transitions('ANNULEE', t0, 3000, generateur(4)).liste.map((x) => x.vers)).toEqual([
      'DEMANDEE',
      'ACCEPTEE',
      'ANNULEE',
    ]);
    const r = transitions('REFUSEE', t0, 3000, generateur(4)).liste;
    expect(r[1]).toMatchObject({ de: 'DEMANDEE', vers: 'REFUSEE', acteur: 'CHAUFFEUR' });
  });
});
