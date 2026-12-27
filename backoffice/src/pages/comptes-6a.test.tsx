import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ChauffeurCree, Compte, Echeance } from '../api/types';
import { ADMIN, ApiSimulee, clientConnecte, SUPPORT } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';
import { correspond, delai, urgence } from './Echeances';

/* Partie 6-A : création des chauffeurs par l'ADMIN, mot de passe temporaire, CIN, échéances. */

const CREE: ChauffeurCree = {
  motDePasseTemporaire: 'Ab3dEf7hJk',
  expireLe: '2026-12-22T21:00:00.000Z',
  chauffeur: { id: 'ch-9', utilisateurId: 'u-9', statut: 'VALIDE' },
  agrement: { id: 'ag-9', numero: 'AG-9', statut: 'VALIDE', existant: false },
  vehicule: { id: 'v-9', immatriculation: '12345-A-1', statut: 'VALIDE', existant: false },
};

describe('création d’un chauffeur (EF-50, RM-19, D5 a)', () => {
  async function remplir() {
    const f = within(await screen.findByRole('form', { name: 'Nouveau chauffeur' }));
    const saisir = async (libelle: string | RegExp, valeur: string, i = 0) =>
      userEvent.type(f.getAllByLabelText(libelle)[i]!, valeur);
    await saisir('Prénom', 'Hassan');
    await saisir('Nom', 'Alami');
    await saisir('CIN', 'ab123456');
    await saisir('Téléphone (identifiant)', '0612345678');
    // Deux champs « Numéro » et « Fin de validité » : permis puis agrément.
    await saisir(/^Numéro$/, 'PC-77');
    await saisir('Fin de validité', '2029-06-30');
    await saisir('Numéro du taxi', '142');
    await saisir('Immatriculation', '12345-A-1');
    await saisir(/^Numéro$/, 'AG-9', 1);
    await saisir('Fin de validité', '2030-12-31', 1);
    await saisir('Titulaire', 'Ahmed Titulaire');
    return f;
  }

  it('envoie le formulaire et montre le mot de passe temporaire une seule fois', async () => {
    const sim = new ApiSimulee().sur('GET /admin/chauffeurs', []).sur('POST /admin/chauffeurs', CREE);
    rendreApp(clientConnecte(sim, ADMIN), '/chauffeurs');
    await userEvent.click(await screen.findByRole('button', { name: 'Nouveau chauffeur' }));
    const f = await remplir();
    await userEvent.click(f.getByRole('button', { name: 'Créer le compte' }));

    expect(sim.appelsA('POST', '/admin/chauffeurs')[0]!.corps).toEqual({
      prenom: 'Hassan',
      nom: 'Alami',
      cin: 'ab123456',
      telephone: '0612345678',
      permisConfiance: { numero: 'PC-77', dateFin: '2029-06-30' },
      vehicule: { immatriculation: '12345-A-1', numeroTaxi: '142' },
      // Téléphone du titulaire laissé vide : absent du corps (champ facultatif).
      agrement: { numero: 'AG-9', dateFin: '2030-12-31', titulaireNom: 'Ahmed Titulaire' },
    });
    const mdp = await screen.findByRole('status', { name: 'Mot de passe temporaire' });
    expect(mdp).toHaveTextContent('Ab3dEf7hJk');
    expect(mdp).toHaveTextContent('22/12/2026 21:00');
    await userEvent.click(screen.getByRole('button', { name: "J'ai transmis le mot de passe" }));
    expect(screen.queryByText('Ab3dEf7hJk')).toBeNull();
  });

  it('affiche le refus de l’API (409, CIN déjà utilisé) et garde la saisie', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/chauffeurs', [])
      .sur('POST /admin/chauffeurs', {
        statut: 409,
        corps: { message: 'Ce numéro de CIN a déjà un compte chauffeur' },
      });
    rendreApp(clientConnecte(sim, ADMIN), '/chauffeurs');
    await userEvent.click(await screen.findByRole('button', { name: 'Nouveau chauffeur' }));
    const f = await remplir();
    await userEvent.click(f.getByRole('button', { name: 'Créer le compte' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('CIN');
    expect(f.getByLabelText('Prénom')).toHaveValue('Hassan');
  });
});

const CHAUFFEUR: Compte = {
  id: 'u-ch',
  telephone: '+212622222222',
  role: 'CHAUFFEUR',
  prenom: 'Hassan',
  nom: 'Alami',
  cin: 'AB12****',
  suspendu: false,
  creeLe: '2026-12-01T10:00:00Z',
};
const ADMIN_COMPTE: Compte = {
  id: 'u-admin2',
  telephone: '+212600000009',
  role: 'ADMIN',
  suspendu: false,
  creeLe: '2026-12-01T10:00:00Z',
};

describe('comptes : CIN et mot de passe oublié (RM-21, EF-59)', () => {
  it('le support voit le CIN masqué et génère un mot de passe temporaire pour un chauffeur', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/utilisateurs', [CHAUFFEUR, ADMIN_COMPTE])
      .sur('POST /admin/utilisateurs/u-ch/mot-de-passe-temporaire', {
        motDePasseTemporaire: 'Zx9Qw8Er7T',
        expireLe: '2026-12-22T21:00:00.000Z',
      });
    rendreApp(clientConnecte(sim, SUPPORT), '/comptes');
    const ligne = (await screen.findByText('Hassan Alami')).closest('tr')!;
    expect(ligne).toHaveTextContent('AB12****');
    // Jamais pour un compte du back-office.
    expect(
      screen.queryByRole('button', { name: 'Mot de passe temporaire pour +212600000009' }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: 'Mot de passe temporaire pour +212622222222' }),
    );
    expect(await screen.findByRole('status', { name: 'Mot de passe temporaire' })).toHaveTextContent(
      'Zx9Qw8Er7T',
    );
    expect(sim.appelsA('POST', '/admin/utilisateurs/u-ch/mot-de-passe-temporaire')).toHaveLength(1);
  });
});

describe('échéances (EF-54, RM-22)', () => {
  it('liste les pièces à renouveler, avec le délai restant ou dépassé', async () => {
    const e: Echeance[] = [
      {
        type: 'AGREMENT',
        dateFin: '2026-12-16',
        joursRestants: -3,
        chauffeur: null,
        agrement: { id: 'ag-1', numero: 'AG-1', titulaire: 'Ahmed', immatriculation: '1-A-1', numeroTaxi: '7' },
      },
      {
        type: 'PERMIS',
        dateFin: '2026-12-29',
        joursRestants: 10,
        chauffeur: { id: 'ch-1', utilisateurId: 'u-1', prenom: 'Hassan', nom: 'Alami', telephone: '+212622222222' },
        agrement: null,
      },
    ];
    rendreApp(clientConnecte(new ApiSimulee().sur('GET /admin/echeances', e), ADMIN), '/echeances');
    const lignes = (await screen.findAllByRole('row')).slice(1);
    // Le rond décoratif (initiales) est caché des lecteurs d'écran, pas de textContent.
    expect(lignes.map((l) => l.textContent)).toEqual([
      'AAhmedtaxi n° 7Agrément AG-116/12/2026expiré depuis 3 j',
      'HAHassan Alami+212 622 22 22 22Permis de confiance29/12/2026dans 10 j',
    ]);

    // Compteurs, filtre par type et recherche.
    expect(screen.getByText('à traiter aujourd\'hui').closest('p')).toHaveTextContent('1 Expirée');
    expect(screen.getByText('à prévenir cette semaine').closest('p')).toHaveTextContent('1 Dans 15 jours');
    expect(screen.getByText('à surveiller').closest('p')).toHaveTextContent('0 Dans 30 jours');
    await userEvent.click(screen.getByRole('button', { name: 'Permis 1' }));
    expect(screen.getAllByRole('row')).toHaveLength(2);
    await userEvent.type(screen.getByRole('searchbox'), 'ahmed');
    expect(screen.getByText('Aucune échéance trouvée.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Agréments 1' }));
    expect(screen.getByText('Agrément AG-1')).toBeInTheDocument();
  });

  it('cherche par nom, téléphone ou numéro de taxi', () => {
    const permis: Echeance = {
      type: 'PERMIS',
      dateFin: '2026-12-29',
      joursRestants: 10,
      chauffeur: { id: 'ch-1', utilisateurId: 'u-1', prenom: 'Hélène', nom: 'Alami', telephone: '+212622222222' },
      agrement: null,
    };
    expect(correspond(permis, 'alami helene')).toBe(true);
    expect(correspond(permis, '06 22 22 22 22')).toBe(true);
    expect(correspond(permis, '%')).toBe(false);
    const agrement: Echeance = {
      ...permis,
      type: 'AGREMENT',
      chauffeur: null,
      agrement: { id: 'ag-1', numero: 'AG-1', titulaire: 'Ahmed', immatriculation: null, numeroTaxi: '104' },
    };
    expect(correspond(agrement, '104')).toBe(true);
    expect(correspond(agrement, '0622222222')).toBe(false);
  });

  it('range les délais : expiré, 15 jours, 30 jours', () => {
    expect([-1, 0, 15, 16].map(urgence)).toEqual(['expiree', 'proche', 'proche', 'aSurveiller']);
  });

  it('formule le délai', () => {
    expect(delai(0)).toBe("expire aujourd'hui");
    expect(delai(1)).toBe('dans 1 j');
    expect(delai(-2)).toBe('expiré depuis 2 j');
  });

  it("n'apparaît pas dans le menu du support", async () => {
    rendreApp(clientConnecte(new ApiSimulee().sur('GET /admin/signalements?statut=OUVERT', []), SUPPORT), '/');
    expect(await screen.findByRole('navigation')).not.toHaveTextContent('Échéances');
  });
});
