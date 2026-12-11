import { randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io-client';
import { attendreConnexion } from './api';
import { Identite, LigneSimulee } from './comptes';
import { Contexte } from './contexte';
import { pointA } from './geometrie';
import { entre, estPointe, tirerPlaces } from './modele';
import { ETATS_TERMINAUX, ReservationApi } from './taxi';

/** Candidat renvoyé par POST /recherches (champs utiles au simulateur). */
export interface CandidatApi {
  serviceId: string;
  ligneId: string;
  etaS: number;
  etaSource: 'osrm' | 'trace';
  nonAJour: boolean;
}

/** Distance minimale entre prise en charge et dépose d'un trajet simulé (hypothèse). */
const TRAJET_MIN_M = 1000;

/**
 * Client virtuel (EF-47) : il cherche un taxi (EF-03/04), réserve le premier candidat à jour
 * (EF-05) et suit sa réservation par le WebSocket, comme l'app client. Une seule réservation
 * active à la fois (index reservation_une_active_par_client).
 */
export class ClientSimule {
  private socket!: Socket;
  private reservation: ReservationApi | null = null;

  constructor(
    readonly numero: number,
    readonly qui: Identite,
    private readonly ctx: Contexte,
  ) {}

  get libre(): boolean {
    return this.reservation === null;
  }

  async connecter(): Promise<void> {
    this.socket = this.ctx.api.socket(this.qui);
    this.socket.on('reservation', (r: ReservationApi) => this.surReservation(r));
    await attendreConnexion(this.socket);
  }

  private surReservation(r: ReservationApi): void {
    if (this.reservation?.id !== r.id) return;
    if (ETATS_TERMINAUX.includes(r.etat)) {
      this.ctx.stats.etats[r.etat] = (this.ctx.stats.etats[r.etat] ?? 0) + 1;
      this.ctx.presences.delete(r.id);
      this.reservation = null;
    } else {
      this.reservation = { ...this.reservation, etat: r.etat };
    }
  }

  /**
   * Un trajet sur la ligne : prise en charge entre 15 % et 60 % du tracé, dépose au moins
   * 1000 m plus loin et à plus de 100 m du terminus (hypothèses de simulation).
   */
  async demander(ligne: LigneSimulee): Promise<void> {
    const { rng, api, stats, options } = this.ctx;
    const aPec = entre(rng, 0.15, 0.6) * ligne.longueurM;
    const maxDep = ligne.longueurM - 100;
    if (aPec + TRAJET_MIN_M > maxDep) return;
    const position = pointA(ligne.trace, ligne.cumul, aPec);
    const destination = pointA(ligne.trace, ligne.cumul, entre(rng, aPec + TRAJET_MIN_M, maxDep));
    const nbPlaces = tirerPlaces(rng);
    this.reservation = { id: '', etat: 'RECHERCHE' } as ReservationApi;
    const enPointe = estPointe(this.ctx.horloge.minutesDuJour());
    stats.demandes++;
    if (enPointe) stats.pointe.demandes++;
    try {
      const rech = await api.appel<{ candidats: CandidatApi[] }>('POST', '/recherches', this.qui, {
        position,
        destination,
        nbPlaces,
      });
      if (rech.statut !== 200) throw new Error(`POST /recherches → ${rech.statut}`);
      // ENF-05 : un taxi grisé (« non à jour ») n'est pas choisi ; même ligne d'abord.
      const ajour = rech.corps.candidats.filter((c) => !c.nonAJour);
      const choix = ajour.find((c) => c.ligneId === ligne.id) ?? ajour[0];
      if (!choix) {
        stats.sansTaxi++;
        if (enPointe) stats.pointe.sansTaxi++;
        this.reservation = null;
        return;
      }
      stats.etaSource[choix.etaSource]++;
      const r = await api.appel<ReservationApi>('POST', '/reservations', this.qui, {
        serviceId: choix.serviceId,
        nbPlaces,
        priseEnCharge: position,
        depose: destination,
        cleIdempotence: randomUUID(),
      });
      if (r.statut !== 201) {
        // 409 (places prises entre la recherche et la réservation, taxi passé) ou 400.
        stats.creationsRefusees++;
        this.reservation = null;
        return;
      }
      this.ctx.presences.set(r.corps.id, rng() >= options.absence);
      this.reservation = r.corps;
    } catch (err) {
      this.ctx.journal(`client ${this.numero} : ${(err as Error).message}`);
      this.reservation = null;
    }
  }

  /** Fin de simulation : annulation d'une réservation pas encore à bord (RM-08). */
  async terminer(): Promise<void> {
    const r = this.reservation;
    if (r?.id && ['DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE'].includes(r.etat)) {
      await this.ctx.api.appel('POST', `/reservations/${r.id}/annuler`, this.qui);
    }
  }

  /** Après la fin des taxis, pour recevoir les dernières transitions (déposes). */
  fermer(): void {
    this.socket.close();
  }
}
