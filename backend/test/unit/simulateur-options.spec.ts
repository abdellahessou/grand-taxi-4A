import { DEFAUTS, lireOptions } from '../../simulateur/options';

/* Ligne de commande du simulateur (D13d). */

describe('options du simulateur', () => {
  it('sans option : mode direct, 10 taxis, ×1', () => {
    expect(lireOptions([])).toEqual(DEFAUTS);
    expect(DEFAUTS).toMatchObject({ mode: 'direct', taxis: 10, acceleration: 1 });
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

  it('formats et option inconnue', () => {
    expect(() => lireOptions(['--heure', '8h'])).toThrow('HH:MM');
    expect(() => lireOptions(['--debut', '02/11/2026'])).toThrow('AAAA-MM-JJ');
    expect(() => lireOptions(['--vitesse', '3'])).toThrow('Option inconnue : --vitesse');
  });
});
