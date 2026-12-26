import { randomUUID } from 'node:crypto';
import http from 'node:http';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import type { ComptesDemo } from '../../scripts/creer-comptes-demo';
import { Api, pause } from '../../simulateur/api';
import {
  chargerLignes,
  creerTaxi,
  Identite,
  LigneSimulee,
  nettoyer,
  RoleSimule,
  signeur,
} from '../../simulateur/comptes';
import { Contexte, Horloge, statistiquesVides } from '../../simulateur/contexte';
import { Coord, pointA } from '../../simulateur/geometrie';
import { generateur, lireHeure } from '../../simulateur/modele';
import { DEFAUTS } from '../../simulateur/options';
import { TaxiSimule } from '../../simulateur/taxi';
import { ClientCommande, exiger, TaxiCommande } from './acteurs';
import { Mesures } from './mesures';
import { Relais } from './relais';

/** Comptes du taxi simulé des tests, sous le préfixe du simulateur. */
const PREFIXE_E2E = '+212699930';
const LIGNE = 'Agdal → Hay Riad';

export interface OutilsPilote {
  pool: Pool;
  redis: Redis;
  relais: Relais;
  urlApi: string;
  nomBase: string;
  comptes: ComptesDemo;
  /** Téléphone du compte SUPPORT de la base de test (requête du back-office). */
  support: string;
  /** Commande adb sur l'émulateur (GPS, permissions). */
  adb: (...args: string[]) => string;
  /** Adresse de l'API à travers le relais, donc avec le réseau simulé. */
  urlRelais: string;
  mesures: Mesures;
  journal: (m: string) => void;
}

/**
 * Petit serveur HTTP appelé par les tests Flutter. Il joue l'autre rôle de la course (taxi ou
 * client simulé), place le GPS de l'émulateur, coupe le réseau et lit l'état final en base.
 */
export class Pilote {
  private readonly serveur: http.Server;
  private taxi: TaxiSimule | null = null;
  private taxiCommande: TaxiCommande | null = null;
  private client: ClientCommande | null = null;
  private roule = 0;

  constructor(private readonly o: OutilsPilote) {
    this.serveur = http.createServer((req, res) => {
      void this.repondre(req, res);
    });
  }

  ecouter(port: number): Promise<void> {
    return new Promise((ok, ko) => {
      this.serveur.once('error', ko);
      this.serveur.listen(port, '127.0.0.1', () => ok());
    });
  }

  async fermer(): Promise<void> {
    this.serveur.close();
    await this.arreterActeurs();
  }

  private async repondre(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    let statut = 200;
    let corps: unknown;
    try {
      const morceaux: Buffer[] = [];
      for await (const m of req) morceaux.push(m as Buffer);
      const texte = Buffer.concat(morceaux).toString('utf8');
      const params = (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
      corps = await this.commande((req.url ?? '').slice(1), params);
    } catch (err) {
      statut = 500;
      corps = { erreur: (err as Error).message };
      this.o.journal(`Pilote, ${req.url} : ${(err as Error).message}`);
    }
    res.writeHead(statut, { 'Content-Type': 'application/json' }).end(JSON.stringify(corps ?? {}));
  }

  private commande(nom: string, p: Record<string, unknown>): Promise<unknown> | unknown {
    switch (nom) {
      case 'identite':
        return { base: this.o.nomBase };
      case 'preparer':
        return this.preparer(String(p.app));
      case 'course-client':
        return this.courseClient(Number(p.clientM), Number(p.distanceM));
      case 'reservation':
        return this.reservation();
      case 'service':
        return this.service();
      case 'couper-reseau':
        return this.o.relais.couper();
      case 'retablir-reseau':
        return this.o.relais.retablir();
      case 'perdre-reponse':
        return this.o.relais.perdreReponse(String(p.requete));
      case 'demandes':
        return this.demandes();
      case 'annulations':
        return this.annulations();
      // Taxi commandé par le test (cas d'échec de l'app client).
      case 'taxi':
        return this.ouvrirTaxi(Number(p.clientM), Number(p.taxiM), p.viaRelais === true);
      case 'taxi-avance':
        return this.exigerTaxi().avancer(Number(p.versM), Number(p.kmh ?? 30));
      case 'taxi-agit':
        return this.taxiAgit(String(p.action));
      case 'taxi-disparait':
        return this.exigerTaxi().disparaitre();
      case 'taxi-revient':
        return this.exigerTaxi().revenir();
      case 'taxi-etats':
        return { etats: this.exigerTaxi().etatsRecus };
      // Client commandé par le test et GPS du chauffeur (app chauffeur).
      case 'gps':
        return this.placerGps(Number(p.m));
      case 'rouler':
        return this.rouler(Number(p.deM), Number(p.versM));
      case 'client-reserve':
        return this.clientReserve(Number(p.depuisM), Number(p.versM), Number(p.nbPlaces));
      case 'client-annule':
        return this.clientAnnule();
      case 'client-etats':
        return { etats: this.client?.etatsRecus ?? [] };
      case 'rouler-en-fond':
        void this.rouler(Number(p.deM), Number(p.versM), Number(p.kmh));
        return {};
      // Mesures ENF-03 et ENF-06 (integration_test/mesures_*_test.dart).
      case 'reseau':
        return this.o.relais.ralentir(Number(p.delaiMs), Number(p.variationMs));
      case 'mesure-aller-retour':
        return this.o.mesures.allerRetour(p.ms as number[]);
      case 'mesure-serie':
        return this.o.mesures.ouvrirSerie(String(p.nom), Number(p.nb));
      case 'mesure-vue':
        return this.o.mesures.vue(
          { lat: Number(p.lat), lon: Number(p.lon) },
          this.exigerTaxi().emissions,
        );
      case 'mesure-retour':
        this.o.relais.retablir();
        return this.o.mesures.retour(String(p.nom), Number(p.dureeS));
      case 'mesure-reconnectee':
        return this.o.mesures.reconnectee();
      case 'mesure-attend':
        return { attend: this.o.mesures.attend };
      case 'mesure-clore':
        return this.o.mesures.clore();
      case 'mesures-bilan':
        return this.o.journal(`Mesures\n${this.o.mesures.tableaux()}\n`);
      default:
        throw new Error(`Commande inconnue : ${nom}`);
    }
  }

  /** Remet la base de test à zéro (les comptes restent) et autorise le GPS de l'app. */
  private async preparer(app: string): Promise<unknown> {
    if (app !== 'client' && app !== 'chauffeur') throw new Error(`App inconnue : ${app}`);
    await this.arreterActeurs();
    this.o.relais.retablir();
    this.o.relais.demandesRecues = 0;
    await nettoyer(this.o.pool, PREFIXE_E2E);
    await this.o.pool.query('TRUNCATE reservation, service_taxi CASCADE');
    await this.o.redis.flushdb();
    // L'identifiant ….e2e : l'app de démo n'est pas concernée.
    const paquet = `ma.emsi.grandtaxi.${app}.e2e`;
    for (const droit of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS']) {
      this.o.adb('shell', 'pm', 'grant', paquet, `android.permission.${droit}`);
    }
    const { telephone, motDePasse } =
      app === 'client' ? this.o.comptes.client : this.o.comptes.chauffeur;
    return { telephone, motDePasse };
  }

  /** La vitesse (en nœuds) compte : l'app chauffeur envoie plus souvent en mouvement (ENF-04). */
  private gps(p: Coord, kmh = 0): void {
    const noeuds = (kmh / 1.852).toFixed(1);
    this.o.adb('emu', 'geo', 'fix', String(p.lon), String(p.lat), '0', '10', noeuds);
  }

  private async placerGps(m: number): Promise<void> {
    const { ligne } = await this.lignes();
    this.gps(pointA(ligne.trace, ligne.cumul, m));
  }

  /** Le téléphone du chauffeur avance le long de la ligne, un point par seconde. */
  private async rouler(deM: number, versM: number, kmh = 30): Promise<void> {
    const { ligne } = await this.lignes();
    const tour = ++this.roule;
    const debut = Date.now();
    for (;;) {
      if (tour !== this.roule) return; // un nouveau scénario a commencé
      const m = deM + (kmh / 3.6) * ((Date.now() - debut) / 1000);
      if (m >= versM) break;
      this.gps(pointA(ligne.trace, ligne.cumul, m), kmh);
      await pause(1000);
    }
    this.gps(pointA(ligne.trace, ligne.cumul, versM));
  }

  private async lignes(): Promise<{ ligne: LigneSimulee; lignes: LigneSimulee[] }> {
    const lignes = await chargerLignes(this.o.pool);
    const ligne = lignes.find((l) => l.nom === LIGNE);
    if (!ligne) throw new Error(`Ligne ${LIGNE} absente de la base de test`);
    return { ligne, lignes };
  }

  /**
   * App client : le GPS de l'émulateur est à clientM de la station ; un taxi simulé attend la
   * demande distanceM plus tôt, l'accepte, prend le client et le dépose. Vitesse réelle (×1).
   */
  private async courseClient(clientM: number, distanceM: number): Promise<unknown> {
    const { ligne, lignes } = await this.lignes();
    this.gps(pointA(ligne.trace, ligne.cumul, clientM));
    const c = await this.o.pool.connect();
    let cree;
    try {
      cree = await creerTaxi(c, PREFIXE_E2E, 0, ligne.id, false);
    } finally {
      c.release();
    }
    const { jwt, dureeS } = signeur();
    const ctx: Contexte = {
      api: new Api(this.o.urlApi),
      horloge: new Horloge(1, lireHeure('14:00')),
      rng: generateur(42),
      options: { ...DEFAUTS, mode: 'demo', acceptation: 1 },
      lignes,
      stats: statistiquesVides(),
      presences: new Map(),
      journal: this.o.journal,
      bordDeRoute: [],
      arrete: false,
    };
    this.taxi = new TaxiSimule(
      0,
      new Identite(cree.utilisateurId, 'CHAUFFEUR', jwt, dureeS),
      cree.vehiculeId,
      ligne,
      ctx,
      { places: 2, abscisse: clientM - distanceM, jusquaDemande: true },
    );
    await this.taxi.demarrer();
    this.taxi.lancer();
    return { numeroTaxi: '100' };
  }

  private async identite(telephone: string, role: 'CLIENT' | 'CHAUFFEUR' | 'SUPPORT') {
    const u = await this.o.pool.query<{ id: string; vehicule: string | null }>(
      `SELECT u.id, cv.vehicule_id AS vehicule FROM utilisateur u
         LEFT JOIN chauffeur c ON c.utilisateur_id = u.id
         LEFT JOIN chauffeur_vehicule cv ON cv.chauffeur_id = c.id
        WHERE u.telephone = $1`,
      [telephone],
    );
    const { jwt, dureeS } = signeur();
    const { id, vehicule } = u.rows[0];
    // Le simulateur ne connaît que deux rôles ; le jeton, lui, accepte aussi SUPPORT.
    return { qui: new Identite(id, role as RoleSimule, jwt, dureeS), vehicule: vehicule ?? '' };
  }

  /** Taxi arrêté à taxiM, client (GPS de l'émulateur) à clientM ; il n'agit que sur ordre. */
  private async ouvrirTaxi(clientM: number, taxiM: number, viaRelais: boolean): Promise<unknown> {
    const { ligne } = await this.lignes();
    this.gps(pointA(ligne.trace, ligne.cumul, clientM));
    const { qui, vehicule } = await this.identite(this.o.comptes.chauffeur.telephone, 'CHAUFFEUR');
    const api = new Api(viaRelais ? this.o.urlRelais : this.o.urlApi);
    this.taxiCommande = new TaxiCommande(api, qui, vehicule, ligne, taxiM);
    await this.taxiCommande.demarrer(4);
    return { numeroTaxi: '901' };
  }

  private exigerTaxi(): TaxiCommande {
    if (!this.taxiCommande) throw new Error('Aucun taxi commandé dans ce scénario');
    return this.taxiCommande;
  }

  private async derniereReservation(): Promise<string> {
    const { id } = (await this.reservation()) as { id?: string };
    if (!id) throw new Error('Aucune réservation en base');
    return id;
  }

  private async taxiAgit(action: string): Promise<void> {
    await this.exigerTaxi().agir(await this.derniereReservation(), action);
  }

  private async clientReserve(depuisM: number, versM: number, nbPlaces: number): Promise<unknown> {
    const { ligne } = await this.lignes();
    const { qui } = await this.identite(this.o.comptes.client.telephone, 'CLIENT');
    this.client = new ClientCommande(new Api(this.o.urlApi), qui, ligne);
    this.client.surPosition = (recuLe) => {
      // Une position arrivée au serveur après le retour du réseau : l'app n'en garde aucune
      // en réserve pendant la coupure, elle a donc aussi été envoyée après.
      const retour = this.o.mesures.retourLe;
      if (retour !== null && recuLe > retour) this.o.mesures.positionVue(recuLe);
    };
    return { id: await this.client.reserver(depuisM, versM, nbPlaces, randomUUID()) };
  }

  private async clientAnnule(): Promise<void> {
    if (!this.client) throw new Error('Aucun client commandé dans ce scénario');
    await this.client.annuler(await this.derniereReservation());
  }

  private async arreterActeurs(): Promise<void> {
    const t = this.taxi;
    this.taxi = null;
    await t?.terminer();
    this.taxiCommande?.fermer();
    this.taxiCommande = null;
    this.client?.fermer();
    this.client = null;
    this.roule++;
    this.o.relais.ralentir(0, 0);
  }

  /** Compteurs du dernier service ouvert ou fermé. */
  private async service(): Promise<unknown> {
    const r = await this.o.pool.query(
      `SELECT places_occupees AS "placesOccupees", places_reservees AS "placesReservees",
              capacite, fin IS NOT NULL AS ferme
         FROM service_taxi ORDER BY debut DESC LIMIT 1`,
    );
    return r.rows[0] ?? {};
  }

  /** Envois arrivés à l'API et réservations créées : une demande rejouée n'en crée qu'une. */
  private async demandes(): Promise<unknown> {
    const r = await this.o.pool.query<{ creees: number }>(
      'SELECT count(*)::int AS creees FROM reservation',
    );
    return { recues: this.o.relais.demandesRecues, creees: r.rows[0].creees };
  }

  /**
   * RM-08 / EF-34 : compteur d'annulations du client, lu par la requête du back-office
   * (GET /admin/annulations), avec min=1 au lieu du seuil de 3 pour voir une seule annulation.
   */
  private async annulations(): Promise<unknown> {
    const support = await this.identite(this.o.support, 'SUPPORT');
    const client = await this.identite(this.o.comptes.client.telephone, 'CLIENT');
    const lire = async (requete: string) => {
      const l = await exiger<{ utilisateurId: string; annulations: number }[]>(
        new Api(this.o.urlApi),
        'GET',
        `/admin/annulations${requete}`,
        support.qui,
      );
      return l.find((x) => x.utilisateurId === client.qui.id)?.annulations ?? 0;
    };
    return { comptees: await lire('?min=1'), auSeuil: await lire('') };
  }

  /** Dernière réservation, lue en base : c'est ce que les tests comparent à l'écran. */
  private async reservation(): Promise<unknown> {
    const r = await this.o.pool.query(
      `SELECT r.id, r.etat, r.nb_places AS "nbPlaces", r.motif_annulation AS motif,
              (r.nb_places * r.tarif_place_dh)::float8 AS "montantDh",
              e.note, s.capacite, s.places_occupees AS "placesOccupees",
              s.places_reservees AS "placesReservees",
              (SELECT json_agg(t.vers || ':' || t.acteur ORDER BY t.id)
                 FROM transition_etat t WHERE t.reservation_id = r.id) AS transitions
         FROM reservation r
         JOIN service_taxi s ON s.id = r.service_id
         LEFT JOIN evaluation e ON e.reservation_id = r.id
        ORDER BY r.demandee_le DESC LIMIT 1`,
    );
    // Passagers montés sans l'app, d'après le taxi simulé : à la fin de la course, le compteur
    // du service doit être égal à ce nombre (la place du client est bien rendue).
    return { ...r.rows[0], passagersHorsApp: this.taxi?.['horsApp'] };
  }
}
