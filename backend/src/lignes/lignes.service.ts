import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { codePg, PG_CLE_ETRANGERE, PG_UNICITE } from '../commun/erreurs-pg';
import { DatabaseService } from '../database/database.module';
import { analyserGeojson, enregistrerLigne, LigneImport } from './geojson';

export interface LigneResume {
  id: string;
  nom: string;
  sens: 'ALLER' | 'RETOUR';
  ville: string;
  longueurM: number;
  tarifDh: number;
  tarifNuitDh: number | null;
  active: boolean;
}

/** 6-B : un service encore ouvert sur la ligne, renvoyé avec le 409 SERVICES_OUVERTS. */
export interface ServiceOuvert {
  serviceId: string;
  numeroTaxi: string;
  telephoneChauffeur: string | null;
  debut: string;
}

/** EF-72 (6-B) : un changement de tarif. */
export interface ChangementTarif {
  id: number;
  ancienJourDh: number;
  ancienNuitDh: number | null;
  nouveauJourDh: number;
  nouveauNuitDh: number | null;
  modifiePar: string | null;
  modifieLe: string;
}

export interface LigneDetail extends LigneResume {
  trace: { type: 'LineString'; coordinates: [number, number][] };
  arrets: {
    id: string;
    nom: string;
    ordre: number;
    abscisseM: number;
    position: { type: 'Point'; coordinates: [number, number] };
  }[];
  /** 6-B, ADMIN seulement : dernière modification depuis le back-office (téléphone de l'auteur). */
  modification?: { par: string | null; le: string | null };
}

// numeric est renvoyé en texte par pg : conversion explicite pour l'API.
const COLONNES = `l.id, l.nom, l.sens, v.nom AS ville, l.longueur_m AS "longueurM",
  l.tarif_dh::float AS "tarifDh", l.tarif_nuit_dh::float AS "tarifNuitDh", l.active`;

@Injectable()
export class LignesService {
  constructor(private readonly db: DatabaseService) {}

  /** EF-03 : un client ou un chauffeur ne voit que les lignes actives ; l'admin les voit toutes. */
  async lister(inclureInactives: boolean): Promise<LigneResume[]> {
    const r = await this.db.query<LigneResume>(
      `SELECT ${COLONNES} FROM ligne l JOIN ville v ON v.id = l.ville_id
        WHERE $1 OR l.active ORDER BY v.nom, l.nom`,
      [inclureInactives],
    );
    return r.rows;
  }

  async detail(id: string, inclureInactives: boolean): Promise<LigneDetail> {
    const r = await this.db.query<
      LigneDetail & { modifiePar: string | null; modifieLe: string | null }
    >(
      `SELECT ${COLONNES},
              ST_AsGeoJSON(l.trace)::json AS trace,
              COALESCE((SELECT json_agg(json_build_object(
                  'id', a.id, 'nom', a.nom, 'ordre', a.ordre, 'abscisseM', a.abscisse_m,
                  'position', ST_AsGeoJSON(a.position)::json) ORDER BY a.ordre)
                 FROM arret a WHERE a.ligne_id = l.id), '[]') AS arrets,
              (SELECT u.telephone FROM utilisateur u WHERE u.id = l.modifie_par) AS "modifiePar",
              l.modifie_le AS "modifieLe"
         FROM ligne l JOIN ville v ON v.id = l.ville_id
        WHERE l.id = $1 AND ($2 OR l.active)`,
      [id, inclureInactives],
    );
    if (r.rows.length === 0) throw new NotFoundException('Ligne introuvable');
    const { modifiePar, modifieLe, ...ligne } = r.rows[0];
    // Le téléphone de l'auteur ne sort que vers le back-office (inclureInactives = ADMIN).
    return inclureInactives
      ? { ...ligne, modification: { par: modifiePar, le: modifieLe } }
      : ligne;
  }

  /**
   * EF-28 : import d'un GeoJSON par ligne et par sens. La ville doit déjà exister (son emprise
   * vient de RABAT_BBOX à l'import initial). Réimporter une ligne du même nom la remplace.
   * 6-B (P1) : le remplacement est refusé (409 SERVICES_OUVERTS) tant qu'un service est ouvert
   * sur la ligne, puisqu'il recrée les arrêts et change les abscisses sous les taxis.
   */
  async importer(
    geojson: unknown,
    auteur: string,
  ): Promise<{ id: string; nom: string; arrets: number; cree: boolean }> {
    let ligne: LigneImport;
    try {
      ligne = analyserGeojson(geojson);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    return this.db.transaction(async (c) => {
      const ville = await c.query<{ id: string }>(
        'SELECT id FROM ville WHERE lower(nom) = lower($1)',
        [ligne.ville],
      );
      if (ville.rows.length === 0) {
        throw new BadRequestException(`Ville inconnue : ${ligne.ville}`);
      }
      const existante = await c.query<{ id: string }>(
        'SELECT id FROM ligne WHERE ville_id = $1 AND lower(nom) = lower($2) FOR UPDATE',
        [ville.rows[0].id, ligne.nom],
      );
      if (existante.rows.length > 0) await this.refuserSiServicesOuverts(c, existante.rows[0].id);
      const r = await enregistrerLigne(c, ville.rows[0].id, ligne, auteur);
      return { id: r.id, nom: ligne.nom, arrets: ligne.arrets.length, cree: r.cree };
    });
  }

  /**
   * PATCH /admin/lignes/:id : activation (5D) et renommage (6-B).
   * - Désactivation refusée (409 SERVICES_OUVERTS) s'il reste un service ouvert sur la ligne.
   *   La ligne est verrouillée (FOR UPDATE) avant le comptage ; l'ouverture d'un service la lit
   *   en FOR SHARE (ServicesTaxiService.ligneActive) : aucun service ne peut s'ouvrir entre les
   *   deux. La réactivation n'a pas de garde.
   * - Renommage : 409 si une autre ligne de la même ville porte déjà ce nom (casse ignorée).
   */
  async modifier(
    id: string,
    modif: { active?: boolean; nom?: string },
    auteur: string,
  ): Promise<{ id: string; nom: string; active: boolean }> {
    if (modif.active === undefined && modif.nom === undefined) {
      throw new BadRequestException('Rien à modifier : active ou nom attendu');
    }
    return this.db.transaction(async (c) => {
      const avant = await this.verrouiller(c, id);
      if (modif.active === false && avant.active) await this.refuserSiServicesOuverts(c, id);
      try {
        const r = await c.query<{ id: string; nom: string; active: boolean }>(
          `UPDATE ligne SET active = COALESCE($2, active), nom = COALESCE($3, nom),
                  modifie_par = $4, modifie_le = now()
            WHERE id = $1 RETURNING id, nom, active`,
          [id, modif.active ?? null, modif.nom ?? null, auteur],
        );
        return r.rows[0];
      } catch (err) {
        if (codePg(err) === PG_UNICITE) {
          throw new ConflictException('Une autre ligne de cette ville porte déjà ce nom');
        }
        throw err;
      }
    });
  }

  /**
   * EF-72 : tarifs de jour et de nuit (null = pas de tarif de nuit). Un changement réel entre
   * dans l'historique avec son auteur ; un enregistrement identique ne crée pas d'entrée.
   * Les réservations déjà créées gardent leur prix (migration 017).
   */
  async modifierTarifs(
    id: string,
    tarifDh: number,
    tarifNuitDh: number | null,
    auteur: string,
  ): Promise<{ id: string; tarifDh: number; tarifNuitDh: number | null; change: boolean }> {
    return this.db.transaction(async (c) => {
      const avant = await this.verrouiller(c, id);
      const change = avant.jour !== tarifDh || avant.nuit !== tarifNuitDh;
      if (change) {
        await c.query(
          `INSERT INTO tarif_ligne_historique
             (ligne_id, ancien_jour_dh, ancien_nuit_dh, nouveau_jour_dh, nouveau_nuit_dh, modifie_par)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, avant.jour, avant.nuit, tarifDh, tarifNuitDh, auteur],
        );
        await c.query(
          `UPDATE ligne SET tarif_dh = $2, tarif_nuit_dh = $3, modifie_par = $4, modifie_le = now()
            WHERE id = $1`,
          [id, tarifDh, tarifNuitDh, auteur],
        );
      }
      return { id, tarifDh, tarifNuitDh, change };
    });
  }

  /** EF-72 : historique des tarifs, du plus récent au plus ancien (100 au plus). */
  async historiqueTarifs(id: string): Promise<ChangementTarif[]> {
    const existe = await this.db.query('SELECT 1 FROM ligne WHERE id = $1', [id]);
    if (existe.rows.length === 0) throw new NotFoundException('Ligne introuvable');
    const r = await this.db.query<ChangementTarif>(
      `SELECT h.id::int AS id, h.ancien_jour_dh::float AS "ancienJourDh",
              h.ancien_nuit_dh::float AS "ancienNuitDh", h.nouveau_jour_dh::float AS "nouveauJourDh",
              h.nouveau_nuit_dh::float AS "nouveauNuitDh", u.telephone AS "modifiePar",
              h.modifie_le AS "modifieLe"
         FROM tarif_ligne_historique h LEFT JOIN utilisateur u ON u.id = h.modifie_par
        WHERE h.ligne_id = $1
        ORDER BY h.modifie_le DESC, h.id DESC
        LIMIT 100`,
      [id],
    );
    return r.rows;
  }

  /**
   * 6-B : renommer un arrêt. Possible pendant le service : seul le libellé change, aucune
   * réservation ne référence un arrêt. La ligne garde la trace de la modification.
   */
  async renommerArret(
    id: string,
    nom: string,
    auteur: string,
  ): Promise<{ id: string; ligneId: string; nom: string }> {
    return this.db.transaction(async (c) => {
      const r = await c.query<{ id: string; ligneId: string; nom: string }>(
        `UPDATE arret SET nom = $2 WHERE id = $1 RETURNING id, ligne_id AS "ligneId", nom`,
        [id, nom],
      );
      if (r.rows.length === 0) throw new NotFoundException('Arrêt introuvable');
      await c.query('UPDATE ligne SET modifie_par = $2, modifie_le = now() WHERE id = $1', [
        r.rows[0].ligneId,
        auteur,
      ]);
      return r.rows[0];
    });
  }

  /**
   * 6-B : suppression d'une ligne qui n'a jamais servi (aucun service_taxi, donc aucune
   * réservation). Sinon 409 LIGNE_UTILISEE : l'écran propose de la désactiver. Les arrêts et
   * l'historique des tarifs partent avec la ligne (cascade), les prévisions de demande aussi
   * (données dérivées). La clé étrangère service_taxi.ligne_id reste le dernier rempart.
   */
  async supprimer(id: string): Promise<void> {
    await this.db.transaction(async (c) => {
      await this.verrouiller(c, id);
      const n = await c.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM service_taxi WHERE ligne_id = $1',
        [id],
      );
      if (n.rows[0].n > 0) throw this.ligneUtilisee(n.rows[0].n);
      try {
        await c.query('DELETE FROM prevision_demande WHERE ligne_id = $1', [id]);
        await c.query('DELETE FROM ligne WHERE id = $1', [id]);
      } catch (err) {
        if (codePg(err) === PG_CLE_ETRANGERE) throw this.ligneUtilisee(null);
        throw err;
      }
    });
  }

  /**
   * 6-B (P2) : la ligne au format de l'import (EF-28), pour la garder avant une modification
   * ou la réimporter ailleurs. Premier arrêt « depart », dernier « arrivee », les autres
   * « arret ». Le tarif de nuit sort dans tarif_nuit_dh, que l'import relit.
   */
  async geojson(id: string): Promise<unknown> {
    const l = await this.detail(id, true);
    const n = l.arrets.length;
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: l.trace,
          properties: {
            ligne: l.nom,
            ville: l.ville,
            sens: l.sens.toLowerCase(),
            tarif_dh: l.tarifDh,
            ...(l.tarifNuitDh !== null ? { tarif_nuit_dh: l.tarifNuitDh } : {}),
          },
        },
        ...l.arrets.map((a, i) => ({
          type: 'Feature',
          geometry: a.position,
          properties: {
            type: i === 0 ? 'depart' : i === n - 1 ? 'arrivee' : 'arret',
            nom: a.nom,
            ordre: a.ordre,
          },
        })),
      ],
    };
  }

  /** Verrou de la ligne pour toute modification (6-B) ; 404 si elle n'existe pas. */
  private async verrouiller(
    c: PoolClient,
    id: string,
  ): Promise<{ active: boolean; jour: number; nuit: number | null }> {
    const r = await c.query<{ active: boolean; jour: number; nuit: number | null }>(
      `SELECT active, tarif_dh::float AS jour, tarif_nuit_dh::float AS nuit
         FROM ligne WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (r.rows.length === 0) throw new NotFoundException('Ligne introuvable');
    return r.rows[0];
  }

  /** 409 SERVICES_OUVERTS, avec la liste des taxis à contacter. La ligne doit être verrouillée. */
  private async refuserSiServicesOuverts(c: PoolClient, ligneId: string): Promise<void> {
    const r = await c.query<ServiceOuvert>(
      `SELECT s.id AS "serviceId", v.numero_taxi AS "numeroTaxi",
              u.telephone AS "telephoneChauffeur", s.debut
         FROM service_taxi s
         JOIN vehicule v ON v.id = s.vehicule_id
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
         JOIN utilisateur u ON u.id = ch.utilisateur_id
        WHERE s.ligne_id = $1 AND s.fin IS NULL
        ORDER BY s.debut`,
      [ligneId],
    );
    if (r.rows.length > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'SERVICES_OUVERTS',
        message: `${r.rows.length} service(s) ouvert(s) sur cette ligne`,
        services: r.rows,
      });
    }
  }

  private ligneUtilisee(services: number | null): ConflictException {
    return new ConflictException({
      statusCode: 409,
      code: 'LIGNE_UTILISEE',
      message: 'Ligne déjà utilisée : elle peut seulement être désactivée',
      services,
    });
  }
}
