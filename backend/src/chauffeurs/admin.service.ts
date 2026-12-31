import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JetonsService } from '../auth/jetons.service';
import {
  MotDePasseTemporaire,
  MotDePasseTemporaireService,
} from '../comptes/mot-de-passe-temporaire.service';
import { DatabaseService } from '../database/database.module';
import { ClotureService } from '../propositions/cloture.service';
import { ParametresService } from '../parametres/parametres.service';
import { StatutValidation } from './dto/admin.dto';

export interface ChauffeurDossier {
  id: string;
  utilisateurId: string;
  telephone: string;
  prenom: string | null;
  nom: string | null;
  /** RM-21 : route réservée à l'ADMIN, le CIN y est donc en entier. */
  cin: string | null;
  /** D3 a : numéro du permis de confiance. */
  numeroPermis: string;
  permisFin: string | null;
  statut: StatutValidation;
  suspendu: boolean;
  vehicules: {
    id: string;
    immatriculation: string;
    numeroTaxi: string;
    capacite: number;
    statut: StatutValidation;
    agrement: {
      id: string;
      numero: string;
      statut: StatutValidation;
      dateFin: string;
      titulaire: string;
    };
  }[];
}

// Les trois tables validables partagent la même colonne statut ; la liste fermée évite
// toute injection par le nom de table.
const TABLES = { chauffeur: 'chauffeur', vehicule: 'vehicule', agrement: 'agrement' } as const;
export type ObjetValidable = keyof typeof TABLES;

@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jetons: JetonsService,
    private readonly mdpTemporaire: MotDePasseTemporaireService,
    private readonly parametres: ParametresService,
    private readonly cloture: ClotureService,
  ) {}

  /** EF-27 : dossier complet pour que l'administrateur valide chauffeur, véhicule et agrément. */
  async listerChauffeurs(statut?: StatutValidation): Promise<ChauffeurDossier[]> {
    const r = await this.db.query<ChauffeurDossier>(
      `SELECT c.id, u.id AS "utilisateurId", u.telephone, u.prenom, u.nom, c.cin,
              c.numero_permis AS "numeroPermis",
              to_char(c.permis_fin, 'YYYY-MM-DD') AS "permisFin", c.statut, u.suspendu,
              COALESCE(json_agg(json_build_object(
                'id', v.id, 'immatriculation', v.immatriculation, 'numeroTaxi', v.numero_taxi,
                'capacite', v.capacite, 'statut', v.statut,
                'agrement', json_build_object(
                  'id', a.id, 'numero', a.numero, 'statut', a.statut,
                  'dateFin', to_char(a.date_fin, 'YYYY-MM-DD'), 'titulaire', t.nom))
                ORDER BY v.immatriculation) FILTER (WHERE v.id IS NOT NULL), '[]') AS vehicules
         FROM chauffeur c
         JOIN utilisateur u ON u.id = c.utilisateur_id
         LEFT JOIN chauffeur_vehicule cv ON cv.chauffeur_id = c.id
         LEFT JOIN vehicule v ON v.id = cv.vehicule_id
         LEFT JOIN agrement a ON a.id = v.agrement_id
         LEFT JOIN titulaire_agrement t ON t.id = a.titulaire_id
        WHERE ($1::statut_validation IS NULL OR c.statut = $1) AND u.supprime_le IS NULL
        GROUP BY c.id, u.id
        ORDER BY u.cree_le`,
      [statut ?? null],
    );
    return r.rows;
  }

  /** EF-27 / RM-14 : chauffeur, véhicule et agrément sont validés séparément. */
  async changerStatut(
    objet: ObjetValidable,
    id: string,
    statut: StatutValidation,
  ): Promise<{ id: string; statut: StatutValidation }> {
    const r = await this.db.query<{ id: string; statut: StatutValidation }>(
      `UPDATE ${TABLES[objet]} SET statut = $2 WHERE id = $1 RETURNING id, statut`,
      [id, statut],
    );
    if (r.rows.length === 0) throw new NotFoundException(`${objet} introuvable`);
    return r.rows[0];
  }

  /**
   * EF-32. La suspension supprime aussi les refresh tokens : le compte ne peut plus se
   * reconnecter ni rafraîchir. Le jeton d'accès en cours reste valable jusqu'à son
   * expiration (15 min au plus) : limite acceptée, voir README.
   */
  async suspendre(
    id: string,
    suspendu: boolean,
    acteurId?: string,
  ): Promise<{ id: string; suspendu: boolean }> {
    // 5D : personne ne se suspend soi-même depuis le back-office (il perdrait l'accès).
    if (id === acteurId)
      throw new ConflictException('Vous ne pouvez pas suspendre votre propre compte');
    const cible = await this.db.query<{ role: string }>(
      'SELECT role FROM utilisateur WHERE id = $1',
      [id],
    );
    if (cible.rows.length === 0) throw new NotFoundException('Utilisateur introuvable');
    if (cible.rows[0].role === 'ADMIN') {
      throw new ForbiddenException('Un compte administrateur ne peut pas être suspendu ici');
    }
    const r = await this.db.query<{ id: string; suspendu: boolean }>(
      'UPDATE utilisateur SET suspendu = $2 WHERE id = $1 RETURNING id, suspendu',
      [id, suspendu],
    );
    if (suspendu) {
      await this.jetons.revoquerTout(id);
      // RM-29 : client ou chauffeur, l'attente et la proposition sans réponse disparaissent.
      await this.cloture.fermerCompte(id);
    }
    return r.rows[0];
  }

  /**
   * EF-59 / RM-20 : mot de passe oublié. Le support (ou l'ADMIN) génère un mot de passe
   * temporaire pour un CLIENT ou un CHAUFFEUR, jamais pour un compte du back-office. Les refresh
   * tokens sont révoqués : les appareils déjà connectés devront se reconnecter. La vérification
   * de l'identité de la personne se fait hors du système (HR-17).
   */
  async reinitialiserMotDePasse(id: string, acteurId: string): Promise<MotDePasseTemporaire> {
    if (id === acteurId) {
      throw new ConflictException('Changez votre propre mot de passe depuis votre profil');
    }
    const { telephone, mdp } = await this.db.transaction(async (c) => {
      const cible = await c.query<{ role: string; telephone: string | null; supprime: boolean }>(
        `SELECT role, telephone, supprime_le IS NOT NULL AS supprime
           FROM utilisateur WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const u = cible.rows[0];
      if (!u || u.supprime || !u.telephone) throw new NotFoundException('Utilisateur introuvable');
      if (u.role !== 'CLIENT' && u.role !== 'CHAUFFEUR') {
        throw new ForbiddenException(
          "Le mot de passe d'un compte du back-office ne se réinitialise pas ici",
        );
      }
      return { telephone: u.telephone, mdp: await this.mdpTemporaire.poser(c, id) };
    });
    await this.jetons.revoquerTout(id);
    await this.mdpTemporaire.envoyer(telephone, mdp, 'REINITIALISATION');
    return mdp;
  }

  /**
   * EF-54 / RM-22 : permis de confiance et agréments qui expirent dans alerte_echeance_j jours
   * (30) ou ont déjà expiré, du plus urgent au moins urgent. Comptes supprimés exclus.
   */
  async echeances(): Promise<Echeance[]> {
    const { alerte_echeance_j: jours } = await this.parametres.seuils();
    const r = await this.db.query<Echeance>(
      `SELECT * FROM (
         SELECT 'PERMIS' AS type, to_char(c.permis_fin, 'YYYY-MM-DD') AS "dateFin",
                (c.permis_fin - current_date) AS "joursRestants",
                json_build_object('id', c.id, 'utilisateurId', u.id, 'prenom', u.prenom,
                                  'nom', u.nom, 'telephone', u.telephone) AS chauffeur,
                NULL::json AS agrement
           FROM chauffeur c JOIN utilisateur u ON u.id = c.utilisateur_id
          WHERE c.permis_fin <= current_date + $1::int AND u.supprime_le IS NULL
         UNION ALL
         SELECT 'AGREMENT', to_char(a.date_fin, 'YYYY-MM-DD'), (a.date_fin - current_date),
                NULL::json,
                json_build_object('id', a.id, 'numero', a.numero, 'titulaire', t.nom,
                                  'immatriculation', v.immatriculation,
                                  'numeroTaxi', v.numero_taxi)
           FROM agrement a
           JOIN titulaire_agrement t ON t.id = a.titulaire_id
           LEFT JOIN vehicule v ON v.agrement_id = a.id
          WHERE a.date_fin <= current_date + $1::int
       ) e
       ORDER BY "dateFin", type`,
      [jours],
    );
    return r.rows;
  }
}

export interface Echeance {
  type: 'PERMIS' | 'AGREMENT';
  dateFin: string;
  /** Négatif quand la pièce a déjà expiré. */
  joursRestants: number;
  chauffeur: {
    id: string;
    utilisateurId: string;
    prenom: string | null;
    nom: string | null;
    telephone: string;
  } | null;
  agrement: {
    id: string;
    numero: string;
    titulaire: string;
    immatriculation: string | null;
    numeroTaxi: string | null;
  } | null;
}
