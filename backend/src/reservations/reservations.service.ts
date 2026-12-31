import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Redis from 'ioredis';
import { PoolClient } from 'pg';
import { Observable, Subject } from 'rxjs';
import type { UtilisateurConnecte } from '../auth/types';
import { codePg, contraintePg, PG_UNICITE } from '../commun/erreurs-pg';
import { DatabaseService } from '../database/database.module';
import { EtatTaxi, EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { ParametresService, Seuils } from '../parametres/parametres.service';
import { REDIS } from '../redis/redis.module';
import { absentPossibleDansS, clientALaStation } from '../temps-reel/regles';
import { estTrajetCroise } from '../recherche/classement';
import { COLONNES_SERVICE, ServiceTaxi } from '../services-taxi/services-taxi.service';
import { CreerReservationDto } from './dto/reservation.dto';
import {
  Acteur,
  cibleDe,
  EFFET_CREATION,
  EffetPlaces,
  Etat,
  ETATS_ACTIFS,
  Evenement,
  LIBELLES_ETAT,
  MotifAnnulation,
  transition,
} from './etats';
import { sqlMontants } from './montants';

export interface Point {
  lon: number;
  lat: number;
}

export interface Reservation {
  id: string;
  serviceId: string;
  clientId: string;
  nbPlaces: number;
  etat: Etat;
  motifAnnulation: MotifAnnulation | null;
  priseEnCharge: Point;
  depose: Point;
  abscissePecM: number;
  abscisseDeposeM: number;
  trajetCroise: boolean;
  /**
   * RM-09 (6-C) : points demandés par le client (priseEnCharge et depose sont les points du
   * tracé) et marches à vol d'oiseau. Null pour les réservations antérieures à 6-C.
   */
  positionClient: Point | null;
  destinationClient: Point | null;
  marcheDepartM: number | null;
  marcheArriveeM: number | null;
  demandeeLe: string;
  expireLe: string;
  termineeLe: string | null;
  /**
   * 6-B : prix figé à la création (trigger reservation_figer_tarif, migration 017). Tarif par
   * place, tarif de nuit appliqué ou non (HR-18), et total = nbPlaces × tarifPlaceDh. Pour les
   * réservations antérieures à 6-B, prix reconstitué avec le tarif de la ligne en 6-B (D2).
   */
  tarifPlaceDh: number;
  tarifNuit: boolean;
  montantDh: number;
  /** RM-23 : montant dû, égal à montantDh dès À bord (A_BORD, TERMINEE), 0 dans les autres états. */
  montantDuDh: number;
  /** A3 (5B) : de quoi afficher les écrans attente, suivi, fin et historique après un redémarrage. */
  numeroTaxi: string;
  ligneNom: string;
  noteChauffeur: number | null;
  /** Note donnée par le client (EF-11), null tant qu'il n'a pas noté. */
  noteDonnee: number | null;
  /**
   * Option B (6-A) : prénom du client, pour que le chauffeur l'appelle à la prise en charge.
   * Renseigné seulement de l'acceptation à la dépose (ACCEPTEE, EN_APPROCHE, A_BORD), null
   * avant et après : la règle est appliquée ici, une fois pour toutes les routes et le temps réel.
   */
  prenomClient: string | null;
}

/**
 * EF-65 (6-D) : réservation telle que la voit son client. L'immatriculation sert à reconnaître
 * le taxi ; elle n'est donc renseignée que de l'acceptation à la dépose, null avant et après.
 * Elle n'est pas dans Reservation : cet objet part aussi au chauffeur, au back-office et aux
 * notifications.
 */
export type ReservationClient<R extends Reservation = Reservation> = R & {
  immatriculation: string | null;
};

/**
 * 6-E, minimisation (loi 09-08) : réservation telle que la voit le chauffeur. Liste blanche des
 * champs lus par l'app chauffeur : un champ ajouté à Reservation ne lui part pas sans être inscrit
 * ici. priseEnCharge et depose sont les points du tracé (RM-09) ; la position et la destination
 * exactes du client, ses distances de marche et son identifiant ne sont pas envoyés.
 */
const CHAMPS_CHAUFFEUR = [
  'id',
  'serviceId',
  'nbPlaces',
  'etat',
  'motifAnnulation',
  'priseEnCharge',
  'depose',
  'abscissePecM',
  'abscisseDeposeM',
  'trajetCroise',
  'demandeeLe',
  'expireLe',
  'termineeLe',
  'numeroTaxi',
  'ligneNom',
  'prenomClient',
] as const satisfies readonly (keyof Reservation)[];

export type ReservationChauffeur = Pick<Reservation, (typeof CHAMPS_CHAUFFEUR)[number]>;

/**
 * 6-E : vue de l'ADMIN et du SUPPORT, pour traiter un signalement (EF-31). Mêmes points que le
 * chauffeur. Les distances de marche manquent aussi : avec le point du tracé, elles aideraient à
 * retrouver le point exact du client.
 */
const CHAMPS_ADMINISTRATION = [
  ...CHAMPS_CHAUFFEUR,
  'clientId',
  'noteChauffeur',
  'noteDonnee',
  'tarifPlaceDh',
  'tarifNuit',
  'montantDh',
  'montantDuDh',
] as const satisfies readonly (keyof Reservation)[];

export type ReservationAdministration = Pick<Reservation, (typeof CHAMPS_ADMINISTRATION)[number]>;

/** États où le client doit pouvoir identifier son taxi (EF-65). */
const ETATS_IDENTIFICATION: Etat[] = ['ACCEPTEE', 'EN_APPROCHE', 'A_BORD'];

export interface TransitionHistorique {
  de: Etat | null;
  vers: Etat;
  acteur: Acteur;
  horodatage: string;
}

/** D5d : publié après chaque COMMIT qui change l'état d'une réservation. */
export interface EvenementReservation {
  reservation: Reservation;
  de: Etat | null;
  acteur: Acteur;
  chauffeurUtilisateurId: string;
}

/** ZSET Redis des échéances (séquence 06) : membre = id de réservation, score = expire_le en ms. */
export const CLE_EXPIRATIONS = 'expirations';

const SQL_ACTIFS = `(${ETATS_ACTIFS.map((e) => `'${e}'`).join(', ')})`;

const COLONNES = `r.id, r.service_id AS "serviceId", r.client_id AS "clientId",
  r.nb_places AS "nbPlaces", r.etat, r.motif_annulation AS "motifAnnulation",
  json_build_object('lon', ST_X(r.point_prise_en_charge), 'lat', ST_Y(r.point_prise_en_charge)) AS "priseEnCharge",
  json_build_object('lon', ST_X(r.point_depose), 'lat', ST_Y(r.point_depose)) AS "depose",
  r.abscisse_pec_m AS "abscissePecM", r.abscisse_depose_m AS "abscisseDeposeM",
  r.trajet_croise AS "trajetCroise",
  CASE WHEN r.position_client IS NOT NULL THEN json_build_object('lon', ST_X(r.position_client),
    'lat', ST_Y(r.position_client)) END AS "positionClient",
  CASE WHEN r.destination_client IS NOT NULL THEN json_build_object('lon',
    ST_X(r.destination_client), 'lat', ST_Y(r.destination_client)) END AS "destinationClient",
  r.marche_depart_m AS "marcheDepartM", r.marche_arrivee_m AS "marcheArriveeM",
  r.demandee_le AS "demandeeLe", r.expire_le AS "expireLe",
  r.terminee_le AS "termineeLe",
  r.tarif_place_dh::float AS "tarifPlaceDh", r.tarif_nuit AS "tarifNuit",
  ${sqlMontants('r')},
  (SELECT v.numero_taxi FROM service_taxi s JOIN vehicule v ON v.id = s.vehicule_id
    WHERE s.id = r.service_id) AS "numeroTaxi",
  (SELECT l.nom FROM service_taxi s JOIN ligne l ON l.id = s.ligne_id
    WHERE s.id = r.service_id) AS "ligneNom",
  (SELECT ch.note_moyenne::float FROM service_taxi s JOIN chauffeur ch ON ch.id = s.chauffeur_id
    WHERE s.id = r.service_id) AS "noteChauffeur",
  (SELECT e.note FROM evaluation e WHERE e.reservation_id = r.id) AS "noteDonnee",
  CASE WHEN r.etat IN ('ACCEPTEE', 'EN_APPROCHE', 'A_BORD')
       THEN (SELECT u.prenom FROM utilisateur u WHERE u.id = r.client_id) END AS "prenomClient"`;

/** Route REST → événement de la machine à états, avec le rôle qui a le droit de le déclencher. */
const ROLE_EVENEMENT: Partial<Record<Evenement, 'CLIENT' | 'CHAUFFEUR'>> = {
  accepter: 'CHAUFFEUR',
  refuser: 'CHAUFFEUR',
  abandonner: 'CHAUFFEUR',
  prendreEnCharge: 'CHAUFFEUR',
  deposer: 'CHAUFFEUR',
  marquerAbsent: 'CHAUFFEUR',
  annulerClient: 'CLIENT',
};

/** Résultat interne d'une transition, pour agir après le COMMIT (Redis, erreurs). */
type Issue =
  | { type: 'faite'; reservation: Reservation; de: Etat; acteur: Acteur }
  | { type: 'rejouee'; reservation: Reservation }
  | { type: 'expiree'; id: string };

@Injectable()
export class ReservationsService {
  private readonly sujet = new Subject<EvenementReservation>();
  /** D5d : flux des transitions, écouté par le temps réel et les notifications. */
  readonly evenements$: Observable<EvenementReservation> = this.sujet.asObservable();

  constructor(
    private readonly db: DatabaseService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly parametres: ParametresService,
  ) {}

  /**
   * EF-05, RM-01, RM-03, RM-05. Verrouille le service du taxi (D1c), vérifie les points
   * (D4c) et les places libres, puis crée la demande et bloque ses places dans la même
   * transaction. Deux clients sur la dernière place sont donc servis l'un après l'autre :
   * le second voit places_reservees à jour et reçoit 409 (séquence 05).
   */
  async creer(
    clientId: string,
    dto: CreerReservationDto,
  ): Promise<{ reservation: Reservation; rejouee: boolean }> {
    const existante = await this.parCle(dto.cleIdempotence);
    if (existante) return { reservation: this.rejouer(existante, clientId), rejouee: true };

    // Lus avant la transaction : sous le verrou, une requête hors de la connexion de la
    // transaction attendrait une connexion libre du pool, alors que les autres connexions
    // attendent ce même verrou (interblocage vu avec test:concurrence).
    const [taxi, seuils] = await Promise.all([
      this.etatTaxi.lire(dto.serviceId),
      this.parametres.seuils(),
    ]);
    let creee: { reservation: Reservation; expireMs: number };
    try {
      creee = await this.db.transaction((c) => this.inserer(c, clientId, dto, taxi, seuils));
    } catch (err) {
      if (codePg(err) === PG_UNICITE) {
        const contrainte = contraintePg(err);
        // D5c : la même requête envoyée deux fois en parallèle ; la seconde retrouve la première.
        if (contrainte === 'reservation_cle_idempotence_key') {
          const r = await this.parCle(dto.cleIdempotence);
          if (r) return { reservation: this.rejouer(r, clientId), rejouee: true };
        }
        // Index reservation_une_active_par_client (migration 003) : une réservation active en V1.
        if (contrainte === 'reservation_une_active_par_client') {
          throw new ConflictException('Vous avez déjà une réservation en cours');
        }
      }
      throw err;
    }
    // Après le COMMIT : une échéance perdue ici sera rattrapée par le balayage SQL (D2c).
    await this.redis.zadd(CLE_EXPIRATIONS, creee.expireMs, creee.reservation.id);
    await this.publier(creee.reservation, null, 'CLIENT');
    return { reservation: creee.reservation, rejouee: false };
  }

  /**
   * Applique un événement venant d'une route REST. L'utilisateur doit être le client de la
   * réservation (événements client) ou le chauffeur du taxi (événements chauffeur) ; sinon 404
   * (D6c), pour ne pas révéler qu'une réservation existe.
   */
  async appliquer(
    reservationId: string,
    evenement: Evenement,
    utilisateur: UtilisateurConnecte,
  ): Promise<Reservation> {
    const role = ROLE_EVENEMENT[evenement];
    if (!role || role !== utilisateur.role) throw new NotFoundException('Réservation introuvable');
    // Hors transaction, pour la même raison que dans creer() (pas de 2e connexion sous verrou).
    const seuils = await this.parametres.seuils();
    const issue = await this.db.transaction(async (c) => {
      const acces = await c.query<{ client: string; chauffeur: string }>(
        `SELECT r.client_id AS client, ch.utilisateur_id AS chauffeur
           FROM reservation r
           JOIN service_taxi s ON s.id = r.service_id
           JOIN chauffeur ch ON ch.id = s.chauffeur_id
          WHERE r.id = $1`,
        [reservationId],
      );
      const proprietaire =
        acces.rows.length > 0 &&
        (role === 'CLIENT' ? acces.rows[0].client : acces.rows[0].chauffeur) === utilisateur.id;
      if (!proprietaire) throw new NotFoundException('Réservation introuvable');
      return this.executer(c, reservationId, evenement, undefined, (de, serviceId) =>
        this.verifierGarde(evenement, de, reservationId, serviceId, seuils),
      );
    });
    return this.conclure(issue);
  }

  /**
   * D6 a (5C) : terminus, « tout le monde descend ». Dans une seule transaction, sous le verrou
   * du service : les réservations À bord passent à TERMINEE (acteur CHAUFFEUR, comme l'appui
   * DÉPOSÉ), puis les places occupées par des passagers hors app reviennent à 0.
   * Refusé (409) :
   * - si la dernière position du taxi a plus de position_non_a_jour_s, ou est sur une autre ligne ;
   * - si son abscisse est à plus de terminus_distance_m de la fin du tracé ;
   * - si une réservation attend encore sa prise en charge (DEMANDEE, ACCEPTEE, EN_APPROCHE) :
   *   le chauffeur doit d'abord la traiter (prise en charge, absent, refus ou abandon).
   */
  async terminus(utilisateurId: string): Promise<{ service: ServiceTaxi; terminees: string[] }> {
    const seuils = await this.parametres.seuils();
    const svc = await this.db.query<{ id: string; ligne_id: string; longueur_m: number }>(
      `SELECT s.id, s.ligne_id, l.longueur_m
         FROM service_taxi s
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
         JOIN ligne l ON l.id = s.ligne_id
        WHERE ch.utilisateur_id = $1 AND s.fin IS NULL`,
      [utilisateurId],
    );
    if (svc.rows.length === 0) throw new NotFoundException('Aucun service ouvert');
    const { id: serviceId, ligne_id: ligneId, longueur_m: longueur } = svc.rows[0];
    const taxi = await this.etatTaxi.lire(serviceId);
    if (
      !taxi ||
      taxi.ligneId !== ligneId ||
      Date.now() - taxi.lastSeen > seuils.position_non_a_jour_s * 1000
    ) {
      throw new ConflictException('Position du taxi non à jour, réessayez');
    }
    const reste = longueur - taxi.abscisse;
    if (reste > seuils.terminus_distance_m) {
      throw new ConflictException(`Terminus à ${Math.round(reste)} m : pas encore arrivé`);
    }

    const { service, issues } = await this.db.transaction(async (c) => {
      await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [serviceId]);
      const r = await c.query<{ id: string; etat: Etat }>(
        `SELECT id, etat FROM reservation
          WHERE service_id = $1 AND etat IN ${SQL_ACTIFS} ORDER BY demandee_le`,
        [serviceId],
      );
      if (r.rows.some((x) => x.etat !== 'A_BORD')) {
        throw new ConflictException('Une réservation attend encore sa prise en charge');
      }
      const faites: Issue[] = [];
      for (const x of r.rows) faites.push(await this.executer(c, x.id, 'deposer'));
      const s = await c.query<ServiceTaxi>(
        `UPDATE service_taxi SET places_occupees = 0 WHERE id = $1 RETURNING ${COLONNES_SERVICE}`,
        [serviceId],
      );
      return { service: s.rows[0], issues: faites };
    });
    const terminees: string[] = [];
    for (const issue of issues) terminees.push((await this.conclure(issue)).id);
    return { service, terminees };
  }

  /**
   * D10d : gardes du diagramme 03 qui dépendent du temps réel, vérifiées sous le verrou, juste
   * avant la transition (un état déjà atteint, rejoué, ne passe pas par ici). Seul Redis est
   * lu ici : aucune requête PostgreSQL hors de la transaction pendant qu'on tient le verrou.
   * - marquerAbsent (RM-07) : attente d'au moins attente_absent_s depuis l'arrivée à moins de
   *   100 m du point de prise en charge (resa:{id}.attente_debut, séquence 08).
   * - abandonner : refusé si le taxi roule (vitesse > arret_vitesse_kmh) ; la garde ne
   *   s'applique pas si la dernière position date de plus de position_retrait_s (précision 3).
   */
  private async verifierGarde(
    evenement: Evenement,
    de: Etat,
    reservationId: string,
    serviceId: string,
    s: Seuils,
  ): Promise<void> {
    if (evenement === 'marquerAbsent' && de === 'EN_APPROCHE') {
      const debut = await this.etatTaxi.debutAttente(reservationId);
      if (debut === null) {
        throw new ConflictException("Le taxi n'est pas encore au point de prise en charge");
      }
      const restantS = absentPossibleDansS(debut, Date.now(), s);
      if (restantS > 0) {
        throw new ConflictException(`Client absent possible dans ${restantS} s`);
      }
    }
    if (evenement === 'abandonner' && (de === 'ACCEPTEE' || de === 'EN_APPROCHE')) {
      const taxi = await this.etatTaxi.lire(serviceId);
      const recente = taxi && Date.now() - taxi.lastSeen <= s.position_retrait_s * 1000;
      if (recente && taxi.vitesse > s.arret_vitesse_kmh) {
        throw new ConflictException("Arrêtez le taxi avant d'abandonner la course");
      }
    }
  }

  /**
   * Événements du système (sans contrôle d'accès) : tâche d'expiration, détection (D9d),
   * surveillance (D11d) et tests.
   */
  async appliquerSysteme(
    reservationId: string,
    evenement: Evenement,
    acteur?: Acteur,
  ): Promise<Reservation> {
    const issue = await this.db.transaction((c) =>
      this.executer(c, reservationId, evenement, acteur),
    );
    return this.conclure(issue);
  }

  /**
   * RM-06 / EF-42 : dépose détectée à moins de depose_distance_m de la destination. Même
   * transition que l'appui du chauffeur (diagramme 03), mais l'historique note SYSTEME.
   */
  deposerAutomatiquement(reservationId: string): Promise<Reservation> {
    return this.appliquerSysteme(reservationId, 'deposer', 'SYSTEME');
  }

  /** ACCEPTEE → EN_APPROCHE, déclenché par la position (D9d). Pas de route REST (D3c). */
  passerEnApproche(reservationId: string): Promise<Reservation> {
    return this.appliquerSysteme(reservationId, 'approcher');
  }

  /**
   * RM-04 / EF-37. Fait expirer une demande dont l'échéance est passée, selon l'horloge de
   * PostgreSQL. 'pas-encore' : l'échéance n'est pas atteinte (horloge de Node en avance) ;
   * 'deja-traitee' : la demande a été acceptée, refusée ou annulée entre-temps.
   */
  async expirer(reservationId: string): Promise<'expiree' | 'pas-encore' | 'deja-traitee'> {
    const resultat = await this.db.transaction(async (c) => {
      const serviceId = await this.serviceDe(c, reservationId);
      if (!serviceId) return 'deja-traitee' as const;
      await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [serviceId]);
      const r = await c.query<{ etat: Etat; echue: boolean }>(
        'SELECT etat, expire_le <= now() AS echue FROM reservation WHERE id = $1 FOR UPDATE',
        [reservationId],
      );
      if (r.rows[0].etat !== 'DEMANDEE') return 'deja-traitee' as const;
      if (!r.rows[0].echue) return 'pas-encore' as const;
      await this.ecrireTransition(c, reservationId, serviceId, 'DEMANDEE', 'expirer');
      return 'expiree' as const;
    });
    if (resultat !== 'pas-encore') await this.redis.zrem(CLE_EXPIRATIONS, reservationId);
    if (resultat === 'expiree') {
      await this.publier(await this.lireHorsTransaction(reservationId), 'DEMANDEE', 'SYSTEME');
    }
    return resultat;
  }

  /** D2c : demandes échues encore en DEMANDEE, pour le balayage de secours. */
  async demandesEchues(limite = 100): Promise<string[]> {
    const r = await this.db.query<{ id: string }>(
      `SELECT id FROM reservation WHERE etat = 'DEMANDEE' AND expire_le <= now()
        ORDER BY expire_le LIMIT $1`,
      [limite],
    );
    return r.rows.map((x) => x.id);
  }

  /**
   * A5 / RM-17 « Je descends ici » : pendant À bord, le client demande l'arrêt. Le nouveau
   * point de dépose est la dernière position du taxi, projetée sur la partie du tracé située
   * après la prise en charge (projeter_sur_ligne, 5B-bis : un tracé qui repasse près de
   * lui-même ne renvoie pas le point sur un passage antérieur). L'état ne change pas ici : la détection
   * (D9d) passe la réservation à TERMINEE à la position suivante, avec une tolérance de
   * depose_distance_m + 10 s à la dernière vitesse (la position a jusqu'à 5 s, 15 s à
   * l'arrêt). Si le taxi s'arrête plus loin, le chauffeur confirme la dépose (EF-21).
   */
  async changerPointDepose(reservationId: string, clientId: string): Promise<Reservation> {
    const seuils = await this.parametres.seuils();
    return this.db.transaction(async (c) => {
      const serviceId = await this.serviceDe(c, reservationId);
      if (!serviceId) throw new NotFoundException('Réservation introuvable');
      // Même ordre de verrous que les transitions : le service, puis la réservation.
      await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [serviceId]);
      const r = await c.query<{ etat: Etat; client_id: string }>(
        'SELECT etat, client_id FROM reservation WHERE id = $1 FOR UPDATE',
        [reservationId],
      );
      if (r.rows[0].client_id !== clientId) throw new NotFoundException('Réservation introuvable');
      if (r.rows[0].etat !== 'A_BORD') {
        throw new ConflictException('Vous pourrez choisir votre arrêt une fois à bord');
      }
      const taxi = await this.etatTaxi.lire(serviceId);
      if (!taxi || Date.now() - taxi.lastSeen > seuils.position_non_a_jour_s * 1000) {
        throw new ConflictException('Position du taxi non à jour, réessayez');
      }
      const toleranceM = Math.round(seuils.depose_distance_m + (taxi.vitesse / 3.6) * 10);
      // RM-16 (6-C) : pendant une déviation, le taxi est hors du tracé et la détection est
      // suspendue. Le point de dépose devient la position réelle, avec l'abscisse gelée ; le
      // chauffeur termine la course par son bouton (EF-21).
      if (taxi.deviation) {
        await c.query(
          `UPDATE reservation
              SET point_depose = ST_SetSRID(ST_MakePoint($2, $3), 4326),
                  abscisse_depose_m = GREATEST($4::int, abscisse_pec_m + 1),
                  tolerance_depose_m = $5
            WHERE id = $1`,
          [reservationId, taxi.lon, taxi.lat, Math.round(taxi.abscisse), toleranceM],
        );
        return this.lire(c, reservationId);
      }
      // 5B-bis : même fonction de projection, après la prise en charge ; l'abscisse du taxi
      // (fenêtre D1, déjà calculée à la réception de sa position) départage deux passages.
      await c.query(
        `WITH r AS (
           SELECT r.id, s.ligne_id, r.abscisse_pec_m
             FROM reservation r JOIN service_taxi s ON s.id = r.service_id
            WHERE r.id = $1),
         p AS (
           SELECT pr.* FROM r,
                  projeter_sur_ligne(r.ligne_id, ST_SetSRID(ST_MakePoint($2, $3), 4326),
                                     r.abscisse_pec_m, NULL, $5) pr)
         UPDATE reservation
            SET point_depose = (SELECT point FROM p),
                abscisse_depose_m = (SELECT round(abscisse_m)::int FROM p),
                tolerance_depose_m = $4
          WHERE id = $1`,
        [reservationId, taxi.lon, taxi.lat, toleranceM, taxi.abscisse],
      );
      return this.lire(c, reservationId);
    });
  }

  /**
   * EF-89 : réservation née d'une proposition que le client vient d'accepter, dans la transaction
   * de l'appelant, qui tient le verrou du service et a déjà fait tous les contrôles. Différences
   * avec inserer() :
   * - elle naît à l'état ACCEPTEE : le chauffeur a donné son accord en proposant ;
   * - places_reservees ne change pas : la proposition bloque déjà ces places (RM-30) ;
   * - le tarif est celui annoncé au client (le trigger de la migration 017 garde une valeur fournie).
   * cle_idempotence = id de la proposition : la base refuse deux réservations pour la même.
   */
  async creerDepuisProposition(
    c: PoolClient,
    propositionId: string,
    corridorM: number,
  ): Promise<Reservation> {
    const r = await c.query<{ id: string }>(
      `INSERT INTO reservation (client_id, service_id, nb_places, etat, point_prise_en_charge,
                                point_depose, abscisse_pec_m, abscisse_depose_m, position_client,
                                destination_client, marche_depart_m, marche_arrivee_m,
                                trajet_croise, cle_idempotence, expire_le, tarif_place_dh,
                                tarif_nuit)
       SELECT p.client_id, p.service_id, p.nb_places, 'ACCEPTEE', t.point_montee,
              t.point_descente, t.abscisse_montee_m, t.abscisse_descente_m, p.position_client,
              p.destination_client, round(t.marche_depart_m), round(t.marche_arrivee_m),
              t.marche_arrivee_m > $2, p.id, p.expire_le, p.tarif_place_dh, p.tarif_nuit
         FROM proposition p
         JOIN service_taxi s ON s.id = p.service_id
         CROSS JOIN LATERAL points_trajet(s.ligne_id, p.position_client, p.destination_client) t
        WHERE p.id = $1
       RETURNING id`,
      [propositionId, corridorM],
    );
    await c.query(
      `INSERT INTO transition_etat (reservation_id, de, vers, acteur)
       VALUES ($1, NULL, 'ACCEPTEE', 'CLIENT')`,
      [r.rows[0].id],
    );
    return this.lire(c, r.rows[0].id);
  }

  /** À appeler après le COMMIT de creerDepuisProposition : suivi, temps réel et notification. */
  annoncerCreation(reservation: Reservation): Promise<void> {
    return this.publier(reservation, null, 'CLIENT');
  }

  parId(id: string): Promise<Reservation> {
    return this.lireHorsTransaction(id);
  }

  async courante(clientId: string): Promise<Reservation> {
    const r = await this.db.query<Reservation>(
      `SELECT ${COLONNES} FROM reservation r WHERE r.client_id = $1 AND r.etat IN ${SQL_ACTIFS}`,
      [clientId],
    );
    if (r.rows.length === 0) throw new NotFoundException('Aucune réservation en cours');
    return r.rows[0];
  }

  /**
   * EF-65 (6-D) : seul endroit qui ajoute l'immatriculation. À n'appeler que pour une réponse
   * ou un événement destiné au client de cette réservation.
   */
  async pourClient<R extends Reservation>(r: R): Promise<ReservationClient<R>> {
    if (!ETATS_IDENTIFICATION.includes(r.etat)) return { ...r, immatriculation: null };
    const v = await this.db.query<{ immatriculation: string }>(
      `SELECT v.immatriculation FROM service_taxi s JOIN vehicule v ON v.id = s.vehicule_id
        WHERE s.id = $1`,
      [r.serviceId],
    );
    return { ...r, immatriculation: v.rows[0]?.immatriculation ?? null };
  }

  /**
   * 6-E : seul passage vers une réponse ou un événement destiné au chauffeur.
   */
  pourChauffeur(r: Reservation): Promise<ReservationChauffeur> {
    return this.sansPointExact(r, CHAMPS_CHAUFFEUR);
  }

  /** 6-E : réponse destinée à l'ADMIN ou au SUPPORT. */
  pourAdministration(r: Reservation): Promise<ReservationAdministration> {
    return this.sansPointExact(r, CHAMPS_ADMINISTRATION);
  }

  /**
   * Garde les champs de la liste blanche. Avant 6-C, les points enregistrés étaient ceux envoyés
   * par le client (positionClient vaut alors null) : ils sont remplacés par leur projection sur le
   * tracé (points_trajet, comme à la réservation).
   */
  private async sansPointExact<C extends keyof Reservation>(
    r: Reservation,
    champs: readonly C[],
  ): Promise<Pick<Reservation, C>> {
    const vue = Object.fromEntries(champs.map((c) => [c, r[c]])) as Pick<Reservation, C>;
    if (r.positionClient !== null) return vue;
    const p = await this.db.query<Pick<Reservation, 'priseEnCharge' | 'depose'>>(
      `SELECT json_build_object('lon', ST_X(p.point_montee), 'lat', ST_Y(p.point_montee))
                AS "priseEnCharge",
              json_build_object('lon', ST_X(p.point_descente), 'lat', ST_Y(p.point_descente))
                AS "depose"
         FROM reservation r
         JOIN service_taxi s ON s.id = r.service_id
         CROSS JOIN LATERAL points_trajet(s.ligne_id, r.point_prise_en_charge, r.point_depose) p
        WHERE r.id = $1`,
      [r.id],
    );
    return { ...vue, ...p.rows[0] };
  }

  /** EF-10 : les 50 dernières réservations du client, la plus récente d'abord. */
  async historique(clientId: string): Promise<Reservation[]> {
    const r = await this.db.query<Reservation>(
      `SELECT ${COLONNES} FROM reservation r WHERE r.client_id = $1
        ORDER BY r.demandee_le DESC LIMIT 50`,
      [clientId],
    );
    return r.rows;
  }

  /**
   * Détail avec l'historique des transitions (EF-31). Client : les siennes ; chauffeur : celles
   * de ses services ; ADMIN et SUPPORT : toutes. Sinon 404 (D6c).
   */
  async detail(
    id: string,
    u: UtilisateurConnecte,
  ): Promise<Reservation & { transitions: TransitionHistorique[] }> {
    const r = await this.db.query<Reservation & { chauffeurUtilisateurId: string }>(
      `SELECT ${COLONNES}, ch.utilisateur_id AS "chauffeurUtilisateurId"
         FROM reservation r
         JOIN service_taxi s ON s.id = r.service_id
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE r.id = $1`,
      [id],
    );
    const ligne = r.rows[0];
    const autorise =
      ligne &&
      (u.role === 'ADMIN' ||
        u.role === 'SUPPORT' ||
        (u.role === 'CLIENT' && ligne.clientId === u.id) ||
        (u.role === 'CHAUFFEUR' && ligne.chauffeurUtilisateurId === u.id));
    if (!autorise) throw new NotFoundException('Réservation introuvable');
    const t = await this.db.query<TransitionHistorique>(
      `SELECT de, vers, acteur, horodatage FROM transition_etat
        WHERE reservation_id = $1 ORDER BY id`,
      [id],
    );
    const { chauffeurUtilisateurId, ...reservation } = ligne;
    void chauffeurUtilisateurId; // sert au contrôle d'accès, pas renvoyé au client
    return { ...reservation, transitions: t.rows };
  }

  /** EF-16 / EF-19 : demandes et réservations actives du service ouvert du chauffeur. */
  async actifsDuChauffeur(utilisateurId: string): Promise<ReservationChauffeur[]> {
    const s = await this.db.query<{ id: string }>(
      `SELECT s.id FROM service_taxi s JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE ch.utilisateur_id = $1 AND s.fin IS NULL`,
      [utilisateurId],
    );
    if (s.rows.length === 0) throw new NotFoundException('Aucun service ouvert');
    const r = await this.db.query<Reservation>(
      `SELECT ${COLONNES} FROM reservation r
        WHERE r.service_id = $1 AND r.etat IN ${SQL_ACTIFS} ORDER BY r.demandee_le`,
      [s.rows[0].id],
    );
    return Promise.all(r.rows.map((x) => this.pourChauffeur(x)));
  }

  // ----------------------------------------------------------------------------------------

  private async inserer(
    c: PoolClient,
    clientId: string,
    dto: CreerReservationDto,
    taxi: EtatTaxi | null,
    seuils: Seuils,
  ): Promise<{ reservation: Reservation; expireMs: number }> {
    // D1c : verrou du service d'abord. Toute opération sur les places de ce taxi attend ici.
    const s = await c.query<{
      ligne_id: string;
      capacite: number;
      places_occupees: number;
      places_reservees: number;
      a_la_station: boolean;
    }>(
      `SELECT ligne_id, capacite, places_occupees, places_reservees, a_la_station
         FROM service_taxi WHERE id = $1 AND fin IS NULL FOR UPDATE`,
      [dto.serviceId],
    );
    if (s.rows.length === 0) throw new NotFoundException('Taxi introuvable ou hors service');
    const service = s.rows[0];

    // RM-16 (6-C) : un taxi en déviation imposée n'est plus proposé ; un client qui avait une
    // liste plus ancienne reçoit 409. L'état vient de Redis, lu juste avant la transaction : une
    // réservation créée dans la seconde qui précède la déviation existe bien, et son client
    // est prévenu avec les autres (limite écrite dans resultats-6c.md).
    if (taxi?.deviation) {
      throw new ConflictException({
        statusCode: 409,
        code: 'TAXI_EN_DEVIATION',
        message: 'Ce taxi a quitté sa ligne (travaux ou imprévu) : choisissez-en un autre',
      });
    }

    // RM-09 (6-C, D1, D2) : le serveur projette la position du client et sa destination sur
    // la ligne du taxi (points_trajet, migration 018). Le client doit être à moins de
    // corridor_m du tracé, la destination à moins de marche_max_m du point de descente, et la
    // descente après la montée. Les seuils sont relus ici (cache de 5 s) : si l'admin les
    // change entre la recherche et la réservation, c'est la nouvelle valeur qui s'applique.
    const g = await c.query<{
      abs_pec: number;
      abs_dep: number;
      dist_pec: number;
      dist_dep: number;
      dist_station: number;
      montee: Point;
      descente: Point;
    }>(
      `WITH p AS (
         SELECT ST_SetSRID(ST_MakePoint($2, $3), 4326) AS pec,
                ST_SetSRID(ST_MakePoint($4, $5), 4326) AS dep
       )
       SELECT t.abscisse_montee_m AS abs_pec,
              json_build_object('lon', ST_X(t.point_montee), 'lat', ST_Y(t.point_montee)) AS montee,
              json_build_object('lon', ST_X(t.point_descente), 'lat', ST_Y(t.point_descente))
                AS descente,
              t.abscisse_descente_m AS abs_dep,
              t.marche_depart_m AS dist_pec,
              t.marche_arrivee_m AS dist_dep,
              (SELECT ST_Distance(ST_StartPoint(trace)::geography, p.pec::geography)
                 FROM ligne WHERE id = $1)::float8 AS dist_station
         FROM p
         CROSS JOIN LATERAL points_trajet($1, p.pec, p.dep) t`,
      [
        service.ligne_id,
        dto.priseEnCharge.lon,
        dto.priseEnCharge.lat,
        dto.depose.lon,
        dto.depose.lat,
      ],
    );
    const geo = g.rows[0];
    if (geo.dist_pec > seuils.corridor_m) {
      throw new BadRequestException(
        `Point de prise en charge à plus de ${seuils.corridor_m} m de la ligne du taxi`,
      );
    }
    if (geo.dist_dep > seuils.marche_max_m) {
      throw new BadRequestException(
        `Destination à plus de ${seuils.marche_max_m} m de la ligne du taxi`,
      );
    }
    if (geo.abs_pec >= geo.abs_dep) {
      throw new BadRequestException(
        'La dépose doit se trouver après la prise en charge dans le sens de la ligne',
      );
    }

    // RM-11 : un taxi encore à la station ne se réserve que depuis la station. La recherche ne le
    // montrait déjà pas aux autres clients ; la carte du client (EF-84) le montre, donc la règle
    // est vérifiée ici aussi. Un client de la station peut se trouver un peu derrière le taxi sur
    // le tracé : pas de contrôle « devant le taxi » dans ce cas.
    const clientStation = service.a_la_station && clientALaStation(geo.dist_station, seuils);
    if (service.a_la_station && !clientStation) {
      throw new ConflictException({
        statusCode: 409,
        code: 'TAXI_A_LA_STATION',
        message:
          'Ce taxi est encore à la station : il ne se réserve que depuis la station, jusqu’à son départ',
      });
    }

    // D8d / EF-39 : le client doit être devant le taxi. Contrôlé seulement si la position du
    // taxi est connue et à jour (moins de position_retrait_s) ; sinon, règle de la partie 4C.
    if (
      !clientStation &&
      taxi &&
      taxi.ligneId === service.ligne_id &&
      Date.now() - taxi.lastSeen <= seuils.position_retrait_s * 1000 &&
      taxi.abscisse >= geo.abs_pec
    ) {
      throw new ConflictException('Ce taxi a déjà dépassé votre point de prise en charge');
    }

    // RM-01 + RM-05 : la demande entière tient dans les places libres, sinon refus complet.
    const libres = service.capacite - service.places_occupees - service.places_reservees;
    if (dto.nbPlaces > libres) {
      throw new ConflictException(
        libres === 0 ? 'Plus aucune place libre' : `Plus que ${libres} place(s) libre(s)`,
      );
    }

    // D2 (6-C) : point_prise_en_charge et point_depose sont les points du tracé (montée et
    // descente). L'attente et la dépose automatique (100 m) se déclenchent donc quand le taxi
    // passe au droit du client et de sa destination, même à 200 m du tracé. Les points
    // demandés restent dans position_client et destination_client.
    // RM-04 : échéance calculée par PostgreSQL à partir du paramètre (EF-29).
    const r = await c.query<Reservation & { expireMs: string }>(
      `WITH r AS (
         INSERT INTO reservation (client_id, service_id, nb_places, point_prise_en_charge,
                                  point_depose, abscisse_pec_m, abscisse_depose_m,
                                  position_client, destination_client, marche_depart_m,
                                  marche_arrivee_m, trajet_croise, cle_idempotence, expire_le)
         VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($12, $13), 4326),
                 ST_SetSRID(ST_MakePoint($14, $15), 4326), $8, $9,
                 ST_SetSRID(ST_MakePoint($4, $5), 4326), ST_SetSRID(ST_MakePoint($6, $7), 4326),
                 round($16::float8), round($17::float8), $11, $10,
                 now() + (SELECT valeur::int FROM parametre WHERE cle = 'expiration_demande_s')
                         * interval '1 second')
         RETURNING *
       )
       SELECT ${COLONNES}, (extract(epoch FROM r.expire_le) * 1000)::bigint AS "expireMs" FROM r`,
      [
        clientId,
        dto.serviceId,
        dto.nbPlaces,
        dto.priseEnCharge.lon,
        dto.priseEnCharge.lat,
        dto.depose.lon,
        dto.depose.lat,
        geo.abs_pec,
        geo.abs_dep,
        dto.cleIdempotence,
        // RM-09 : trajet croisé quand la descente est à plus de corridor_m de la destination.
        estTrajetCroise(geo.dist_dep, seuils.corridor_m),
        geo.montee.lon,
        geo.montee.lat,
        geo.descente.lon,
        geo.descente.lat,
        geo.dist_pec,
        geo.dist_dep,
      ],
    );
    const { expireMs, ...reservation } = r.rows[0];
    // RM-03 : les places sont bloquées dès la demande.
    await this.modifierPlaces(c, dto.serviceId, EFFET_CREATION, dto.nbPlaces);
    await c.query(
      `INSERT INTO transition_etat (reservation_id, de, vers, acteur) VALUES ($1, NULL, 'DEMANDEE', 'CLIENT')`,
      [reservation.id],
    );
    return { reservation, expireMs: Number(expireMs) };
  }

  /**
   * Cœur des transitions : verrou du service puis de la réservation (D1c), contrôle par la
   * table du diagramme 03, mise à jour des compteurs et historique dans la même transaction.
   */
  private async executer(
    c: PoolClient,
    reservationId: string,
    evenement: Evenement,
    acteurForce?: Acteur,
    garde?: (de: Etat, serviceId: string) => Promise<void>,
  ): Promise<Issue> {
    const serviceId = await this.serviceDe(c, reservationId);
    if (!serviceId) throw new NotFoundException('Réservation introuvable');
    await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [serviceId]);
    const r = await c.query<{ etat: Etat; motif: MotifAnnulation | null; echue: boolean }>(
      `SELECT etat, motif_annulation AS motif, expire_le <= now() AS echue
         FROM reservation WHERE id = $1 FOR UPDATE`,
      [reservationId],
    );
    const { etat, motif, echue } = r.rows[0];

    // EF-43 : une acceptation arrivée après l'échéance fait expirer la demande, même si la
    // tâche d'expiration n'est pas encore passée. Le COMMIT a lieu, puis 409 (séquence 06).
    if (evenement === 'accepter' && etat === 'DEMANDEE' && echue) {
      await this.ecrireTransition(c, reservationId, serviceId, etat, 'expirer');
      return { type: 'expiree', id: reservationId };
    }

    if (!transition(etat, evenement)) {
      // D5c : la même action rejouée après une coupure renvoie l'état courant.
      const cible = cibleDe(evenement);
      if (etat === cible.vers && (cible.motif ?? null) === motif) {
        return { type: 'rejouee', reservation: await this.lire(c, reservationId) };
      }
      if (etat === 'EXPIREE') throw new ConflictException('Demande expirée');
      throw new ConflictException(
        `Action impossible, état de la réservation : ${LIBELLES_ETAT[etat]}`,
      );
    }
    if (garde) await garde(etat, serviceId);
    const acteur = await this.ecrireTransition(
      c,
      reservationId,
      serviceId,
      etat,
      evenement,
      acteurForce,
    );
    return { type: 'faite', reservation: await this.lire(c, reservationId), de: etat, acteur };
  }

  /** Écrit l'état, les compteurs (RM-01, RM-03) et la ligne transition_etat (D10c). */
  private async ecrireTransition(
    c: PoolClient,
    reservationId: string,
    serviceId: string,
    de: Etat,
    evenement: Evenement,
    acteurForce?: Acteur,
  ): Promise<Acteur> {
    const t = transition(de, evenement);
    if (!t) throw new Error(`Transition absente du diagramme : ${de} / ${evenement}`);
    const r = await c.query<{ nb_places: number }>(
      `UPDATE reservation
          SET etat = $2::etat_reservation, motif_annulation = $3::motif_annulation,
              terminee_le = CASE WHEN $2::etat_reservation = 'TERMINEE' THEN now() ELSE terminee_le END
        WHERE id = $1 RETURNING nb_places`,
      [reservationId, t.vers, t.motif ?? null],
    );
    await this.modifierPlaces(c, serviceId, t.effet, r.rows[0].nb_places);
    // RM-16 (6-C) : une annulation par le client pendant une déviation du taxi ne compte pas
    // pour RM-08 (liste de la modération, EF-34).
    if (evenement === 'annulerClient' && (await this.etatTaxi.lire(serviceId))?.deviation) {
      await c.query('UPDATE reservation SET pendant_deviation = true WHERE id = $1', [
        reservationId,
      ]);
    }
    await c.query(
      'INSERT INTO transition_etat (reservation_id, de, vers, acteur) VALUES ($1, $2, $3, $4)',
      [reservationId, de, t.vers, acteurForce ?? t.acteur],
    );
    return acteurForce ?? t.acteur;
  }

  /** Le CHECK service_taxi_places_max reste le dernier rempart si ce calcul était faux. */
  private async modifierPlaces(
    c: PoolClient,
    serviceId: string,
    effet: EffetPlaces,
    n: number,
  ): Promise<void> {
    if (effet.reservees === 0 && effet.occupees === 0) return;
    await c.query(
      `UPDATE service_taxi
          SET places_reservees = places_reservees + $2,
              places_occupees = places_occupees + $3
        WHERE id = $1`,
      [serviceId, effet.reservees * n, effet.occupees * n],
    );
  }

  private async conclure(issue: Issue): Promise<Reservation> {
    if (issue.type === 'expiree') {
      await this.redis.zrem(CLE_EXPIRATIONS, issue.id);
      await this.publier(await this.lireHorsTransaction(issue.id), 'DEMANDEE', 'SYSTEME');
      throw new ConflictException('Demande expirée');
    }
    if (issue.type === 'faite') {
      if (issue.de === 'DEMANDEE') await this.redis.zrem(CLE_EXPIRATIONS, issue.reservation.id);
      await this.publier(issue.reservation, issue.de, issue.acteur);
    }
    return issue.reservation;
  }

  /** D5d : diffuse la transition. Une erreur d'un abonné ne doit pas casser la requête. */
  private async publier(reservation: Reservation, de: Etat | null, acteur: Acteur): Promise<void> {
    const r = await this.db.query<{ uid: string }>(
      `SELECT ch.utilisateur_id AS uid FROM service_taxi s
         JOIN chauffeur ch ON ch.id = s.chauffeur_id WHERE s.id = $1`,
      [reservation.serviceId],
    );
    this.sujet.next({ reservation, de, acteur, chauffeurUtilisateurId: r.rows[0].uid });
  }

  private async lireHorsTransaction(id: string): Promise<Reservation> {
    const r = await this.db.query<Reservation>(
      `SELECT ${COLONNES} FROM reservation r WHERE r.id = $1`,
      [id],
    );
    return r.rows[0];
  }

  private async serviceDe(c: PoolClient, reservationId: string): Promise<string | null> {
    const r = await c.query<{ service_id: string }>(
      'SELECT service_id FROM reservation WHERE id = $1',
      [reservationId],
    );
    return r.rows[0]?.service_id ?? null;
  }

  private async lire(c: PoolClient, id: string): Promise<Reservation> {
    const r = await c.query<Reservation>(`SELECT ${COLONNES} FROM reservation r WHERE r.id = $1`, [
      id,
    ]);
    return r.rows[0];
  }

  private async parCle(cle: string): Promise<Reservation | null> {
    const r = await this.db.query<Reservation>(
      `SELECT ${COLONNES} FROM reservation r WHERE r.cle_idempotence = $1`,
      [cle],
    );
    return r.rows[0] ?? null;
  }

  /** D5c : même clé, même client → la réservation existante ; autre client → 409. */
  private rejouer(r: Reservation, clientId: string): Reservation {
    if (r.clientId !== clientId) {
      throw new ConflictException("Clé d'idempotence déjà utilisée");
    }
    return r;
  }
}
