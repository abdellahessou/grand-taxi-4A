import { Global, Inject, Injectable, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';

/*
 * État vivant d'un taxi dans Redis (étape 3, partie 4 « État vivant dans Redis ») :
 *   taxi:{serviceId}           hash  lat, lon, vitesse, horodatage, last_seen, abscisse, ligne_id,
 *                                    places_libres, etat_position, non_a_jour, averti, retire,
 *                                    hors_trace_depuis, deviation, abscisse_gelee (RM-16, 6-C)
 *   taxis:ligne:{ligneId}      GEO   position de chaque taxi en service sur la ligne
 *   taxis:vus                  ZSET  score = last_seen (ms) : index pour la surveillance (D6d)
 *   taxi:{serviceId}:position  canal pub/sub des positions (D2d)
 *   resa:{reservationId}       hash  attente_debut (séquence 08)
 * horodatage est l'heure de la mesure sur le téléphone ; last_seen l'heure de réception par le
 * serveur, seule horloge fiable pour mesurer l'âge d'une position (D11d).
 * La décision de réserver se prend toujours dans PostgreSQL ; Redis sert à l'affichage,
 * à la détection et aux gardes.
 */

export const cleTaxi = (serviceId: string) => `taxi:${serviceId}`;
export const cleLigne = (ligneId: string) => `taxis:ligne:${ligneId}`;
export const CLE_TAXIS_VUS = 'taxis:vus';
export const canalPosition = (serviceId: string) => `taxi:${serviceId}:position`;
export const cleResa = (reservationId: string) => `resa:${reservationId}`;

/** Le hash expire 5 min après la dernière position (étape 3) : la surveillance mesure les 3 min. */
export const DUREE_HASH_TAXI_S = 300;

export type EtatPosition = 'ok' | 'non_a_jour';

export interface EtatTaxi {
  serviceId: string;
  ligneId: string;
  lat: number;
  lon: number;
  vitesse: number;
  horodatage: number;
  lastSeen: number;
  abscisse: number;
  etatPosition: EtatPosition;
  /** RM-16 (6-C) : taxi en déviation imposée, exclu de la recherche. */
  deviation: boolean;
}

/** Charge de l'événement WebSocket « taxi:position » (D2d), aussi publiée sur le canal Redis. */
export interface PositionDiffusee {
  serviceId: string;
  lat: number;
  lon: number;
  vitesse: number;
  horodatage: number;
  recuLe: number;
  abscisse: number;
  etatPosition: EtatPosition;
}

export function versDiffusion(e: EtatTaxi): PositionDiffusee {
  return {
    serviceId: e.serviceId,
    lat: e.lat,
    lon: e.lon,
    vitesse: e.vitesse,
    horodatage: e.horodatage,
    recuLe: e.lastSeen,
    abscisse: e.abscisse,
    etatPosition: e.etatPosition,
  };
}

@Injectable()
export class EtatTaxiStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async lire(serviceId: string): Promise<EtatTaxi | null> {
    const h = await this.redis.hgetall(cleTaxi(serviceId));
    return analyser(serviceId, h);
  }

  async lirePlusieurs(serviceIds: string[]): Promise<Map<string, EtatTaxi>> {
    const res = new Map<string, EtatTaxi>();
    if (serviceIds.length === 0) return res;
    const p = this.redis.pipeline();
    serviceIds.forEach((id) => p.hgetall(cleTaxi(id)));
    const sorties = (await p.exec()) ?? [];
    sorties.forEach(([err, h], i) => {
      if (err) return;
      const e = analyser(serviceIds[i], h as Record<string, string>);
      if (e) res.set(serviceIds[i], e);
    });
    return res;
  }

  /** Fin de service ou changement de ligne : le taxi disparaît des positions vivantes. */
  async retirer(serviceId: string, ligneId: string): Promise<void> {
    await this.redis
      .multi()
      .zrem(cleLigne(ligneId), serviceId)
      .zrem(CLE_TAXIS_VUS, serviceId)
      .del(cleTaxi(serviceId))
      .exec();
  }

  /** Début de l'attente au point de prise en charge (séquence 08) ; null si pas commencée. */
  async debutAttente(reservationId: string): Promise<number | null> {
    const v = await this.redis.hget(cleResa(reservationId), 'attente_debut');
    return v === null ? null : Number(v);
  }
}

function analyser(serviceId: string, h: Record<string, string>): EtatTaxi | null {
  if (!h || !h.last_seen) return null;
  return {
    serviceId,
    ligneId: h.ligne_id,
    lat: Number(h.lat),
    lon: Number(h.lon),
    vitesse: Number(h.vitesse ?? 0),
    horodatage: Number(h.horodatage),
    lastSeen: Number(h.last_seen),
    abscisse: Number(h.abscisse),
    etatPosition: (h.etat_position as EtatPosition) ?? 'ok',
    deviation: h.deviation === '1',
  };
}

@Global()
@Module({ providers: [EtatTaxiStore], exports: [EtatTaxiStore] })
export class EtatTaxiModule {}
