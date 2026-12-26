import type { Socket } from 'socket.io-client';
import { Api, attendreConnexion, pause } from '../../simulateur/api';
import { Identite, LigneSimulee } from '../../simulateur/comptes';
import { pointA } from '../../simulateur/geometrie';
import { Emission } from './mesures';

/** Erreur claire quand l'API refuse une action attendue par le scénario. */
export async function exiger<T>(
  api: Api,
  methode: 'GET' | 'POST' | 'PATCH',
  chemin: string,
  qui: Identite,
  corps?: unknown,
): Promise<T> {
  const r = await api.appel<T>(methode, chemin, qui, corps);
  if (r.statut >= 300) {
    throw new Error(`${methode} ${chemin} → ${r.statut} ${JSON.stringify(r.corps)}`);
  }
  return r.corps;
}

/**
 * Taxi conduit par le test, pour les cas d'échec : il ne répond qu'aux ordres reçus (le taxi du
 * simulateur accepte et roule tout seul). Il passe par la même API que l'app chauffeur.
 */
export class TaxiCommande {
  private socket!: Socket;
  private serviceId = '';
  private minuterie: NodeJS.Timeout | null = null;
  /** États reçus par le chauffeur sur son WebSocket, dans l'ordre. */
  readonly etatsRecus: string[] = [];
  /** Positions envoyées, avec leur heure (mesures ENF-03 et ENF-06). */
  readonly emissions: Emission[] = [];
  private vitesseKmh = 0;
  private cible: number;
  private dernier = Date.now();

  constructor(
    private readonly api: Api,
    private readonly qui: Identite,
    private readonly vehiculeId: string,
    private readonly ligne: LigneSimulee,
    private abscisse: number,
  ) {
    this.cible = abscisse;
  }

  async demarrer(placesLibres: number): Promise<void> {
    const s = await exiger<{ id: string }>(this.api, 'POST', '/services', this.qui, {
      vehiculeId: this.vehiculeId,
      ligneId: this.ligne.id,
      placesLibres,
    });
    this.serviceId = s.id;
    this.socket = this.api.socket(this.qui);
    this.socket.on('reservation', (r: { etat: string }) => this.etatsRecus.push(r.etat));
    await attendreConnexion(this.socket);
    await this.emettre();
    // 5 s : cadence ENF-04 en mouvement ; à l'arrêt, elle reste sous le seuil de 20 s (ENF-05).
    this.minuterie = setInterval(() => void this.emettre(), 5000);
  }

  private async emettre(): Promise<void> {
    const t = Date.now();
    const pas = (this.vitesseKmh / 3.6) * ((t - this.dernier) / 1000);
    this.dernier = t;
    this.abscisse = Math.min(this.cible, this.abscisse + pas);
    if (this.abscisse >= this.cible) this.vitesseKmh = 0;
    const point = pointA(this.ligne.trace, this.ligne.cumul, this.abscisse);
    this.emissions.push({ t, lat: point.lat, lon: point.lon });
    await this.socket
      .timeout(4000)
      .emitWithAck('position', {
        ...point,
        vitesse: this.vitesseKmh,
        horodatage: t,
      })
      .catch(() => undefined);
  }

  /** Roule jusqu'à l'abscisse demandée ; les positions suivantes montrent le déplacement. */
  avancer(vers: number, kmh = 30): void {
    this.dernier = Date.now();
    this.cible = vers;
    this.vitesseKmh = kmh;
  }

  /** Taxi perdu : plus aucune position et WebSocket fermé, le service reste ouvert. */
  disparaitre(): void {
    if (this.minuterie) clearInterval(this.minuterie);
    this.minuterie = null;
    this.socket.close();
  }

  /** Le réseau du taxi revient : WebSocket rouvert et positions reprises. */
  async revenir(): Promise<void> {
    this.socket = this.api.socket(this.qui);
    await attendreConnexion(this.socket);
    await this.emettre();
    this.minuterie = setInterval(() => void this.emettre(), 5000);
  }

  /** Action du chauffeur sur la réservation en cours de ce taxi. */
  async agir(reservationId: string, action: string): Promise<void> {
    await exiger(this.api, 'POST', `/reservations/${reservationId}/${action}`, this.qui);
  }

  fermer(): void {
    if (this.minuterie) clearInterval(this.minuterie);
    this.socket?.close();
  }
}

/** Client qui réserve par l'API, pour les tests de l'app chauffeur. */
export class ClientCommande {
  private socket: Socket | null = null;
  readonly etatsRecus: string[] = [];
  /** Appelé à chaque position reçue du taxi, avec son heure d'arrivée au serveur. */
  surPosition: (recuLe: number) => void = () => undefined;

  constructor(
    private readonly api: Api,
    private readonly qui: Identite,
    private readonly ligne: LigneSimulee,
  ) {}

  /** Recherche depuis son point, puis réserve le premier taxi trouvé (15 s d'essais au plus). */
  async reserver(depuisM: number, versM: number, nbPlaces: number, cle: string): Promise<string> {
    this.socket = this.api.socket(this.qui);
    this.socket.on('reservation', (r: { etat: string }) => this.etatsRecus.push(r.etat));
    this.socket.on('taxi:position', (p: { recuLe: number }) => this.surPosition(p.recuLe));
    await attendreConnexion(this.socket);
    const position = pointA(this.ligne.trace, this.ligne.cumul, depuisM);
    const destination = pointA(this.ligne.trace, this.ligne.cumul, versM);
    for (let essai = 0; essai < 15; essai++) {
      const r = await exiger<{ candidats: { serviceId: string; nonAJour: boolean }[] }>(
        this.api,
        'POST',
        '/recherches',
        this.qui,
        { position, destination, nbPlaces },
      );
      const taxi = r.candidats.find((c) => !c.nonAJour);
      if (taxi) {
        const x = await exiger<{ id: string }>(this.api, 'POST', '/reservations', this.qui, {
          serviceId: taxi.serviceId,
          nbPlaces,
          priseEnCharge: position,
          depose: destination,
          cleIdempotence: cle,
        });
        return x.id;
      }
      await pause(1000);
    }
    throw new Error('Aucun taxi trouvé par le client simulé');
  }

  async annuler(reservationId: string): Promise<void> {
    await exiger(this.api, 'POST', `/reservations/${reservationId}/annuler`, this.qui);
  }

  fermer(): void {
    this.socket?.close();
  }
}
