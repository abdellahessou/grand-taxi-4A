import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { UtilisateurConnecte } from '../auth/types';
import { DatabaseService } from '../database/database.module';
import {
  canalPosition,
  CLE_TAXIS_VUS,
  cleLigne,
  cleTaxi,
  DUREE_HASH_TAXI_S,
  PositionDiffusee,
} from '../etat-taxi/etat-taxi.store';
import type { Bbox } from '../lignes/geojson';
import { ParametresService } from '../parametres/parametres.service';
import { REDIS } from '../redis/redis.module';
import { DetectionService } from './detection.service';
import { DeviationService } from './deviation.service';
import {
  aQuitteLaStation,
  etatDeviation,
  exempteDeDeviation,
  fenetreTaxi,
  FenetreTaxi,
  raisonIgnorer,
  RECUL_MAX_M,
  SORTIE_FENETRE_M,
  validerPosition,
} from './regles';

/** Accusé de réception renvoyé à l'app chauffeur pour chaque message « position ». */
export type AccusePosition =
  | { ok: true; abscisse: number; aLaStation: boolean; horsTrace: boolean; enDeviation: boolean }
  | { ok: true; ignoree: true; raison: 'ancienne' | 'trop-frequente' }
  | { ok: false; raison: string };

@Injectable()
export class PositionsService {
  private readonly logger = new Logger(PositionsService.name);
  private readonly bbox: Bbox;

  constructor(
    private readonly db: DatabaseService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly parametres: ParametresService,
    private readonly detection: DetectionService,
    private readonly deviation: DeviationService,
    config: ConfigService,
  ) {
    this.bbox = config.getOrThrow<Bbox>('rabatBbox');
  }

  /**
   * EF-20 / D6d. Une position du chauffeur : contrôles, abscisse sur la ligne calculée par
   * PostGIS, état vivant dans Redis, diffusion (D2d), sortie de station (D7d) puis détection
   * des transitions (D9d). Rien n'est écrit dans PostgreSQL à part a_la_station : une position
   * toutes les 5 s par taxi n'a pas sa place dans une table transactionnelle (étape 3, partie 4).
   */
  async enregistrer(u: UtilisateurConnecte, brut: unknown): Promise<AccusePosition> {
    const maintenant = Date.now();
    const v = validerPosition(brut, this.bbox, maintenant);
    if (!v.ok) return { ok: false, raison: v.raison };
    const p = v.position;

    // D3d : seul un chauffeur avec un service ouvert envoie des positions.
    const s = await this.db.query<{
      id: string;
      ligne_id: string;
      a_la_station: boolean;
      libres: number;
    }>(
      `SELECT s.id, s.ligne_id, s.a_la_station,
              s.capacite - s.places_occupees - s.places_reservees AS libres
         FROM service_taxi s
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE ch.utilisateur_id = $1 AND s.fin IS NULL`,
      [u.id],
    );
    if (s.rows.length === 0) return { ok: false, raison: 'Aucun service ouvert' };
    const service = s.rows[0];

    // D6d : une position plus vieille que la dernière (réseau qui rejoue un tampon) ou arrivée
    // moins d'une seconde après la précédente est ignorée, sans erreur pour l'app.
    const [horodatage, lastSeen, abscisse, vitesse, ligneId, horsTraceDepuis, enDeviation] =
      await this.redis.hmget(
        cleTaxi(service.id),
        'horodatage',
        'last_seen',
        'abscisse',
        'vitesse',
        'ligne_id',
        'hors_trace_depuis',
        'deviation',
      );
    const precedente =
      horodatage !== null && lastSeen !== null
        ? { horodatage: Number(horodatage), recu: Number(lastSeen) }
        : null;
    const ignorer = raisonIgnorer(p, precedente, maintenant);
    if (ignorer) return { ok: true, ignoree: true, raison: ignorer };

    // 5B-bis : abscisse sur la ligne, dans une fenêtre autour de la position précédente
    // (D1 a), pour qu'une avenue empruntée deux fois ne fasse pas sauter le taxi de 300 m.
    const seuils = await this.parametres.seuils();
    const fenetre = fenetreTaxi(
      precedente && abscisse !== null && ligneId !== null
        ? {
            ligneId,
            abscisse: Number(abscisse),
            vitesse: Number(vitesse ?? 0),
            horodatage: precedente.horodatage,
          }
        : null,
      service.ligne_id,
      p.horodatage,
      seuils,
    );
    const projeter = async (f: FenetreTaxi) =>
      (
        await this.db.query<{ abscisse: number; distance: number }>(
          `SELECT round(abscisse_m)::int AS abscisse, distance_m AS distance
             FROM projeter_sur_ligne($1, ST_SetSRID(ST_MakePoint($2, $3), 4326), $4, $5, $6)`,
          [service.ligne_id, p.lon, p.lat, f.min, f.max, f.attendue],
        )
      ).rows[0];
    // RM-16 (6-C) : un taxi qui revient d'une sortie du tracé le rejoint plus loin, jamais
    // avant l'abscisse gelée (moins le recul toléré).
    const revient = horsTraceDepuis !== null && abscisse !== null && ligneId === service.ligne_id;
    if (revient) {
      fenetre.min = Number(abscisse) - RECUL_MAX_M;
      fenetre.max = null;
      fenetre.attendue ??= Number(abscisse);
    }
    let proj = await projeter(fenetre);
    if (fenetre.min !== null && proj.distance > SORTIE_FENETRE_M) {
      proj = await projeter({ min: null, max: null, attendue: fenetre.attendue });
    }

    // RM-16 (6-C) : distance au tracé entier (la projection dans la fenêtre ne garde qu'une
    // distance ≤ SORTIE_FENETRE_M, donc dans le corridor ; au-delà, c'est la distance du
    // repli sur le tracé entier). L'exemption ne se calcule que hors corridor (rare).
    const precedentHorsTrace = {
      horsTraceDepuis: horsTraceDepuis === null ? null : Number(horsTraceDepuis),
      deviation: enDeviation === '1',
    };
    let exempte = false;
    if (proj.distance > seuils.corridor_m) {
      const e = await this.db.query<{ longueur: number; active: boolean }>(
        `SELECT l.longueur_m AS longueur,
                EXISTS (SELECT 1 FROM reservation r WHERE r.service_id = $1
                          AND r.etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')) AS active
           FROM ligne l WHERE l.id = $2`,
        [service.id, service.ligne_id],
      );
      const derniere = abscisse !== null && ligneId === service.ligne_id ? Number(abscisse) : 0;
      exempte = exempteDeDeviation(
        service.a_la_station,
        derniere,
        e.rows[0].longueur,
        e.rows[0].active,
        seuils,
      );
    }
    const decision = etatDeviation(proj.distance, precedentHorsTrace, maintenant, seuils, exempte);
    // Hors corridor : l'abscisse reste la dernière abscisse sur le tracé.
    const abscisseTaxi =
      decision.geler && abscisse !== null && ligneId === service.ligne_id
        ? Number(abscisse)
        : proj.abscisse;

    const diffusee: PositionDiffusee = {
      serviceId: service.id,
      lat: p.lat,
      lon: p.lon,
      vitesse: p.vitesse,
      horodatage: p.horodatage,
      recuLe: maintenant,
      abscisse: abscisseTaxi,
      etatPosition: 'ok',
    };
    // Une seule transaction Redis : le hash, l'index géographique, l'index de surveillance et
    // la publication changent ensemble. Les drapeaux de la surveillance repartent de zéro.
    const multi = this.redis.multi();
    if (decision.horsTraceDepuis !== null) {
      multi.hset(cleTaxi(service.id), 'hors_trace_depuis', decision.horsTraceDepuis);
    } else {
      multi.hdel(cleTaxi(service.id), 'hors_trace_depuis');
    }
    await multi
      .hset(cleTaxi(service.id), {
        lat: p.lat,
        lon: p.lon,
        vitesse: p.vitesse,
        horodatage: p.horodatage,
        last_seen: maintenant,
        abscisse: abscisseTaxi,
        ligne_id: service.ligne_id,
        places_libres: service.libres,
        etat_position: 'ok',
      })
      .hdel(cleTaxi(service.id), 'non_a_jour', 'averti', 'retire')
      .expire(cleTaxi(service.id), DUREE_HASH_TAXI_S)
      .geoadd(cleLigne(service.ligne_id), p.lon, p.lat, service.id)
      .zadd(CLE_TAXIS_VUS, maintenant, service.id)
      .publish(canalPosition(service.id), JSON.stringify(diffusee))
      .exec();

    // D7d / RM-11 (hypothèse de l'étude de terrain) : le taxi quitte la station de départ quand
    // il s'en éloigne de plus de station_rayon_m le long de la ligne. Il devient alors visible
    // dans la recherche. Le passage inverse n'a lieu qu'au démarrage et au changement de ligne.
    // RM-16 : effets de l'entrée en déviation et du retour (une seule fois, deviation.service).
    if (decision.entrer) await this.deviation.entrer(service.id);
    if (decision.sortir) await this.deviation.sortir(service.id);

    let aLaStation = service.a_la_station;
    if (aLaStation && !decision.geler && aQuitteLaStation(abscisseTaxi, seuils)) {
      await this.db.query(
        'UPDATE service_taxi SET a_la_station = false WHERE id = $1 AND a_la_station',
        [service.id],
      );
      aLaStation = false;
    }

    // D9d : une erreur de détection ne doit pas faire perdre la position, déjà enregistrée.
    // RM-16 : pas de détection hors du tracé (abscisse gelée) ; le chauffeur garde ses boutons.
    if (!decision.geler) {
      try {
        await this.detection.surPosition(service.id, p, abscisseTaxi, seuils);
      } catch (err) {
        this.logger.error(`Détection en échec pour ${service.id} : ${(err as Error).message}`);
      }
    }
    return {
      ok: true,
      abscisse: abscisseTaxi,
      aLaStation,
      horsTrace: decision.geler,
      enDeviation: decision.deviation,
    };
  }
}
