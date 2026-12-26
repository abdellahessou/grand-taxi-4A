import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Compte, Evaluation, Signalement } from '../api/types';
import { ApiSimulee, clientConnecte, SUPPORT } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';

const SIGNALEMENT: Signalement = {
  id: 's-1',
  motif: 'COMPORTEMENT',
  statut: 'OUVERT',
  reservationId: 'r-1',
  creeLe: '2026-12-15T09:00:00.000Z',
  traiteLe: null,
  traitePar: null,
  auteur: { id: 'u-cl', telephone: '0611111111', suspendu: false },
  chauffeur: { id: 'u-ch', chauffeurId: 'ch-1', telephone: '0622222222', suspendu: false },
};

describe('Signalements (EF-31)', () => {
  it("montre l'historique de la course, suspend le chauffeur et marque traité", async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/signalements?statut=OUVERT', [SIGNALEMENT])
      .sur('GET /reservations/r-1', {
        id: 'r-1',
        etat: 'ANNULEE',
        nbPlaces: 1,
        numeroTaxi: '142',
        ligneNom: 'Agdal → Hay Riad',
        demandeeLe: '2026-12-15T08:30:00.000Z',
        motifAnnulation: 'CLIENT',
        transitions: [
          { de: null, vers: 'DEMANDEE', acteur: 'CLIENT', horodatage: '2026-12-15T08:30:00.000Z' },
          { de: 'DEMANDEE', vers: 'ACCEPTEE', acteur: 'CHAUFFEUR', horodatage: '2026-12-15T08:30:10.000Z' },
          { de: 'ACCEPTEE', vers: 'ANNULEE', acteur: 'SYSTEME', horodatage: '2026-12-15T08:31:00.000Z' },
        ],
      })
      .sur('PATCH /admin/utilisateurs/u-ch/suspension', { id: 'u-ch', suspendu: true })
      .sur('PATCH /admin/signalements/s-1', { id: 's-1', statut: 'TRAITE' });
    rendreApp(clientConnecte(sim, SUPPORT), '/signalements');
    await userEvent.click(await screen.findByRole('button', { name: 'Historique de la course' }));
    const histo = await screen.findByRole('list', { name: 'Historique de la course' });
    expect(within(histo).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      '15/12/2026 08:30 · Demandée (client)',
      '15/12/2026 08:30 · Acceptée (chauffeur)',
      '15/12/2026 08:31 · Annulée (système)',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Suspendre le chauffeur' }));
    await userEvent.click(screen.getByRole('button', { name: 'Marquer traité' }));
    expect(sim.appelsA('PATCH', '/admin/utilisateurs/u-ch/suspension')[0]!.corps).toEqual({ suspendu: true });
    expect(sim.appelsA('PATCH', '/admin/signalements/s-1')[0]!.corps).toEqual({ statut: 'TRAITE' });
  });
});

const comptes: Compte[] = [
  { id: 'u-cl', telephone: '0611111111', role: 'CLIENT', suspendu: false, creeLe: '2026-12-01T10:00:00Z' },
  { id: 'u-admin', telephone: '0600000001', role: 'ADMIN', suspendu: false, creeLe: '2026-12-01T10:00:00Z' },
  { id: 'u-support', telephone: '0600000002', role: 'SUPPORT', suspendu: false, creeLe: '2026-12-01T10:00:00Z' },
];

describe('Comptes (EF-32)', () => {
  it("cherche par téléphone ; pas de bouton sur un ADMIN ni sur son propre compte", async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/utilisateurs', comptes)
      .sur('GET /admin/utilisateurs?telephone=0611', [comptes[0]])
      .sur('PATCH /admin/utilisateurs/u-cl/suspension', { id: 'u-cl', suspendu: true });
    rendreApp(clientConnecte(sim, SUPPORT), '/comptes');
    expect(await screen.findByRole('button', { name: 'Suspendre 0611111111' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspendre 0600000001' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Suspendre 0600000002' })).toBeNull();
    await userEvent.type(screen.getByLabelText('Téléphone'), '0611');
    await userEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Suspendre 0611111111' }));
    expect(sim.appelsA('GET', '/admin/utilisateurs?telephone=0611').length).toBeGreaterThan(0);
    expect(sim.appelsA('PATCH', '/admin/utilisateurs/u-cl/suspension')[0]!.corps).toEqual({ suspendu: true });
  });

  it("affiche le refus de l'API (409, son propre compte)", async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/utilisateurs', [comptes[0]])
      .sur('PATCH /admin/utilisateurs/u-cl/suspension', {
        statut: 409,
        corps: { message: 'Vous ne pouvez pas suspendre votre propre compte' },
      });
    rendreApp(clientConnecte(sim, SUPPORT), '/comptes');
    await userEvent.click(await screen.findByRole('button', { name: 'Suspendre 0611111111' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('votre propre compte');
  });
});

describe('Évaluations (EF-33)', () => {
  it('masque une évaluation', async () => {
    const e: Evaluation = {
      reservationId: 'r-2',
      note: 1,
      masquee: false,
      creeLe: '2026-12-15T10:00:00Z',
      clientTelephone: '0611111111',
      ligneNom: 'Agdal → Hay Riad',
      chauffeur: { id: 'ch-1', telephone: '0622222222', noteMoyenne: 3 },
    };
    const sim = new ApiSimulee()
      .sur('GET /admin/evaluations', [e])
      .sur('PATCH /admin/evaluations/r-2', { reservationId: 'r-2', masquee: true, noteChauffeur: 5 });
    rendreApp(clientConnecte(sim, SUPPORT), '/evaluations');
    await userEvent.click(await screen.findByRole('button', { name: 'Masquer' }));
    expect(sim.appelsA('PATCH', '/admin/evaluations/r-2')[0]!.corps).toEqual({ masquee: true });
  });
});

describe('Annulations répétées (EF-34, D10 a)', () => {
  it('seuil par défaut 3 en 30 jours, modifiable', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/annulations?jours=30&min=3', [
        { utilisateurId: 'u-cl', telephone: '0611111111', suspendu: false, annulations: 3, derniere: null },
      ])
      .sur('GET /admin/annulations?jours=30&min=4', []);
    rendreApp(clientConnecte(sim, SUPPORT), '/annulations');
    expect(await screen.findByRole('cell', { name: '0611111111' })).toBeInTheDocument();
    const min = screen.getByLabelText(/Au moins/);
    await userEvent.clear(min);
    await userEvent.type(min, '4');
    expect(await screen.findByText('Aucun client au-dessus du seuil.')).toBeInTheDocument();
  });
});
