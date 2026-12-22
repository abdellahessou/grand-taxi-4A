import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.module';
import { EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { OsrmService } from '../osrm/osrm.service';
import { ParametresService } from '../parametres/parametres.service';
import {
  Candidat,
  classer,
  detailCout,
  estTrajetCroise,
  etaParTrace,
  exclusion,
  faitGagner,
  Poids,
  PointGeo,
  POIDS_V2,
  tempsABord,
  VersionClassement,
} from './classement';
import { RechercheDto } from './dto/recherche.dto';
import { clientALaStation } from '../temps-reel/regles';

export interface LigneTrouvee {
  id: string;
  nom: string;
  abscisseClientM: number;
  abscisseDestinationM: number;
  /** RM-09 (6-C) : points du tracé où le client monte et descend, et marches à vol d'oiseau. */
  pointMontee: PointGeo;
  pointDescente: PointGeo;
  marcheDepartM: number;
  marcheArriveeM: number;
  trajetCroise: boolean;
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
    config: ConfigService,
  ) {
    this.version = config.get<VersionClassement>('classement') ?? 'v2';
    this.poids = config.get<Poids | null>('poidsClassement') ?? POIDS_V2;
  }

  /** 6-C : V2 par défaut ; v1 et d'autres poids seulement pour les mesures du simulateur. */
  private readonly version: VersionClassement;
  private readonly poids: Poids;

  /**
   * EF-03 / EF-04, appariement (V1 en D8d, trajet croisé et score V2 en 6-C). Un taxi est
   * candidat si :
   * 1. sa ligne passe à moins de corridor_m du client et à moins de marche_max_m de la
   *    destination, dans ce sens (montée avant la descente), et fait gagner quelque chose au
   *    client (D4) ; une descente à plus de corridor_m de la destination est un trajet croisé,
   *    avec une fin à pied (RM-09) ;
   * 2. son service est ouvert, il a au moins nbPlaces places libres (RM-01, RM-05), et il a
   *    quitté la station, sauf si le client est lui-même à la station de cette ligne, à moins
   *    de station_rayon_m du premier point du tracé (RM-11, modifiée par l'encadrant) ;
   * 3. sa position a moins de 60 s, il n'est pas en déviation (RM-16) et il n'a pas encore
   *    dépassé le client (EF-39) ; ce dernier contrôle ne s'applique pas à un taxi encore à la
   *    station.
   * Les candidats sont classés par le coût V2 (EF-40, classement.ts).
   * Les places affichées viennent de PostgreSQL, pas de Redis : la réservation les revérifie
   * de toute façon sous verrou (4C).
   */
  async rechercher(dto: RechercheDto): Promise<ResultatRecherche> {
    const seuils = await this.parametres.seuils();
    const l = await this.db.query<
      Omit<LigneTrouveeInterne, 'trajetCroise'> & { distanceDirecteM: number }
    >(
      `WITH p AS (
         SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326) AS cli,
                ST_SetSRID(ST_MakePoint($3, $4), 4326) AS dst
       ), l AS (
         -- RM-09 / 5B-bis : montée au premier passage du tracé, descente cherchée seulement
         -- après la montée (points_trajet, migration 018).
         SELECT l.id, l.nom, t.*,
                ST_Distance(ST_StartPoint(l.trace)::geography, p.cli::geography) AS dist_station
           FROM ligne l
           CROSS JOIN p
           CROSS JOIN LATERAL points_trajet(l.id, p.cli, p.dst) t
          WHERE l.active
            AND ST_DWithin(l.trace::geography, p.cli::geography, $5)
            AND ST_DWithin(l.trace::geography, p.dst::geography, $6)
       )
       SELECT id, nom,
              abscisse_montee_m AS "abscisseClientM",
              abscisse_descente_m AS "abscisseDestinationM",
              json_build_object('lat', ST_Y(point_montee), 'lon', ST_X(point_montee)) AS "pointMontee",
              json_build_object('lat', ST_Y(point_descente), 'lon', ST_X(point_descente))
                AS "pointDescente",
              round(marche_depart_m)::int AS "marcheDepartM",
              round(marche_arrivee_m)::int AS "marcheArriveeM",
              distance_directe_m::float8 AS "distanceDirecteM",
              dist_station::float8 AS "distanceStationM"
         FROM l
        WHERE abscisse_montee_m < abscisse_descente_m
          AND marche_depart_m <= $5 AND marche_arrivee_m <= $6
        ORDER BY nom`,
      [
        dto.position.lon,
        dto.position.lat,
        dto.destination.lon,
        dto.destination.lat,
        seuils.corridor_m,
        seuils.marche_max_m,
      ],
    );
    const internes: LigneTrouveeInterne[] = l.rows
      .filter((x) => faitGagner(x.distanceDirecteM, x.marcheDepartM, x.marcheArriveeM))
      .map(({ distanceDirecteM, ...x }) => {
        void distanceDirecteM;
        return { ...x, trajetCroise: estTrajetCroise(x.marcheArriveeM, seuils.corridor_m) };
      });
    // D4 : la réponse garde sa forme, sans la distance à la station.
    const lignes: LigneTrouvee[] = internes.map(({ distanceStationM, ...x }) => {
      void distanceStationM;
      return x;
    });
    if (lignes.length === 0) return { lignes, candidats: [] };
    const parLigne = new Map(lignes.map((x) => [x.id, x]));
    // RM-11 : lignes dont le client est à la station ; leurs taxis à la station sont candidats.
    const lignesStation = internes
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

    // Précision 2 : une seule requête /table par point de montée (une par ligne retenue) ;
    // repli par candidat. 6-C : l'ETA va jusqu'au point de montée, où le taxi s'arrête.
    const durees = new Map<string, (number | null)[] | null>();
    for (const ligne of new Set(retenus.map((x) => x.ligne))) {
      const deLaLigne = retenus.filter((x) => x.ligne === ligne);
      durees.set(
        ligne.id,
        await this.osrm.durees(
          deLaLigne.map((x) => ({ lon: x.etat.lon, lat: x.etat.lat })),
          ligne.pointMontee,
        ),
      );
    }
    const rang = new Map(
      retenus.map((x) => [x, retenus.filter((y) => y.ligne === x.ligne).indexOf(x)]),
    );
    const candidats: Candidat[] = retenus.map((r) => {
      const { svc, ligne, etat } = r;
      const osrm = durees.get(ligne.id)?.[rang.get(r)!] ?? null;
      const ageMs = maintenant - etat.lastSeen;
      const etaS =
        osrm !== null ? Math.round(osrm) : etaParTrace(etat.abscisse, ligne.abscisseClientM);
      const aBordS = tempsABord(ligne.abscisseClientM, ligne.abscisseDestinationM);
      const note = svc.note === null ? null : Number(svc.note);
      const { coutS, ...detail } = detailCout(
        { etaS, aBordS, marcheDepartM: ligne.marcheDepartM, marcheArriveeM: ligne.marcheArriveeM },
        note,
        this.poids,
      );
      return {
        serviceId: svc.id,
        ligneId: ligne.id,
        ligneNom: ligne.nom,
        numeroTaxi: svc.numero_taxi,
        placesLibres: svc.libres,
        noteChauffeur: note,
        etaS,
        etaSource: osrm !== null ? 'osrm' : 'trace',
        nonAJour: ageMs > seuils.position_non_a_jour_s * 1000,
        ageS: Math.floor(ageMs / 1000),
        position: { lat: etat.lat, lon: etat.lon },
        pointMontee: ligne.pointMontee,
        pointDescente: ligne.pointDescente,
        marcheDepartM: ligne.marcheDepartM,
        marcheArriveeM: ligne.marcheArriveeM,
        trajetCroise: ligne.trajetCroise,
        aBordS,
        coutS,
        detailCout: detail,
      };
    });
    return { lignes, candidats: classer(candidats, this.version) };
  }
}
