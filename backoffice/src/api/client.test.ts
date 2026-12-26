import { describe, expect, it } from 'vitest';
import { ClientApi, ErreurApi } from './client';
import { ADMIN, ApiSimulee, clientConnecte, stockageMemoire, type Appel } from '../test/api-simulee';

describe('ClientApi (D3 a)', () => {
  it('connexion ADMIN : jeton en mémoire, seul le refresh va en sessionStorage', async () => {
    const sim = new ApiSimulee().sur('POST /auth/connexion', {
      utilisateur: ADMIN,
      jetons: { acces: 'acces-1', refresh: 'refresh-1' },
    });
    sim.sur('GET /admin/villes', []);
    const stockage = stockageMemoire();
    const api = new ClientApi(sim.fetch, stockage);
    await api.connecter('0600000001', 'secret');
    expect(JSON.parse(stockage.valeur!)).toEqual({ refresh: 'refresh-1', utilisateur: ADMIN });
    expect(stockage.valeur).not.toContain('acces-1');
    await api.get('/admin/villes');
    expect(sim.appelsA('GET', '/admin/villes')[0]!.auth).toBe('Bearer acces-1');
  });

  it('refuse un compte CLIENT et révoque aussitôt son refresh', async () => {
    const sim = new ApiSimulee()
      .sur('POST /auth/connexion', {
        utilisateur: { id: 'c', telephone: '0611111111', role: 'CLIENT' },
        jetons: { acces: 'a', refresh: 'r-client' },
      })
      .sur('POST /auth/deconnexion', { statut: 204 });
    const stockage = stockageMemoire();
    const api = new ClientApi(sim.fetch, stockage);
    await expect(api.connecter('0611111111', 'x')).rejects.toThrow(
      "Ce compte est un compte client : le back-office est réservé à l'administration et au support.",
    );
    expect(sim.appelsA('POST', '/auth/deconnexion')[0]!.corps).toEqual({ refreshToken: 'r-client' });
    expect(stockage.valeur).toBeNull();
    expect(api.connecte).toBe(false);
  });

  it('trois 401 simultanés : un seul rafraîchissement, puis les trois requêtes rejouées', async () => {
    const sim = new ApiSimulee();
    let rafraichissements = 0;
    sim.sur('POST /auth/rafraichir', () => {
      rafraichissements++;
      return { corps: { acces: 'acces-2', refresh: 'refresh-3' } };
    });
    sim.sur('GET /admin/villes', (a: Appel) =>
      a.auth === 'Bearer acces-2' ? { corps: [] } : { statut: 401, corps: { message: 'expiré' } },
    );
    const api = new ClientApi(
      sim.fetch,
      stockageMemoire(JSON.stringify({ refresh: 'refresh-1', utilisateur: ADMIN })),
    );
    // Jeton d'accès périmé gardé en mémoire.
    (api as unknown as { acces: string }).acces = 'acces-perime';
    await Promise.all([api.get('/admin/villes'), api.get('/admin/villes'), api.get('/admin/villes')]);
    expect(rafraichissements).toBe(1);
    expect(sim.appelsA('GET', '/admin/villes').filter((a) => a.auth === 'Bearer acces-2')).toHaveLength(3);
  });

  it('refresh refusé : session oubliée et écouteurs prévenus', async () => {
    const sim = new ApiSimulee()
      .sur('POST /auth/rafraichir', { statut: 401, corps: { message: 'révoqué' } })
      .sur('GET /admin/villes', { statut: 401, corps: {} });
    const stockage = stockageMemoire(JSON.stringify({ refresh: 'r', utilisateur: ADMIN }));
    const api = new ClientApi(sim.fetch, stockage);
    (api as unknown as { acces: string }).acces = 'perime';
    let perdue = 0;
    api.ecouterSessionPerdue(() => perdue++);
    await expect(api.get('/admin/villes')).rejects.toMatchObject({ statut: 401 });
    expect(perdue).toBe(1);
    expect(stockage.valeur).toBeNull();
  });

  it("rend le message d'erreur de l'API (tableau de validation joint)", async () => {
    const sim = new ApiSimulee();
    const api = clientConnecte(sim, ADMIN);
    sim.sur('PATCH /admin/parametres/corridor_m', {
      statut: 400,
      corps: { message: ['corridor_m : entre 100 et 800 m'] },
    });
    const e = (await api
      .patch('/admin/parametres/corridor_m', { valeur: 900 })
      .catch((x: unknown) => x)) as ErreurApi;
    expect(e).toBeInstanceOf(ErreurApi);
    expect(e.message).toBe('corridor_m : entre 100 et 800 m');
    expect(e.statut).toBe(400);
  });

  it('API injoignable : message clair, sans statut', async () => {
    const api = new ClientApi(() => Promise.reject(new TypeError('Failed to fetch')), stockageMemoire());
    await expect(api.connecter('0600000001', 'x')).rejects.toMatchObject({ statut: null });
  });
});
