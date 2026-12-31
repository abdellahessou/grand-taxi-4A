import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '../auth/types';
import { masquerCin } from '../commun/cin';
import { motifLike, motifsTelephone, sansAccents } from '../commun/recherche';
import { DatabaseService } from '../database/database.module';
import { ParametresService } from '../parametres/parametres.service';
import { PREFIXE_SIMULATEUR } from '../prevision/historique';
import { recalculerNoteMoyenne } from '../reservations/apres-course.service';
import {
  RechercheEvaluationsDto,
  RechercheUtilisateursDto,
  StatutSignalement,
} from './dto/backoffice.dto';

/**
 * D8 a (5D) : seuils modifiables depuis le back-office (EF-29), avec leurs bornes. Les bornes
 * sont des hypothèses de travail (CDC 2B, HR-13), à confirmer par le terrain et le simulateur.
 * detour_max_s n'y figure pas : l'encadrant a tranché, aucun détour du taxi (RM-09).
 * 6-C : marche_max_m (RM-09) et deviation_s (RM-16). Leurs bornes complètent HR-13 et restent
 * des hypothèses ; la marche maximale ne peut pas être plus petite que le corridor.
 */
export const PARAMETRES_MODIFIABLES = {
  expiration_demande_s: {
    min: 15,
    max: 120,
    unite: 's',
    libelle: 'Délai de réponse du chauffeur avant expiration de la demande (RM-04)',
  },
  corridor_m: {
    min: 100,
    max: 800,
    unite: 'm',
    libelle: 'Distance maximale entre le client et la ligne du taxi (recherche)',
  },
  attente_absent_s: {
    min: 60,
    max: 600,
    unite: 's',
    libelle: 'Attente au point de prise en charge avant « client absent » (RM-07)',
  },
  marche_max_m: {
    min: 100,
    max: 1000,
    unite: 'm',
    libelle: 'Marche maximale entre la descente et la destination (trajet croisé, RM-09)',
  },
  deviation_s: {
    min: 15,
    max: 120,
    unite: 's',
    libelle: 'Durée hors corridor avant de déclarer un taxi en déviation (RM-16)',
  },
} as const;

export type CleModifiable = keyof typeof PARAMETRES_MODIFIABLES;

const estModifiable = (cle: string): cle is CleModifiable =>
  Object.prototype.hasOwnProperty.call(PARAMETRES_MODIFIABLES, cle);

export interface ParametreModifiable {
  cle: CleModifiable;
  valeur: number;
  min: number;
  max: number;
  unite: string;
  libelle: string;
  modifieLe: string;
  modifiePar: string | null;
}

/**
 * EF-32 : conditions communes à la liste des comptes et à ses compteurs ($1 à $3), pour qu'un
 * compteur corresponde toujours à la liste. Le nom se cherche dans les deux ordres.
 */
const FILTRE_COMPTES = `u.supprime_le IS NULL
          AND ($1::text[] IS NULL OR u.telephone LIKE ANY ($1))
          AND ($2::text IS NULL
               OR ${sansAccents(`concat_ws(' ', u.prenom, u.nom, u.prenom)`)} LIKE ${sansAccents('$2')})
          AND ($3::role IS NULL OR u.role = $3)`;

const parametresComptes = (f: RechercheUtilisateursDto) => {
  const nom = f.nom?.trim().replace(/\s+/g, ' ');
  return [motifsTelephone(f.telephone), nom ? motifLike(nom) : null, f.role ?? null];
};

/** EF-33 : jointures communes à la liste des évaluations et à son résumé. */
const TABLES_EVALUATIONS = `evaluation e
         JOIN reservation r ON r.id = e.reservation_id
         JOIN utilisateur cl ON cl.id = r.client_id
         JOIN service_taxi s ON s.id = r.service_id
         JOIN chauffeur c ON c.id = s.chauffeur_id
         JOIN utilisateur cu ON cu.id = c.utilisateur_id`;

/** Bornes d'une période de statistiques, en jours UTC (D7 a). */
function periode(du?: string, au?: string): { debut: string; fin: string } {
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const fin = au ?? aujourdHui;
  const debut =
    du ?? new Date(Date.parse(`${fin}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  if (debut > fin) throw new BadRequestException('du doit précéder au');
  return { debut, fin };
}

/**
 * Partie 5D : lectures et actions du back-office qui n'existaient pas encore dans l'API.
 * Requêtes SQL directes, comme le reste de l'API ; aucune n'expose de mot de passe ni de jeton.
 */
@Injectable()
export class BackofficeService {
  constructor(
    private readonly db: DatabaseService,
    private readonly parametres: ParametresService,
  ) {}

  /**
   * EF-32 : comptes, filtrés par une partie du téléphone ou du nom (sans tenir compte des
   * accents ni des majuscules), le rôle et la suspension. 50 au plus. Les comptes supprimés
   * (anonymisés, D7 a) n'apparaissent plus. 6-A : prénom, nom, et CIN des chauffeurs en entier
   * pour l'ADMIN, masqué pour le SUPPORT (RM-21, EF-53). Le masquage se fait ici, côté serveur :
   * le CIN complet n'est jamais envoyé au navigateur du support.
   */
  async utilisateurs(f: RechercheUtilisateursDto, suspendu: boolean | undefined, lecteur: Role) {
    const r = await this.db.query<{ cin: string | null }>(
      `SELECT u.id, u.telephone, u.role, u.prenom, u.nom, u.suspendu, u.cree_le AS "creeLe",
              u.mot_de_passe_temporaire AS "motDePasseTemporaire", c.cin
         FROM utilisateur u
         LEFT JOIN chauffeur c ON c.utilisateur_id = u.id
        WHERE ${FILTRE_COMPTES}
          AND ($4::boolean IS NULL OR u.suspendu = $4)
        ORDER BY u.cree_le DESC
        LIMIT 50`,
      [...parametresComptes(f), suspendu ?? null],
    );
    return r.rows.map((u) => ({ ...u, cin: lecteur === 'ADMIN' ? u.cin : masquerCin(u.cin) }));
  }

  /** EF-32 : nombre de comptes de la même recherche, au total, actifs et suspendus. */
  async compteursUtilisateurs(f: RechercheUtilisateursDto) {
    const r = await this.db.query<{ total: number; actifs: number; suspendus: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE NOT u.suspendu)::int AS actifs,
              count(*) FILTER (WHERE u.suspendu)::int AS suspendus
         FROM utilisateur u
        WHERE ${FILTRE_COMPTES}`,
      parametresComptes(f),
    );
    return r.rows[0];
  }

  /** EF-31 : signalements, les plus récents d'abord, avec l'auteur et le chauffeur visé. */
  async signalements(statut?: StatutSignalement) {
    const r = await this.db.query(
      `SELECT s.id, s.motif, s.statut, s.reservation_id AS "reservationId",
              s.cree_le AS "creeLe", s.traite_le AS "traiteLe", tp.telephone AS "traitePar",
              json_build_object('id', a.id, 'telephone', a.telephone, 'prenom', a.prenom,
                                'nom', a.nom, 'suspendu', a.suspendu) AS auteur,
              json_build_object('id', cu.id, 'chauffeurId', c.id, 'telephone', cu.telephone,
                                'prenom', cu.prenom, 'nom', cu.nom,
                                'suspendu', cu.suspendu) AS chauffeur
         FROM signalement s
         JOIN utilisateur a ON a.id = s.auteur_id
         JOIN chauffeur c ON c.id = s.chauffeur_id
         JOIN utilisateur cu ON cu.id = c.utilisateur_id
         LEFT JOIN utilisateur tp ON tp.id = s.traite_par
        WHERE $1::text IS NULL OR s.statut = $1
        ORDER BY s.cree_le DESC
        LIMIT 200`,
      [statut ?? null],
    );
    return r.rows;
  }

  /** EF-31 : nombre de signalements par statut (filtre de la page et compteur du menu). */
  async compteursSignalements() {
    const r = await this.db.query<Record<'total' | StatutSignalement, number>>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE statut = 'OUVERT')::int AS "OUVERT",
              count(*) FILTER (WHERE statut = 'TRAITE')::int AS "TRAITE",
              count(*) FILTER (WHERE statut = 'CLASSE')::int AS "CLASSE"
         FROM signalement`,
    );
    return r.rows[0];
  }

  /** EF-31 (D9 a) : TRAITE ou CLASSE garde qui et quand ; OUVERT efface le suivi. */
  async traiterSignalement(id: string, statut: StatutSignalement, acteurId: string) {
    const r = await this.db.query(
      `UPDATE signalement
          SET statut = $2::varchar,
              traite_par = CASE WHEN $2::varchar = 'OUVERT' THEN NULL ELSE $3::uuid END,
              traite_le  = CASE WHEN $2::varchar = 'OUVERT' THEN NULL ELSE now() END
        WHERE id = $1
        RETURNING id, statut, traite_le AS "traiteLe"`,
      [id, statut, acteurId],
    );
    if (r.rows.length === 0) throw new NotFoundException('Signalement introuvable');
    return r.rows[0];
  }

  /** EF-33 : évaluations, les plus récentes d'abord. 200 au plus. */
  async evaluations(f: RechercheEvaluationsDto, masquee?: boolean) {
    const r = await this.db.query(
      `SELECT e.reservation_id AS "reservationId", e.note, e.masquee, e.cree_le AS "creeLe",
              cl.telephone AS "clientTelephone", cl.prenom AS "clientPrenom",
              cl.nom AS "clientNom", l.nom AS "ligneNom",
              json_build_object('id', c.id, 'telephone', cu.telephone, 'prenom', cu.prenom,
                                'nom', cu.nom, 'noteMoyenne', c.note_moyenne::float) AS chauffeur
         FROM ${TABLES_EVALUATIONS}
         JOIN ligne l ON l.id = s.ligne_id
        WHERE ($1::text[] IS NULL OR cl.telephone LIKE ANY ($1) OR cu.telephone LIKE ANY ($1))
          AND ($2::int IS NULL OR e.note = $2)
          AND ($3::boolean IS NULL OR e.masquee = $3)
        ORDER BY e.cree_le DESC
        LIMIT 200`,
      [motifsTelephone(f.telephone), f.note ?? null, masquee ?? null],
    );
    return r.rows;
  }

  /**
   * EF-33 : compteurs de la recherche, et moyenne et répartition des notes visibles. Celles-ci
   * suivent le téléphone cherché, pas la note choisie : la moyenne des seules notes 5 vaut 5.
   */
  async resumeEvaluations(f: RechercheEvaluationsDto) {
    const r = await this.db.query<{
      total: number;
      visibles: number;
      masquees: number;
      moyenne: number | null;
      repartition: Record<string, number>;
    }>(
      `WITH n AS (
         SELECT e.note, e.masquee, ($2::int IS NULL OR e.note = $2) AS choisie
           FROM ${TABLES_EVALUATIONS}
          WHERE $1::text[] IS NULL OR cl.telephone LIKE ANY ($1) OR cu.telephone LIKE ANY ($1)
       )
       SELECT count(*) FILTER (WHERE choisie)::int AS total,
              count(*) FILTER (WHERE choisie AND NOT masquee)::int AS visibles,
              count(*) FILTER (WHERE choisie AND masquee)::int AS masquees,
              (avg(note) FILTER (WHERE NOT masquee))::float AS moyenne,
              json_build_object(
                '1', count(*) FILTER (WHERE NOT masquee AND note = 1),
                '2', count(*) FILTER (WHERE NOT masquee AND note = 2),
                '3', count(*) FILTER (WHERE NOT masquee AND note = 3),
                '4', count(*) FILTER (WHERE NOT masquee AND note = 4),
                '5', count(*) FILTER (WHERE NOT masquee AND note = 5)) AS repartition
         FROM n`,
      [motifsTelephone(f.telephone), f.note ?? null],
    );
    return r.rows[0];
  }

  /**
   * EF-33 : masquer ou réafficher une évaluation. La moyenne du chauffeur est recalculée dans
   * la même transaction, par la fonction unique de 5B (recalculerNoteMoyenne).
   */
  async masquer(reservationId: string, masquee: boolean) {
    return this.db.transaction(async (c) => {
      const r = await c.query<{ chauffeur_id: string }>(
        `UPDATE evaluation e SET masquee = $2
           FROM reservation r JOIN service_taxi s ON s.id = r.service_id
          WHERE e.reservation_id = $1 AND r.id = e.reservation_id
          RETURNING s.chauffeur_id`,
        [reservationId, masquee],
      );
      if (r.rows.length === 0) throw new NotFoundException('Évaluation introuvable');
      await recalculerNoteMoyenne(c, r.rows[0].chauffeur_id);
      const m = await c.query<{ note: number | null }>(
        'SELECT note_moyenne::float AS note FROM chauffeur WHERE id = $1',
        [r.rows[0].chauffeur_id],
      );
      return { reservationId, masquee, noteChauffeur: m.rows[0].note };
    });
  }

  /**
   * EF-34 / RM-08 : clients qui annulent après l'acceptation du chauffeur, au moins [min] fois
   * sur les [jours] derniers jours (D10 a : seuil d'hypothèse, passé dans la requête). Une
   * annulation faite pendant une déviation du taxi ne compte pas (RM-16, 6-C).
   */
  async annulations(jours: number, min: number) {
    const r = await this.db.query(
      `SELECT u.id AS "utilisateurId", u.telephone, u.prenom, u.nom, u.suspendu,
              count(*)::int AS annulations,
              max((SELECT t.horodatage FROM transition_etat t
                    WHERE t.reservation_id = r.id AND t.vers = 'ANNULEE')) AS "derniere"
         FROM reservation r
         JOIN utilisateur u ON u.id = r.client_id
        WHERE r.etat = 'ANNULEE' AND r.motif_annulation = 'CLIENT'
          AND NOT r.pendant_deviation
          AND r.demandee_le >= now() - make_interval(days => $1)
          AND EXISTS (SELECT 1 FROM transition_etat t
                       WHERE t.reservation_id = r.id AND t.vers = 'ACCEPTEE')
        GROUP BY u.id
       HAVING count(*) >= $2
        ORDER BY annulations DESC, u.telephone`,
      [jours, min],
    );
    return r.rows;
  }

  /** EF-29 : les seuils modifiables, avec la dernière modification (qui, quand). */
  async listerParametres(): Promise<ParametreModifiable[]> {
    const r = await this.db.query<{
      cle: CleModifiable;
      valeur: string;
      modifieLe: string;
      modifiePar: string | null;
    }>(
      `SELECT p.cle, p.valeur, p.modifie_le AS "modifieLe", u.telephone AS "modifiePar"
         FROM parametre p LEFT JOIN utilisateur u ON u.id = p.modifie_par
        WHERE p.cle = ANY($1)
        ORDER BY p.cle`,
      [Object.keys(PARAMETRES_MODIFIABLES)],
    );
    return r.rows.map((p) => ({
      ...PARAMETRES_MODIFIABLES[p.cle],
      cle: p.cle,
      valeur: Number(p.valeur),
      modifieLe: p.modifieLe,
      modifiePar: p.modifiePar,
    }));
  }

  /**
   * EF-29 : une clé hors de la liste blanche donne 404 (elle n'est pas modifiable ici), une
   * valeur hors bornes 400. Le cache de 5 s des seuils est vidé : le temps réel suit tout de
   * suite ; expiration_demande_s et corridor_m sont de toute façon relus à chaque requête.
   */
  async modifierParametre(cle: string, valeur: number, acteurId: string) {
    if (!estModifiable(cle)) throw new NotFoundException('Paramètre non modifiable');
    const { min, max, unite } = PARAMETRES_MODIFIABLES[cle];
    if (valeur < min || valeur > max) {
      throw new BadRequestException(`La valeur doit être entre ${min} et ${max} ${unite}`);
    }
    // 6-C (RM-09) : une destination dans le corridor doit rester atteignable ; la marche
    // maximale ne descend donc jamais sous le corridor.
    if (cle === 'corridor_m' || cle === 'marche_max_m') {
      const s = await this.parametres.seuils();
      const corridor = cle === 'corridor_m' ? valeur : s.corridor_m;
      const marche = cle === 'marche_max_m' ? valeur : s.marche_max_m;
      if (marche < corridor) {
        throw new BadRequestException(
          `La marche maximale (${marche} m) ne peut pas être inférieure à la largeur du corridor (${corridor} m)`,
        );
      }
    }
    await this.db.query(
      `UPDATE parametre SET valeur = $2, modifie_le = now(), modifie_par = $3 WHERE cle = $1`,
      [cle, String(valeur), acteurId],
    );
    this.parametres.invalider();
    return (await this.listerParametres()).find((p) => p.cle === cle);
  }

  /**
   * EF-30 (D7 a) : SQL à la demande. Heure locale de Rabat = UTC depuis le 20/09/2026
   * (décision de 4D) : le créneau est l'heure UTC de demandee_le, sans fuseau calculé.
   * Période : jours UTC [du, au], bornes incluses ; 7 derniers jours par défaut.
   * « simulees » : part du total faite par des comptes du simulateur, reconnus à leur préfixe de
   * téléphone comme pour la prévision (6-E). Les totaux les comptent, la page le dit.
   * « propositions » (EF-89) : réservations nées d'une proposition du chauffeur. Elles comptent dans
   * les totaux et les issues, mais pas dans le dénominateur des taux de refus et d'expiration :
   * nées acceptées, elles ne pouvaient être ni refusées ni expirées, et elles feraient baisser
   * ces deux taux sans que les chauffeurs répondent mieux.
   */
  async statistiques(du?: string, au?: string, ligneId?: string) {
    const { debut, fin } = periode(du, au);
    const params = [debut, fin, ligneId ?? null];
    const filtre = `r.demandee_le >= $1::date AND r.demandee_le < $2::date + 1
                    AND ($3::uuid IS NULL OR s.ligne_id = $3)`;
    const parLigne = await this.db.query(
      `SELECT l.id AS "ligneId", l.nom,
              count(*)::int AS total,
              count(*) FILTER (WHERE r.etat = 'TERMINEE')::int AS terminees,
              count(*) FILTER (WHERE r.etat = 'REFUSEE')::int AS refusees,
              count(*) FILTER (WHERE r.etat = 'EXPIREE')::int AS expirees,
              count(*) FILTER (WHERE r.etat = 'ANNULEE')::int AS annulees,
              count(*) FILTER (WHERE r.etat = 'NON_PRESENTE')::int AS "nonPresentees",
              COALESCE(sum(r.nb_places) FILTER (WHERE r.etat = 'TERMINEE'), 0)::int
                AS "placesTransportees",
              count(*) FILTER (WHERE u.telephone LIKE $4)::int AS simulees,
              count(p.id)::int AS propositions
         FROM reservation r
         JOIN service_taxi s ON s.id = r.service_id
         JOIN ligne l ON l.id = s.ligne_id
         JOIN utilisateur u ON u.id = r.client_id
         LEFT JOIN proposition p ON p.reservation_id = r.id
        WHERE ${filtre}
        GROUP BY l.id
        ORDER BY l.nom`,
      [...params, `${PREFIXE_SIMULATEUR}%`],
    );
    const parCreneau = await this.db.query(
      `SELECT s.ligne_id AS "ligneId",
              extract(hour FROM r.demandee_le AT TIME ZONE 'UTC')::int AS heure,
              count(*)::int AS total
         FROM reservation r
         JOIN service_taxi s ON s.id = r.service_id
        WHERE ${filtre}
        GROUP BY 1, 2
        ORDER BY 1, 2`,
      params,
    );
    const taux = (n: number, total: number) =>
      total === 0 ? 0 : Math.round((n / total) * 1000) / 10;
    const lignes = parLigne.rows as {
      total: number;
      refusees: number;
      expirees: number;
      simulees: number;
      propositions: number;
    }[];
    const total = lignes.reduce((a, l) => a + l.total, 0);
    const expirees = lignes.reduce((a, l) => a + l.expirees, 0);
    const refusees = lignes.reduce((a, l) => a + l.refusees, 0);
    const propositions = lignes.reduce((a, l) => a + l.propositions, 0);
    return {
      du: debut,
      au: fin,
      total,
      simulees: lignes.reduce((a, l) => a + l.simulees, 0),
      propositions,
      tauxExpiration: taux(expirees, total - propositions),
      tauxRefus: taux(refusees, total - propositions),
      parLigne: lignes.map(({ simulees: _, ...l }) => ({
        ...l,
        tauxExpiration: taux(l.expirees, l.total - l.propositions),
        tauxRefus: taux(l.refusees, l.total - l.propositions),
      })),
      parCreneau: parCreneau.rows,
    };
  }

  /** EF-28 : villes et nombre de lignes (la ville doit exister avant l'import d'une ligne). */
  async villes() {
    const r = await this.db.query(
      `SELECT v.id, v.nom,
              count(l.id)::int AS lignes,
              count(l.id) FILTER (WHERE l.active)::int AS "lignesActives"
         FROM ville v LEFT JOIN ligne l ON l.ville_id = v.id
        GROUP BY v.id
        ORDER BY v.nom`,
    );
    return r.rows;
  }
}
