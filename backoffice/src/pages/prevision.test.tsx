import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { CreneauPrevu, PrevisionDemande } from '../api/types';
import { ADMIN, ApiSimulee, clientConnecte } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';
import { ecart, parHeure } from './PrevisionDemande';

/* EF-45 (6-E) : section « Prévision de la demande » de la page Statistiques. */

const STATS = { du: '', au: '', total: 0, simulees: 0, propositions: 0, tauxExpiration: 0, tauxRefus: 0, parLigne: [], parCreneau: [] };
const LIGNES = [
  { id: 'l-1', nom: 'Agdal → Hay Riad' },
  { id: 'l-2', nom: 'Bab Chellah → Hay Riad' },
];

/** 2 jours, 2 heures ; la ligne 2 n'a aucune demande. */
const creneaux = (jours: string[], reel: boolean): CreneauPrevu[] =>
  jours.flatMap((j) =>
    ['08', '09'].flatMap((h) =>
      LIGNES.map(({ id }) => ({
        ligneId: id,
        debut: `${j}T${h}:00:00.000Z`,
        prevues: id === 'l-1' ? 2.25 : 0.5,
        ...(reel ? { reelles: id === 'l-1' ? 3 : 0 } : {}),
      })),
    ),
  );

const PREVISION: PrevisionDemande = {
  etat: 'PRETE',
  lignes: LIGNES,
  mae: {
    global: { modele: 1.464, referenceJour: 1.535, referenceType: 1.478 },
    parLigne: [
      { ligneId: 'l-1', modele: 1.585, referenceJour: 1.665, referenceType: 1.5 },
      { ligneId: 'l-2', modele: 1.40912, referenceJour: 1.40893, referenceType: 1.416 },
    ],
  },
  test: { du: '2026-12-14', au: '2026-12-15', creneaux: creneaux(['2026-12-14', '2026-12-15'], true) },
  suivante: { du: '2026-12-21', au: '2026-12-22', creneaux: creneaux(['2026-12-21', '2026-12-22'], false) },
};

function ouvrir(reponse: unknown, adresse = '/statistiques') {
  const sim = new ApiSimulee()
    .sur('GET /lignes', LIGNES)
    .sur('GET /admin/statistiques', STATS)
    .sur('GET /admin/previsions', reponse);
  rendreApp(clientConnecte(sim, ADMIN), adresse);
  return screen.findByRole('region', { name: 'Prévision de la demande' });
}

const cellules = (ligne: HTMLElement) => within(ligne).getAllByRole('cell').map((c) => c.textContent);

describe('calculs', () => {
  it('écart signé, égalité à trois décimales, modèle qui perd', () => {
    expect(ecart(1.464, 1.535)).toBe('-4,6 %');
    expect(ecart(1.40912, 1.40893)).toBe('0,0 % (égalité)');
    expect(ecart(1.585, 1.5)).toBe('+5,7 %');
  });

  it('somme par heure ; pas de demande réelle inventée quand elle n’existe pas', () => {
    expect(parHeure(creneaux(['2026-12-14', '2026-12-15'], true))).toEqual([
      { heure: '08 h', prevues: 5.5, reelles: 6 },
      { heure: '09 h', prevues: 5.5, reelles: 6 },
    ]);
    expect(parHeure(creneaux(['2026-12-21'], false))[0]).toEqual({ heure: '08 h', prevues: 2.75 });
  });
});

describe('affichage', () => {
  it('MAE globale et par ligne avec les écarts, y compris l’égalité et la défaite', async () => {
    const s = await ouvrir(PREVISION);
    const global = await within(s).findByRole('row', { name: /^Toutes les lignes/ });
    expect(cellules(global)).toEqual(['1,464', '1,535', '-4,6 %', '1,478', '-0,9 %']);
    expect(cellules(within(s).getByRole('row', { name: /^Agdal/ }))).toEqual([
      '1,585', '1,665', '-4,8 %', '1,500', '+5,7 %',
    ]);
    expect(cellules(within(s).getByRole('row', { name: /^Bab Chellah/ }))).toEqual([
      '1,409', '1,409', '0,0 % (égalité)', '1,416', '-0,5 %',
    ]);
    expect(within(s).getByText(/graine 42 avec la commande du README/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/meilleur/i);
  });

  it('semaine de test : réel et prévu par ligne et par heure, zéros compris, puis un seul jour', async () => {
    const s = await ouvrir(PREVISION);
    const test = await within(s).findByRole('region', { name: /Semaine de test/ });
    expect(cellules(within(test).getByRole('row', { name: /^08 h/ }))).toEqual(['6', '4,5', '0', '1,0']);
    await userEvent.selectOptions(within(test).getByRole('combobox', { name: 'Jour' }), '2026-12-14');
    expect(cellules(within(test).getByRole('row', { name: /^08 h/ }))).toEqual(['3', '2,3', '0', '0,5']);
    expect(within(test).getByText(/somme des lignes, le lundi 14\/12\./)).toBeInTheDocument();
  });

  it('7 jours suivants : marqués « prévision », sans colonne de demande réelle', async () => {
    const s = await ouvrir(PREVISION);
    await userEvent.click(await within(s).findByRole('button', { name: '7 jours suivants' }));
    expect(within(s).queryByRole('region', { name: 'Semaine de test' })).toBeNull();
    const suite = await within(s).findByRole('region', { name: '7 jours suivants' });
    expect(within(suite).getByText('prévision')).toBeInTheDocument();
    expect(within(suite).queryByText('Simulé')).toBeNull();
    expect(cellules(within(suite).getByRole('row', { name: /^08 h/ }))).toEqual(['4,5', '1,0']);
  });

  it('filtre de ligne de la page : tableaux d’une ligne, MAE de toutes', async () => {
    const s = await ouvrir(PREVISION, '/statistiques?ligneId=l-2');
    const test = await within(s).findByRole('region', { name: /Semaine de test/ });
    expect(cellules(within(test).getByRole('row', { name: /^08 h/ }))).toEqual(['0', '1,0']);
    expect(within(s).getByRole('row', { name: /^Agdal/ })).toBeInTheDocument();
  });
});

describe('mention « Données simulées » dans tous les états', () => {
  it.each([
    ['aucune prévision', { etat: 'AUCUNE' }, 'Aucune prévision en base.'],
    ['prévisions périmées', { etat: 'PERIMEE' }, 'ne correspondent plus'],
  ])('%s : message et commandes', async (_, corps, message) => {
    const s = await ouvrir(corps);
    expect(await within(s).findByText(new RegExp(message))).toBeInTheDocument();
    expect(within(s).getByText('Données simulées')).toBeInTheDocument();
    const commandes = s.querySelector('pre')!.textContent;
    expect(commandes).toContain('npm run simulateur -- --historique --debut 2026-09-21 --jours 91 --graine 42');
    expect(commandes).toContain('npm run prevision');
  });

  it('erreur de l’API', async () => {
    const s = await ouvrir({ statut: 500, corps: { message: 'Erreur interne' } });
    expect(await within(s).findByRole('alert', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(within(s).getByText('Données simulées')).toBeInTheDocument();
  }, 10_000);

  it('chargement', async () => {
    const s = await ouvrir(() => new Promise(() => undefined));
    expect(within(s).getByText('Chargement…')).toBeInTheDocument();
    expect(within(s).getByText('Données simulées')).toBeInTheDocument();
  });
});
