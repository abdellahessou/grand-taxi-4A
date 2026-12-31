import type { Socket } from 'socket.io-client';
import { attendreConnexion, pause } from './api';
import { Identite, LigneSimulee, ligneRetour } from './comptes';
import { Contexte, Signeur } from './contexte';
import { Coord, decaler, distanceAuTrace, distanceM, pointA, projeter } from './geometrie';
import { attenteStationS, entre, placesGardeesDepart, vitesseKmh } from './modele';

/** Réservation telle que l'API la renvoie au chauffeur (champs utiles au simulateur). */
export interface ReservationApi {
  id: string;
  serviceId: string;
  nbPlaces: number;
  etat: string;
  priseEnCharge: Coord;
  depose: Coord;
}

export const ETATS_TERMINAUX = ['TERMINEE', 'REFUSEE', 'ANNULEE', 'EXPIREE', 'NON_PRESENTE'];

/** Arrêt intermédiaire : durée simulée (hypothèse D13d). */
const ARRET_S = 20;
/**
 * Taxi immobile : une position toutes les 15 s (ENF-04, corrigé en 4D-2 : sous le seuil
 * « non à jour » de 20 s d'ENF-05, un taxi arrêté n'est plus grisé entre deux envois).
 */
const POSITION_ARRET_S = 15;

interface Suivie {
  r: ReservationApi;
  abscissePec: number;
  abscisseDepose: number;
}

type Cible =
  | { type: 'arret'; abscisse: number; ordre: number; nom: string }
  | { type: 'pec'; abscisse: number; suivie: Suivie }
  | { type: 'depose'; abscisse: number; suivie: Suivie }
  | { type: 'terminus'; abscisse: number }
  | { type: 'signe'; abscisse: number; signeur: Signeur }
  | { type: 'descente'; abscisse: number; passager: PassagerSigne };

/** 6-0, mode signe : client monté sur signe, avec son point de descente. */
interface PassagerSigne {
  abscisseDepose: number;
  nbPlaces: number;
}

/** 6-0 : montée ou descente d'un client sur signe, durée simulée (hypothèse). */
const SIGNE_S = 10;

/**
 * 6-C (RM-16) : forme du détour d'une déviation (hypothèse de simulation). Le taxi quitte le
 * tracé, s'en écarte de 500 m, longe la ligne sur 1 km, puis la rejoint 1,5 km après son point
 * de départ. Le détour est géométrique : l'OSRM du projet n'est pas lancé dans l'environnement
 * de mesure (OSRM_URL vide) ; avec OSRM, on demanderait l'itinéraire passant par ces points.
 */
const DEVIATION_ECART_M = 500;
const DEVIATION_LONGUEUR_M = 1500;
/** Distance minimale des points du détour au tracé entier, pour être vraiment hors corridor. */
const DEVIATION_ECART_MIN_M = 450;

/** Accusé de réception d'une position (positions.service.ts). */
interface Accuse {
  ok: boolean;
  ignoree?: boolean;
  raison?: string;
  horsTrace?: boolean;
  enDeviation?: boolean;
}

/**
 * Taxi virtuel (EF-46, D13d). Il fait ce que fera l'app chauffeur : service ouvert par l'API,
 * position par le WebSocket, actions en REST. Cycle : attente à la station puis départ plein
 * (hypothèse tirée des GeoJSON), arrêts avec montées et descentes hors app (EF-47), prises en
 * charge et déposes des clients de l'app, terminus, puis ligne retour (RM-13).
 */
export class TaxiSimule {
  serviceId = '';
  private socket!: Socket;
  private abscisse = 0;
  private vitesse = 0;
  /** Passagers montés hors app, d'après les appuis +1/−1 acceptés par le serveur (RM-02). */
  private horsApp = 0;
  /** 6-0, mode signe : clients montés sur signe, déposés à leur destination. */
  private signes: PassagerSigne[] = [];
  private readonly suivies = new Map<string, Suivie>();
  private arretsFaits = new Set<number>();
  private dernierEnvoi = 0;
  private arreter = false;
  private fini: Promise<void> | null = null;
  /** 6-C : déviation demandée par le planificateur, jouée dès que possible. */
  deviationDemandee = false;
  /** 6-C : le taxi joue une déviation (les accusés hors tracé ne sont pas des fausses alertes). */
  private enDetour = false;
  /** 6-C : dernier état de déviation annoncé par le serveur. */
  private enDeviationServeur = false;

  constructor(
    readonly numero: number,
    readonly qui: Identite,
    private readonly vehiculeId: string,
    private ligne: LigneSimulee,
    private readonly ctx: Contexte,
    /**
     * Point de départ déjà sur la ligne (démo, démarrage en régime établi du mode direct) :
     * places occupées et abscisse. null : attente à la station puis départ plein.
     * jusquaDemande : arrêté à cette abscisse jusqu'à la première demande (démo sur émulateur).
     */
    private readonly depart: {
      places: number;
      abscisse: number;
      jusquaDemande?: boolean;
    } | null = null,
  ) {}

  /** Abscisse (m) du taxi sur sa ligne, d'après le simulateur. */
  get abscisseCourante(): number {
    return this.abscisse;
  }

  get nom(): string {
    return `taxi ${this.numero} (${this.ligne.nom})`;
  }

  /** EF-15 : ouverture du service (6 places libres), puis connexion du WebSocket. */
  async demarrer(): Promise<void> {
    const r = await this.ctx.api.appel<{ id: string }>('POST', '/services', this.qui, {
      vehiculeId: this.vehiculeId,
      ligneId: this.ligne.id,
      placesLibres: 6,
    });
    if (r.statut !== 201) throw new Error(`${this.nom} : POST /services → ${r.statut}`);
    this.serviceId = r.corps.id;
    this.socket = this.ctx.api.socket(this.qui);
    this.socket.on('demande', (x: ReservationApi) => this.surDemande(x));
    this.socket.on('reservation', (x: ReservationApi) => this.surReservation(x));
    await attendreConnexion(this.socket);
  }

  /** Lance la boucle de conduite ; elle tourne jusqu'à terminer(). */
  lancer(): void {
    this.fini = this.boucle().catch((err: Error) =>
      this.ctx.journal(`${this.nom} : arrêt sur erreur, ${err.message}`),
    );
  }

  /**
   * Fin de simulation : la boucle s'arrête, les demandes en suspens sont refusées, les
   * réservations acceptées abandonnées (taxi à l'arrêt, garde D10d), les passagers à bord
   * déposés, puis le service est fermé (EF-26, refusé tant qu'une réservation est en cours).
   */
  async terminer(): Promise<void> {
    this.arreter = true;
    await this.fini;
    await this.envoyer(0);
    for (const s of [...this.suivies.values()]) {
      const action =
        s.r.etat === 'DEMANDEE' ? 'refuser' : s.r.etat === 'A_BORD' ? 'depose' : 'abandonner';
      await this.action(s.r.id, action);
    }
    const f = await this.ctx.api.appel('POST', '/services/courant/fin', this.qui);
    if (f.statut !== 200) this.ctx.journal(`${this.nom} : fin de service → ${f.statut}`);
    this.socket.close();
  }

  // ---------------------------------------------------------------- événements du serveur

  private suivre(r: ReservationApi): void {
    this.suivies.set(r.id, {
      r,
      abscissePec: projeter(this.ligne.trace, this.ligne.cumul, r.priseEnCharge),
      abscisseDepose: projeter(this.ligne.trace, this.ligne.cumul, r.depose),
    });
  }

  /** RM-15 : acceptation manuelle, avec la probabilité et le délai de réaction du modèle. */
  private surDemande(r: ReservationApi): void {
    this.suivre(r);
    // 3 à 8 s simulées pour lire et appuyer, bornées en temps réel à [1 s, 20 s] : la demande
    // expire au bout de 30 s réelles (RM-04), quel que soit le facteur d'accélération.
    const delai = Math.min(
      20_000,
      Math.max(1000, this.ctx.horloge.reelMs(entre(this.ctx.rng, 3, 8))),
    );
    const accepte = this.ctx.rng() < this.ctx.options.acceptation;
    setTimeout(() => {
      if (this.arreter || this.suivies.get(r.id)?.r.etat !== 'DEMANDEE') return;
      void this.action(r.id, accepte ? 'accepter' : 'refuser');
    }, delai);
  }

  private surReservation(r: ReservationApi): void {
    const s = this.suivies.get(r.id);
    if (!s) {
      // EF-89 : le Oui d'un client crée une réservation déjà acceptée, sans « demande » avant.
      if (r.etat === 'ACCEPTEE') this.suivre(r);
      return;
    }
    if (ETATS_TERMINAUX.includes(r.etat)) this.suivies.delete(r.id);
    else s.r = { ...s.r, etat: r.etat };
  }

  /** Action REST du chauffeur ; met à jour l'état local avec la réponse. */
  private async action(id: string, action: string): Promise<number> {
    const r = await this.ctx.api.appel<ReservationApi>(
      'POST',
      `/reservations/${id}/${action}`,
      this.qui,
    );
    if (r.statut === 200) this.surReservation(r.corps);
    return r.statut;
  }

  // ---------------------------------------------------------------- conduite

  private async boucle(): Promise<void> {
    if (this.depart !== null) {
      for (let i = 0; i < this.depart.places; i++) await this.places(1);
      this.abscisse = this.depart.abscisse;
      for (const a of this.ligne.arrets) {
        if (a.abscisseM < this.abscisse) this.arretsFaits.add(a.ordre);
      }
      if (this.depart.jusquaDemande) {
        await this.envoyer(0);
        while (!this.arreter && this.suivies.size === 0) await this.immobile(2);
      }
    }
    let premiereStation = this.depart === null;
    while (!this.arreter) {
      if (premiereStation) await this.station();
      premiereStation = true;
      await this.parcourir();
      if (this.arreter) return;
      await this.terminus();
    }
  }

  /**
   * À la station : le taxi n'est visible que des clients de la station (RM-11, 6-0), que le
   * simulateur ne crée pas. Il attend 3–5 min en pointe ou 20–30 min en heure creuse
   * (remarques terrain C07), puis part plein : l'encadrant a rejeté HR-11, les clients de la
   * station passent en premier. --places-gardees 2 rejoue le scénario écarté de l'étape 4.
   */
  private async station(): Promise<void> {
    this.abscisse = 0;
    this.arretsFaits = new Set();
    const attente =
      this.ctx.options.attenteStationS ??
      attenteStationS(this.ctx.horloge.minutesDuJour(), this.ctx.rng);
    await this.immobile(attente);
    const pleinA =
      6 - placesGardeesDepart(this.ctx.horloge.minutesDuJour(), this.ctx.options.placesGardees);
    while (!this.arreter && this.horsApp < pleinA && (await this.places(1))) {
      /* un passager hors app monte, jusqu'au remplissage voulu ou au refus du serveur (409) */
    }
  }

  /** De l'abscisse courante au terminus, cible par cible. */
  private async parcourir(): Promise<void> {
    while (!this.arreter) {
      if (this.deviationDemandee && this.peutDevier()) await this.devier();
      const cible = this.prochaineCible();
      const v = vitesseKmh(this.ctx.horloge.minutesDuJour(), this.ctx.rng);
      const pasS = (this.ctx.horloge.pasMs() * this.ctx.horloge.acceleration) / 1000;
      const suivante = this.abscisse + (v / 3.6) * pasS;
      if (suivante < cible.abscisse) {
        this.passerDevant(this.abscisse, suivante);
        this.abscisse = suivante;
        await this.envoyer(v, this.ctx.horloge.pasMs());
        continue;
      }
      // Le taxi s'arrête exactement sur la cible : la détection (100 m) marche même à ×20.
      this.passerDevant(
        this.abscisse,
        cible.abscisse,
        cible.type === 'signe' ? cible.signeur : null,
      );
      const dureeS = (cible.abscisse - this.abscisse) / (v / 3.6);
      this.abscisse = cible.abscisse;
      await this.envoyer(0, this.ctx.horloge.reelMs(dureeS));
      if (cible.type === 'terminus') return;
      if (cible.type === 'signe') await this.prendreSigne(cible.signeur);
      if (cible.type === 'descente') await this.deposerSigne(cible.passager);
      if (cible.type === 'arret') await this.arret(cible.ordre);
      if (cible.type === 'pec') await this.priseEnCharge(cible.suivie);
      if (cible.type === 'depose') await this.depose(cible.suivie);
    }
  }

  /** Cible la plus proche devant le taxi : arrêt, client à prendre, client à déposer, terminus. */
  private prochaineCible(): Cible {
    const cibles: Cible[] = [{ type: 'terminus', abscisse: this.ligne.longueurM }];
    const arrets = this.ligne.arrets.slice(1, -1);
    for (const a of arrets) {
      if (!this.arretsFaits.has(a.ordre) && a.abscisseM >= this.abscisse) {
        cibles.push({ type: 'arret', abscisse: a.abscisseM, ordre: a.ordre, nom: a.nom });
      }
    }
    for (const s of this.suivies.values()) {
      if (['DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE'].includes(s.r.etat)) {
        cibles.push({ type: 'pec', abscisse: Math.max(s.abscissePec, this.abscisse), suivie: s });
      } else if (s.r.etat === 'A_BORD') {
        cibles.push({
          type: 'depose',
          abscisse: Math.max(s.abscisseDepose, this.abscisse),
          suivie: s,
        });
      }
    }
    // 6-0, mode signe : le client le plus proche devant le taxi, s'il y a assez de places, et
    // les clients montés sur signe à déposer.
    const libres = this.placesLibresSigne();
    for (const s of this.ctx.bordDeRoute) {
      if (
        !s.termine &&
        s.ligneId === this.ligne.id &&
        s.abscisse >= this.abscisse &&
        s.nbPlaces <= libres
      ) {
        cibles.push({ type: 'signe', abscisse: s.abscisse, signeur: s });
      }
    }
    for (const p of this.signes) {
      cibles.push({
        type: 'descente',
        abscisse: Math.max(p.abscisseDepose, this.abscisse),
        passager: p,
      });
    }
    return cibles.reduce((a, b) => (b.abscisse < a.abscisse ? b : a));
  }

  /** Places libres vues de l'extérieur, en mode signe (pas de réservation app). */
  private placesLibresSigne(): number {
    return 6 - this.horsApp - this.signes.reduce((n, p) => n + p.nbPlaces, 0);
  }

  /**
   * 6-0 : le taxi passe devant les clients qui font signe entre a0 (exclu) et a1 (inclus).
   * Chacun, sauf celui que le taxi vient prendre, compte un taxi passé sans le prendre.
   */
  private passerDevant(a0: number, a1: number, pris: Signeur | null = null): void {
    for (const s of this.ctx.bordDeRoute) {
      if (
        !s.termine &&
        s !== pris &&
        s.ligneId === this.ligne.id &&
        s.abscisse > a0 &&
        s.abscisse <= a1
      ) {
        s.pleinsVus++;
      }
    }
  }

  /** 6-0 : prise d'un client qui fait signe, s'il attend encore et qu'il reste assez de places. */
  private async prendreSigne(s: Signeur): Promise<void> {
    if (s.termine || s.nbPlaces > this.placesLibresSigne()) return;
    s.termine = true; // aucun autre taxi ne s'arrête pour lui
    s.monter();
    let montes = 0;
    while (montes < s.nbPlaces && (await this.places(1, false))) montes++;
    // Refus du serveur (compteur décalé) : le client monte quand même, compteur corrigé ensuite.
    this.signes.push({ abscisseDepose: s.abscisseDepose, nbPlaces: montes });
    await this.immobile(SIGNE_S);
  }

  /** 6-0 : dépose d'un client monté sur signe. */
  private async deposerSigne(p: PassagerSigne): Promise<void> {
    this.signes.splice(this.signes.indexOf(p), 1);
    for (let i = 0; i < p.nbPlaces; i++) await this.places(-1, false);
    await this.immobile(SIGNE_S);
  }

  /** EF-47 : à un arrêt, 0 à 2 passagers hors app descendent et 0 ou 1 monte. */
  private async arret(ordre: number): Promise<void> {
    this.arretsFaits.add(ordre);
    const descentes = Math.min(this.horsApp, Math.floor(this.ctx.rng() * 3));
    for (let i = 0; i < descentes; i++) await this.places(-1);
    if (this.ctx.rng() < 0.5) await this.places(1);
    await this.immobile(ARRET_S);
  }

  /**
   * Séquence 08 : la position envoyée sur le point fait passer la réservation EN_APPROCHE et
   * démarre l'attente. Client présent : prise en charge après une dizaine de secondes (EF-20).
   * Client absent : le chauffeur réessaie « absent » jusqu'à ce que le serveur l'accepte, après
   * attente_absent_s réelles (RM-07, garde D10d), en envoyant sa position à l'arrêt.
   */
  private async priseEnCharge(s: Suivie): Promise<void> {
    // Demande pas encore traitée (taxi arrivé avant l'appui) : le chauffeur s'arrête et attend
    // sa décision ou l'expiration (30 s réelles, RM-04).
    while (this.suivies.get(s.r.id)?.r.etat === 'DEMANDEE' && !this.arreter) {
      await this.immobileReel(1100);
    }
    if (!this.suivies.has(s.r.id) || this.arreter) return;
    const present = this.ctx.presences.get(s.r.id) ?? true;
    await this.immobile(10);
    if (present) {
      for (let essai = 0; essai < 10 && this.suivies.has(s.r.id); essai++) {
        if ((await this.action(s.r.id, 'prise-en-charge')) === 200) return;
        await pause(1000);
      }
    } else {
      const fin = Date.now() + 300_000;
      while (this.suivies.has(s.r.id) && Date.now() < fin && !this.arreter) {
        if ((await this.action(s.r.id, 'absent')) === 200) {
          this.ctx.journal(`${this.nom} : client absent, réservation ${s.r.id.slice(0, 8)}`);
          return;
        }
        await this.immobileReel(5000);
      }
    }
    // Ni prise en charge ni absence acceptées : le chauffeur abandonne (taxi arrêté, D10d).
    if (this.suivies.has(s.r.id)) await this.action(s.r.id, 'abandonner');
  }

  /** RM-06 : la position sur le point de dépose suffit (TERMINEE par le système). */
  private async depose(s: Suivie): Promise<void> {
    await this.immobile(10);
    if (this.suivies.get(s.r.id)?.r.etat === 'A_BORD') await this.action(s.r.id, 'depose');
  }

  /** Terminus : tout le monde descend, puis le taxi passe sur la ligne retour (RM-13). */
  private async terminus(): Promise<void> {
    while (this.horsApp > 0 && (await this.places(-1))) {
      /* descente des passagers hors app */
    }
    for (const p of [...this.signes]) await this.deposerSigne(p);
    const retour = ligneRetour(this.ctx.lignes, this.ligne) ?? this.ligne;
    for (let essai = 0; essai < 30 && !this.arreter; essai++) {
      const r = await this.ctx.api.appel('PATCH', '/services/courant/ligne', this.qui, {
        ligneId: retour.id,
      });
      if (r.statut === 200) {
        this.ligne = retour;
        return;
      }
      // 409 : une réservation est encore en cours ; on attend sa fin.
      await this.immobileReel(2000);
    }
  }

  // ---------------------------------------------------------------- déviation (6-C)

  /**
   * Une déviation ne se joue que sans client de l'app à bord ou attendu, ni client monté sur
   * signe : le simulateur n'a pas à replanifier une prise en charge sautée. Le taxi doit aussi
   * avoir quitté la station et avoir la place de rejoindre la ligne avant le terminus.
   */
  private peutDevier(): boolean {
    return (
      this.suivies.size === 0 &&
      this.signes.length === 0 &&
      this.abscisse > 300 &&
      this.abscisse + DEVIATION_LONGUEUR_M + 200 < this.ligne.longueurM
    );
  }

  /**
   * RM-16 : le taxi quitte le tracé par un détour (voir DEVIATION_*), puis le rejoint. Mesures :
   * délai entre la première position déclarée hors tracé par le serveur et l'entrée en
   * déviation (attendu : deviation_s à deviation_s + une période d'envoi), puis délai entre
   * le retour sur le tracé et la fin de la déviation. Durées réelles : le seuil du serveur
   * (deviation_s) est en temps réel, quel que soit le facteur d'accélération.
   */
  private async devier(): Promise<void> {
    const a0 = this.abscisse;
    const { trace, cumul } = this.ligne;
    let chemin: Coord[] | null = null;
    for (const cote of [1, -1] as const) {
      const p1 = decaler(trace, cumul, a0 + 250, DEVIATION_ECART_M, cote);
      const p2 = decaler(trace, cumul, a0 + 1250, DEVIATION_ECART_M, cote);
      const milieu = { lon: (p1.lon + p2.lon) / 2, lat: (p1.lat + p2.lat) / 2 };
      if ([p1, p2, milieu].every((p) => distanceAuTrace(trace, p) >= DEVIATION_ECART_MIN_M)) {
        chemin = [
          pointA(trace, cumul, a0),
          p1,
          p2,
          pointA(trace, cumul, a0 + DEVIATION_LONGUEUR_M),
        ];
        break;
      }
    }
    if (!chemin) return; // ligne trop sinueuse ici : nouvel essai plus loin
    this.deviationDemandee = false;
    const st = this.ctx.stats.deviation;
    st.jouees++;
    this.enDetour = true;
    this.ctx.journal(`${this.nom} : déviation à ${Math.round(a0)} m`);
    let premierHorsTrace: number | null = null;
    let detectee: number | null = null;
    let segment = 1;
    let p = chemin[0];
    /** Positions envoyées sur le tracé (jonction comprise) jusqu'à la fin de la déviation. */
    let positionsRetour = 0;
    while (segment < chemin.length && !this.arreter) {
      const v = vitesseKmh(this.ctx.horloge.minutesDuJour(), this.ctx.rng);
      const pasS = (this.ctx.horloge.pasMs() * this.ctx.horloge.acceleration) / 1000;
      let reste = (v / 3.6) * pasS;
      while (reste > 0 && segment < chemin.length) {
        const d = distanceM(p, chemin[segment]);
        if (d <= reste) {
          reste -= d;
          p = chemin[segment++];
        } else {
          const t = reste / d;
          p = {
            lon: p.lon + t * (chemin[segment].lon - p.lon),
            lat: p.lat + t * (chemin[segment].lat - p.lat),
          };
          reste = 0;
        }
      }
      const dureeS = pasS - reste / (v / 3.6);
      const accuse = await this.envoyerPoint(
        p,
        segment < chemin.length ? v : 0,
        this.ctx.horloge.reelMs(dureeS),
      );
      const maintenant = Date.now();
      if (segment >= chemin.length) positionsRetour = 1;
      if (accuse?.horsTrace && premierHorsTrace === null) premierHorsTrace = maintenant;
      if (accuse?.enDeviation && detectee === null && premierHorsTrace !== null) {
        detectee = maintenant;
        st.delaisDetectionS.push((detectee - premierHorsTrace) / 1000);
      }
    }
    // Retour sur le tracé : reprise à l'abscisse de jonction, arrêts sautés marqués faits.
    this.abscisse = a0 + DEVIATION_LONGUEUR_M;
    for (const arret of this.ligne.arrets) {
      if (arret.abscisseM <= this.abscisse) this.arretsFaits.add(arret.ordre);
    }
    // Un détour coupé par la fin de la simulation ne compte pas comme non détecté.
    if (detectee === null) st.nonDetectees += this.arreter ? 0 : 1;
    else {
      for (let i = 0; i < 10 && this.enDeviationServeur && !this.arreter; i++) {
        await this.envoyer(0);
        positionsRetour++;
      }
      if (!this.enDeviationServeur) st.positionsRetour.push(positionsRetour);
    }
    this.enDetour = false;
  }

  // ---------------------------------------------------------------- envois

  /** RM-02 / EF-18 : un appui +1 ou −1. Renvoie false si le serveur refuse (409). */
  private async places(delta: 1 | -1, horsApp = true): Promise<boolean> {
    const r = await this.ctx.api.appel('PATCH', '/services/courant/places', this.qui, { delta });
    if (r.statut !== 200) return false;
    if (horsApp) this.horsApp += delta;
    if (delta === 1) this.ctx.stats.montees++;
    else this.ctx.stats.descentes++;
    return true;
  }

  /** Immobile pendant s secondes simulées : une position toutes les 15 s (ENF-04). */
  private async immobile(s: number): Promise<void> {
    let reste = s;
    while (reste > 0 && !this.arreter) {
      const pas = Math.min(POSITION_ARRET_S, reste);
      await this.ctx.horloge.attendre(pas);
      reste -= pas;
      await this.envoyer(0);
    }
  }

  /** Immobile pendant une durée réelle (attentes imposées par le serveur). */
  private async immobileReel(ms: number): Promise<void> {
    await pause(ms);
    await this.envoyer(0);
  }

  /** EF-20 / D6d : position sur le tracé, à l'abscisse courante. */
  private async envoyer(vitesse: number, intervalleMs = 0): Promise<void> {
    const p = pointA(this.ligne.trace, this.ligne.cumul, this.abscisse);
    await this.envoyerPoint(p, vitesse, intervalleMs);
  }

  /**
   * EF-20 / D6d : position avec accusé de réception, jamais deux en moins de 1,1 s. 6-C : hors
   * déviation jouée, un accusé hors tracé ou en déviation est compté comme fausse alerte.
   * intervalleMs : durée réelle du déplacement depuis la position précédente. Sans elle, un taxi
   * avançait de 5 s simulées toutes les 1,1 s réelles, donc trop vite sous ×4,5 (corrigé en 6-C ;
   * au-delà, les 1,1 s l'emportent et rien ne change).
   */
  private async envoyerPoint(p: Coord, vitesse: number, intervalleMs = 0): Promise<Accuse | null> {
    const attente = this.dernierEnvoi + Math.max(1100, intervalleMs) - Date.now();
    if (attente > 0) await pause(attente);
    this.vitesse = vitesse;
    this.dernierEnvoi = Date.now();
    try {
      const accuse = (await this.socket.timeout(5000).emitWithAck('position', {
        ...p,
        vitesse: this.vitesse,
        horodatage: Date.now(),
      })) as Accuse;
      this.ctx.stats.positions++;
      if (!accuse.ok) this.ctx.journal(`${this.nom} : position refusée, ${accuse.raison}`);
      if (accuse.ignoree) this.ctx.stats.positionsIgnorees++;
      if (accuse.ok && !accuse.ignoree) {
        const dev = accuse.enDeviation === true;
        if (!this.enDetour) {
          if (accuse.horsTrace) this.ctx.stats.deviation.positionsHorsTrace++;
          if (dev && !this.enDeviationServeur) {
            this.ctx.stats.deviation.faussesAlertes++;
            this.ctx.journal(
              `${this.nom} : fausse alerte de déviation à ${Math.round(this.abscisse)} m`,
            );
          }
        }
        this.enDeviationServeur = dev;
      }
      return accuse;
    } catch {
      // Pas d'accusé en 5 s (coupure) : la position suivante partira à la reconnexion.
      return null;
    }
  }
}
