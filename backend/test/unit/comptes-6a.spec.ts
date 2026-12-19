import { ExecutionContext, ForbiddenException, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLE_MDP_TEMPORAIRE } from '../../src/auth/decorateurs';
import { JwtGarde } from '../../src/auth/gardes';
import { JetonsService } from '../../src/auth/jetons.service';
import {
  genererMotDePasseTemporaire,
  MDP_TEMPORAIRE_LONGUEUR,
  reglesNonRespectees,
} from '../../src/auth/mot-de-passe';
import { masquerCin, normaliserCin } from '../../src/commun/cin';
import { lireAdaptateurSms, SmsJournal } from '../../src/sms/sms';

/* Partie 6-A : règles pures des comptes (RM-20, RM-21, D4 a, D9 a, EF-52). */

describe('CIN (RM-21)', () => {
  it.each([
    ['ab 123456', 'AB123456'],
    ['a1', 'A1'],
    [' X 98765 ', 'X98765'],
  ])('normalise %p en %p', (saisie, attendu) => {
    expect(normaliserCin(saisie)).toBe(attendu);
  });

  it.each(['123456', 'ABC123', 'AB1234567', 'AB', 'A-12345', ''])('refuse %p', (saisie) => {
    expect(normaliserCin(saisie)).toBeNull();
  });

  it('masque tout sauf les 4 premiers caractères pour le support (EF-53)', () => {
    expect(masquerCin('AB123456')).toBe('AB12****');
    expect(masquerCin('X98765')).toBe('X987**');
  });

  it('garde au moins un caractère masqué sur un numéro court, et laisse null', () => {
    expect(masquerCin('A12')).toBe('A1*');
    expect(masquerCin('A1')).toBe('A*');
    expect(masquerCin(null)).toBeNull();
  });
});

describe('règles du mot de passe (D9 a)', () => {
  const TEL = '+212612345678';

  it('accepte 8 à 128 caractères différents du téléphone', () => {
    expect(reglesNonRespectees('abcdefgh', TEL)).toEqual([]);
    expect(reglesNonRespectees('a'.repeat(128), TEL)).toEqual([]);
  });

  it('refuse moins de 8 et plus de 128 caractères', () => {
    expect(reglesNonRespectees('abcdefg', TEL)).toEqual(['Au moins 8 caractères']);
    expect(reglesNonRespectees('a'.repeat(129), TEL)).toEqual(['Au plus 128 caractères']);
  });

  it.each([
    '0612345678',
    '612345678',
    '212612345678',
    '+212612345678',
    '00212612345678',
    '06 12 34 56 78',
  ])('refuse le numéro de téléphone écrit %p', (mdp) => {
    expect(reglesNonRespectees(mdp, TEL)).toContain('Différent du numéro de téléphone');
  });

  it("n'applique pas la règle du téléphone sans téléphone (compte anonymisé)", () => {
    expect(reglesNonRespectees('0612345678', null)).toEqual([]);
  });
});

describe('mot de passe temporaire (RM-20)', () => {
  it('a 10 caractères sans caractère ambigu (0, O, 1, l, I)', () => {
    for (let i = 0; i < 200; i++) {
      const m = genererMotDePasseTemporaire();
      expect(m).toHaveLength(MDP_TEMPORAIRE_LONGUEUR);
      expect(m).toMatch(/^[A-HJ-NP-Za-km-z2-9]+$/);
    }
  });

  it('respecte les règles D9 a et change à chaque appel', () => {
    const tirages = new Set(Array.from({ length: 100 }, () => genererMotDePasseTemporaire()));
    expect(tirages.size).toBe(100);
    for (const m of tirages) expect(reglesNonRespectees(m, '+212612345678')).toEqual([]);
  });
});

describe('JwtGarde et mot de passe temporaire (D4 a)', () => {
  function contexte(req: Record<string, unknown>): ExecutionContext {
    return {
      getType: () => 'http',
      getHandler: () => () => undefined,
      getClass: () => class {},
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
  }
  const reflecteur = (permis: boolean) =>
    ({
      getAllAndOverride: (cle: string) => (cle === CLE_MDP_TEMPORAIRE ? permis : false),
    }) as unknown as Reflector;
  const jetons = {
    verifierAcces: jest.fn().mockResolvedValue({ id: 'u1', role: 'CHAUFFEUR', mdpTemp: true }),
  } as unknown as JetonsService;
  const req = () => ({ headers: { authorization: 'Bearer abc' } });

  it('refuse une route ordinaire avec le code MOT_DE_PASSE_A_CHANGER (403)', async () => {
    const g = new JwtGarde(reflecteur(false), jetons);
    const err = await g.canActivate(contexte(req())).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect((err as ForbiddenException).getResponse()).toMatchObject({
      code: 'MOT_DE_PASSE_A_CHANGER',
    });
  });

  it('laisse passer une route marquée @PermisAvecMotDePasseTemporaire', async () => {
    const g = new JwtGarde(reflecteur(true), jetons);
    await expect(g.canActivate(contexte(req()))).resolves.toBe(true);
  });
});

describe('SMS (EF-52)', () => {
  it("n'accepte que l'adaptateur journal, par défaut", () => {
    expect(lireAdaptateurSms(undefined)).toBe('journal');
    expect(lireAdaptateurSms('journal')).toBe('journal');
    expect(() => lireAdaptateurSms('twilio')).toThrow();
  });

  it('garde les derniers SMS envoyés, 100 au plus', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const sms = new SmsJournal();
    for (let i = 0; i < 105; i++) {
      await sms.envoyer('+212612345678', { type: 'CODE_CONFIRMATION', texte: `n${i}` });
    }
    expect(sms.historique).toHaveLength(100);
    expect(sms.historique.at(-1)).toMatchObject({ telephone: '+212612345678', texte: 'n104' });
  });
});
