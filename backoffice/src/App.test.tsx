import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ClientApi } from './api/client';
import { ADMIN, ApiSimulee, clientConnecte, stockageMemoire, SUPPORT } from './test/api-simulee';
import { rendreApp } from './test/rendu';

describe('connexion et menu selon le rôle (HR-9)', () => {
  it("connexion puis menu de l'administrateur, page Chauffeurs en accueil", async () => {
    const sim = new ApiSimulee()
      .sur('POST /auth/connexion', { utilisateur: ADMIN, jetons: { acces: 'a', refresh: 'r' } })
      .sur('GET /admin/chauffeurs', []);
    rendreApp(new ClientApi(sim.fetch, stockageMemoire()));
    await userEvent.type(screen.getByLabelText('Téléphone'), '0600000001');
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'secret');
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('heading', { name: 'Chauffeurs' })).toBeInTheDocument();
    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    // 6-A : 9 entrées avec les échéances ; 6-B : 10 avec le profil ; 6-D : 11 avec la carte.
    expect(menu.getAllByRole('link')).toHaveLength(11);
  });

  it('le support ne voit que la modération et ne peut pas ouvrir une page ADMIN', async () => {
    const sim = new ApiSimulee().sur('GET /admin/signalements?statut=OUVERT', []);
    rendreApp(clientConnecte(sim, SUPPORT), '/parametres');
    expect(await screen.findByRole('heading', { name: 'Signalements' })).toBeInTheDocument();
    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    expect(menu.getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Signalements',
      'Comptes',
      'Évaluations',
      'Annulations répétées',
      'Mon profil',
    ]);
    expect(sim.appelsA('GET', '/admin/parametres')).toHaveLength(0);
  });

  it("affiche le refus de l'API (mauvais mot de passe)", async () => {
    const sim = new ApiSimulee().sur('POST /auth/connexion', {
      statut: 401,
      corps: { message: 'Identifiants invalides' },
    });
    rendreApp(new ClientApi(sim.fetch, stockageMemoire()));
    await userEvent.type(screen.getByLabelText('Téléphone'), '0600000001');
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'faux');
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Identifiants invalides');
  });

  it("déconnexion : révoque le refresh et revient à l'écran de connexion", async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/signalements?statut=OUVERT', [])
      .sur('POST /auth/deconnexion', { statut: 204 });
    rendreApp(clientConnecte(sim, SUPPORT));
    await userEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }));
    expect(await screen.findByRole('button', { name: 'Se connecter' })).toBeInTheDocument();
    expect(sim.appelsA('POST', '/auth/deconnexion')[0]!.corps).toEqual({ refreshToken: 'refresh-2' });
  });
});
