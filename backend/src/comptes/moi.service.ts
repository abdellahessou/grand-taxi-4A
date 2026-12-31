import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JetonsService } from '../auth/jetons.service';
import { hacherMotDePasse, reglesNonRespectees, verifierMotDePasse } from '../auth/mot-de-passe';
import { Jetons, Role, UtilisateurConnecte } from '../auth/types';
import { DatabaseService } from '../database/database.module';
import { ClotureService } from '../propositions/cloture.service';

export interface Profil {
  id: string;
  role: Role;
  telephone: string;
  prenom: string | null;
  nom: string | null;
  creeLe: string;
  /** Réservations TERMINEE : faites comme client, ou transportées par le chauffeur. */
  nombreCourses: number;
  /** EF-56 : seulement pour un chauffeur. Jamais le CIN (RM-21). */
  chauffeur?: {
    noteMoyenne: number | null;
    permisFin: string | null;
    vehicule: {
      numeroTaxi: string;
      immatriculation: string;
      agrementFin: string;
    } | null;
  };
}

/** Valeur posée à la place du hash d'un compte supprimé : aucun mot de passe ne la vérifie. */
const HASH_COMPTE_SUPPRIME = '!supprime';

@Injectable()
export class MoiService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jetons: JetonsService,
    private readonly cloture: ClotureService,
  ) {}

  /** EF-55 / EF-56 : profil de l'utilisateur connecté. */
  async profil(u: UtilisateurConnecte): Promise<Profil> {
    const r = await this.db.query<Omit<Profil, 'chauffeur'>>(
      `SELECT id, role, telephone, prenom, nom, cree_le AS "creeLe",
              CASE role
                WHEN 'CLIENT' THEN (SELECT count(*)::int FROM reservation r
                                     WHERE r.client_id = u.id AND r.etat = 'TERMINEE')
                WHEN 'CHAUFFEUR' THEN (SELECT count(*)::int FROM reservation r
                                         JOIN service_taxi s ON s.id = r.service_id
                                         JOIN chauffeur ch ON ch.id = s.chauffeur_id
                                        WHERE ch.utilisateur_id = u.id AND r.etat = 'TERMINEE')
                ELSE 0
              END AS "nombreCourses"
         FROM utilisateur u
        WHERE id = $1 AND supprime_le IS NULL`,
      [u.id],
    );
    if (r.rows.length === 0) throw new NotFoundException('Compte introuvable');
    const profil: Profil = r.rows[0];
    if (profil.role === 'CHAUFFEUR') {
      // Le véhicule affiché est le dernier relié au chauffeur (chauffeur_vehicule.lie_le).
      const c = await this.db.query<NonNullable<Profil['chauffeur']>>(
        `SELECT ch.note_moyenne::float AS "noteMoyenne",
                to_char(ch.permis_fin, 'YYYY-MM-DD') AS "permisFin",
                (SELECT json_build_object('numeroTaxi', v.numero_taxi,
                                          'immatriculation', v.immatriculation,
                                          'agrementFin', to_char(a.date_fin, 'YYYY-MM-DD'))
                   FROM chauffeur_vehicule cv
                   JOIN vehicule v ON v.id = cv.vehicule_id
                   JOIN agrement a ON a.id = v.agrement_id
                  WHERE cv.chauffeur_id = ch.id
                  ORDER BY cv.lie_le DESC LIMIT 1) AS vehicule
           FROM chauffeur ch WHERE ch.utilisateur_id = $1`,
        [u.id],
      );
      profil.chauffeur = c.rows[0] ?? { noteMoyenne: null, permisFin: null, vehicule: null };
    }
    return profil;
  }

  /**
   * EF-51 / EF-55 / EF-56. Remplace le mot de passe (temporaire ou non), lève le drapeau du
   * mot de passe temporaire, révoque tous les refresh tokens (les autres appareils devront se
   * reconnecter) et renvoie une nouvelle paire de jetons sans l'indicateur mdpTemp.
   */
  async changerMotDePasse(
    u: UtilisateurConnecte,
    ancien: string,
    nouveau: string,
  ): Promise<{ jetons: Jetons }> {
    const r = await this.db.query<{
      telephone: string;
      mot_de_passe_hash: string;
      temporaire_expire: boolean;
    }>(
      `SELECT telephone, mot_de_passe_hash,
              (mot_de_passe_temporaire AND mdp_temporaire_expire_le < now()) AS temporaire_expire
         FROM utilisateur WHERE id = $1 AND supprime_le IS NULL`,
      [u.id],
    );
    if (r.rows.length === 0) throw new NotFoundException('Compte introuvable');
    // D6 a : une session ouverte avec le mot de passe temporaire ne prolonge pas ses 72 h.
    if (r.rows[0].temporaire_expire) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'MOT_DE_PASSE_TEMPORAIRE_EXPIRE',
        message: 'Mot de passe temporaire expiré : contactez le support pour en obtenir un autre',
      });
    }
    if (!(await verifierMotDePasse(ancien, r.rows[0].mot_de_passe_hash))) {
      throw new UnauthorizedException('Mot de passe actuel incorrect');
    }
    const erreurs = reglesNonRespectees(nouveau, r.rows[0].telephone);
    if (nouveau === ancien) erreurs.push("Différent de l'ancien mot de passe");
    if (erreurs.length > 0) throw new BadRequestException(erreurs);

    await this.db.query(
      `UPDATE utilisateur
          SET mot_de_passe_hash = $2, mot_de_passe_temporaire = false,
              mdp_temporaire_expire_le = NULL
        WHERE id = $1`,
      [u.id, await hacherMotDePasse(nouveau)],
    );
    await this.jetons.revoquerTout(u.id);
    return { jetons: await this.jetons.emettre({ id: u.id, role: u.role }) };
  }

  /**
   * EF-55, D7 a : suppression du compte client = anonymisation. Le téléphone, le prénom et le
   * mot de passe sont effacés ; les réservations restent, liées à une ligne sans identité, pour
   * les statistiques (EF-30) et le module IA (EF-45). Le numéro redevient libre.
   * Limite connue, comme pour la suspension : le jeton d'accès déjà émis reste valable jusqu'à
   * son expiration (15 min au plus).
   */
  async supprimer(u: UtilisateurConnecte, motDePasse: string): Promise<void> {
    await this.db.transaction(async (c) => {
      // Le verrou sur la ligne évite deux suppressions simultanées du même compte.
      const r = await c.query<{ mot_de_passe_hash: string }>(
        'SELECT mot_de_passe_hash FROM utilisateur WHERE id = $1 AND supprime_le IS NULL FOR UPDATE',
        [u.id],
      );
      if (r.rows.length === 0) throw new NotFoundException('Compte introuvable');
      if (!(await verifierMotDePasse(motDePasse, r.rows[0].mot_de_passe_hash))) {
        throw new UnauthorizedException('Mot de passe incorrect');
      }
      const actives = await c.query(
        `SELECT 1 FROM reservation
          WHERE client_id = $1 AND etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')`,
        [u.id],
      );
      if (actives.rows.length > 0) {
        throw new ConflictException(
          'Terminez ou annulez votre réservation en cours avant de supprimer votre compte',
        );
      }
      await c.query('DELETE FROM appareil_notification WHERE utilisateur_id = $1', [u.id]);
      await c.query(
        `UPDATE utilisateur
            SET telephone = NULL, prenom = NULL, nom = NULL, mot_de_passe_hash = $2,
                mot_de_passe_temporaire = false, mdp_temporaire_expire_le = NULL,
                suspendu = true, supprime_le = now()
          WHERE id = $1`,
        [u.id, HASH_COMPTE_SUPPRIME],
      );
    });
    await this.jetons.revoquerTout(u.id);
    // RM-29 : il n'attend plus de taxi, et les places d'une proposition sans réponse sont rendues.
    await this.cloture.fermerCompte(u.id);
  }
}
