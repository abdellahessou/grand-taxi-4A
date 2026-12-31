import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ClientApi } from '../api/client';
import type { ChangementTarif, LigneDetail, LigneResume, Profil } from '../api/types';
import { ADMIN, ApiSimulee, clientConnecte, stockageMemoire, SUPPORT, type Appel } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';

/* Partie 6-B : profil ADMIN et SUPPORT, mot de passe imposé (P5), fiche d'une ligne. */

const PROFIL: Profil = {
  id: 'u-support',
  role: 'SUPPORT',
  telephone: '0600000002',
  prenom: null,
  nom: null,
  creeLe: '2026-11-03T09:15:00.000Z',
};

describe('profil (6-B)', () => {
  it('le support voit son téléphone, son rôle et la date de création', async () => {
    const sim = new ApiSimulee().sur('GET /moi', { ...PROFIL, nombreCourses: 0 });
    rendreApp(clientConnecte(sim, SUPPORT), '/profil');
    expect(await screen.findByRole('heading', { name: 'Mon profil' })).toBeInTheDocument();
    expect(await screen.findByText('0600000002', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('Support', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('03/11/2026')).toBeInTheDocument();
    expect(screen.getByText('Accès aux pages de modération')).toBeInTheDocument();
    expect(screen.queryByText(/courses/i)).toBeNull();
  });

  it('confirmation différente ou trop court : bouton inactif, aucun appel', async () => {
    const sim = new ApiSimulee().sur('GET /moi', PROFIL);
    rendreApp(clientConnecte(sim, SUPPORT), '/profil');
    const f = within(await screen.findByRole('form', { name: 'Changer le mot de passe' }));
    await userEvent.type(f.getByLabelText('Mot de passe actuel'), 'ancien-mdp');
    await userEvent.type(f.getByLabelText('Nouveau mot de passe'), 'court');
    expect(f.getByText('Au moins 8 caractères')).toBeInTheDocument();
    await userEvent.clear(f.getByLabelText('Nouveau mot de passe'));
    await userEvent.type(f.getByLabelText('Nouveau mot de passe'), 'nouveau-mdp-1');
    await userEvent.type(f.getByLabelText('Confirmation'), 'nouveau-mdp-2');
    expect(f.getByText('La confirmation ne correspond pas')).toBeInTheDocument();
    expect(f.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    expect(sim.appelsA('PATCH', '/moi/mot-de-passe')).toHaveLength(0);
  });

  it('changement réussi : les nouveaux jetons remplacent les anciens', async () => {
    const stockage = stockageMemoire(JSON.stringify({ refresh: 'refresh-1', utilisateur: ADMIN }));
    const sim = new ApiSimulee()
      .sur('POST /auth/rafraichir', { acces: 'acces-1', refresh: 'refresh-2' })
      .sur('GET /moi', { ...PROFIL, id: ADMIN.id, role: 'ADMIN', telephone: ADMIN.telephone })
      .sur('PATCH /moi/mot-de-passe', { jetons: { acces: 'acces-neuf', refresh: 'refresh-neuf' } });
    rendreApp(new ClientApi(sim.fetch, stockage), '/profil');
    const f = within(await screen.findByRole('form', { name: 'Changer le mot de passe' }));
    await userEvent.type(f.getByLabelText('Mot de passe actuel'), 'ancien-mdp');
    await userEvent.type(f.getByLabelText('Nouveau mot de passe'), 'nouveau-mdp-1');
    await userEvent.type(f.getByLabelText('Confirmation'), 'nouveau-mdp-1');
    await userEvent.click(f.getByRole('button', { name: 'Enregistrer' }));

    expect(await screen.findByRole('status')).toHaveTextContent('autres sessions ont été fermées');
    expect(sim.appelsA('PATCH', '/moi/mot-de-passe')[0]!.corps).toEqual({
      ancien: 'ancien-mdp',
      nouveau: 'nouveau-mdp-1',
    });
    expect(JSON.parse(stockage.valeur!).refresh).toBe('refresh-neuf');
    // L'appel suivant part avec le nouveau jeton d'accès.
    await userEvent.click(screen.getByRole('link', { name: 'Lignes et villes' }));
    sim.sur('GET /admin/villes', []).sur('GET /lignes', []);
    await screen.findByRole('heading', { name: 'Lignes et villes' });
    expect(sim.appelsA('GET', '/lignes').at(-1)!.auth).toBe('Bearer acces-neuf');
  });

  it("affiche le refus de l'API (ancien mot de passe faux)", async () => {
    const sim = new ApiSimulee()
      .sur('GET /moi', PROFIL)
      .sur('PATCH /moi/mot-de-passe', { statut: 401, corps: { message: 'Mot de passe actuel incorrect' } });
    // Un 401 sur cette route relance un rafraîchissement : il échoue ici aussi.
    rendreApp(clientConnecte(sim, SUPPORT), '/profil');
    const f = within(await screen.findByRole('form', { name: 'Changer le mot de passe' }));
    sim.sur('POST /auth/rafraichir', { acces: 'acces-2', refresh: 'refresh-3' });
    await userEvent.type(f.getByLabelText('Mot de passe actuel'), 'faux-mdp-1');
    await userEvent.type(f.getByLabelText('Nouveau mot de passe'), 'nouveau-mdp-1');
    await userEvent.type(f.getByLabelText('Confirmation'), 'nouveau-mdp-1');
    await userEvent.click(f.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mot de passe actuel incorrect');
  });
});

describe('P5 : mot de passe temporaire imposé (EF-51)', () => {
  it("à la connexion, seul l'écran de changement s'affiche ; après, le menu revient", async () => {
    const sim = new ApiSimulee()
      .sur('POST /auth/connexion', {
        utilisateur: SUPPORT,
        jetons: { acces: 'a', refresh: 'r' },
        doitChangerMotDePasse: true,
      })
      .sur('PATCH /moi/mot-de-passe', { jetons: { acces: 'a2', refresh: 'r2' } })
      .sur('GET /admin/signalements?statut=OUVERT', []);
    rendreApp(new ClientApi(sim.fetch, stockageMemoire()));
    await userEvent.type(screen.getByLabelText('Téléphone'), '0600000002');
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'Temp1234');
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(await screen.findByRole('heading', { name: 'Nouveau mot de passe' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Menu principal' })).toBeNull();
    const f = within(screen.getByRole('form', { name: 'Changer le mot de passe' }));
    await userEvent.type(f.getByLabelText('Mot de passe actuel'), 'Temp1234');
    await userEvent.type(f.getByLabelText('Nouveau mot de passe'), 'mon-propre-mdp');
    await userEvent.type(f.getByLabelText('Confirmation'), 'mon-propre-mdp');
    await userEvent.click(f.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('heading', { name: 'Signalements' })).toBeInTheDocument();
  });

  it('un 403 MOT_DE_PASSE_A_CHANGER pendant la session ouvre le même écran', async () => {
    const sim = new ApiSimulee().sur('GET /admin/signalements?statut=OUVERT', {
      statut: 403,
      corps: { code: 'MOT_DE_PASSE_A_CHANGER', message: 'Changez votre mot de passe temporaire' },
    });
    rendreApp(clientConnecte(sim, SUPPORT));
    expect(await screen.findByRole('heading', { name: 'Nouveau mot de passe' })).toBeInTheDocument();
  });
});

const LIGNE: LigneResume = {
  id: 'l-1',
  nom: 'Agdal → Hay Riad',
  sens: 'ALLER',
  ville: 'Rabat',
  longueurM: 7400,
  tarifDh: 6,
  tarifNuitDh: 9,
  active: true,
};

const DETAIL: LigneDetail = {
  ...LIGNE,
  trace: {
    type: 'LineString',
    coordinates: [
      [-6.85, 33.99],
      [-6.86, 33.98],
    ],
  },
  arrets: [
    { id: 'a-1', nom: 'Agdal', ordre: 1, abscisseM: 0, position: { type: 'Point', coordinates: [-6.85, 33.99] } },
    { id: 'a-2', nom: 'Hay Riad', ordre: 2, abscisseM: 7400, position: { type: 'Point', coordinates: [-6.86, 33.98] } },
  ],
  modification: { par: '0600000001', le: '2026-12-20T10:00:00.000Z' },
};

const HISTORIQUE: ChangementTarif[] = [
  {
    id: 1,
    ancienJourDh: 5,
    ancienNuitDh: null,
    nouveauJourDh: 6,
    nouveauNuitDh: 9,
    modifiePar: '0600000001',
    modifieLe: '2026-12-20T10:00:00.000Z',
  },
];

function simLignes() {
  return new ApiSimulee()
    .sur('GET /admin/villes', [{ id: 'v-1', nom: 'Rabat', lignes: 1, lignesActives: 1 }])
    .sur('GET /lignes', [LIGNE])
    .sur('GET /lignes/l-1', DETAIL)
    .sur('GET /admin/lignes/l-1/tarifs', HISTORIQUE);
}

async function ouvrirFiche(sim: ApiSimulee) {
  rendreApp(clientConnecte(sim, ADMIN), '/lignes');
  await userEvent.click(await screen.findByRole('button', { name: /^Agdal → Hay Riad/ }));
  return screen.findByRole('heading', { name: 'Agdal → Hay Riad' });
}

describe('fiche d’une ligne (6-B)', () => {
  it('tarifs : envoie jour et nuit, ou null sans tarif de nuit ; affiche l’historique', async () => {
    const sim = simLignes().sur('PUT /admin/lignes/l-1/tarifs', { id: 'l-1', tarifDh: 7, tarifNuitDh: null, change: true });
    await ouvrirFiche(sim);
    const h = within(screen.getByRole('table', { name: 'Historique des tarifs' }));
    expect(h.getByText('5 DH → 6 DH')).toBeInTheDocument();
    expect(h.getByText('— → 9 DH')).toBeInTheDocument();

    const f = within(screen.getByRole('form', { name: 'Tarifs' }));
    await userEvent.clear(f.getByLabelText('Jour (DH)'));
    await userEvent.type(f.getByLabelText('Jour (DH)'), '7,5');
    await userEvent.click(f.getByRole('button', { name: 'Enregistrer les tarifs' }));
    expect(sim.appelsA('PUT', '/admin/lignes/l-1/tarifs')[0]!.corps).toEqual({ tarifDh: 7.5, tarifNuitDh: 9 });

    await userEvent.click(f.getByLabelText('Tarif de nuit'));
    await userEvent.click(f.getByRole('button', { name: 'Enregistrer les tarifs' }));
    expect(sim.appelsA('PUT', '/admin/lignes/l-1/tarifs')[1]!.corps).toEqual({ tarifDh: 7.5, tarifNuitDh: null });
    expect(await screen.findByText('Tarifs enregistrés')).toBeInTheDocument();
  });

  it('tarif invalide (3 décimales) : bouton inactif', async () => {
    await ouvrirFiche(simLignes());
    const f = within(screen.getByRole('form', { name: 'Tarifs' }));
    await userEvent.clear(f.getByLabelText('Jour (DH)'));
    await userEvent.type(f.getByLabelText('Jour (DH)'), '6.125');
    expect(f.getByRole('button', { name: 'Enregistrer les tarifs' })).toBeDisabled();
  });

  it('renomme la ligne et un arrêt', async () => {
    const sim = simLignes()
      .sur('PATCH /admin/lignes/l-1', { id: 'l-1', nom: 'Agdal → Riad', active: true })
      .sur('PATCH /admin/arrets/a-2', { id: 'a-2', ligneId: 'l-1', nom: 'Hay Riad (Mahaj)' });
    await ouvrirFiche(sim);
    await userEvent.click(screen.getByRole('button', { name: 'Renommer' }));
    const f = within(screen.getByRole('form', { name: 'Renommer la ligne' }));
    await userEvent.clear(f.getByLabelText('Nom'));
    await userEvent.type(f.getByLabelText('Nom'), 'Agdal → Riad');
    await userEvent.click(f.getByRole('button', { name: 'Renommer' }));
    expect(sim.appelsA('PATCH', '/admin/lignes/l-1')[0]!.corps).toEqual({ nom: 'Agdal → Riad' });

    const arrets = within(screen.getByRole('list', { name: 'Arrêts' }));
    await userEvent.click(arrets.getByRole('button', { name: "Renommer l'arrêt 2, Hay Riad" }));
    const champ = arrets.getByLabelText("Nom de l'arrêt 2");
    await userEvent.clear(champ);
    await userEvent.type(champ, 'Hay Riad (Mahaj)');
    await userEvent.click(arrets.getByRole('button', { name: 'Renommer' }));
    expect(sim.appelsA('PATCH', '/admin/arrets/a-2')[0]!.corps).toEqual({ nom: 'Hay Riad (Mahaj)' });
  });

  it('désactivation refusée : liste des taxis encore en service', async () => {
    const sim = simLignes().sur('PATCH /admin/lignes/l-1', {
      statut: 409,
      corps: {
        code: 'SERVICES_OUVERTS',
        message: '1 service(s) ouvert(s) sur cette ligne',
        services: [{ serviceId: 's-1', numeroTaxi: '142', telephoneChauffeur: '0612345678', debut: '2026-12-20T07:30:00.000Z' }],
      },
    });
    await ouvrirFiche(sim);
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver' }));
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver la ligne' }));
    const alerte = await screen.findByRole('alert');
    expect(alerte).toHaveTextContent('1 taxi(s) sont encore en service');
    expect(alerte).toHaveTextContent('Taxi n° 142 · 0612345678 · en service depuis 20/12/2026 07:30');
  });

  it('suppression : confirmation par le nom, puis 409 LIGNE_UTILISEE propose la désactivation', async () => {
    let desactivee = false;
    const sim = simLignes()
      .sur('DELETE /admin/lignes/l-1', {
        statut: 409,
        corps: { code: 'LIGNE_UTILISEE', message: 'Ligne déjà utilisée', services: 12 },
      })
      .sur('PATCH /admin/lignes/l-1', (a: Appel) => {
        desactivee = (a.corps as { active: boolean }).active === false;
        return { corps: { id: 'l-1', nom: LIGNE.nom, active: false } };
      });
    await ouvrirFiche(sim);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer la ligne' }));
    const definitif = screen.getByRole('button', { name: 'Supprimer définitivement' });
    expect(definitif).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Retapez/), 'Agdal → Hay Riad');
    await userEvent.click(definitif);
    expect(await screen.findByRole('alert')).toHaveTextContent('déjà été utilisée (12 service(s))');
    await userEvent.click(screen.getByRole('button', { name: 'La désactiver à la place' }));
    expect(desactivee).toBe(true);
  });

  it('suppression réussie : la fiche se ferme', async () => {
    const sim = simLignes();
    sim.sur('DELETE /admin/lignes/l-1', () => {
      sim.sur('GET /lignes', []);
      return { statut: 204 };
    });
    await ouvrirFiche(sim);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer la ligne' }));
    await userEvent.type(screen.getByLabelText(/Retapez/), 'Agdal → Hay Riad');
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Tarifs' })).toBeNull());
    expect(sim.appelsA('DELETE', '/admin/lignes/l-1')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lien vers les statistiques filtrées sur la ligne', async () => {
    const sim = simLignes().sur('GET /admin/statistiques', {
      du: '2026-12-14',
      au: '2026-12-20',
      total: 0,
      simulees: 0,
      propositions: 0,
      tauxExpiration: 0,
      tauxRefus: 0,
      parLigne: [],
      parCreneau: [],
    });
    rendreApp(clientConnecte(sim, ADMIN), '/lignes');
    await userEvent.click(await screen.findByRole('link', { name: 'Voir les statistiques de cette ligne' }));
    await screen.findByRole('heading', { name: 'Statistiques' });
    expect(sim.appelsA('GET', '/admin/statistiques').at(-1)!.chemin).toContain('ligneId=l-1');
    expect(await screen.findByRole('combobox', { name: 'Ligne' })).toHaveValue('l-1');
  });
});
