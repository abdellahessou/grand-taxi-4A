import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Compte, Evaluation, ResumeEvaluations, Signalement } from '../api/types';
import { ADMIN, ApiSimulee, clientConnecte, SUPPORT } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';
import { criteres } from './Comptes';

const SIGNALEMENT: Signalement = {
  id: 's-1',
  motif: 'COMPORTEMENT',
  statut: 'OUVERT',
  reservationId: 'r-1',
  creeLe: '2026-12-15T09:00:00.000Z',
  traiteLe: null,
  traitePar: null,
  auteur: { id: 'u-cl', telephone: '0611111111', prenom: 'Nadia', nom: 'Tazi', suspendu: false },
  chauffeur: { id: 'u-ch', chauffeurId: 'ch-1', telephone: '0622222222', prenom: null, nom: null, suspendu: false },
};

describe('Signalements (EF-31)', () => {
  const simSignalements = () =>
    new ApiSimulee()
      .sur('GET /admin/signalements?statut=OUVERT', [SIGNALEMENT])
      .sur('GET /admin/signalements/compteurs', { total: 262, OUVERT: 250, TRAITE: 8, CLASSE: 4 })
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
      });

  it("montre l'historique de la course, suspend le chauffeur après confirmation et marque traité", async () => {
    const sim = simSignalements()
      .sur('PATCH /admin/utilisateurs/u-ch/suspension', { id: 'u-ch', suspendu: true })
      .sur('PATCH /admin/signalements/s-1', { id: 's-1', statut: 'TRAITE' });
    rendreApp(clientConnecte(sim, SUPPORT), '/signalements');
    const histo = await screen.findByRole('list', { name: 'Historique de la course' });
    expect(within(histo).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      '08:30 Demandée par le client',
      '08:30 Acceptée par le chauffeur',
      '08:31 Annulée par le système',
      '09:00 Signalement par le client',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Suspendre le chauffeur' }));
    const fenetre = within(screen.getByRole('dialog', { name: 'Suspendre ce chauffeur ?' }));
    expect(sim.appelsA('PATCH', '/admin/utilisateurs/u-ch/suspension')).toHaveLength(0);
    await userEvent.click(fenetre.getByRole('button', { name: 'Suspendre le compte' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Marquer traité' }));
    expect(sim.appelsA('PATCH', '/admin/utilisateurs/u-ch/suspension')[0]!.corps).toEqual({ suspendu: true });
    expect(sim.appelsA('PATCH', '/admin/signalements/s-1')[0]!.corps).toEqual({ statut: 'TRAITE' });
  });

  it("affiche le nom, ou le téléphone sans nom, et les compteurs de l'API", async () => {
    const sim = simSignalements().sur('GET /admin/signalements?statut=CLASSE', []);
    rendreApp(clientConnecte(sim, SUPPORT), '/signalements');
    const detail = within(await screen.findByRole('region', { name: 'Signalement choisi' }));
    expect(detail.getByText('Nadia Tazi')).toBeInTheDocument();
    expect(detail.getByText('0622222222')).toBeInTheDocument();
    expect(await screen.findByText('Les 1 plus récents sur 250 signalements ouverts')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Classés sans suite 4' }));
    expect(await screen.findByText('Aucun signalement.')).toBeInTheDocument();
  });
});

const comptes: Compte[] = [
  { id: 'u-cl', telephone: '0611111111', role: 'CLIENT', suspendu: false, creeLe: '2026-12-01T10:00:00Z' },
  { id: 'u-admin', telephone: '0600000001', role: 'ADMIN', suspendu: false, creeLe: '2026-12-01T10:00:00Z' },
  { id: 'u-support', telephone: '0600000002', role: 'SUPPORT', suspendu: false, creeLe: '2026-12-01T10:00:00Z' },
];

describe('Comptes (EF-32)', () => {
  const compteurs = { total: 3, actifs: 2, suspendus: 1 };
  /** API simulée qui répond à toute recherche de comptes ; [lignes] choisit la réponse. */
  const simComptes = (lignes: (chemin: string) => Compte[] = () => comptes) =>
    new ApiSimulee()
      .sur('GET /admin/utilisateurs', (a: { chemin: string }) => ({ corps: lignes(a.chemin) }))
      .sur('GET /admin/utilisateurs/compteurs', compteurs);
  const listes = (sim: ApiSimulee) =>
    sim.appelsA('GET', '/admin/utilisateurs').filter((a) => !a.chemin.includes('compteurs'));

  it('cherche par téléphone, puis suspend après confirmation ; aucun bouton sur un ADMIN ni sur soi', async () => {
    const sim = simComptes((c) => (c.includes('telephone=0611') ? [comptes[0]!] : comptes)).sur(
      'PATCH /admin/utilisateurs/u-cl/suspension',
      { id: 'u-cl', suspendu: true },
    );
    rendreApp(clientConnecte(sim, SUPPORT), '/comptes');
    expect(await screen.findByRole('button', { name: 'Suspendre 0611111111' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspendre 0600000001' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Suspendre 0600000002' })).toBeNull();
    expect(screen.getByText('Compte protégé')).toBeInTheDocument();
    expect(screen.getByText('Votre compte')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Nom ou téléphone'), '06 11');
    await waitFor(() => expect(screen.queryByText('Votre compte')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Suspendre 0611111111' }));
    expect(sim.appelsA('PATCH', '/admin/utilisateurs')).toHaveLength(0);
    const fenetre = screen.getByRole('dialog', { name: 'Suspendre ce compte ?' });
    await userEvent.click(within(fenetre).getByRole('button', { name: 'Suspendre le compte' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sim.appelsA('PATCH', '/admin/utilisateurs/u-cl/suspension')[0]!.corps).toEqual({ suspendu: true });
  });

  it("affiche le refus de l'API (409, son propre compte) dans la fenêtre", async () => {
    const sim = simComptes(() => [comptes[0]!]).sur('PATCH /admin/utilisateurs/u-cl/suspension', {
      statut: 409,
      corps: { message: 'Vous ne pouvez pas suspendre votre propre compte' },
    });
    rendreApp(clientConnecte(sim, SUPPORT), '/comptes');
    await userEvent.click(await screen.findByRole('button', { name: 'Suspendre 0611111111' }));
    await userEvent.click(screen.getByRole('button', { name: 'Suspendre le compte' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('votre propre compte');
  });

  it('nom, type et état vont à l’API ; les compteurs suivent la recherche, pas l’état', async () => {
    const sim = simComptes();
    rendreApp(clientConnecte(sim, ADMIN), '/comptes');
    expect(await screen.findByRole('button', { name: 'Suspendus 1' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Nom ou téléphone'), 'Hélène 100%');
    await userEvent.selectOptions(screen.getByLabelText('Type de compte'), 'CLIENT');
    await userEvent.click(screen.getByRole('button', { name: 'Suspendus 1' }));
    const attendu = { nom: 'Hélène 100%', role: 'CLIENT' };
    const filtres = (chemin: string) => Object.fromEntries(new URLSearchParams(chemin.split('?')[1]));
    await waitFor(() =>
      expect(filtres(listes(sim).at(-1)!.chemin)).toEqual({ ...attendu, suspendu: 'true' }),
    );
    await waitFor(() =>
      expect(filtres(sim.appelsA('GET', '/admin/utilisateurs/compteurs').at(-1)!.chemin)).toEqual(attendu),
    );
    // La frappe ne part pas lettre par lettre.
    expect(listes(sim).length).toBeLessThan(6);

    await userEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(screen.getByLabelText('Nom ou téléphone')).toHaveValue('');
    expect(screen.getByLabelText('Type de compte')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Effacer les filtres' })).toBeNull();
  });

  it('une réponse en retard ne remplace pas celle de la dernière recherche', async () => {
    let finirAncienne = () => {};
    const sim = simComptes().sur('GET /admin/utilisateurs', (a: { chemin: string }) => {
      if (a.chemin.endsWith('nom=ancien'))
        return new Promise((ok) => (finirAncienne = () => ok({ corps: [{ ...comptes[0], nom: 'Ancien' }] })));
      if (a.chemin.endsWith('nom=nouveau')) return { corps: [{ ...comptes[0], nom: 'Nouveau' }] };
      return { corps: comptes };
    });
    rendreApp(clientConnecte(sim, SUPPORT), '/comptes');
    const champ = await screen.findByLabelText('Nom ou téléphone');
    await userEvent.type(champ, 'ancien');
    await waitFor(() => expect(listes(sim).at(-1)!.chemin).toContain('nom=ancien'));
    await userEvent.clear(champ);
    await userEvent.type(champ, 'nouveau');
    expect(await screen.findByText('Nouveau')).toBeInTheDocument();
    finirAncienne();
    await new Promise((ok) => setTimeout(ok, 50));
    expect(screen.getByText('Nouveau')).toBeInTheDocument();
    expect(screen.queryByText('Ancien')).toBeNull();
  });

  it('un numéro se cherche par téléphone, le reste par nom', () => {
    expect(criteres(' 06 12-34 ', '')).toEqual({ telephone: '061234' });
    expect(criteres('+212 612', 'CLIENT')).toEqual({ telephone: '+212612', role: 'CLIENT' });
    expect(criteres('Salma 2', '')).toEqual({ nom: 'Salma 2' });
    expect(criteres('  ', '')).toEqual({});
  });
});

describe('Évaluations (EF-33)', () => {
  const EVALUATION: Evaluation = {
    reservationId: 'r-2',
    note: 1,
    masquee: false,
    creeLe: '2026-12-15T10:00:00Z',
    clientTelephone: '0611111111',
    clientPrenom: null,
    clientNom: null,
    ligneNom: 'Agdal → Hay Riad',
    chauffeur: { id: 'ch-1', telephone: '0622222222', prenom: 'Karim', nom: 'Idrissi', noteMoyenne: 3 },
  };
  const RESUME: ResumeEvaluations = {
    total: 5,
    visibles: 4,
    masquees: 1,
    moyenne: 4.25,
    repartition: { '1': 0, '2': 0, '3': 1, '4': 1, '5': 2 },
  };

  it('masque une évaluation', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/evaluations', [EVALUATION])
      .sur('GET /admin/evaluations/resume', RESUME)
      .sur('PATCH /admin/evaluations/r-2', { reservationId: 'r-2', masquee: true, noteChauffeur: 5 });
    rendreApp(clientConnecte(sim, SUPPORT), '/evaluations');
    await userEvent.click(await screen.findByRole('button', { name: 'Masquer' }));
    expect(sim.appelsA('PATCH', '/admin/evaluations/r-2')[0]!.corps).toEqual({ masquee: true });
  });

  it('affiche la moyenne, la répartition et les noms, ou le téléphone sans nom', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/evaluations', [EVALUATION])
      .sur('GET /admin/evaluations/resume', RESUME);
    rendreApp(clientConnecte(sim, SUPPORT), '/evaluations');
    const ligne = within(await screen.findByRole('row', { name: /Karim Idrissi/ }));
    expect(ligne.getByText('moyenne 3,0')).toBeInTheDocument();
    expect(ligne.getByText('0611111111')).toBeInTheDocument();
    expect(ligne.getByRole('img', { name: '1 sur 5' })).toBeInTheDocument();
    expect(screen.getByText('moyenne des 4 notes visibles').parentElement).toHaveTextContent(/^4,3/);
    const notes = within(screen.getByRole('list', { name: 'Répartition des notes visibles' }));
    expect(notes.getAllByRole('listitem')[0]).toHaveTextContent('5 sur 5 : 2');
  });

  it("envoie les filtres à l'API ; les compteurs ne suivent pas « Masquées »", async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/evaluations', [])
      .sur('GET /admin/evaluations/resume', { ...RESUME, moyenne: null });
    rendreApp(clientConnecte(sim, SUPPORT), '/evaluations');
    await userEvent.click(await screen.findByRole('button', { name: 'Masquées 1' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Note' }), '1');
    await userEvent.type(screen.getByRole('searchbox'), '06 11-abc');
    await waitFor(() =>
      expect(sim.appelsA('GET', '/admin/evaluations').at(-1)!.chemin).toMatch(/telephone=0611/),
    );
    const chemins = sim.appelsA('GET', '/admin/evaluations').map((a) => a.chemin);
    expect(chemins).toContain('/admin/evaluations?note=1&telephone=0611&masquee=true');
    expect(chemins).toContain('/admin/evaluations/resume?note=1&telephone=0611');
    expect(screen.getByText('Aucune note visible : pas de moyenne.')).toBeInTheDocument();
  });
});

describe('Annulations répétées (EF-34, D10 a)', () => {
  const CLIENT = {
    utilisateurId: 'u-cl',
    telephone: '0611111111',
    prenom: null,
    nom: null,
    suspendu: false,
    annulations: 3,
    derniere: null,
  };

  it('seuil par défaut 3 en 30 jours, modifiable', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/annulations?jours=30&min=3', [CLIENT])
      .sur('GET /admin/annulations?jours=30&min=4', []);
    rendreApp(clientConnecte(sim, SUPPORT), '/annulations');
    expect(await screen.findByRole('cell', { name: '0611111111' })).toBeInTheDocument();
    expect(screen.getByText('1 client a annulé au moins 3 fois en 30 jours.')).toBeInTheDocument();
    const min = screen.getByLabelText('Annulations au moins');
    await userEvent.clear(min);
    await userEvent.type(min, '4');
    expect(await screen.findByText('Aucun client au-dessus du seuil.')).toBeInTheDocument();
    expect(screen.getByText("Aucun client n'a annulé au moins 4 fois en 30 jours.")).toBeInTheDocument();
  });

  it('suspendre demande une confirmation', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/annulations?jours=30&min=3', [{ ...CLIENT, prenom: 'Omar', nom: 'Fassi' }])
      .sur('PATCH /admin/utilisateurs/u-cl/suspension', { id: 'u-cl', suspendu: true });
    rendreApp(clientConnecte(sim, SUPPORT), '/annulations');
    await userEvent.click(await screen.findByRole('button', { name: 'Suspendre' }));
    expect(sim.appelsA('PATCH', '/admin/utilisateurs')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Suspendre le compte' }));
    await waitFor(() =>
      expect(sim.appelsA('PATCH', '/admin/utilisateurs/u-cl/suspension')[0]!.corps).toEqual({ suspendu: true }),
    );
  });
});
