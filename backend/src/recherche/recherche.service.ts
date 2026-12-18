import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.module';
import { EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { OsrmService } from '../osrm/osrm.service';
import { ParametresService } from '../parametres/parametres.service';
import { Candidat, classer, etaParTrace, exclusion } from './classement';
import { RechercheDto } from './dto/recherche.dto';
import { clientALaStation } from '../temps-reel/regles';

export interface LigneTrouvee {
  id: string;
  nom: string;
  abscisseClientM: number;
  abscisseDestinationM: number;
}

/** Ligne trouvée, avec l'information interne de RM-11 (pas renvoyée au client, D4). */
interface LigneTrouveeInterne extends LigneTrouvee {
  distanceStationM: number;
}

export interface ResultatRecherche {
  lignes: LigneTrouvee[];
  candidats: Candidat[];
}

@Injectable()
export class RechercheService {
  constructor(
    private readonly db: DatabaseService,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly osrm: OsrmService,
    private readonly parametres: ParametresService,
  ) {}

  /**
   * EF-03 / EF-04, appariement V1 sur une même ligne (D8d). Un taxi est candidat si :
   * 1. sa ligne passe à moins de corridor_m du client et de la destination, dans ce sens
   *    (abscisse du client < abscisse de la destination) ;
   * 2. son service est ouvert, il a au moins nbPlaces places libres (RM-01, RM-05), et il a
   *    quitté la station, sauf si le client est lui-même à la station de cette ligne, à moins
   *    de station_rayon_m du premier point du tracé (RM-11, modifiée par l'encadrant) ;
   * 3. sa position a moins de 60 s et il n'a pas encore dépassé le client (EF-39) ; ce
   *    dernier contrôle ne s'applique pas à un taxi encore à la station.
   * Les places affichées viennent de PostgreSQL, pas de Redis : la réservation les revérifie
   * de toute façon sous verrou (4C).
   */
  async rechercher(dto: RechercheDto): Promise<ResultatRecherche> {
    const seuils = await this.parametres.seuils();
    const l = await this.db.query<LigneTrouveeInterne>(
      `WITH p AS (
         SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326) AS cli,
                ST_SetSRID(ST_MakePoint($3, $4), 4326) AS dst
       ), l AS (
         -- 5B-bis : le client au premier passage du tracé (D2 a), la destination cherchée
         -- seulement après lui, pour qu'un tracé qui repasse par la même avenue ne mette pas
         -- la destination « avant » le client.
         SELECT l.id, l.nom,
                round(c.abscisse_m)::int AS "abscisseClientM",
                round(d.abscisse_m)::int AS "abscisseDestinationM",
                d.distance_m AS dist_dst,
                ST_Distance(ST_StartPoint(l.trace)::geography, p.cli::geography) AS dist_station
           FROM ligne l
           CROSS JOIN p
           CROSS JOIN LATERAL projeter_sur_ligne(l.id, p.cli) c
           CROSS JOIN LATERAL projeter_sur_ligne(l.id, p.dst, c.abscisse_m) d
          WHERE l.active
            AND ST_DWithin(l.trace::geography, p.cli::geography, $5)
            AND ST_DWithin(l.trace::geography, p.dst::geography, $5)
       )
       SELECT id, nom, "abscisseClientM", "abscisseDestinationM",
              dist_station::float8 AS "distanceStationM" FROM l
        WHERE "abscisseClientM" < "abscisseDestinationM" AND dist_dst <= $5
        ORDER BY nom`,
      [
        dto.position.lon,
        dto.position.lat,
        dto.destination.lon,
        dto.destination.lat,
        seuils.corridor_m,
      ],
    );
    // D4 : la réponse garde sa forme, sans la distance à la station.
    const lignes: LigneTrouvee[] = l.rows.map(({ distanceStationM, ...x }) => {
      void distanceStationM;
      return x;
    });
    if (lignes.length === 0) return { lignes, candidats: [] };
    const parLigne = new Map(lignes.map((x) => [x.id, x]));
    // RM-11 : lignes dont le client est à la station ; leurs taxis à la station sont candidats.
    const lignesStation = l.rows
      .filter((x) => clientALaStation(x.distanceStationM, seuils))
      .map((x) => x.id);

    const s = await this.db.query<{
      id: string;
      ligne_id: string;
      libres: number;
      numero_taxi: string;
      note: string | null;
      a_la_station: boolean;
    }>(
      `SELECT s.id, s.ligne_id, s.capacite - s.places_occupees - s.places_reservees AS libres,
              s.a_la_station,
              v.numero_taxi, ch.note_moyenne AS note
         FROM service_taxi s
         JOIN vehicule v ON v.id = s.vehicule_id
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE s.fin IS NULL AND s.ligne_id = ANY($1::uuid[])
          AND (NOT s.a_la_station OR s.ligne_id = ANY($3::uuid[]))
          AND s.capacite - s.places_occupees - s.places_reservees >= $2`,
      [lignes.map((x) => x.id), dto.nbPlaces, lignesStation],
    );
    const etats = await this.etatTaxi.lirePlusieurs(s.rows.map((x) => x.id));
    const maintenant = Date.now();
    const retenus = s.rows.flatMap((svc) => {
      const ligne = parLigne.get(svc.ligne_id)!;
      const etat = etats.get(svc.id);
      if (
        exclusion(etat, svc.ligne_id, ligne.abscisseClientM, maintenant, seuils, svc.a_la_station)
      )
        return [];
      return [{ svc, ligne, etat: etat! }];
    });

    // Précision 2 : une seule requête /table pour tous les candidats ; repli par candidat.
    const durees = await this.osrm.durees(
      retenus.map((x) => ({ lon: x.etat.lon, lat: x.etat.lat })),
      dto.position,
    );
    const candidats: Candidat[] = retenus.map(({ svc, ligne, etat }, i) => {
      const osrm = durees?.[i] ?? null;
      const ageMs = maintenant - etat.lastSeen;
      return {
        serviceId: svc.id,
        ligneId: ligne.id,
        ligneNom: ligne.nom,
        numeroTaxi: svc.numero_taxi,
        placesLibres: svc.libres,
        noteChauffeur: svc.note === null ? null : Number(svc.note),
        etaS: osrm !== null ? Math.round(osrm) : etaParTrace(etat.abscisse, ligne.abscisseClientM),
        etaSource: osrm !== null ? 'osrm' : 'trace',
        nonAJour: ageMs > seuils.position_non_a_jour_s * 1000,
        ageS: Math.floor(ageMs / 1000),
        position: { lat: etat.lat, lon: etat.lon },
      };
    });
    return { lignes, candidats: classer(candidats) };
  }
}
