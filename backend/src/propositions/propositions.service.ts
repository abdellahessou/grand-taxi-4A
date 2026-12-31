import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';
import { PoolClient, QueryResult, QueryResultRow } from 'pg';
import { concatMap, from, Subscription } from 'rxjs';
import { codePg, contraintePg, PG_UNICITE } from '../commun/erreurs-pg';
import { DatabaseService } from '../database/database.module';
import { EtatTaxi, EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { OsrmService } from '../osrm/osrm.service';
import { ParametresService, Seuils } from '../parametres/parametres.service';
import { etaParTrace } from '../recherche/classement';
import { REDIS } from '../redis/redis.module';
import { Point, Reservation, ReservationsService } from '../reservations/reservations.service';
import { clientALaStation } from '../temps-reel/regles';
import { Attente, AttenteStore } from './attente.store';
import {
  CLE_EXPIRATIONS_PROPOSITIONS,
  ClotureService,
  EtatProposition,
  EtatRendu,
} from './cloture.service';

/**
 * EF-87 : client en attente, vu par le chauffeur. Liste fermée de champs : le point de montée est
 * sur le tracé (jamais la position exacte), l'identifiant est celui de l'attente (pas du client).
 */
export interface ClientEnAttente {
  attenteId: string;
  nbPlaces: number;
  pointMontee: Point;
  abscisseMonteeM: number;
  /** Distance le long du tracé entre le taxi et le point de montée. */
  distanceM: number;
  arretDescente: string | null;
  /** RM-11 : taxi à la station et client ailleurs ; montré, mais pas encore proposable. */
  blocage: 'STATION' | null;
}

export interface ClientsEnAttente {
  clients: ClientEnAttente[];
  /** Pourquoi la liste est vide alors que des clients attendent peut-être. */
  indisponible: 'POSITION' | 'DEVIATION' | null;
}

/** EF-88 : proposition vue par le client. Ni le nom du chauffeur, ni l'immatriculation (EF-65). */
export interface PropositionClient {
  id: string;
  etat: EtatProposition;
  nbPlaces: number;
  /** Compté par le serveur : l'horloge du téléphone peut être décalée. */
  expireDansS: number;
  /** Délai de réponse complet, pour l'anneau du compte à rebours. */
  dureeS: number;
  numeroTaxi: string;
  ligneNom: string;
  noteChauffeur: number | null;
  tarifPlaceDh: number;
  tarifNuit: boolean;
  montantDh: number;
  pointMontee: Point;
  marcheDepartM: number | null;
  arretDescente: string | null;
  /** Temps d'arrivée du taxi (s), estimé une fois, à la proposition. Null : non connu. */
  etaS: number | null;
  reservationId: string | null;
}

/** Proposition vue par le chauffeur : aucune donnée sur l'identité ni la position du client. */
export interface PropositionChauffeur {
  id: string;
  etat: EtatProposition;
  nbPlaces: number;
  expireDansS: number;
  dureeS: number;
  pointMontee: Point;
  abscisseMonteeM: number;
  arretDescente: string | null;
}

/** Vues prêtes à envoyer, avec leurs destinataires. */
export interface VuesProposition {
  clientId: string;
  chauffeurUtilisateurId: string;
  expireLe: Date;
  client: PropositionClient;
  chauffeur: PropositionChauffeur;
}

/** Redis : temps d'arrivée annoncé (s), jusqu'à l'échéance de la proposition. */
export const cleEta = (propositionId: string) => `proposition:eta:${propositionId}`;

/** Proposition qui vient d'être créée, avec ce qu'il faut pour estimer l'arrivée du taxi. */
interface PropositionCreee {
  id: string;
  expireMs: number;
  pointMontee: Point;
  abscisseMonteeM: number;
  rejouee: false;
}
type IssueProposer = PropositionCreee | { id: string; rejouee: true };

type Executeur = {
  query<T extends QueryResultRow>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
};

interface Eligible {
  attente_id: string;
  abscisse_montee_m: number;
  abscisse_descente_m: number;
  point_montee: Point;
  distance_station_m: number;
  arret_descente: string | null;
}

/** Arrêt le plus proche d'une abscisse : repère donné au chauffeur, la dépose reste libre (RM-17). */
const sqlArret = (ligne: string, abscisse: string) =>
  `(SELECT a.nom FROM arret a WHERE a.ligne_id = ${ligne}
     ORDER BY abs(a.abscisse_m - ${abscisse}), a.ordre LIMIT 1)`;

const sqlPoint = (p: string) => `json_build_object('lon', ST_X(${p}), 'lat', ST_Y(${p}))`;

const refus = (code: string, message: string) =>
  new ConflictException({ statusCode: 409, code, message });

const MESSAGE_TAXI_PASSE =
  'Ce taxi a déjà dépassé votre point de montée. Restez visible : un autre taxi peut vous proposer une place';
const MESSAGE_DEVIATION =
  'Ce taxi a quitté sa ligne (travaux ou imprévu). Restez visible : un autre taxi peut vous proposer une place';

/** Ce qu'il faut faire après le COMMIT d'une réponse du client. */
type IssueReponse =
  | { type: 'acceptee'; reservation: Reservation }
  | { type: 'rejouee'; reservationId: string }
  | { type: 'fermee'; etat: EtatRendu; erreur: Error };

/**
 * EF-86 à EF-89 : clients en attente et propositions du chauffeur.
 *
 * Une proposition bloque des places comme une demande (RM-01, RM-03), sous le même verrou de
 * service_taxi : un client qui réserve et un chauffeur qui propose la dernière place passent l'un
 * après l'autre. Au Oui, les places déjà bloquées passent à la réservation sans être recomptées.
 */
@Injectable()
export class PropositionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PropositionsService.name);
  private abonnement: Subscription | null = null;

  constructor(
    private readonly db: DatabaseService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly attentes: AttenteStore,
    private readonly cloture: ClotureService,
    private readonly reservations: ReservationsService,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly parametres: ParametresService,
    private readonly osrm: OsrmService,
  ) {}

  /** Un client qui a une réservation n'attend plus : son attente et sa proposition disparaissent. */
  onModuleInit(): void {
    this.abonnement = this.reservations.evenements$
      .pipe(
        concatMap((e) =>
          from(
            (async () => {
              if (e.de !== null) return;
              try {
                await this.attentes.retirer(e.reservation.clientId);
                await this.cloture.annulerDuClient(e.reservation.clientId);
              } catch (err) {
                // La proposition expirera seule ; l'attente aussi.
                this.logger.error(`Fin d'attente en échec : ${(err as Error).message}`);
              }
            })(),
          ),
        ),
      )
      .subscribe();
  }

  onModuleDestroy(): void {
    this.abonnement?.unsubscribe();
  }

  // ---------------------------------------------------------------- client en attente (EF-86)

  /** Active ou renouvelle l'attente. La durée renvoyée permet à l'app de régler son rythme. */
  async attendre(
    clientId: string,
    d: Pick<Attente, 'nbPlaces' | 'position' | 'destination'>,
  ): Promise<{ dureeS: number }> {
    const u = await this.db.query<{ ouvert: boolean; reserve: boolean }>(
      `SELECT NOT u.suspendu AND u.supprime_le IS NULL AS ouvert,
              EXISTS (SELECT 1 FROM reservation r WHERE r.client_id = u.id
                        AND r.etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')) AS reserve
         FROM utilisateur u WHERE u.id = $1`,
      [clientId],
    );
    if (!u.rows[0]?.ouvert) {
      await this.attentes.retirer(clientId);
      throw new ForbiddenException('Compte suspendu');
    }
    if (u.rows[0].reserve) {
      await this.attentes.retirer(clientId);
      throw refus('RESERVATION_EN_COURS', 'Vous avez déjà une réservation en cours');
    }
    const seuils = await this.parametres.seuils();
    // Attendre sans qu'aucune ligne ne convienne ne servirait à rien : on le dit tout de suite.
    const l = await this.db.query(
      `SELECT 1
         FROM ligne l
         CROSS JOIN LATERAL points_trajet(l.id, ST_SetSRID(ST_MakePoint($1, $2), 4326),
                                          ST_SetSRID(ST_MakePoint($3, $4), 4326)) t
        WHERE l.active
          AND ST_DWithin(l.trace::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $5)
          AND t.abscisse_montee_m < t.abscisse_descente_m
          AND t.marche_depart_m <= $5 AND t.marche_arrivee_m <= $6
          AND t.distance_directe_m > t.marche_depart_m + t.marche_arrivee_m
        LIMIT 1`,
      [
        d.position.lon,
        d.position.lat,
        d.destination.lon,
        d.destination.lat,
        seuils.corridor_m,
        seuils.marche_max_m,
      ],
    );
    if (l.rows.length === 0) {
      await this.attentes.retirer(clientId);
      throw refus('AUCUNE_LIGNE', 'Aucune ligne ne relie votre position à cette destination');
    }
    await this.attentes.poser(clientId, d, seuils.attente_client_s);
    return { dureeS: seuils.attente_client_s };
  }

  /** Le client arrête de chercher : une proposition qu'il n'a pas encore vue est annulée aussi. */
  async arreterAttente(clientId: string): Promise<void> {
    await this.attentes.retirer(clientId);
    await this.cloture.annulerDuClient(clientId);
  }

  // ---------------------------------------------------------------- côté chauffeur (EF-87, EF-88)

  /**
   * EF-87 : clients dans le corridor de la ligne, devant le taxi, dans son sens et dont le nombre
   * de places tient dans le taxi, du plus proche au plus loin. Un taxi à la station les voit
   * tous ; ceux qui ne sont pas à la station portent le blocage STATION.
   */
  async clientsEnAttente(chauffeurUid: string): Promise<ClientsEnAttente> {
    const s = await this.serviceOuvert(this.db, chauffeurUid);
    const [taxi, seuils, attentes] = await Promise.all([
      this.etatTaxi.lire(s.id),
      this.parametres.seuils(),
      this.attentes.lister(),
    ]);
    const indisponible = positionInutilisable(taxi, s.ligne_id, seuils);
    if (indisponible) return { clients: [], indisponible };
    const tiennent = attentes.filter((a) => a.nbPlaces <= s.libres);
    const eligibles = await this.eligibles(this.db, s.ligne_id, s.chauffeur_id, tiennent, seuils);
    const places = new Map(tiennent.map((a) => [a.id, a.nbPlaces]));
    const clients = eligibles.flatMap((e): ClientEnAttente[] => {
      const station = clientALaStation(e.distance_station_m, seuils);
      const ensemble = s.a_la_station && station;
      if (!ensemble && taxi!.abscisse >= e.abscisse_montee_m) return [];
      return [
        {
          attenteId: e.attente_id,
          nbPlaces: places.get(e.attente_id)!,
          pointMontee: e.point_montee,
          abscisseMonteeM: e.abscisse_montee_m,
          distanceM: Math.max(0, Math.round(e.abscisse_montee_m - taxi!.abscisse)),
          arretDescente: e.arret_descente,
          blocage: s.a_la_station && !station ? 'STATION' : null,
        },
      ];
    });
    clients.sort((a, b) => a.distanceM - b.distanceM || a.attenteId.localeCompare(b.attenteId));
    return { clients, indisponible: null };
  }

  /**
   * EF-88, RM-26 à RM-28 : propose une course à un client en attente et bloque ses places, dans
   * une transaction qui tient le verrou du service. rejouee : même proposition déjà en attente
   * (la réponse de la première requête s'est perdue).
   */
  async proposer(
    chauffeurUid: string,
    attenteId: string,
  ): Promise<{ proposition: PropositionChauffeur; rejouee: boolean }> {
    const service = await this.serviceOuvert(this.db, chauffeurUid);
    // Lus avant la transaction, comme pour une réservation : sous le verrou, une requête sur une
    // autre connexion du pool pourrait bloquer toute l'API.
    const [taxi, seuils, attentes] = await Promise.all([
      this.etatTaxi.lire(service.id),
      this.parametres.seuils(),
      this.attentes.lister(),
    ]);
    const attente = attentes.find((a) => a.id === attenteId);
    if (!attente) throw refus('CLIENT_PARTI', 'Ce client ne cherche plus de taxi');

    let issue: IssueProposer;
    try {
      issue = await this.db.transaction((c) =>
        this.inserer(c, service.id, chauffeurUid, attente, taxi, seuils),
      );
    } catch (err) {
      if (codePg(err) === PG_UNICITE) {
        // RM-27, garantie par les index uniques partiels de la migration 020.
        if (contraintePg(err) === 'proposition_une_en_attente_par_client') {
          throw refus('CLIENT_OCCUPE', 'Un autre taxi vient de faire une proposition à ce client');
        }
        if (contraintePg(err) === 'proposition_une_en_attente_par_chauffeur') {
          throw refus('PROPOSITION_EN_ATTENTE', 'Vous avez déjà une proposition en attente');
        }
      }
      throw err;
    }
    if (!issue.rejouee) {
      // Après le COMMIT : une échéance perdue ici sera rattrapée par le balayage SQL.
      await this.redis.zadd(CLE_EXPIRATIONS_PROPOSITIONS, issue.expireMs, issue.id);
      // Le client a pu réserver ou arrêter pendant la transaction, avant que la proposition soit
      // visible des autres. S'il le fait après cette lecture, c'est lui qui la trouve et l'annule.
      const [attend] = await Promise.all([
        this.attendToujours(attente),
        // Avant l'annonce, pour que le client reçoive le temps avec la proposition.
        this.estimerArrivee(issue, taxi!),
      ]);
      if (!attend) {
        await this.cloture.annuler(issue.id);
        throw refus('CLIENT_PARTI', 'Ce client ne cherche plus de taxi');
      }
      await this.cloture.annoncer([issue.id], 'EN_ATTENTE');
    }
    return { proposition: (await this.vues(issue.id))!.chauffeur, rejouee: issue.rejouee };
  }

  /** Reprise de l'app chauffeur après une coupure : sa proposition en attente, sinon 404. */
  async couranteChauffeur(chauffeurUid: string): Promise<PropositionChauffeur> {
    const r = await this.db.query<{ id: string }>(
      `SELECT p.id FROM proposition p JOIN chauffeur ch ON ch.id = p.chauffeur_id
        WHERE ch.utilisateur_id = $1 AND p.etat = 'EN_ATTENTE' AND p.expire_le > now()`,
      [chauffeurUid],
    );
    const v = r.rows[0] && (await this.vues(r.rows[0].id));
    if (!v) throw new NotFoundException('Aucune proposition en attente');
    return v.chauffeur;
  }

  /** Le chauffeur retire sa proposition avant la réponse du client. */
  async retirer(id: string, chauffeurUid: string): Promise<PropositionChauffeur> {
    const avant = await this.vues(id);
    if (!avant || avant.chauffeurUtilisateurId !== chauffeurUid) {
      throw new NotFoundException('Proposition introuvable');
    }
    await this.cloture.annuler(id);
    const apres = (await this.vues(id))!.chauffeur;
    if (apres.etat === 'ACCEPTEE') {
      throw refus('PROPOSITION_ACCEPTEE', 'Le client vient d’accepter votre proposition');
    }
    return apres;
  }

  // ---------------------------------------------------------------- réponse du client (EF-89)

  /** Reprise de l'app client après une coupure ou un redémarrage : sa proposition, sinon 404. */
  async couranteClient(clientId: string): Promise<PropositionClient> {
    const r = await this.db.query<{ id: string }>(
      `SELECT id FROM proposition
        WHERE client_id = $1 AND etat = 'EN_ATTENTE' AND expire_le > now()`,
      [clientId],
    );
    const v = r.rows[0] && (await this.vues(r.rows[0].id));
    if (!v) throw new NotFoundException('Aucune proposition en attente');
    return v.client;
  }

  /**
   * Oui : la proposition passe à ACCEPTEE et la réservation est créée à l'état ACCEPTEE, dans une
   * seule transaction. Refusé, avec les places rendues, si le délai est passé, si le taxi a
   * dépassé le client ou s'il a quitté sa ligne. Un second Oui renvoie la même réservation.
   */
  async accepter(id: string, clientId: string): Promise<Reservation> {
    const serviceId = await this.serviceDeLaProposition(id, clientId);
    const [taxi, seuils] = await Promise.all([
      this.etatTaxi.lire(serviceId),
      this.parametres.seuils(),
    ]);
    let issue: IssueReponse;
    try {
      issue = await this.db.transaction((c) =>
        this.repondreOui(c, id, serviceId, clientId, taxi, seuils),
      );
    } catch (err) {
      if (codePg(err) === PG_UNICITE && contraintePg(err) === 'reservation_une_active_par_client') {
        await this.cloture.annuler(id);
        throw refus('RESERVATION_EN_COURS', 'Vous avez déjà une réservation en cours');
      }
      throw err;
    }
    if (issue.type === 'fermee') {
      await this.cloture.annoncer([id], issue.etat);
      throw issue.erreur;
    }
    if (issue.type === 'rejouee') return this.reservations.parId(issue.reservationId);
    await this.cloture.annoncer([id], 'ACCEPTEE');
    await this.reservations.annoncerCreation(issue.reservation);
    return issue.reservation;
  }

  /** Non. Répété, ou arrivé après la fermeture, il renvoie l'état de la proposition. */
  async refuser(id: string, clientId: string): Promise<PropositionClient> {
    const serviceId = await this.serviceDeLaProposition(id, clientId);
    const ferme = await this.db.transaction(async (c): Promise<EtatRendu | null> => {
      await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [serviceId]);
      const p = await this.verrouiller(c, id);
      if (p.etat === 'ACCEPTEE') {
        throw refus('PROPOSITION_ACCEPTEE', 'Vous avez déjà accepté : annulez la réservation');
      }
      // Un Non arrivé après l'échéance n'est pas un refus : il ne lance pas le délai de 5 min.
      const etat = p.echue ? 'EXPIREE' : 'REFUSEE';
      return (await this.cloture.rendre(c, id, etat)) ? etat : null;
    });
    if (ferme) await this.cloture.annoncer([id], ferme);
    return (await this.vues(id))!.client;
  }

  // ---------------------------------------------------------------- expiration (RM-26)

  /** Même contrat que ReservationsService.expirer, avec l'horloge de PostgreSQL. */
  async expirer(id: string): Promise<'expiree' | 'pas-encore' | 'deja-traitee'> {
    const issue = await this.db.transaction(async (c) => {
      const s = await c.query<{ service_id: string }>(
        'SELECT service_id FROM proposition WHERE id = $1',
        [id],
      );
      if (s.rows.length === 0) return 'deja-traitee' as const;
      await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [s.rows[0].service_id]);
      const p = await this.verrouiller(c, id);
      if (p.etat !== 'EN_ATTENTE') return 'deja-traitee' as const;
      if (!p.echue) return 'pas-encore' as const;
      await this.cloture.rendre(c, id, 'EXPIREE');
      return 'expiree' as const;
    });
    if (issue === 'expiree') await this.cloture.annoncer([id], 'EXPIREE');
    if (issue === 'deja-traitee') await this.redis.zrem(CLE_EXPIRATIONS_PROPOSITIONS, id);
    return issue;
  }

  /** Propositions échues encore en attente, pour le balayage de secours. */
  async echues(limite = 100): Promise<string[]> {
    const r = await this.db.query<{ id: string }>(
      `SELECT id FROM proposition WHERE etat = 'EN_ATTENTE' AND expire_le <= now()
        ORDER BY expire_le LIMIT $1`,
      [limite],
    );
    return r.rows.map((x) => x.id);
  }

  // ---------------------------------------------------------------- vues

  /** Seul endroit qui lit une proposition pour l'envoyer : chaque rôle a sa liste de champs. */
  async vues(id: string): Promise<VuesProposition | null> {
    const r = await this.db.query<
      Omit<PropositionClient, 'etaS'> & {
        clientId: string;
        chauffeurUtilisateurId: string;
        expireLe: Date;
        abscisseMonteeM: number;
      }
    >(
      `SELECT p.id, p.etat, p.nb_places AS "nbPlaces", p.client_id AS "clientId",
              ch.utilisateur_id AS "chauffeurUtilisateurId", p.expire_le AS "expireLe",
              GREATEST(0, ceil(extract(epoch FROM p.expire_le - now())))::int AS "expireDansS",
              round(extract(epoch FROM p.expire_le - p.creee_le))::int AS "dureeS",
              v.numero_taxi AS "numeroTaxi", l.nom AS "ligneNom",
              ch.note_moyenne::float AS "noteChauffeur",
              p.tarif_place_dh::float AS "tarifPlaceDh", p.tarif_nuit AS "tarifNuit",
              (p.nb_places * p.tarif_place_dh)::float AS "montantDh",
              ${sqlPoint('m.point')} AS "pointMontee",
              round(ST_Distance(m.point::geography, p.position_client::geography))::int
                AS "marcheDepartM",
              p.abscisse_montee_m AS "abscisseMonteeM",
              ${sqlArret('l.id', 'p.abscisse_descente_m')} AS "arretDescente",
              p.reservation_id AS "reservationId"
         FROM proposition p
         JOIN service_taxi s ON s.id = p.service_id
         JOIN chauffeur ch ON ch.id = p.chauffeur_id
         JOIN vehicule v ON v.id = s.vehicule_id
         JOIN ligne l ON l.id = s.ligne_id
         CROSS JOIN LATERAL (
           SELECT ST_LineInterpolatePoint(l.trace,
                    LEAST(1, p.abscisse_montee_m::float8 / l.longueur_m)) AS point) m
        WHERE p.id = $1`,
      [id],
    );
    if (r.rows.length === 0) return null;
    const { clientId, chauffeurUtilisateurId, expireLe, abscisseMonteeM, ...vue } = r.rows[0];
    const eta = await this.redis.get(cleEta(id));
    const client: PropositionClient = { ...vue, etaS: eta === null ? null : Number(eta) };
    return {
      clientId,
      chauffeurUtilisateurId,
      expireLe,
      client,
      chauffeur: {
        id: client.id,
        etat: client.etat,
        nbPlaces: client.nbPlaces,
        expireDansS: client.expireDansS,
        dureeS: client.dureeS,
        pointMontee: client.pointMontee,
        abscisseMonteeM,
        arretDescente: client.arretDescente,
      },
    };
  }

  // ---------------------------------------------------------------- interne

  /**
   * Temps d'arrivée annoncé au client : même calcul que la recherche (OSRM, sinon le tracé à
   * 20 km/h). Gardé dans Redis le temps de la réponse, pour rendre la même valeur après une
   * coupure. Un échec ne bloque pas la proposition : l'app n'affiche pas de temps.
   */
  private async estimerArrivee(p: PropositionCreee, taxi: EtatTaxi): Promise<void> {
    try {
      const durees = await this.osrm.durees([{ lon: taxi.lon, lat: taxi.lat }], p.pointMontee);
      const etaS = Math.round(durees?.[0] ?? etaParTrace(taxi.abscisse, p.abscisseMonteeM));
      await this.redis.set(cleEta(p.id), etaS, 'PXAT', p.expireMs);
    } catch (err) {
      this.logger.warn(`Temps d'arrivée non estimé : ${(err as Error).message}`);
    }
  }

  private async inserer(
    c: PoolClient,
    serviceId: string,
    chauffeurUid: string,
    attente: Attente,
    taxi: EtatTaxi | null,
    seuils: Seuils,
  ): Promise<IssueProposer> {
    await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [serviceId]);
    // Relu sous le verrou : le service a pu finir ou changer de ligne depuis la première lecture.
    const s = await this.serviceOuvert(c, chauffeurUid);
    if (s.id !== serviceId) throw new NotFoundException('Aucun service ouvert');

    const enAttente = await c.query<{ id: string; client_id: string }>(
      `SELECT id, client_id FROM proposition WHERE chauffeur_id = $1 AND etat = 'EN_ATTENTE'`,
      [s.chauffeur_id],
    );
    if (enAttente.rows.length > 0) {
      if (enAttente.rows[0].client_id === attente.clientId) {
        return { id: enAttente.rows[0].id, rejouee: true };
      }
      throw refus('PROPOSITION_EN_ATTENTE', 'Vous avez déjà une proposition en attente');
    }

    // FOR SHARE : une suspension simultanée attend ce COMMIT, puis trouve la proposition et
    // l'annule ; si elle est passée avant, on la voit ici.
    const comptes = await c.query<{ id: string; ferme: boolean }>(
      `SELECT id, suspendu OR supprime_le IS NOT NULL AS ferme
         FROM utilisateur WHERE id = ANY($1::uuid[]) ORDER BY id FOR SHARE`,
      [[attente.clientId, chauffeurUid]],
    );
    if (comptes.rows.some((x) => x.id === chauffeurUid && x.ferme)) {
      throw new ForbiddenException('Compte suspendu');
    }

    const etat = positionInutilisable(taxi, s.ligne_id, seuils);
    if (etat === 'POSITION') {
      throw refus('POSITION_NON_A_JOUR', 'Votre position n’est pas à jour, réessayez');
    }
    if (etat === 'DEVIATION') {
      throw refus('TAXI_EN_DEVIATION', 'Revenez sur votre ligne avant de proposer une place');
    }
    const [e] = await this.eligibles(c, s.ligne_id, s.chauffeur_id, [attente], seuils);
    if (!e) throw refus('CLIENT_INDISPONIBLE', 'Ce client n’est plus disponible');

    // RM-11 : même règle que pour une réservation, dans l'autre sens.
    const station = clientALaStation(e.distance_station_m, seuils);
    if (s.a_la_station && !station) {
      throw refus('TAXI_A_LA_STATION', 'Quittez la station pour proposer à ce client');
    }
    if (!s.a_la_station && taxi!.abscisse >= e.abscisse_montee_m) {
      throw refus('CLIENT_DEPASSE', 'Vous avez dépassé le point de montée de ce client');
    }
    // RM-01 et RM-05 : la proposition entière tient dans les places libres.
    if (attente.nbPlaces > s.libres) {
      throw refus(
        'PLACES_INSUFFISANTES',
        s.libres === 0 ? 'Plus aucune place libre' : `Plus que ${s.libres} place(s) libre(s)`,
      );
    }

    // RM-30 : le tarif annoncé est figé maintenant, avec la règle du trigger de la réservation.
    const p = await c.query<{ id: string; expire_ms: string }>(
      `INSERT INTO proposition (service_id, chauffeur_id, client_id, nb_places, abscisse_montee_m,
                                abscisse_descente_m, position_client, destination_client,
                                tarif_place_dh, tarif_nuit, expire_le)
       SELECT $1, $2, $3, $4, $5, $6, ST_SetSRID(ST_MakePoint($7, $8), 4326),
              ST_SetSRID(ST_MakePoint($9, $10), 4326),
              CASE WHEN n.nuit THEN l.tarif_nuit_dh ELSE l.tarif_dh END, n.nuit,
              now() + (SELECT valeur::int FROM parametre WHERE cle = 'expiration_demande_s')
                      * interval '1 second'
         FROM ligne l
         CROSS JOIN LATERAL (
           SELECT l.tarif_nuit_dh IS NOT NULL AND est_de_nuit(now(),
                    (SELECT valeur::int FROM parametre WHERE cle = 'nuit_debut_h'),
                    (SELECT valeur::int FROM parametre WHERE cle = 'nuit_fin_h')) AS nuit) n
        WHERE l.id = $11
       RETURNING id, (extract(epoch FROM expire_le) * 1000)::bigint AS expire_ms`,
      [
        s.id,
        s.chauffeur_id,
        attente.clientId,
        attente.nbPlaces,
        e.abscisse_montee_m,
        e.abscisse_descente_m,
        attente.position.lon,
        attente.position.lat,
        attente.destination.lon,
        attente.destination.lat,
        s.ligne_id,
      ],
    );
    // RM-03 : les places sont bloquées dès la proposition.
    await c.query(
      'UPDATE service_taxi SET places_reservees = places_reservees + $2 WHERE id = $1',
      [s.id, attente.nbPlaces],
    );
    return {
      id: p.rows[0].id,
      expireMs: Number(p.rows[0].expire_ms),
      pointMontee: e.point_montee,
      abscisseMonteeM: e.abscisse_montee_m,
      rejouee: false,
    };
  }

  private async repondreOui(
    c: PoolClient,
    id: string,
    serviceId: string,
    clientId: string,
    taxi: EtatTaxi | null,
    seuils: Seuils,
  ): Promise<IssueReponse> {
    const s = await c.query<{ a_la_station: boolean; ligne_id: string }>(
      'SELECT a_la_station, ligne_id FROM service_taxi WHERE id = $1 FOR UPDATE',
      [serviceId],
    );
    const p = await this.verrouiller(c, id);
    if (p.etat === 'ACCEPTEE') return { type: 'rejouee', reservationId: p.reservation_id! };
    if (p.etat !== 'EN_ATTENTE') {
      throw p.etat === 'EXPIREE'
        ? refus('PROPOSITION_EXPIREE', 'Le délai de réponse est passé')
        : p.etat === 'REFUSEE'
          ? refus('PROPOSITION_REFUSEE', 'Vous avez déjà refusé cette proposition')
          : refus('PROPOSITION_ANNULEE', 'Cette proposition n’est plus valable');
    }
    const fermer = async (etat: EtatRendu, erreur: Error): Promise<IssueReponse> => {
      await this.cloture.rendre(c, id, etat);
      return { type: 'fermee', etat, erreur };
    };
    if (p.echue) {
      return fermer('EXPIREE', refus('PROPOSITION_EXPIREE', 'Le délai de réponse est passé'));
    }
    const u = await c.query<{ ferme: boolean }>(
      `SELECT suspendu OR supprime_le IS NOT NULL AS ferme FROM utilisateur WHERE id = $1 FOR SHARE`,
      [clientId],
    );
    if (u.rows[0].ferme) return fermer('ANNULEE', new ForbiddenException('Compte suspendu'));
    if (taxi?.deviation) {
      return fermer('ANNULEE', refus('TAXI_EN_DEVIATION', MESSAGE_DEVIATION));
    }
    // EF-39, comme pour une réservation : contrôlé si la position du taxi est connue et à jour.
    const recente =
      taxi !== null &&
      taxi.ligneId === s.rows[0].ligne_id &&
      Date.now() - taxi.lastSeen <= seuils.position_retrait_s * 1000;
    if (!s.rows[0].a_la_station && recente && taxi.abscisse >= p.abscisse_montee_m) {
      return fermer('ANNULEE', refus('TAXI_PASSE', MESSAGE_TAXI_PASSE));
    }
    const reservation = await this.reservations.creerDepuisProposition(c, id, seuils.corridor_m);
    await c.query(
      `UPDATE proposition SET etat = 'ACCEPTEE', reservation_id = $2, close_le = now(),
              position_client = NULL, destination_client = NULL WHERE id = $1`,
      [id, reservation.id],
    );
    return { type: 'acceptee', reservation };
  }

  private async verrouiller(c: PoolClient, id: string) {
    const r = await c.query<{
      etat: EtatProposition;
      echue: boolean;
      abscisse_montee_m: number;
      reservation_id: string | null;
    }>(
      `SELECT etat, expire_le <= now() AS echue, abscisse_montee_m, reservation_id
         FROM proposition WHERE id = $1 FOR UPDATE`,
      [id],
    );
    return r.rows[0];
  }

  /** Même 404 pour une proposition absente ou adressée à un autre client (D6c). */
  private async serviceDeLaProposition(id: string, clientId: string): Promise<string> {
    const r = await this.db.query<{ service_id: string }>(
      'SELECT service_id FROM proposition WHERE id = $1 AND client_id = $2',
      [id, clientId],
    );
    if (r.rows.length === 0) throw new NotFoundException('Proposition introuvable');
    return r.rows[0].service_id;
  }

  private async serviceOuvert(q: Executeur, chauffeurUid: string) {
    const r = await q.query<{
      id: string;
      ligne_id: string;
      chauffeur_id: string;
      a_la_station: boolean;
      libres: number;
    }>(
      `SELECT s.id, s.ligne_id, s.chauffeur_id, s.a_la_station,
              (s.capacite - s.places_occupees - s.places_reservees)::int AS libres
         FROM service_taxi s JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE ch.utilisateur_id = $1 AND s.fin IS NULL`,
      [chauffeurUid],
    );
    if (r.rows.length === 0) throw new NotFoundException('Aucun service ouvert');
    return r.rows[0];
  }

  /**
   * Attentes auxquelles ce chauffeur peut proposer sa ligne : mêmes seuils que la recherche
   * (corridor, marche, sens, trajet qui fait gagner du chemin), compte ouvert, ni réservation ni
   * proposition en cours, et pas de refus à ce chauffeur depuis moins de
   * proposition_delai_refus_s (RM-28). La position du taxi est comparée par l'appelant.
   */
  private async eligibles(
    q: Executeur,
    ligneId: string,
    chauffeurId: string,
    attentes: Attente[],
    seuils: Seuils,
  ): Promise<Eligible[]> {
    if (attentes.length === 0) return [];
    const r = await q.query<Eligible>(
      `SELECT a.attente_id, t.abscisse_montee_m, t.abscisse_descente_m,
              ${sqlPoint('t.point_montee')} AS point_montee,
              ST_Distance(ST_StartPoint(l.trace)::geography, a.pos::geography)::float8
                AS distance_station_m,
              ${sqlArret('l.id', 't.abscisse_descente_m')} AS arret_descente
         FROM (SELECT x.attente_id, x.client_id,
                      ST_SetSRID(ST_MakePoint(x.plon, x.plat), 4326) AS pos,
                      ST_SetSRID(ST_MakePoint(x.dlon, x.dlat), 4326) AS dst
                 FROM unnest($3::uuid[], $4::uuid[], $5::float8[], $6::float8[], $7::float8[],
                             $8::float8[]) AS x(attente_id, client_id, plon, plat, dlon, dlat)) a
         JOIN ligne l ON l.id = $1
         JOIN utilisateur u ON u.id = a.client_id AND NOT u.suspendu AND u.supprime_le IS NULL
         CROSS JOIN LATERAL points_trajet(l.id, a.pos, a.dst) t
        WHERE ST_DWithin(l.trace::geography, a.pos::geography, $9)
          AND t.abscisse_montee_m < t.abscisse_descente_m
          AND t.marche_depart_m <= $9 AND t.marche_arrivee_m <= $10
          AND t.distance_directe_m > t.marche_depart_m + t.marche_arrivee_m
          AND NOT EXISTS (SELECT 1 FROM reservation r WHERE r.client_id = a.client_id
                            AND r.etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD'))
          AND NOT EXISTS (SELECT 1 FROM proposition p WHERE p.client_id = a.client_id
                            AND p.etat = 'EN_ATTENTE')
          AND NOT EXISTS (SELECT 1 FROM proposition p WHERE p.client_id = a.client_id
                            AND p.chauffeur_id = $2 AND p.etat = 'REFUSEE'
                            AND p.close_le > now() - $11 * interval '1 second')`,
      [
        ligneId,
        chauffeurId,
        attentes.map((a) => a.id),
        attentes.map((a) => a.clientId),
        attentes.map((a) => a.position.lon),
        attentes.map((a) => a.position.lat),
        attentes.map((a) => a.destination.lon),
        attentes.map((a) => a.destination.lat),
        seuils.corridor_m,
        seuils.marche_max_m,
        seuils.proposition_delai_refus_s,
      ],
    );
    return r.rows;
  }

  private async attendToujours(attente: Attente): Promise<boolean> {
    const [a, r] = await Promise.all([
      this.attentes.duClient(attente.clientId),
      this.db.query(
        `SELECT 1 FROM reservation WHERE client_id = $1
            AND etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')`,
        [attente.clientId],
      ),
    ]);
    return a !== null && a.id === attente.id && r.rows.length === 0;
  }
}

/** Le chauffeur ne propose rien sans position récente sur sa ligne, ni en déviation (RM-16). */
function positionInutilisable(
  taxi: EtatTaxi | null,
  ligneId: string,
  seuils: Pick<Seuils, 'position_retrait_s'>,
): 'POSITION' | 'DEVIATION' | null {
  if (
    !taxi ||
    taxi.ligneId !== ligneId ||
    Date.now() - taxi.lastSeen > seuils.position_retrait_s * 1000
  ) {
    return 'POSITION';
  }
  return taxi.deviation ? 'DEVIATION' : null;
}
