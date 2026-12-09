import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { codePg, PG_UNICITE } from '../commun/erreurs-pg';
import { normaliserTelephone } from '../commun/telephone';
import { DatabaseService } from '../database/database.module';
import { IdentifiantsDto, InscriptionChauffeurDto } from './dto/auth.dto';
import { JetonsService } from './jetons.service';
import { hacherMotDePasse, verifierMotDePasse } from './mot-de-passe';
import { Jetons, Role } from './types';

export interface UtilisateurPublic {
  id: string;
  telephone: string;
  role: Role;
}

export interface InscriptionChauffeurResultat {
  utilisateur: UtilisateurPublic;
  chauffeur: { id: string; statut: string };
  agrement: { id: string; numero: string; statut: string; existant: boolean };
  vehicule: { id: string; immatriculation: string; statut: string; existant: boolean };
  jetons: Jetons;
}

// Hash calculé une fois : une connexion avec un téléphone inconnu prend le même temps
// qu'avec un mauvais mot de passe, ce qui évite de révéler quels numéros ont un compte.
const HASH_LEURRE = hacherMotDePasse('leurre-pour-temps-constant');

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jetons: JetonsService,
  ) {}

  /** EF-01 : inscription d'un client, connecté dès la création du compte. */
  async inscrireClient(
    dto: IdentifiantsDto,
  ): Promise<{ utilisateur: UtilisateurPublic; jetons: Jetons }> {
    const telephone = this.telephoneOuErreur(dto.telephone);
    const hash = await hacherMotDePasse(dto.motDePasse);
    const utilisateur = await this.db.transaction((c) =>
      this.creerUtilisateur(c, telephone, hash, 'CLIENT'),
    );
    return { utilisateur, jetons: await this.jetons.emettre(utilisateur) };
  }

  /**
   * EF-14 / RM-14. Crée l'utilisateur et le chauffeur (EN_ATTENTE), puis relie le chauffeur
   * au véhicule. Si l'agrément ou l'immatriculation existe déjà, on réutilise l'existant
   * au lieu de créer un doublon : un même taxi peut avoir plusieurs chauffeurs (HR-6).
   */
  async inscrireChauffeur(dto: InscriptionChauffeurDto): Promise<InscriptionChauffeurResultat> {
    const telephone = this.telephoneOuErreur(dto.telephone);
    const telTitulaire =
      dto.agrement.titulaireTelephone === undefined
        ? null
        : this.telephoneOuErreur(dto.agrement.titulaireTelephone);
    const immatriculation = dto.vehicule.immatriculation.trim().toUpperCase();
    const numeroAgrement = dto.agrement.numero.trim().toUpperCase();
    const hash = await hacherMotDePasse(dto.motDePasse);

    const r = await this.db.transaction(async (c) => {
      // Deux inscriptions simultanées sur le même agrément ou la même immatriculation
      // passent l'une après l'autre : le second voit l'existant et s'y relie.
      // Verrous pris dans un ordre fixe (agrément puis véhicule) pour éviter un interblocage.
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`agrement:${numeroAgrement}`]);
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`vehicule:${immatriculation}`]);

      const utilisateur = await this.creerUtilisateur(c, telephone, hash, 'CHAUFFEUR');
      const chauffeur = await c.query<{ id: string; statut: string }>(
        'INSERT INTO chauffeur (utilisateur_id, numero_permis) VALUES ($1, $2) RETURNING id, statut',
        [utilisateur.id, dto.numeroPermis.trim()],
      );

      const agrement = await this.obtenirAgrement(c, numeroAgrement, dto, telTitulaire);
      const vehicule = await this.obtenirVehicule(c, immatriculation, dto, agrement.id);

      await c.query('INSERT INTO chauffeur_vehicule (chauffeur_id, vehicule_id) VALUES ($1, $2)', [
        chauffeur.rows[0].id,
        vehicule.id,
      ]);
      return { utilisateur, chauffeur: chauffeur.rows[0], agrement, vehicule };
    });

    return { ...r, jetons: await this.jetons.emettre(r.utilisateur) };
  }

  async connecter(
    dto: IdentifiantsDto,
  ): Promise<{ utilisateur: UtilisateurPublic; jetons: Jetons }> {
    const telephone = normaliserTelephone(dto.telephone);
    const r = telephone
      ? await this.db.query<UtilisateurPublic & { mot_de_passe_hash: string; suspendu: boolean }>(
          'SELECT id, telephone, role, mot_de_passe_hash, suspendu FROM utilisateur WHERE telephone = $1',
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
    const utilisateur = { id: u.id, telephone: u.telephone, role: u.role };
    return { utilisateur, jetons: await this.jetons.emettre(utilisateur) };
  }

  /** Rotation : l'ancien refresh token est consommé, une nouvelle paire est émise. */
  async rafraichir(refreshToken: string): Promise<Jetons> {
    const { id } = await this.jetons.consommerRefresh(refreshToken);
    const r = await this.db.query<{ role: Role; suspendu: boolean }>(
      'SELECT role, suspendu FROM utilisateur WHERE id = $1',
      [id],
    );
    if (r.rows.length === 0) throw new UnauthorizedException('Utilisateur inconnu');
    if (r.rows[0].suspendu) throw new ForbiddenException('Compte suspendu');
    // Le rôle est relu en base : un changement de rôle s'applique au prochain rafraîchissement.
    return this.jetons.emettre({ id, role: r.rows[0].role });
  }

  deconnecter(refreshToken: string): Promise<void> {
    return this.jetons.revoquer(refreshToken);
  }

  private telephoneOuErreur(saisie: string): string {
    const t = normaliserTelephone(saisie);
    if (!t) throw new BadRequestException('Numéro de mobile marocain attendu (06/07)');
    return t;
  }

  private async creerUtilisateur(
    c: PoolClient,
    telephone: string,
    hash: string,
    role: Role,
  ): Promise<UtilisateurPublic> {
    try {
      const r = await c.query<UtilisateurPublic>(
        `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role)
         VALUES ($1, $2, $3) RETURNING id, telephone, role`,
        [telephone, hash, role],
      );
      return r.rows[0];
    } catch (err) {
      if (codePg(err) === PG_UNICITE) {
        throw new ConflictException('Ce numéro a déjà un compte');
      }
      throw err;
    }
  }

  private async obtenirAgrement(
    c: PoolClient,
    numero: string,
    dto: InscriptionChauffeurDto,
    telTitulaire: string | null,
  ): Promise<InscriptionChauffeurResultat['agrement']> {
    const existant = await c.query<{ id: string; numero: string; statut: string }>(
      'SELECT id, numero, statut FROM agrement WHERE numero = $1',
      [numero],
    );
    if (existant.rows.length > 0) {
      // Les données saisies (titulaire, date de fin) sont ignorées : l'existant fait foi,
      // l'administrateur l'a peut-être déjà validé.
      return { ...existant.rows[0], existant: true };
    }
    const ville = await c.query<{ id: string }>('SELECT id FROM ville WHERE nom = $1', [
      dto.agrement.ville.trim(),
    ]);
    if (ville.rows.length === 0) {
      throw new BadRequestException(`Ville inconnue : ${dto.agrement.ville}`);
    }
    const titulaire = await c.query<{ id: string }>(
      'INSERT INTO titulaire_agrement (nom, telephone) VALUES ($1, $2) RETURNING id',
      [dto.agrement.titulaireNom.trim(), telTitulaire],
    );
    const cree = await c.query<{ id: string; numero: string; statut: string }>(
      `INSERT INTO agrement (numero, titulaire_id, ville_id, date_fin)
       VALUES ($1, $2, $3, $4) RETURNING id, numero, statut`,
      [numero, titulaire.rows[0].id, ville.rows[0].id, dto.agrement.dateFin],
    );
    return { ...cree.rows[0], existant: false };
  }

  private async obtenirVehicule(
    c: PoolClient,
    immatriculation: string,
    dto: InscriptionChauffeurDto,
    agrementId: string,
  ): Promise<InscriptionChauffeurResultat['vehicule']> {
    const existant = await c.query<{
      id: string;
      immatriculation: string;
      statut: string;
      agrement_id: string;
    }>('SELECT id, immatriculation, statut, agrement_id FROM vehicule WHERE immatriculation = $1', [
      immatriculation,
    ]);
    if (existant.rows.length > 0) {
      const v = existant.rows[0];
      if (v.agrement_id !== agrementId) {
        throw new ConflictException(
          "Ce véhicule est déjà enregistré avec un autre numéro d'agrément",
        );
      }
      return { id: v.id, immatriculation: v.immatriculation, statut: v.statut, existant: true };
    }
    // vehicule.agrement_id est UNIQUE : un agrément couvre un seul véhicule.
    const autre = await c.query('SELECT 1 FROM vehicule WHERE agrement_id = $1', [agrementId]);
    if (autre.rows.length > 0) {
      throw new ConflictException(
        'Cet agrément est déjà associé à un autre véhicule (immatriculation différente)',
      );
    }
    const cree = await c.query<{ id: string; immatriculation: string; statut: string }>(
      `INSERT INTO vehicule (immatriculation, numero_taxi, capacite, agrement_id)
       VALUES ($1, $2, $3, $4) RETURNING id, immatriculation, statut`,
      [immatriculation, dto.vehicule.numeroTaxi.trim(), dto.vehicule.capacite ?? 6, agrementId],
    );
    return { ...cree.rows[0], existant: false };
  }
}
