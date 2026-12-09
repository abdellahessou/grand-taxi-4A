import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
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

export interface LigneDetail extends LigneResume {
  trace: { type: 'LineString'; coordinates: [number, number][] };
  arrets: {
    id: string;
    nom: string;
    ordre: number;
    abscisseM: number;
    position: { type: 'Point'; coordinates: [number, number] };
  }[];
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
    const r = await this.db.query<LigneDetail>(
      `SELECT ${COLONNES},
              ST_AsGeoJSON(l.trace)::json AS trace,
              COALESCE((SELECT json_agg(json_build_object(
                  'id', a.id, 'nom', a.nom, 'ordre', a.ordre, 'abscisseM', a.abscisse_m,
                  'position', ST_AsGeoJSON(a.position)::json) ORDER BY a.ordre)
                 FROM arret a WHERE a.ligne_id = l.id), '[]') AS arrets
         FROM ligne l JOIN ville v ON v.id = l.ville_id
        WHERE l.id = $1 AND ($2 OR l.active)`,
      [id, inclureInactives],
    );
    if (r.rows.length === 0) throw new NotFoundException('Ligne introuvable');
    return r.rows[0];
  }

  /**
   * EF-28 : import d'un GeoJSON par ligne et par sens. La ville doit déjà exister (son emprise
   * vient de RABAT_BBOX à l'import initial). Réimporter une ligne du même nom la remplace.
   */
  async importer(
    geojson: unknown,
  ): Promise<{ id: string; nom: string; arrets: number; cree: boolean }> {
    let ligne: LigneImport;
    try {
      ligne = analyserGeojson(geojson);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    return this.db.transaction(async (c) => {
      const ville = await c.query<{ id: string }>('SELECT id FROM ville WHERE nom = $1', [
        ligne.ville,
      ]);
      if (ville.rows.length === 0) {
        throw new BadRequestException(`Ville inconnue : ${ligne.ville}`);
      }
      const r = await enregistrerLigne(c, ville.rows[0].id, ligne);
      return { id: r.id, nom: ligne.nom, arrets: ligne.arrets.length, cree: r.cree };
    });
  }

  async activer(id: string, active: boolean): Promise<{ id: string; active: boolean }> {
    const r = await this.db.query<{ id: string; active: boolean }>(
      'UPDATE ligne SET active = $2 WHERE id = $1 RETURNING id, active',
      [id, active],
    );
    if (r.rows.length === 0) throw new NotFoundException('Ligne introuvable');
    return r.rows[0];
  }
}
