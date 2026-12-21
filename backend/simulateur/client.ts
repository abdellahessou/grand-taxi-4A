import { randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io-client';
import { attendreConnexion } from './api';
import { Identite, LigneSimulee } from './comptes';
import { Contexte, DecompositionApp, ResultatDemande, Signeur } from './contexte';
import { classerV1 } from '../src/recherche/classement';
import { Coord, decaler, distanceAuTrace, pointA } from './geometrie';
import {
  ABANDON_S,
  DemandePlanifiee,
  estPointe,
  HORS_CORRIDOR_MAX_M,
  HORS_CORRIDOR_MIN_M,
  RELANCE_S,
} from './modele';
import { ETATS_TERMINAUX, ReservationApi } from './taxi';

/** Candidat renvoyé par POST /recherches (champs utiles au simulateur). */
export interface CandidatApi {
  serviceId: string;
  ligneId: string;
  etaS: number;
  etaSource: 'osrm' | 'trace';
  nonAJour: boolean;
  noteChauffeur: number | null;
  /** 6-C (RM-09) : trajet croisé et marches à vol d'oiseau (m). */
  trajetCroise: boolean;
  marcheDepartM: number;
  marcheArriveeM: number;
}

/**
 * 6-C (HR-23) : destination hors corridor, à la distance et du côté tirés. Le point doit être
 * entre 300 et 500 m du tracé entier (à 10 m près, projection plane) : dans un virage, le
 * décalage peut retomber près d'une autre partie de la ligne. On essaie alors l'autre côté ;
 * si aucun ne convient, la destination reste sur le tracé.
 */
export function destinationHorsCorridor(
  ligne: Pick<LigneSimulee, 'trace' | 'cumul'>,
  abscisse: number,
  h: NonNullable<DemandePlanifiee['horsCorridor']>,
): Coord | null {
  for (const cote of [h.cote, -h.cote as 1 | -1]) {
    const p = decaler(ligne.trace, ligne.cumul, abscisse, h.distanceM, cote);
    const d = distanceAuTrace(ligne.trace, p);
    if (d >= HORS_CORRIDOR_MIN_M - 10 && d <= HORS_CORRIDOR_MAX_M + 10) return p;
  }
  return null;
}

/** Distance minimale entre prise en charge et dépose d'un trajet simulé (hypothèse). */
const TRAJET_MIN_M = 1000;

/** Fin du suivi d'une réservation : montée dans le taxi, ou état terminal sans montée. */
type FinSuivi = 'A_BORD' | (typeof ETATS_TERMINAUX)[number];

/**
 * Client virtuel (EF-47). Deux comportements (6-0, D2) :
 * - app : il cherche un taxi (EF-03/04), réserve le premier candidat à jour (EF-05) et suit sa
 *   réservation par le WebSocket, comme l'app client. Sans taxi, ou après un refus ou une
 *   expiration, il relance toutes les 30 s et abandonne après 30 min (D3) ;
 * - signe : il attend au bord de la ligne et fait signe ; le premier taxi qui passe avec assez
 *   de places le prend (TaxiSimule). Il abandonne lui aussi après 30 min.
 * Une seule demande à la fois (index reservation_une_active_par_client).
 */
export class ClientSimule {
  private socket!: Socket;
  private reservation: ReservationApi | null = null;
  private enDemande = false;
  private finSuivi: ((fin: FinSuivi) => void) | null = null;
  private signeur: Signeur | null = null;
  /** 6-0 : instant (s simulées) où la réservation suivie a quitté DEMANDEE (acceptation). */
  private accepteeA: number | null = null;
  /** 6-C : demande en cours et instant de la montée, pour le temps à bord (TERMINEE). */
  private resultatCourant: ResultatDemande | null = null;
  private aBordA: number | null = null;

  constructor(
    readonly numero: number,
    readonly qui: Identite,
    private readonly ctx: Contexte,
  ) {}

  get libre(): boolean {
    return !this.enDemande && this.reservation === null;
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
      if (r.etat === 'TERMINEE' && this.aBordA !== null && this.resultatCourant) {
        this.resultatCourant.trajetS = this.ctx.horloge.ecouleesS() - this.aBordA;
      }
      this.aBordA = null;
      this.resultatCourant = null;
      this.ctx.presences.delete(r.id);
      this.reservation = null;
      this.finSuivi?.(r.etat);
    } else {
      // Premier état après DEMANDEE (ACCEPTEE, ou EN_APPROCHE si l'événement ACCEPTEE a été
      // fusionné) : instant de l'acceptation pour la décomposition de l'attente.
      if (r.etat !== 'DEMANDEE' && this.accepteeA === null) {
        this.accepteeA = this.ctx.horloge.ecouleesS();
      }
      this.reservation = { ...this.reservation, etat: r.etat };
      if (r.etat === 'A_BORD') {
        this.aBordA ??= this.ctx.horloge.ecouleesS();
        this.finSuivi?.('A_BORD');
      }
    }
  }

  /**
   * Une demande planifiée sur la ligne : prise en charge entre 15 % et 60 % du tracé, dépose
   * au moins 1000 m plus loin et à plus de 100 m du terminus (hypothèses de simulation).
   */
  async demander(ligne: LigneSimulee, d: DemandePlanifiee): Promise<void> {
    const aPec = (0.15 + 0.45 * d.uPec) * ligne.longueurM;
    const maxDep = ligne.longueurM - 100;
    if (aPec + TRAJET_MIN_M > maxDep) return;
    const aDep = aPec + TRAJET_MIN_M + d.uDepose * (maxDep - aPec - TRAJET_MIN_M);
    const enPointe = estPointe(this.ctx.horloge.minutesDuJour());
    const { stats } = this.ctx;
    stats.demandes++;
    if (enPointe) stats.pointe.demandes++;
    const resultat: ResultatDemande = { tS: d.tS, pointe: enPointe, issue: 'interrompu' };
    this.enDemande = true;
    try {
      if (this.ctx.options.client === 'signe') {
        if (!d.present) resultat.issue = 'absent';
        else await this.faireSigne(ligne, aPec, aDep, d.nbPlaces, resultat);
      } else {
        await this.parApp(ligne, aPec, aDep, d, resultat);
      }
    } catch (err) {
      this.ctx.journal(`client ${this.numero} : ${(err as Error).message}`);
    } finally {
      this.enDemande = false;
      // Un client absent est hors mesure dans les deux modes, quelle que soit l'issue de sa
      // réservation (NON_PRESENTE, ou abandon s'il n'a jamais trouvé de taxi).
      if (!d.present) resultat.issue = 'absent';
      stats.resultats.push(resultat);
    }
  }

  /** Mode app : recherche, réservation, suivi ; relance toutes les 30 s pendant 30 min. */
  private async parApp(
    ligne: LigneSimulee,
    aPec: number,
    aDep: number,
    d: DemandePlanifiee,
    resultat: ResultatDemande,
  ): Promise<void> {
    const { api, stats, horloge } = this.ctx;
    const position = pointA(ligne.trace, ligne.cumul, aPec);
    const hors = d.horsCorridor ? destinationHorsCorridor(ligne, aDep, d.horsCorridor) : null;
    const destination = hors ?? pointA(ligne.trace, ligne.cumul, aDep);
    resultat.horsCorridor = hors !== null;
    const debut = horloge.ecouleesS();
    const dec: DecompositionApp = {
      recherches: 0,
      recherchesVides: 0,
      creationsRefusees: 0,
      echecs: { REFUSEE: 0, EXPIREE: 0, ANNULEE: 0 },
      tempsEchecsS: 0,
    };
    resultat.decomposition = dec;
    for (let essai = 0; !this.ctx.arrete; essai++) {
      if (essai > 0) {
        if (horloge.ecouleesS() - debut + RELANCE_S > ABANDON_S) {
          resultat.issue = 'abandon';
          return;
        }
        stats.relances++;
        await horloge.attendre(RELANCE_S);
        if (this.ctx.arrete) return;
      }
      const rech = await api.appel<{ candidats: CandidatApi[] }>('POST', '/recherches', this.qui, {
        position,
        destination,
        nbPlaces: d.nbPlaces,
      });
      if (rech.statut !== 200) throw new Error(`POST /recherches → ${rech.statut}`);
      dec.recherches++;
      // ENF-05 : un taxi grisé (« non à jour ») n'est pas choisi ; même ligne d'abord.
      const ajour = rech.corps.candidats.filter((c) => !c.nonAJour);
      // 6-C : --choix premier suit le classement du serveur (mesure V1 / V2).
      const choix =
        this.ctx.options.choix === 'premier'
          ? ajour[0]
          : (ajour.find((c) => c.ligneId === ligne.id) ?? ajour[0]);
      if (ajour.length > 0) {
        stats.classement.recherches++;
        if (ajour.length > 1) stats.classement.plusieurs++;
        if (new Set(ajour.map((c) => c.ligneId)).size > 1) stats.classement.plusieursLignes++;
        if (classerV1(ajour)[0].serviceId !== ajour[0].serviceId) {
          stats.classement.premierDifferentDeV1++;
        }
      }
      if (!choix) {
        dec.recherchesVides++;
        // Compteur historique (4D) : première recherche sans taxi.
        if (essai === 0) {
          stats.sansTaxi++;
          if (resultat.pointe) stats.pointe.sansTaxi++;
        }
        continue;
      }
      stats.etaSource[choix.etaSource]++;
      const fin = new Promise<FinSuivi>((ok) => (this.finSuivi = ok));
      const r = await api.appel<ReservationApi>('POST', '/reservations', this.qui, {
        serviceId: choix.serviceId,
        nbPlaces: d.nbPlaces,
        priseEnCharge: position,
        depose: destination,
        cleIdempotence: randomUUID(),
      });
      if (r.statut !== 201) {
        // 409 (places prises entre la recherche et la réservation, taxi passé) ou 400.
        stats.creationsRefusees++;
        dec.creationsRefusees++;
        this.finSuivi = null;
        continue;
      }
      const reserveA = horloge.ecouleesS();
      this.accepteeA = null;
      this.aBordA = null;
      this.resultatCourant = resultat;
      resultat.autreLigne = choix.ligneId !== ligne.id;
      resultat.croise = choix.trajetCroise;
      resultat.marcheDepartM = choix.marcheDepartM;
      resultat.marcheArriveeM = choix.marcheArriveeM;
      this.ctx.presences.set(r.corps.id, d.present);
      this.reservation = r.corps;
      const issue = await fin;
      this.finSuivi = null;
      if (issue === 'A_BORD') {
        const maintenant = horloge.ecouleesS();
        resultat.issue = 'servi';
        resultat.attenteS = maintenant - debut;
        resultat.ecartEtaS = maintenant - reserveA - choix.etaS;
        const accepteeA = this.accepteeA ?? maintenant;
        dec.rechercheS = reserveA - debut - dec.tempsEchecsS;
        dec.acceptationS = accepteeA - reserveA;
        dec.approcheS = maintenant - accepteeA;
        return;
      }
      if (issue === 'NON_PRESENTE') {
        resultat.issue = 'absent';
        return;
      }
      // REFUSEE, EXPIREE, ANNULEE (abandon du chauffeur, fin de simulation) : on relance.
      dec.tempsEchecsS += horloge.ecouleesS() - reserveA;
      if (issue === 'REFUSEE' || issue === 'EXPIREE' || issue === 'ANNULEE') dec.echecs[issue]++;
    }
  }

  /** Mode signe : attente au bord de la ligne, jusqu'à un taxi avec assez de places. */
  private async faireSigne(
    ligne: LigneSimulee,
    aPec: number,
    aDep: number,
    nbPlaces: number,
    resultat: ResultatDemande,
  ): Promise<void> {
    const { horloge } = this.ctx;
    const debut = horloge.ecouleesS();
    const issue = await new Promise<'servi' | 'abandon' | 'interrompu'>((ok) => {
      const minuterie = setTimeout(() => ok('abandon'), horloge.reelMs(ABANDON_S));
      this.signeur = {
        ligneId: ligne.id,
        abscisse: aPec,
        abscisseDepose: aDep,
        nbPlaces,
        pleinsVus: 0,
        termine: false,
        monter: () => {
          clearTimeout(minuterie);
          ok('servi');
        },
      };
      this.ctx.bordDeRoute.push(this.signeur);
      this.interrompre = () => {
        clearTimeout(minuterie);
        ok('interrompu');
      };
    });
    const s = this.signeur!;
    s.termine = true;
    this.ctx.bordDeRoute.splice(this.ctx.bordDeRoute.indexOf(s), 1);
    this.signeur = null;
    this.interrompre = null;
    resultat.issue = issue;
    resultat.pleinsVus = s.pleinsVus;
    if (issue === 'servi') resultat.attenteS = horloge.ecouleesS() - debut;
  }

  private interrompre: (() => void) | null = null;

  /** Fin de simulation : annulation d'une réservation pas encore à bord (RM-08). */
  async terminer(): Promise<void> {
    this.interrompre?.();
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
