import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { codePg, contraintePg, PG_UNICITE } from '../commun/erreurs-pg';
import { DatabaseService } from '../database/database.module';
import { EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { ClotureService } from '../propositions/cloture.service';
import { sqlMontants } from '../reservations/montants';
import { DemarrerServiceDto } from './dto/service.dto';

/** D1 a (5C) : véhicule du chauffeur, pour choisir celui du service. */
export interface VehiculeChauffeur {
  id: string;
  immatriculation: string;
  numeroTaxi: string;
  capacite: number;
}

export interface ServiceTaxi {
  id: string;
  vehiculeId: string;
  ligneId: string;
  capacite: number;
  placesOccupees: number;
  placesReservees: number;
  placesLibres: number;
  aLaStation: boolean;
  debut: string;
  fin: string | null;
}

export const COLONNES_SERVICE = `id, vehicule_id AS "vehiculeId", ligne_id AS "ligneId", capacite,
  places_occupees AS "placesOccupees", places_reservees AS "placesReservees",
  capacite - places_occupees - places_reservees AS "placesLibres",
  a_la_station AS "aLaStation", debut, fin`;

/** EF-57 (6-A) : un service passé, vu par le chauffeur dans son historique. */
export interface ServicePasse {
  id: string;
  debut: string;
  fin: string;
  dureeS: number;
  ligne: { id: string; nom: string; sens: string };
  numeroTaxi: string;
  /** Réservations faites via l'app et arrivées à TERMINEE. */
  courses: number;
  /** Places de ces réservations (les passagers hors app ne sont pas comptés). */
  places: number;
}

/** EF-58 (6-A) : réservations d'un service passé, avec leur état final. Aucune donnée du client. */
export interface DetailServicePasse extends ServicePasse {
  reservations: {
    id: string;
    demandeeLe: string;
    nbPlaces: number;
    etat: string;
    motifAnnulation: string | null;
    trajetCroise: boolean;
    termineeLe: string | null;
    /** 6-B : prix figé à la création (migration 017). */
    tarifPlaceDh: number;
    tarifNuit: boolean;
    montantDh: number;
    /** RM-23 : montant dû, 0 si le client n'est jamais monté. */
    montantDuDh: number;
  }[];
}

const SELECT_SERVICE_PASSE = `SELECT s.id, s.debut, s.fin,
       extract(epoch FROM s.fin - s.debut)::int AS "dureeS",
       json_build_object('id', l.id, 'nom', l.nom, 'sens', l.sens) AS ligne,
       v.numero_taxi AS "numeroTaxi",
       (SELECT count(*)::int FROM reservation r
         WHERE r.service_id = s.id AND r.etat = 'TERMINEE') AS courses,
       (SELECT COALESCE(sum(r.nb_places), 0)::int FROM reservation r
         WHERE r.service_id = s.id AND r.etat = 'TERMINEE') AS places
  FROM service_taxi s
  JOIN chauffeur ch ON ch.id = s.chauffeur_id
  JOIN ligne l ON l.id = s.ligne_id
  JOIN vehicule v ON v.id = s.vehicule_id`;

// États où une réservation engage encore le taxi (index reservation_une_active_par_client).
const ETATS_ACTIFS = `('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')`;

@Injectable()
export class ServicesTaxiService {
  constructor(
    private readonly db: DatabaseService,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly cloture: ClotureService,
  ) {}

  /**
   * EF-15. Le service ne démarre que si le chauffeur, le véhicule et l'agrément sont VALIDE,
   * si l'agrément n'est pas expiré, si le chauffeur est relié au véhicule (D4a) et si la
   * ligne est active. Un seul service ouvert par chauffeur et par véhicule : garanti par
   * les index uniques partiels de la migration 003, traduits ici en 409.
   */
  async demarrer(utilisateurId: string, dto: DemarrerServiceDto): Promise<ServiceTaxi> {
    return this.db.transaction(async (c) => {
      const chauffeurId = await this.chauffeurValide(c, utilisateurId);

      const v = await c.query<{
        capacite: number;
        vehicule_statut: string;
        agrement_statut: string;
        agrement_expire: boolean;
      }>(
        `SELECT v.capacite, v.statut AS vehicule_statut, a.statut AS agrement_statut,
                a.date_fin < current_date AS agrement_expire
           FROM chauffeur_vehicule cv
           JOIN vehicule v ON v.id = cv.vehicule_id
           JOIN agrement a ON a.id = v.agrement_id
          WHERE cv.chauffeur_id = $1 AND cv.vehicule_id = $2`,
        [chauffeurId, dto.vehiculeId],
      );
      if (v.rows.length === 0) {
        throw new ForbiddenException("Ce véhicule n'est pas relié à votre compte");
      }
      const vehicule = v.rows[0];
      if (vehicule.vehicule_statut !== 'VALIDE') {
        throw new ForbiddenException("Véhicule pas encore validé par l'administrateur");
      }
      if (vehicule.agrement_statut !== 'VALIDE') {
        throw new ForbiddenException("Agrément pas encore validé par l'administrateur");
      }
      if (vehicule.agrement_expire) {
        throw new ForbiddenException('Agrément expiré');
      }
      if (dto.placesLibres > vehicule.capacite) {
        throw new BadRequestException(
          `placesLibres dépasse la capacité du véhicule (${vehicule.capacite})`,
        );
      }
      await this.ligneActive(c, dto.ligneId);

      try {
        const r = await c.query<ServiceTaxi>(
          `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite, places_occupees)
           VALUES ($1, $2, $3, $4, $5) RETURNING ${COLONNES_SERVICE}`,
          [
            chauffeurId,
            dto.vehiculeId,
            dto.ligneId,
            vehicule.capacite,
            vehicule.capacite - dto.placesLibres,
          ],
        );
        return r.rows[0];
      } catch (err) {
        if (codePg(err) === PG_UNICITE) {
          throw new ConflictException(
            contraintePg(err) === 'service_taxi_un_ouvert_par_vehicule'
              ? 'Ce véhicule est déjà en service avec un autre chauffeur'
              : 'Vous avez déjà un service ouvert',
          );
        }
        throw err;
      }
    });
  }

  /**
   * D1 a (5C) : véhicules reliés au chauffeur et utilisables pour démarrer un service (véhicule
   * et agrément VALIDE, agrément non expiré). L'app choisit seule quand il n'y en a qu'un.
   */
  async vehicules(utilisateurId: string): Promise<VehiculeChauffeur[]> {
    const r = await this.db.query<VehiculeChauffeur>(
      `SELECT v.id, v.immatriculation, v.numero_taxi AS "numeroTaxi", v.capacite
         FROM chauffeur ch
         JOIN chauffeur_vehicule cv ON cv.chauffeur_id = ch.id
         JOIN vehicule v ON v.id = cv.vehicule_id
         JOIN agrement a ON a.id = v.agrement_id
        WHERE ch.utilisateur_id = $1 AND v.statut = 'VALIDE' AND a.statut = 'VALIDE'
          AND a.date_fin >= current_date
        ORDER BY v.immatriculation`,
      [utilisateurId],
    );
    return r.rows;
  }

  async courant(utilisateurId: string): Promise<ServiceTaxi> {
    const r = await this.db.query<ServiceTaxi>(
      `SELECT ${COLONNES_SERVICE} FROM service_taxi
        WHERE fin IS NULL
          AND chauffeur_id = (SELECT id FROM chauffeur WHERE utilisateur_id = $1)`,
      [utilisateurId],
    );
    if (r.rows.length === 0) throw new NotFoundException('Aucun service ouvert');
    return r.rows[0];
  }

  /**
   * RM-13 / EF-23 : changement de ligne en un geste, refusé si une réservation est en cours.
   * D7d : le taxi repart de la station de la nouvelle ligne (a_la_station = true). Après le
   * COMMIT, son état vivant est effacé de Redis : l'ancienne abscisse n'a pas de sens sur la
   * nouvelle ligne, et la position suivante le recrée.
   * RM-29 : une proposition encore sans réponse ne bloque pas le changement ; elle est annulée et
   * ses places rendues dans la même transaction.
   */
  async changerLigne(utilisateurId: string, ligneId: string): Promise<ServiceTaxi> {
    const { service, ancienneLigne, annulees } = await this.db.transaction(async (c) => {
      const serviceId = await this.verrouillerServiceSansReservation(
        c,
        utilisateurId,
        'Changement de ligne impossible : une réservation est en cours',
      );
      await this.ligneActive(c, ligneId);
      const annulees = await this.cloture.annulerDuService(c, serviceId);
      const avant = await c.query<{ ligne_id: string }>(
        'SELECT ligne_id FROM service_taxi WHERE id = $1',
        [serviceId],
      );
      const r = await c.query<ServiceTaxi>(
        `UPDATE service_taxi SET ligne_id = $2, a_la_station = true WHERE id = $1
         RETURNING ${COLONNES_SERVICE}`,
        [serviceId, ligneId],
      );
      return { service: r.rows[0], ancienneLigne: avant.rows[0].ligne_id, annulees };
    });
    await this.etatTaxi.retirer(service.id, ancienneLigne);
    await this.cloture.annoncer(annulees, 'ANNULEE');
    return service;
  }

  /**
   * EF-26 avec D7a : fin refusée (409) tant qu'une réservation est en cours. Après le COMMIT,
   * le taxi disparaît des positions vivantes (D6d) sans attendre l'expiration du hash.
   * RM-29 : une proposition encore sans réponse est annulée, comme au changement de ligne.
   */
  async terminer(utilisateurId: string): Promise<ServiceTaxi> {
    const { service, annulees } = await this.db.transaction(async (c) => {
      const serviceId = await this.verrouillerServiceSansReservation(
        c,
        utilisateurId,
        'Fin de service impossible : une réservation est en cours',
      );
      const annulees = await this.cloture.annulerDuService(c, serviceId);
      const r = await c.query<ServiceTaxi>(
        `UPDATE service_taxi SET fin = now() WHERE id = $1 RETURNING ${COLONNES_SERVICE}`,
        [serviceId],
      );
      return { service: r.rows[0], annulees };
    });
    await this.etatTaxi.retirer(service.id, service.ligneId);
    await this.cloture.annoncer(annulees, 'ANNULEE');
    return service;
  }

  /**
   * RM-02 / EF-18. +1 : un passager monte hors app ; refusé (409, PLACES_RESERVEES) quand
   * toutes les places restantes sont réservées, car une place promise dans l'app doit être
   * tenue (U07). −1 : un passager descend ; refusé à 0. Même verrou que les réservations (D1c).
   */
  async corrigerPlaces(utilisateurId: string, delta: 1 | -1): Promise<ServiceTaxi> {
    return this.db.transaction(async (c) => {
      const s = await c.query<{
        id: string;
        capacite: number;
        places_occupees: number;
        places_reservees: number;
      }>(
        `SELECT s.id, s.capacite, s.places_occupees, s.places_reservees
           FROM service_taxi s JOIN chauffeur ch ON ch.id = s.chauffeur_id
          WHERE ch.utilisateur_id = $1 AND s.fin IS NULL
            FOR UPDATE OF s`,
        [utilisateurId],
      );
      if (s.rows.length === 0) throw new NotFoundException('Aucun service ouvert');
      const svc = s.rows[0];
      if (delta === 1 && svc.places_occupees + svc.places_reservees >= svc.capacite) {
        // D7c : un seul code pour l'app chauffeur, qui l'affiche en grand ; le message précise.
        throw new ConflictException({
          statusCode: 409,
          code: 'PLACES_RESERVEES',
          message:
            svc.places_reservees > 0
              ? "Les places restantes sont réservées par des clients de l'app"
              : 'Le taxi est déjà plein',
        });
      }
      if (delta === -1 && svc.places_occupees === 0) {
        throw new ConflictException('Aucune place occupée à libérer');
      }
      const r = await c.query<ServiceTaxi>(
        `UPDATE service_taxi SET places_occupees = places_occupees + $2 WHERE id = $1
         RETURNING ${COLONNES_SERVICE}`,
        [svc.id, delta],
      );
      return r.rows[0];
    });
  }

  /** EF-57 : services terminés du chauffeur, du plus récent au plus ancien, paginés. */
  async historique(
    utilisateurId: string,
    page: number,
    taille: number,
  ): Promise<{ elements: ServicePasse[]; page: number; taille: number; total: number }> {
    const r = await this.db.query<ServicePasse>(
      `${SELECT_SERVICE_PASSE}
        WHERE ch.utilisateur_id = $1 AND s.fin IS NOT NULL
        ORDER BY s.debut DESC
        LIMIT $2 OFFSET $3`,
      [utilisateurId, taille, (page - 1) * taille],
    );
    const total = await this.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM service_taxi s JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE ch.utilisateur_id = $1 AND s.fin IS NOT NULL`,
      [utilisateurId],
    );
    return { elements: r.rows, page, taille, total: total.rows[0].n };
  }

  /** EF-58 : détail d'un service terminé ; 404 si ce n'est pas un service du chauffeur (D6c). */
  async detailPasse(utilisateurId: string, id: string): Promise<DetailServicePasse> {
    const r = await this.db.query<ServicePasse>(
      `${SELECT_SERVICE_PASSE} WHERE s.id = $1 AND ch.utilisateur_id = $2 AND s.fin IS NOT NULL`,
      [id, utilisateurId],
    );
    if (r.rows.length === 0) throw new NotFoundException('Service introuvable');
    const resa = await this.db.query<DetailServicePasse['reservations'][number]>(
      `SELECT r.id, r.demandee_le AS "demandeeLe", r.nb_places AS "nbPlaces", r.etat,
              r.motif_annulation AS "motifAnnulation", r.trajet_croise AS "trajetCroise",
              r.terminee_le AS "termineeLe", r.tarif_place_dh::float AS "tarifPlaceDh",
              r.tarif_nuit AS "tarifNuit", ${sqlMontants('r')}
         FROM reservation r WHERE r.service_id = $1 ORDER BY r.demandee_le`,
      [id],
    );
    return { ...r.rows[0], reservations: resa.rows };
  }

  private async chauffeurValide(c: PoolClient, utilisateurId: string): Promise<string> {
    const r = await c.query<{ id: string; statut: string }>(
      'SELECT id, statut FROM chauffeur WHERE utilisateur_id = $1',
      [utilisateurId],
    );
    if (r.rows.length === 0) throw new ForbiddenException('Profil chauffeur introuvable');
    if (r.rows[0].statut !== 'VALIDE') {
      throw new ForbiddenException("Compte chauffeur pas encore validé par l'administrateur");
    }
    return r.rows[0].id;
  }

  /**
   * 6-B : FOR SHARE, en face du FOR UPDATE de la désactivation et de la suppression d'une ligne
   * (LignesService). Les deux verrous s'excluent : soit la désactivation voit ce service et
   * répond 409, soit elle passe d'abord et ce contrôle voit active = false. Plusieurs ouvertures
   * de service sur la même ligne ne se bloquent pas entre elles.
   */
  private async ligneActive(c: PoolClient, ligneId: string): Promise<void> {
    const r = await c.query<{ active: boolean }>(
      'SELECT active FROM ligne WHERE id = $1 FOR SHARE',
      [ligneId],
    );
    if (r.rows.length === 0) throw new NotFoundException('Ligne introuvable');
    if (!r.rows[0].active) throw new ConflictException('Ligne désactivée');
  }

  /**
   * Verrouille la ligne service_taxi (FOR UPDATE) avant de compter les réservations actives.
   * La création d'une réservation (4C) prendra le même verrou : une demande ne peut donc
   * pas arriver entre le comptage et le changement de ligne ou la fin du service.
   */
  private async verrouillerServiceSansReservation(
    c: PoolClient,
    utilisateurId: string,
    message: string,
  ): Promise<string> {
    const s = await c.query<{ id: string }>(
      `SELECT s.id FROM service_taxi s
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE ch.utilisateur_id = $1 AND s.fin IS NULL
          FOR UPDATE OF s`,
      [utilisateurId],
    );
    if (s.rows.length === 0) throw new NotFoundException('Aucun service ouvert');
    const n = await c.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM reservation WHERE service_id = $1 AND etat IN ${ETATS_ACTIFS}`,
      [s.rows[0].id],
    );
    if (n.rows[0].n > 0) throw new ConflictException(message);
    return s.rows[0].id;
  }
}
