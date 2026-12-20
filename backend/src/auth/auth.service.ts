import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { codePg, PG_UNICITE } from '../commun/erreurs-pg';
import { normaliserTelephone } from '../commun/telephone';
import { VERSION_CONFIDENTIALITE } from '../comptes/confidentialite';
import { DatabaseService } from '../database/database.module';
import { IdentifiantsDto, InscriptionClientDto } from './dto/auth.dto';
import { JetonsService } from './jetons.service';
import { hacherMotDePasse, reglesNonRespectees, verifierMotDePasse } from './mot-de-passe';
import { Jetons, Role } from './types';

export interface UtilisateurPublic {
  id: string;
  telephone: string;
  role: Role;
}

export interface Connexion {
  utilisateur: UtilisateurPublic;
  jetons: Jetons;
  /** EF-51 : l'app ouvre l'écran de changement obligatoire du mot de passe. */
  doitChangerMotDePasse: boolean;
}

// Hash calculé une fois : une connexion avec un téléphone inconnu prend le même temps
// qu'avec un mauvais mot de passe, ce qui évite de révéler quels numéros ont un compte.
const HASH_LEURRE = hacherMotDePasse('leurre-pour-temps-constant');

/**
 * 6-A : le compte chauffeur n'est plus créé ici (RM-19) mais par POST /admin/chauffeurs
 * (module chauffeurs). Il ne reste que l'inscription du client et les jetons.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jetons: JetonsService,
  ) {}

  /** EF-01 / EF-49 / EF-60 : inscription d'un client, connecté dès la création du compte. */
  async inscrireClient(dto: InscriptionClientDto): Promise<Connexion> {
    const telephone = normaliserTelephone(dto.telephone);
    if (!telephone) throw new BadRequestException('Numéro de mobile marocain attendu (06/07)');
    const erreurs = reglesNonRespectees(dto.motDePasse, telephone);
    if (erreurs.length > 0) throw new BadRequestException(erreurs);
    const prenom = dto.prenom.trim();
    if (!prenom) throw new BadRequestException('Prénom obligatoire');

    const hash = await hacherMotDePasse(dto.motDePasse);
    let utilisateur: UtilisateurPublic;
    try {
      const r = await this.db.query<UtilisateurPublic>(
        `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role, prenom,
                                  consentement_le, consentement_version)
         VALUES ($1, $2, 'CLIENT', $3, now(), $4) RETURNING id, telephone, role`,
        [telephone, hash, prenom, VERSION_CONFIDENTIALITE],
      );
      utilisateur = r.rows[0];
    } catch (err) {
      if (codePg(err) === PG_UNICITE) throw new ConflictException('Ce numéro a déjà un compte');
      throw err;
    }
    return {
      utilisateur,
      jetons: await this.jetons.emettre(utilisateur),
      doitChangerMotDePasse: false,
    };
  }

  async connecter(dto: IdentifiantsDto): Promise<Connexion> {
    const telephone = normaliserTelephone(dto.telephone);
    const r = telephone
      ? await this.db.query<
          UtilisateurPublic & {
            mot_de_passe_hash: string;
            suspendu: boolean;
            mot_de_passe_temporaire: boolean;
            temporaire_expire: boolean;
          }
        >(
          `SELECT id, telephone, role, mot_de_passe_hash, suspendu, mot_de_passe_temporaire,
                  (mot_de_passe_temporaire AND mdp_temporaire_expire_le < now()) AS temporaire_expire
             FROM utilisateur WHERE telephone = $1`,
          [telephone],
        )
      : { rows: [] };
    const u = r.rows[0];
    const ok = await verifierMotDePasse(
      dto.motDePasse,
      u?.mot_de_passe_hash ?? (await HASH_LEURRE),
    );
    if (!u || !ok) {
      throw new UnauthorizedException('Téléphone ou mot de passe incorrect');
    }
    if (u.suspendu) {
      throw new ForbiddenException('Compte suspendu');
    }
    // D6 a : un mot de passe temporaire ne vaut que mdp_temporaire_duree_h heures (72 h).
    if (u.temporaire_expire) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'MOT_DE_PASSE_TEMPORAIRE_EXPIRE',
        message: 'Mot de passe temporaire expiré : contactez le support pour en obtenir un autre',
      });
    }
    const utilisateur = { id: u.id, telephone: u.telephone, role: u.role };
    return {
      utilisateur,
      jetons: await this.jetons.emettre({ ...utilisateur, mdpTemp: u.mot_de_passe_temporaire }),
      doitChangerMotDePasse: u.mot_de_passe_temporaire,
    };
  }

  /** Rotation : l'ancien refresh token est consommé, une nouvelle paire est émise. */
  async rafraichir(refreshToken: string): Promise<Jetons> {
    const { id } = await this.jetons.consommerRefresh(refreshToken);
    const r = await this.db.query<{
      role: Role;
      suspendu: boolean;
      mot_de_passe_temporaire: boolean;
    }>('SELECT role, suspendu, mot_de_passe_temporaire FROM utilisateur WHERE id = $1', [id]);
    if (r.rows.length === 0) throw new UnauthorizedException('Utilisateur inconnu');
    if (r.rows[0].suspendu) throw new ForbiddenException('Compte suspendu');
    // Le rôle et le drapeau du mot de passe temporaire sont relus en base (D4 a) : un
    // changement s'applique au prochain rafraîchissement.
    return this.jetons.emettre({
      id,
      role: r.rows[0].role,
      mdpTemp: r.rows[0].mot_de_passe_temporaire,
    });
  }

  deconnecter(refreshToken: string): Promise<void> {
    return this.jetons.revoquer(refreshToken);
  }
}
