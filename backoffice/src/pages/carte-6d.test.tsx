import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CarteEnDirect, EtatCarte, TaxiCarte } from '../api/types';
import { ADMIN, ApiSimulee, clientConnecte, SUPPORT } from '../test/api-simulee';
import { rendreApp } from '../test/rendu';
import { ABANDON_MS, INTERVALLE_MS } from './Carte';
import { APPARENCES, htmlMarqueur, rangerStations } from './etats-taxi';

// Leaflet choisit son moteur de dessin au chargement ; jsdom n'a pas createSVGRect.
vi.hoisted(() => {
  Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', { value: () => ({}) });
});

const ligne = (id: string, nom: string, lat: number) => ({
  id,
  nom,
  sens: 'ALLER',
  ville: 'Rabat',
  longueurM: 5000,
  tarifDh: 6,
  tarifNuitDh: null,
  active: true,
  trace: {
    type: 'LineString',
    coordinates: [
      [-6.85, lat],
      [-6.86, lat - 0.02],
    ],
  },
  arrets: [],
});
const L1 = ligne('l-1', 'Agdal → Hay Riad', 34.0);
const L2 = ligne('l-2', 'Hay Riad → Agdal', 33.98);

function taxi(numeroTaxi: string, etats: EtatCarte[], plus: Partial<TaxiCarte> = {}): TaxiCarte {
  return {
    serviceId: `s-${numeroTaxi}`,
    numeroTaxi,
    ligneId: 'l-1',
    ligneNom: L1.nom,
    capacite: 6,
    placesLibres: etats.includes('PLEIN') ? 0 : 3,
    etat: etats[0]!,
    etats,
    position: { lat: 33.99, lon: -6.855 },
    agePositionS: 4,
    retireDeLaRecherche: false,
    ...plus,
  };
}

const releve = (taxis: TaxiCarte[], plus: Partial<CarteEnDirect> = {}): CarteEnDirect => ({
  releveLe: '2026-12-22T10:42:05.000Z',
  seuils: { nonAJourS: 20, retraitS: 60, deviationS: 30 },
  taxis,
  ...plus,
});

const FLOTTE = [
  taxi('101', ['EN_ROUTE']),
  taxi('102', ['A_LA_STATION']),
  taxi('103', ['PLEIN']),
  taxi('104', ['EN_DEVIATION', 'PLEIN']),
  taxi('105', ['NON_A_JOUR'], { agePositionS: 125, retireDeLaRecherche: true }),
  taxi('201', ['EN_ROUTE'], { ligneId: 'l-2', ligneNom: L2.nom }),
];

let sim: ApiSimulee;
let visibilite: DocumentVisibilityState;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  visibilite = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilite);
  sim = new ApiSimulee()
    .sur('GET /lignes', [L1, L2, { ...ligne('l-3', 'Ligne fermée', 34), active: false }])
    .sur('GET /lignes/l-1', L1)
    .sur('GET /lignes/l-2', L2)
    .sur('GET /admin/taxis', releve(FLOTTE));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ouvrir = () => rendreApp(clientConnecte(sim, ADMIN), '/carte');
const appels = () => sim.appelsA('GET', '/admin/taxis').length;
const marqueur = (n: string, etat: EtatCarte) =>
  screen.findByTitle(`Taxi n° ${n} · ${APPARENCES[etat].libelle}`);
const avancer = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const legende = () =>
  within(screen.getByRole('list', { name: /Légende/ }))
    .getAllByRole('listitem')
    .map((li) => `${li.querySelector('text')!.textContent} ${li.querySelector('.nombre')!.textContent}`);

function changerVisibilite(v: DocumentVisibilityState) {
  visibilite = v;
  act(() => void window.dispatchEvent(new Event('visibilitychange')));
}

describe('carte en direct (EF-70)', () => {
  it('un marqueur par taxi, avec une forme et une lettre propres à chaque état', async () => {
    ouvrir();
    await marqueur('101', 'EN_ROUTE');
    const vus = await Promise.all([
      marqueur('101', 'EN_ROUTE'),
      marqueur('102', 'A_LA_STATION'),
      marqueur('103', 'PLEIN'),
      marqueur('104', 'EN_DEVIATION'),
      marqueur('105', 'NON_A_JOUR'),
    ]);
    expect(vus.map((m) => m.querySelector('text')!.textContent)).toEqual(['R', 'S', 'P', 'D', '?']);
    expect(new Set(vus.map((m) => m.querySelector('path')!.getAttribute('d'))).size).toBe(5);
    expect(vus[0]!.querySelector('span')).toHaveTextContent('101');
  });

  it('compteur par état et filtre par ligne', async () => {
    ouvrir();
    await marqueur('201', 'EN_ROUTE');
    expect(legende()).toEqual(['R 2', 'S 1', 'P 1', 'D 1', '? 1']);
    await screen.findByRole('option', { name: L2.nom });
    expect(screen.queryByRole('option', { name: 'Ligne fermée' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Ligne'), { target: { value: 'l-2' } });
    expect(legende()).toEqual(['R 1', 'S 0', 'P 0', 'D 0', '? 0']);
    expect(await marqueur('201', 'EN_ROUTE')).toBeInTheDocument();
    expect(screen.queryByTitle(/Taxi n° 101/)).toBeNull();
  });

  it('EF-62 : tracé d’une ligne en échec, « Réessayer » ne redemande que celui-là', async () => {
    sim.sur('GET /lignes/l-2', { statut: 500, corps: { message: 'Erreur interne' } });
    ouvrir();
    const alerte = await screen.findByRole('alert');
    expect(alerte).toHaveTextContent("Le tracé d'au moins une ligne n'a pas pu être chargé.");

    sim.sur('GET /lignes/l-2', L2);
    fireEvent.click(within(alerte).getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    await screen.findByRole('option', { name: L2.nom });
    expect(sim.appelsA('GET', '/lignes/l-1')).toHaveLength(1);
    expect(sim.appelsA('GET', '/lignes/l-2')).toHaveLength(2);
  });

  it('taxi plein et en déviation : marqueur « D », fiche avec les deux états', async () => {
    ouvrir();
    fireEvent.click(await marqueur('104', 'EN_DEVIATION'));
    const fiche = within(screen.getByRole('region', { name: 'Fiche du taxi' }));
    expect(fiche.getByRole('heading', { name: 'Taxi n° 104' })).toBeInTheDocument();
    expect(fiche.getByText('En déviation · Plein')).toBeInTheDocument();
    expect(fiche.getByText('0 sur 6')).toBeInTheDocument();
    expect(fiche.getByText(L1.nom)).toBeInTheDocument();
    expect(fiche.getByText('reçue il y a 4 s (relevé de 10:42:05)')).toBeInTheDocument();
    expect(fiche.getByRole('link')).toHaveAttribute('href', '/chauffeurs');
  });

  it('la fiche s’ouvre au clavier et suit les relevés, jusqu’à la fin du service', async () => {
    ouvrir();
    fireEvent.keyDown(await marqueur('101', 'EN_ROUTE'), { key: 'Enter' });
    const fiche = () => screen.getByRole('region', { name: 'Fiche du taxi' });
    expect(fiche()).toHaveTextContent('En route');
    sim.sur('GET /admin/taxis', releve([taxi('101', ['PLEIN'])]));
    await avancer(INTERVALLE_MS);
    await waitFor(() => expect(fiche()).toHaveTextContent('Plein'));
    sim.sur('GET /admin/taxis', releve([]));
    await avancer(INTERVALLE_MS);
    await waitFor(() => expect(fiche()).toHaveTextContent("n'est plus en service"));
  });

  it('les seuils affichés sont ceux de l’API', async () => {
    sim.sur(
      'GET /admin/taxis',
      releve(FLOTTE, { seuils: { nonAJourS: 41, retraitS: 97, deviationS: 53 } }),
    );
    ouvrir();
    expect(await screen.findByText('aucune position depuis 41 s ou plus')).toBeInTheDocument();
    expect(screen.getByText('hors de sa ligne depuis 53 s ou plus')).toBeInTheDocument();
    fireEvent.click(await marqueur('105', 'NON_A_JOUR'));
    const fiche = screen.getByRole('region', { name: 'Fiche du taxi' });
    expect(fiche).toHaveTextContent('Sans position depuis 97 s ou plus');
    expect(fiche).toHaveTextContent('reçue il y a 2 min 05 s');
  });

  it('taxi sans position : compté et listé à côté de la carte', async () => {
    sim.sur(
      'GET /admin/taxis',
      releve([taxi('300', ['NON_A_JOUR'], { position: null, agePositionS: null })]),
    );
    ouvrir();
    const liste = within(await screen.findByRole('list', { name: 'Taxis sans position' }));
    expect(legende()).toContain('? 1');
    expect(screen.queryByTitle(/Taxi n° 300/)).toBeNull();
    fireEvent.click(liste.getByRole('button', { name: 'Taxi n° 300' }));
    expect(screen.getByRole('region', { name: 'Fiche du taxi' })).toHaveTextContent('aucune reçue');
  });

  it('« À surveiller d’abord » : déviation, position ancienne, puis pleins ; un appui ouvre la fiche', async () => {
    ouvrir();
    await marqueur('101', 'EN_ROUTE');
    const zone = screen.getByRole('heading', { name: "À surveiller d'abord" }).parentElement!;
    const boutons = within(zone).getAllByRole('button');
    expect(boutons.map((b) => b.querySelector('strong')!.textContent)).toEqual([
      'Taxi 104', 'Taxi 105', 'Taxi 103', 'Taxi 101', 'Taxi 201', 'Taxi 102',
    ]);
    expect(boutons.map((b) => b.querySelector('.places')!.textContent)).toEqual([
      'complet', 'inconnu', 'complet', '3 libres', '3 libres', '3 libres',
    ]);
    fireEvent.click(boutons[1]!);
    expect(screen.getByRole('heading', { name: 'Taxi n° 105' })).toBeInTheDocument();
  });

  it('état vide', async () => {
    sim.sur('GET /admin/taxis', releve([]));
    ouvrir();
    expect(await screen.findByText('Aucun taxi en service.')).toBeInTheDocument();
  });
});

describe('interrogation de l’API', () => {
  it('perte de connexion : dernier relevé gardé en gris avec son heure, puis reprise seule', async () => {
    const { container } = ouvrir();
    await marqueur('101', 'EN_ROUTE');
    sim.sur('GET /admin/taxis', () => {
      throw new TypeError('Failed to fetch');
    });
    await avancer(INTERVALLE_MS);
    const alerte = await screen.findByRole('alert');
    expect(alerte).toHaveTextContent('Connexion perdue');
    expect(alerte).toHaveTextContent('relevées à 10:42:05');
    expect(await marqueur('101', 'EN_ROUTE')).toBeInTheDocument();
    expect(container.querySelector('.carte-direct.perdue')).not.toBeNull();

    sim.sur('GET /admin/taxis', releve([taxi('101', ['PLEIN'])]));
    await avancer(INTERVALLE_MS);
    await marqueur('101', 'PLEIN');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.querySelector('.carte-direct.perdue')).toBeNull();
  });

  it('API injoignable dès l’ouverture : message, puis reprise', async () => {
    sim.sur('GET /admin/taxis', { statut: 503, corps: { message: 'indisponible' } });
    ouvrir();
    expect(await screen.findByRole('alert')).toHaveTextContent('Aucun relevé reçu');
    sim.sur('GET /admin/taxis', releve(FLOTTE));
    await avancer(INTERVALLE_MS);
    await marqueur('101', 'EN_ROUTE');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('onglet caché : aucune requête ; de nouveau visible : un relevé tout de suite', async () => {
    ouvrir();
    await marqueur('101', 'EN_ROUTE');
    await avancer(INTERVALLE_MS);
    await waitFor(() => expect(appels()).toBe(2));
    changerVisibilite('hidden');
    await avancer(10 * INTERVALLE_MS);
    expect(appels()).toBe(2);
    changerVisibilite('visible');
    await avancer(100);
    expect(appels()).toBe(3);
  });

  it('« Pause » arrête les relevés, « Reprendre » en demande un tout de suite', async () => {
    ouvrir();
    await marqueur('101', 'EN_ROUTE');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByText(/actualisation en pause/)).toBeInTheDocument();
    await avancer(5 * INTERVALLE_MS);
    expect(appels()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
    await avancer(100);
    expect(appels()).toBe(2);
  });

  it('pas de nouvelle requête tant que la précédente n’a pas répondu', async () => {
    ouvrir();
    await marqueur('101', 'EN_ROUTE');
    let repondre = () => {};
    sim.sur('GET /admin/taxis', () => {
      return new Promise((ok) => (repondre = () => ok({ corps: releve([taxi('101', ['PLEIN'])]) })));
    });
    await avancer(INTERVALLE_MS);
    await waitFor(() => expect(appels()).toBe(2));
    await avancer(4 * INTERVALLE_MS);
    expect(appels()).toBe(2);
    repondre();
    await marqueur('101', 'PLEIN');
    await avancer(INTERVALLE_MS);
    await waitFor(() => expect(appels()).toBe(3));
  });

  it('chaque requête porte un signal d’abandon', async () => {
    const abandon = vi.spyOn(AbortSignal, 'timeout');
    ouvrir();
    await marqueur('101', 'EN_ROUTE');
    expect(abandon).toHaveBeenCalledWith(ABANDON_MS);
  });

  it('le support n’a ni l’entrée du menu ni la page', async () => {
    sim.sur('GET /admin/signalements?statut=OUVERT', []);
    rendreApp(clientConnecte(sim, SUPPORT), '/carte');
    expect(await screen.findByRole('heading', { name: 'Signalements' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Carte en direct' })).toBeNull();
    expect(appels()).toBe(0);
  });
});

describe('marqueurs', () => {
  it('échappe le numéro du taxi', () => {
    expect(htmlMarqueur('PLEIN', '<img src=x>')).not.toContain('<img');
  });

  it('range en grille les taxis d’une même station, laisse les autres en place', () => {
    const station = [1, 2, 3, 4, 5].map((n) => taxi(`${n}`, ['A_LA_STATION']));
    const ailleurs = taxi('9', ['A_LA_STATION'], { position: { lat: 34.1, lon: -6.8 } });
    const rangs = rangerStations([...station, ailleurs, taxi('7', ['EN_ROUTE'])]);
    expect([...rangs.values()]).toEqual([[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [0, 0]]);
    expect(rangs.has('s-7')).toBe(false);
  });
});
