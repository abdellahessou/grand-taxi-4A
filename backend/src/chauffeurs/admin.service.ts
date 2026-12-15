import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JetonsService } from '../auth/jetons.service';
import { DatabaseService } from '../database/database.module';
import { StatutValidation } from './dto/admin.dto';

export interface ChauffeurDossier {
  id: string;
  utilisateurId: string;
  telephone: string;
  numeroPermis: string;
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
  ) {}

  /** EF-27 : dossier complet pour que l'administrateur valide chauffeur, véhicule et agrément. */
  async listerChauffeurs(statut?: StatutValidation): Promise<ChauffeurDossier[]> {
    const r = await this.db.query<ChauffeurDossier>(
      `SELECT c.id, u.id AS "utilisateurId", u.telephone, c.numero_permis AS "numeroPermis",
              c.statut, u.suspendu,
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
        WHERE $1::statut_validation IS NULL OR c.statut = $1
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
    if (suspendu) await this.jetons.revoquerTout(id);
    return r.rows[0];
  }
}
