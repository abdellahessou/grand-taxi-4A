import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtGarde, RolesGarde } from '../../src/auth/gardes';
import { JetonsService } from '../../src/auth/jetons.service';
import { Role } from '../../src/auth/types';

function contexte(req: Record<string, unknown>, type = 'http'): ExecutionContext {
  return {
    getType: () => type,
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function reflecteur(valeur: unknown): Reflector {
  return { getAllAndOverride: () => valeur } as unknown as Reflector;
}

describe('RolesGarde', () => {
  it('laisse passer une route sans @Roles', () => {
    const g = new RolesGarde(reflecteur(undefined));
    expect(g.canActivate(contexte({ utilisateur: { id: 'u', role: 'CLIENT' } }))).toBe(true);
  });

  it('laisse passer un rôle autorisé', () => {
    const g = new RolesGarde(reflecteur(['ADMIN', 'SUPPORT'] as Role[]));
    expect(g.canActivate(contexte({ utilisateur: { id: 'u', role: 'SUPPORT' } }))).toBe(true);
  });

  it('refuse un autre rôle avec 403', () => {
    const g = new RolesGarde(reflecteur(['ADMIN'] as Role[]));
    expect(() => g.canActivate(contexte({ utilisateur: { id: 'u', role: 'CLIENT' } }))).toThrow(
      ForbiddenException,
    );
  });
});

describe('JwtGarde', () => {
  const jetons = {
    verifierAcces: jest.fn().mockResolvedValue({ id: 'u1', role: 'CLIENT' }),
  } as unknown as JetonsService;

  it('laisse passer une route @Public sans jeton', async () => {
    const g = new JwtGarde(reflecteur(true), jetons);
    await expect(g.canActivate(contexte({ headers: {} }))).resolves.toBe(true);
  });

  it('refuse une route protégée sans en-tête Authorization (401)', async () => {
    const g = new JwtGarde(reflecteur(false), jetons);
    await expect(g.canActivate(contexte({ headers: {} }))).rejects.toThrow(UnauthorizedException);
  });

  it('attache l’utilisateur du jeton à la requête', async () => {
    const g = new JwtGarde(reflecteur(false), jetons);
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer abc' } };
    await expect(g.canActivate(contexte(req))).resolves.toBe(true);
    expect(req.utilisateur).toEqual({ id: 'u1', role: 'CLIENT' });
  });
});

describe('gardes HTTP et WebSocket (D3d)', () => {
  it('laissent passer un message WebSocket, authentifié à la poignée de main', async () => {
    const jetons = { verifierAcces: jest.fn() } as unknown as JetonsService;
    await expect(
      new JwtGarde(reflecteur(false), jetons).canActivate(contexte({}, 'ws')),
    ).resolves.toBe(true);
    expect(new RolesGarde(reflecteur(['ADMIN'] as Role[])).canActivate(contexte({}, 'ws'))).toBe(
      true,
    );
    expect(jetons.verifierAcces).not.toHaveBeenCalled();
  });
});
