import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { normaliserCin } from '../commun/cin';
import { codePg, contraintePg, PG_UNICITE } from '../commun/erreurs-pg';
import { normaliserTelephone } from '../commun/telephone';
import {
  MotDePasseTemporaire,
  MotDePasseTemporaireService,
} from '../comptes/mot-de-passe-temporaire.service';
import { DatabaseService } from '../database/database.module';
import { CreationChauffeurDto } from './dto/creation.dto';

export interface ChauffeurCree extends MotDePasseTemporaire {
  chauffeur: { id: string; utilisateurId: string; statut: string };
  agrement: { id: string; numero: string; statut: string; existant: boolean };
  vehicule: { id: string; immatriculation: string; statut: string; existant: boolean };
}

const aujourdHui = () => new Date().toISOString().slice(0, 10);

/**
 * EF-50 / RM-19 (6-A). Remplace l'ancienne inscription publique du chauffeur (EF-14 de 4B) :
 * un ADMIN crée le compte après avoir vérifié les pièces. Le compte est VALIDE dès sa
 * création ; le véhicule et l'agrément créés aussi (D1 a), ceux qui existaient déjà gardent
 * leur statut. Le mot de passe est temporaire (RM-20) et part par SMS après le COMMIT.
 */
@Injectable()
export class CreationChauffeurService {
  constructor(
    private readonly db: DatabaseService,
    private readonly mdpTemporaire: MotDePasseTemporaireService,
  ) {}

  async creer(dto: CreationChauffeurDto): Promise<ChauffeurCree> {
    const telephone = normaliserTelephone(dto.telephone);
    if (!telephone) throw new BadRequestException('Numéro de mobile marocain attendu (06/07)');
    const cin = normaliserCin(dto.cin);
    if (!cin) throw new BadRequestException('CIN attendu : 1 ou 2 lettres puis 1 à 6 chiffres');
    const telTitulaire =
      dto.agrement.titulaireTelephone === undefined || dto.agrement.titulaireTelephone === ''
        ? null
        : normaliserTelephone(dto.agrement.titulaireTelephone);
    if (dto.agrement.titulaireTelephone && !telTitulaire) {
      throw new BadRequestException('Téléphone du titulaire : mobile marocain attendu (06/07)');
    }
    // Les pièces ont été vérifiées avant la saisie : une pièce déjà expirée est une erreur.
    if (dto.permisConfiance.dateFin < aujourdHui()) {
      throw new BadRequestException('Le permis de confiance est expiré');
    }
    const immatriculation = dto.vehicule.immatriculation.trim().toUpperCase();
    const numeroAgrement = dto.agrement.numero.trim().toUpperCase();

    const r = await this.db.transaction(async (c) => {
      // Repris de l'inscription de 4B : deux créations simultanées sur le même agrément ou la
      // même immatriculation passent l'une après l'autre ; la seconde voit l'existant et s'y
      // relie. Verrous dans un ordre fixe (agrément puis véhicule) pour éviter un interblocage.
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`agrement:${numeroAgrement}`]);
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`vehicule:${immatriculation}`]);

      const utilisateurId = await this.creerUtilisateur(c, telephone, dto);
      const chauffeur = await this.inserer<{ id: string; statut: string }>(
        c,
        `INSERT INTO chauffeur (utilisateur_id, numero_permis, statut, cin, permis_fin)
         VALUES ($1, $2, 'VALIDE', $3, $4) RETURNING id, statut`,
        [utilisateurId, dto.permisConfiance.numero.trim(), cin, dto.permisConfiance.dateFin],
      );
      const agrement = await this.obtenirAgrement(c, numeroAgrement, dto, telTitulaire);
      const vehicule = await this.obtenirVehicule(c, immatriculation, dto, agrement.id);
      await c.query('INSERT INTO chauffeur_vehicule (chauffeur_id, vehicule_id) VALUES ($1, $2)', [
        chauffeur.id,
        vehicule.id,
      ]);
      const mdp = await this.mdpTemporaire.poser(c, utilisateurId);
      return { chauffeur: { ...chauffeur, utilisateurId }, agrement, vehicule, ...mdp };
    });
    await this.mdpTemporaire.envoyer(telephone, r, 'CREATION');
    return r;
  }

  private async creerUtilisateur(
    c: PoolClient,
    telephone: string,
    dto: CreationChauffeurDto,
  ): Promise<string> {
    // Mot de passe provisoire inutilisable, remplacé dans la même transaction par poser().
    const r = await this.inserer<{ id: string }>(
      c,
      `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role, prenom, nom)
       VALUES ($1, '!a-definir', 'CHAUFFEUR', $2, $3) RETURNING id`,
      [telephone, dto.prenom.trim(), dto.nom.trim()],
    );
    return r.id;
  }

  /** Traduit les violations d'unicité (téléphone, CIN) en 409 lisible par l'administrateur. */
  private async inserer<T>(c: PoolClient, sql: string, params: unknown[]): Promise<T> {
    // L'erreur annule toute la transaction (ROLLBACK) : rien n'est créé à moitié.
    try {
      const r = await c.query(sql, params);
      return r.rows[0] as T;
    } catch (err) {
      if (codePg(err) === PG_UNICITE) {
        const contrainte = contraintePg(err) ?? '';
        if (contrainte.includes('telephone')) {
          throw new ConflictException('Ce numéro de téléphone a déjà un compte');
        }
        if (contrainte.includes('cin')) {
          throw new ConflictException('Ce numéro de CIN a déjà un compte chauffeur');
        }
      }
      throw err;
    }
  }

  private async obtenirAgrement(
    c: PoolClient,
    numero: string,
    dto: CreationChauffeurDto,
    telTitulaire: string | null,
  ): Promise<ChauffeurCree['agrement']> {
    const existant = await c.query<{ id: string; numero: string; statut: string }>(
      'SELECT id, numero, statut FROM agrement WHERE numero = $1',
      [numero],
    );
    if (existant.rows.length > 0) {
      // L'existant fait foi (titulaire, date de fin) : l'administrateur l'a déjà saisi.
      return { ...existant.rows[0], existant: true };
    }
    if (dto.agrement.dateFin < aujourdHui()) {
      throw new BadRequestException("L'agrément est expiré");
    }
    const ville = dto.agrement.ville
      ? await c.query<{ id: string }>('SELECT id FROM ville WHERE nom = $1', [
          dto.agrement.ville.trim(),
        ])
      : await c.query<{ id: string }>('SELECT id FROM ville');
    if (ville.rows.length !== 1) {
      throw new BadRequestException(
        dto.agrement.ville ? `Ville inconnue : ${dto.agrement.ville}` : 'Ville à préciser',
      );
    }
    const titulaire = await c.query<{ id: string }>(
      'INSERT INTO titulaire_agrement (nom, telephone) VALUES ($1, $2) RETURNING id',
      [dto.agrement.titulaireNom.trim(), telTitulaire],
    );
    const cree = await c.query<{ id: string; numero: string; statut: string }>(
      `INSERT INTO agrement (numero, titulaire_id, ville_id, date_fin, statut)
       VALUES ($1, $2, $3, $4, 'VALIDE') RETURNING id, numero, statut`,
      [numero, titulaire.rows[0].id, ville.rows[0].id, dto.agrement.dateFin],
    );
    return { ...cree.rows[0], existant: false };
  }

  private async obtenirVehicule(
    c: PoolClient,
    immatriculation: string,
    dto: CreationChauffeurDto,
    agrementId: string,
  ): Promise<ChauffeurCree['vehicule']> {
    const numeroTaxi = dto.vehicule.numeroTaxi.trim();
    const existant = await c.query<{
      id: string;
      immatriculation: string;
      statut: string;
      agrement_id: string;
      numero_taxi: string;
    }>(
      `SELECT id, immatriculation, statut, agrement_id, numero_taxi
         FROM vehicule WHERE immatriculation = $1`,
      [immatriculation],
    );
    if (existant.rows.length > 0) {
      const v = existant.rows[0];
      if (v.agrement_id !== agrementId) {
        throw new ConflictException(
          "Ce véhicule est déjà enregistré avec un autre numéro d'agrément",
        );
      }
      if (v.numero_taxi !== numeroTaxi) {
        throw new ConflictException(
          `Ce véhicule est déjà enregistré avec le numéro de taxi ${v.numero_taxi}`,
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
      `INSERT INTO vehicule (immatriculation, numero_taxi, capacite, agrement_id, statut)
       VALUES ($1, $2, $3, $4, 'VALIDE') RETURNING id, immatriculation, statut`,
      [immatriculation, numeroTaxi, dto.vehicule.capacite ?? 6, agrementId],
    );
    return { ...cree.rows[0], existant: false };
  }
}
