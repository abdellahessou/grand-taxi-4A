import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Utilisateur } from '../api/client';
import { ADMIN, ApiSimulee, clientConnecte, SUPPORT } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';

/** La page « Mon profil » suffit : ces tests portent sur le cadre, pas sur les listes. */
function ouvrir(u: Utilisateur, preparer: (sim: ApiSimulee) => void = () => {}) {
  const sim = new ApiSimulee()
    .sur('GET /moi', { ...u, prenom: null, nom: null, creeLe: '2026-12-01T10:00:00Z' })
    .sur('GET /admin/signalements/compteurs', { total: 9, OUVERT: 2, TRAITE: 4, CLASSE: 3 })
    .sur('GET /admin/echeances', [{ type: 'PERMIS' }, { type: 'PERMIS' }, { type: 'AGREMENT' }]);
  preparer(sim);
  rendreApp(clientConnecte(sim, u), '/profil');
  return sim;
}

const menu = () => within(screen.getByRole('navigation', { name: 'Menu principal' }));
const groupes = () => menu().getAllByRole('list').map((l) => document.getElementById(l.getAttribute('aria-labelledby')!)!.textContent);

describe('menu groupé et compteurs', () => {
  it("quatre groupes pour l'ADMIN, avec les compteurs des signalements et des échéances", async () => {
    ouvrir(ADMIN);
    expect(groupes()).toEqual(['Exploitation', 'Flotte', 'Modération', 'Réglages']);
    expect(await menu().findByRole('link', { name: /Signalements 2 à traiter/ })).toBeInTheDocument();
    expect(await menu().findByRole('link', { name: /Échéances 3 à traiter/ })).toBeInTheDocument();
  });

  it("SUPPORT : aucun groupe vide et aucun appel à la route des échéances", async () => {
    const sim = ouvrir(SUPPORT);
    expect(await menu().findByRole('link', { name: /Signalements 2 à traiter/ })).toBeInTheDocument();
    expect(groupes()).toEqual(['Modération', 'Réglages']);
    expect(sim.appelsA('GET', '/admin/echeances')).toHaveLength(0);
  });

  it('un compteur en échec ou à zéro est absent, le menu reste entier', async () => {
    const sim = ouvrir(ADMIN, (s) =>
      s
        .sur('GET /admin/signalements/compteurs', { statut: 500, corps: { message: 'panne' } })
        .sur('GET /admin/echeances', []),
    );
    await waitFor(() => {
      expect(sim.appelsA('GET', '/admin/signalements/compteurs')).toHaveLength(1);
      expect(sim.appelsA('GET', '/admin/echeances')).toHaveLength(1);
    });
    expect(await screen.findByText('01/12/2026 10:00')).toBeInTheDocument();
    expect(menu().getAllByRole('link')).toHaveLength(11);
    expect(menu().queryByText(/à traiter/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('au-delà de 99, le compteur affiche « 99+ »', async () => {
    ouvrir(SUPPORT, (s) =>
      s.sur('GET /admin/signalements/compteurs', { total: 260, OUVERT: 240, TRAITE: 15, CLASSE: 5 }),
    );
    expect(await menu().findByText('99+')).toBeInTheDocument();
  });
});

describe('menu sur téléphone', () => {
  const boutonOuvrir = () => screen.getByLabelText('Ouvrir le menu');
  const boutonFermer = () => screen.queryByRole('button', { name: 'Fermer le menu' });

  it("s'ouvre avec le bouton, rend la page inerte et prend le focus", async () => {
    ouvrir(ADMIN);
    expect(boutonOuvrir()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(boutonOuvrir());
    expect(boutonOuvrir()).toHaveAttribute('aria-expanded', 'true');
    expect(boutonFermer()).toHaveFocus();
    expect(document.querySelector('main')).toHaveAttribute('inert');
  });

  it.each([
    ['le bouton', () => userEvent.click(boutonFermer()!)],
    ['Échap', () => userEvent.keyboard('{Escape}')],
    ["le choix d'une page", () => userEvent.click(menu().getByRole('link', { name: 'Mon profil' }))],
  ])('se ferme avec %s et rend le focus au bouton', async (_, fermer) => {
    ouvrir(ADMIN);
    await userEvent.click(boutonOuvrir());
    await fermer();
    expect(boutonFermer()).toBeNull();
    expect(document.querySelector('main')).not.toHaveAttribute('inert');
    expect(boutonOuvrir()).toHaveFocus();
  });
});
