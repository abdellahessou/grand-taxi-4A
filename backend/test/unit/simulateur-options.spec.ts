import {
  DEFAUTS,
  lireDistanceDemo,
  lireOptions,
  nombreTaxis,
  TAXIS_PAR_LIGNE,
} from '../../simulateur/options';

/* Ligne de commande du simulateur (D13d). */

describe('options du simulateur', () => {
  it('sans option : mode direct, taxis par ligne calibrés, ×1', () => {
    expect(lireOptions([])).toEqual(DEFAUTS);
    expect(DEFAUTS).toMatchObject({
      mode: 'direct',
      taxis: null,
      taxisParLigne: TAXIS_PAR_LIGNE,
      acceleration: 1,
    });
  });

  it('nombre de taxis : --taxis l’emporte sur --taxis-par-ligne × lignes', () => {
    expect(nombreTaxis(lireOptions([]), 4)).toBe(TAXIS_PAR_LIGNE * 4);
    expect(nombreTaxis(lireOptions(['--taxis-par-ligne', '3']), 4)).toBe(12);
    expect(nombreTaxis(lireOptions(['--taxis', '10', '--taxis-par-ligne', '3']), 4)).toBe(10);
    expect(() => lireOptions(['--taxis-par-ligne', '0'])).toThrow('entre 1 et 25');
  });

  it('modes et valeurs', () => {
    expect(lireOptions(['--nettoyer']).mode).toBe('nettoyer');
    expect(lireOptions(['--demo', '--absent', '--acceleration', '10'])).toMatchObject({
      mode: 'demo',
      absent: true,
      acceleration: 10,
    });
    expect(lireOptions(['--historique', '--jours', '7', '--debut', '2026-11-02'])).toMatchObject({
      mode: 'historique',
      jours: 7,
      debut: '2026-11-02',
    });
    expect(lireOptions(['--heure', '17:45', '--graine', '5']).heure).toBe('17:45');
  });

  it('bornes : accélération de ×1 à ×20 (D13d)', () => {
    expect(() => lireOptions(['--acceleration', '25'])).toThrow('entre 1 et 20');
    expect(() => lireOptions(['--acceleration'])).toThrow('entre 1 et 20');
    expect(() => lireOptions(['--acceptation', '1.5'])).toThrow('entre 0 et 1');
  });

  it('6-0 : mode des clients, places gardées, fichier de sortie', () => {
    expect(DEFAUTS).toMatchObject({ client: 'app', placesGardees: 0, sortie: null });
    expect(
      lireOptions(['--mode', 'signe', '--places-gardees', '2', '--sortie', 'b.json']),
    ).toMatchObject({ client: 'signe', placesGardees: 2, sortie: 'b.json' });
    expect(() => lireOptions(['--mode', 'velo'])).toThrow('app ou signe');
    expect(() => lireOptions(['--places-gardees', '7'])).toThrow('entre 0 et 6');
    expect(() => lireOptions(['--sortie'])).toThrow('chemin');
  });

  it('formats et option inconnue', () => {
    expect(() => lireOptions(['--heure', '8h'])).toThrow('HH:MM');
    expect(() => lireOptions(['--debut', '02/11/2026'])).toThrow('AAAA-MM-JJ');
    expect(() => lireOptions(['--vitesse', '3'])).toThrow('Option inconnue : --vitesse');
  });
});

describe('--distance-m du scénario client de la démo', () => {
  it('400 m par défaut, sinon la valeur donnée', () => {
    expect(lireDistanceDemo(undefined)).toBe(400);
    expect(lireDistanceDemo('800')).toBe(800);
    expect(lireDistanceDemo('2100')).toBe(2100);
  });

  it.each(['199', '2101', '400.5', '-400', 'abc', ''])('refuse « %s »', (texte) => {
    expect(() => lireDistanceDemo(texte)).toThrow('--distance-m attend un entier de 200 à 2100');
  });
});
