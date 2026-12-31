import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ChauffeurDossier, Parametre, Statistiques } from '../api/types';
import { ADMIN, ApiSimulee, clientConnecte } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';
import { correspond } from './Chauffeurs';
import { enCours, pointes } from './graphiques';
import { creneaux, periode } from './Statistiques';

// Leaflet a besoin d'un vrai navigateur : la carte est remplacée par un témoin.
vi.mock('./CarteLigne', () => ({
  CarteLigne: ({ ligne }: { ligne: { nom: string } }) => <div>carte de {ligne.nom}</div>,
}));

const DOSSIER: ChauffeurDossier = {
  id: 'ch-1',
  utilisateurId: 'u-ch',
  telephone: '0622222222',
  prenom: null,
  nom: null,
  cin: null,
  numeroPermis: 'P-1',
  permisFin: null,
  statut: 'EN_ATTENTE',
  suspendu: false,
  vehicules: [
    {
      id: 'v-1',
      immatriculation: '12345-A-1',
      numeroTaxi: '142',
      capacite: 6,
      statut: 'EN_ATTENTE',
      agrement: { id: 'ag-1', numero: 'AG-9', statut: 'VALIDE', dateFin: '2027-12-31', titulaire: 'Titulaire' },
    },
  ],
};

describe('Chauffeurs (EF-27)', () => {
  it('valide séparément le chauffeur et le véhicule', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/chauffeurs', [DOSSIER])
      .sur('PATCH /admin/chauffeurs/ch-1/statut', { id: 'ch-1', statut: 'VALIDE' })
      .sur('PATCH /admin/vehicules/v-1/statut', { id: 'v-1', statut: 'REFUSE' });
    rendreApp(clientConnecte(sim, ADMIN), '/chauffeurs');
    await userEvent.click(await screen.findByRole('button', { name: 'Valider le chauffeur 0622222222' }));
    await userEvent.click(screen.getByRole('button', { name: 'Refuser le véhicule 12345-A-1' }));
    expect(sim.appelsA('PATCH', '/admin/vehicules/v-1/statut')).toHaveLength(0);
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Refuser' }),
    );
    expect(sim.appelsA('PATCH', '/admin/chauffeurs/ch-1/statut')[0]!.corps).toEqual({ statut: 'VALIDE' });
    expect(sim.appelsA('PATCH', '/admin/vehicules/v-1/statut')[0]!.corps).toEqual({ statut: 'REFUSE' });
    // L'agrément déjà validé n'offre plus que le refus.
    expect(screen.queryByRole('button', { name: "Valider l'agrément AG-9" })).toBeNull();
  });

  it('cherche, filtre par statut et ouvre le dossier choisi', async () => {
    const sim = new ApiSimulee().sur('GET /admin/chauffeurs', [
      DOSSIER,
      { ...DOSSIER, id: 'ch-2', telephone: '+212633333333', prenom: 'Hélène', nom: 'Çelik', cin: 'AB12', statut: 'VALIDE', vehicules: [] },
    ]);
    rendreApp(clientConnecte(sim, ADMIN), '/chauffeurs');
    const liste = within(await screen.findByRole('group', { name: 'Liste des chauffeurs' }));
    expect(screen.getByRole('region', { name: 'Dossier de 0622222222' })).toBeInTheDocument();
    await userEvent.click(liste.getByRole('button', { name: /Hélène Çelik/ }));
    expect(screen.getByRole('region', { name: 'Dossier de Hélène Çelik' })).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox'), 'celik helene');
    expect(liste.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Tous 1' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'En attente 0' }));
    expect(screen.getByText('Aucun dossier.')).toBeInTheDocument();
  });

  it.each([
    ['142', true],
    ['14', false],
    ['06 22 22', true],
    ['', true],
    ['%', false],
  ])('recherche « %s »', (saisie, attendu) => {
    expect(correspond(DOSSIER, saisie)).toBe(attendu);
  });
});

const PARAMETRE: Parametre = {
  cle: 'expiration_demande_s',
  valeur: 30,
  min: 15,
  max: 120,
  unite: 's',
  libelle: 'Délai de réponse du chauffeur avant expiration de la demande (RM-04)',
  modifieLe: '2026-12-15T08:30:00.000Z',
  modifiePar: '0600000001',
};

describe('Paramètres (EF-29, D8 a)', () => {
  it('affiche la dernière modification (heure de Rabat = UTC) et refuse une valeur hors bornes', async () => {
    const sim = new ApiSimulee()
      .sur('GET /admin/parametres', [PARAMETRE])
      .sur('PATCH /admin/parametres/expiration_demande_s', { ...PARAMETRE, valeur: 45 });
    rendreApp(clientConnecte(sim, ADMIN), '/parametres');
    expect(await screen.findByText(/Dernière modification : 15\/12\/2026 08:30 par 0600000001/)).toBeInTheDocument();
    expect(screen.queryByText(/detour_max_s/)).toBeNull();
    const champ = screen.getByRole('spinbutton');
    const curseur = screen.getByRole('slider');
    const bouton = screen.getByRole('button', { name: 'Enregistrer' });
    // Valeur inchangée : rien à enregistrer.
    expect(bouton).toBeDisabled();
    await userEvent.clear(champ);
    expect(bouton).toBeDisabled();
    await userEvent.type(champ, '121');
    expect(bouton).toBeDisabled();
    expect(screen.getByText('Un nombre entier de 15 à 120 s.')).toBeInTheDocument();
    // Le curseur et le champ sont liés, dans les deux sens.
    fireEvent.change(curseur, { target: { value: '60' } });
    expect(champ).toHaveValue(60);
    await userEvent.clear(champ);
    await userEvent.type(champ, '45');
    expect(curseur).toHaveValue('45');
    await userEvent.click(bouton);
    expect(sim.appelsA('PATCH', '/admin/parametres/')[0]!.corps).toEqual({ valeur: 45 });
  });
});

describe('Paramètres 6-C : marche maximale (RM-09) et déviation (RM-16)', () => {
  const MARCHE: Parametre = {
    ...PARAMETRE,
    cle: 'marche_max_m',
    valeur: 500,
    min: 100,
    max: 1000,
    unite: 'm',
    libelle: 'Marche maximale entre la descente et la destination (trajet croisé, RM-09)',
    modifiePar: null,
  };
  const DEVIATION: Parametre = {
    ...PARAMETRE,
    cle: 'deviation_s',
    valeur: 30,
    min: 15,
    max: 120,
    unite: 's',
    libelle: 'Durée hors du corridor avant la déviation (RM-16)',
    modifiePar: null,
  };

  it('affiche les deux seuils avec leurs bornes et rend le refus croisé de l’API', async () => {
    const message = 'La marche maximale (200 m) ne peut pas être inférieure à la largeur du corridor (300 m)';
    const sim = new ApiSimulee()
      .sur('GET /admin/parametres', [MARCHE, DEVIATION])
      .sur('PATCH /admin/parametres/marche_max_m', { statut: 400, corps: { message } });
    rendreApp(clientConnecte(sim, ADMIN), '/parametres');
    expect(await screen.findByText(/^entre 100 et 1000 m$/)).toBeInTheDocument();
    expect(screen.getByText(/^entre 15 et 120 s$/)).toBeInTheDocument();
    // Le nom technique du paramètre reste dans l'API, il n'est pas affiché.
    expect(screen.queryByText(/marche_max_m|deviation_s/)).toBeNull();
    const [champMarche] = screen.getAllByRole('spinbutton');
    const [boutonMarche] = screen.getAllByRole('button', { name: 'Enregistrer' });
    // Dans les bornes de la clé, mais sous le corridor : seul le serveur connaît la règle croisée.
    await userEvent.clear(champMarche!);
    await userEvent.type(champMarche!, '200');
    await userEvent.click(boutonMarche!);
    expect(sim.appelsA('PATCH', '/admin/parametres/marche_max_m')[0]!.corps).toEqual({ valeur: 200 });
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

const STATS: Statistiques = {
  du: '2026-10-05',
  au: '2026-10-05',
  total: 2,
  simulees: 0,
  propositions: 0,
  tauxExpiration: 0,
  tauxRefus: 50,
  parLigne: [
    {
      ligneId: 'l-1',
      nom: 'Agdal → Hay Riad',
      total: 2,
      terminees: 0,
      refusees: 1,
      expirees: 0,
      annulees: 0,
      nonPresentees: 0,
      placesTransportees: 0,
      tauxExpiration: 0,
      tauxRefus: 50,
    },
  ],
  parCreneau: [
    { ligneId: 'l-1', heure: 8, total: 1 },
    { ligneId: 'l-1', heure: 9, total: 1 },
  ],
};

describe('Statistiques (EF-30, D7 a)', () => {
  it('24 créneaux : le créneau 08h reçoit ce que l’API compte à 8 h UTC', () => {
    const c = creneaux(STATS);
    expect(c).toHaveLength(24);
    expect(c[8]).toEqual({ heure: '08h', reservations: 1 });
    expect(c[9]!.reservations).toBe(1);
    expect(c[7]!.reservations).toBe(0);
  });

  it('affiche les taux et le tableau par ligne', async () => {
    const sim = new ApiSimulee().sur('GET /lignes', []);
    sim.sur('GET /admin/statistiques', STATS);
    rendreApp(clientConnecte(sim, ADMIN), '/statistiques');
    expect(await screen.findByText('50,0 %')).toBeInTheDocument();
    const ligne = screen.getByRole('row', { name: /Agdal → Hay Riad/ });
    expect(within(ligne).getByText('1 (50,0 %)')).toBeInTheDocument();
    expect(sim.appelsA('GET', '/admin/statistiques')[0]!.chemin).toMatch(/du=\d{4}-\d{2}-\d{2}&au=/);
    // Aucune demande simulée sur la période : pas de mention.
    expect(screen.queryByText(/viennent du simulateur/)).toBeNull();
  });

  it('dit combien de demandes viennent du simulateur, avec la virgule décimale', async () => {
    const sim = new ApiSimulee()
      .sur('GET /lignes', [])
      .sur('GET /admin/statistiques', {
        ...STATS,
        total: 1023,
        simulees: 1020,
        tauxExpiration: 10.5,
        parLigne: [{ ...STATS.parLigne[0]!, expirees: 24, tauxExpiration: 9.9 }],
      });
    rendreApp(clientConnecte(sim, ADMIN), '/statistiques');
    const mention = await screen.findByRole('note');
    expect(mention).toHaveTextContent(
      'Données simulées : 1 020 de ces 1 023 demandes viennent du simulateur, pas de vrais clients.',
    );
    expect(screen.getByText('10,5 %')).toBeInTheDocument();
    expect(screen.getByText('24 (9,9 %)')).toBeInTheDocument();
  });

  it('EF-89 : dit combien de réservations viennent d’une proposition du chauffeur', async () => {
    const sim = new ApiSimulee()
      .sur('GET /lignes', [])
      .sur('GET /admin/statistiques', { ...STATS, total: 12, propositions: 3 });
    rendreApp(clientConnecte(sim, ADMIN), '/statistiques');
    expect(await screen.findByText('dont 3 par proposition du chauffeur')).toBeInTheDocument();
  });

  it('aucune demande : pas de taux inventé ni de graphique vide', async () => {
    const sim = new ApiSimulee()
      .sur('GET /lignes', [])
      .sur('GET /admin/statistiques', { ...STATS, total: 0, tauxRefus: 0, parLigne: [], parCreneau: [] });
    rendreApp(clientConnecte(sim, ADMIN), '/statistiques');
    expect(await screen.findByText('Aucune demande sur la période.')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(3);
    expect(screen.queryByRole('heading', { name: 'Demandes par heure' })).toBeNull();
  });

  it('période écrite en toutes lettres, sans répéter le mois ni l’année', () => {
    expect(periode('2026-12-14', '2026-12-20')).toBe('Du lundi 14 au dimanche 20 décembre 2026, heure de Rabat');
    expect(periode('2026-12-28', '2027-01-03')).toBe(
      'Du lundi 28 décembre 2026 au dimanche 3 janvier 2027, heure de Rabat',
    );
    expect(periode('2026-12-20', '2026-12-20')).toBe('Le dimanche 20 décembre 2026, heure de Rabat');
    expect(periode('', '2026-12-20')).toMatch(/Choisissez/);
  });

  it('heures les plus chargées : calculées, rien si trop d’égalités', () => {
    const c = creneaux(STATS);
    expect(pointes(c)).toEqual(['08h', '09h']);
    expect(pointes(c.map((x) => ({ ...x, reservations: 0 })))).toEqual([]);
    expect(pointes(c.map((x) => ({ ...x, reservations: 2 })))).toEqual([]);
  });

  it('une demande encore ouverte complète la barre de sa ligne', () => {
    expect(enCours(STATS.parLigne[0]!)).toBe(1);
  });

  it('EF-62 : chargement en échec, « Réessayer » affiche le chargement puis le contenu', async () => {
    let finir = () => {};
    const sim = new ApiSimulee()
      .sur('GET /lignes', [])
      .sur('GET /admin/statistiques', { statut: 500, corps: { message: 'Erreur interne' } })
      .sur('GET /admin/previsions', { etat: 'AUCUNE' });
    rendreApp(clientConnecte(sim, ADMIN), '/statistiques');
    const alerte = await screen.findByRole('alert');
    expect(alerte).toHaveTextContent('Erreur interne');

    sim.sur('GET /admin/statistiques', () => new Promise((ok) => (finir = () => ok({ corps: STATS }))));
    await userEvent.click(within(alerte).getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Chargement…')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    finir();
    expect(await screen.findByText('50,0 %')).toBeInTheDocument();
  });
});

describe('Lignes et villes (EF-28)', () => {
  it('liste, désactive une ligne et ouvre sa carte', async () => {
    const ligne = {
      id: 'l-1',
      nom: 'Agdal → Hay Riad',
      sens: 'ALLER',
      ville: 'Rabat',
      longueurM: 9400,
      tarifDh: 6,
      tarifNuitDh: null,
      active: true,
    };
    const sim = new ApiSimulee()
      .sur('GET /admin/villes', [{ id: 'v', nom: 'Rabat', lignes: 4, lignesActives: 4 }])
      .sur('GET /lignes', [ligne])
      .sur('GET /lignes/l-1', { ...ligne, trace: { type: 'LineString', coordinates: [] }, arrets: [] })
      .sur('PATCH /admin/lignes/l-1', { id: 'l-1', active: false });
    rendreApp(clientConnecte(sim, ADMIN), '/lignes');
    expect(await screen.findByText('4 lignes actives sur 4')).toBeInTheDocument();
    expect(await screen.findByText('carte de Agdal → Hay Riad')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver' }));
    expect(sim.appelsA('PATCH', '/admin/lignes/l-1')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver la ligne' }));
    expect(sim.appelsA('PATCH', '/admin/lignes/l-1')[0]!.corps).toEqual({ active: false });
  });
});
