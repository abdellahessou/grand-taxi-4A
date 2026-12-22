import type Redis from 'ioredis';
import type { Pool } from 'pg';
import { io, Socket } from 'socket.io-client';
import { cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { INTERVALLE_MIN_MS } from '../../src/temps-reel/regles';
import type { Compte, Taxi } from './fixtures';

/*
 * Aides des tests qui ouvrent de vraies connexions socket.io (6-D). Les écouteurs posés juste
 * après ouvrir() ne ratent aucun événement, même ceux émis par le serveur à la connexion.
 */

export const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export function ouvrir(url: string, c: Compte): Socket {
  return io(url, {
    auth: { token: c.jeton },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
}

/** Attend la connexion, puis laisse le serveur placer la connexion dans ses salles. */
export async function connecte(s: Socket): Promise<Socket> {
  await new Promise<void>((ok, ko) => {
    s.once('connect', () => ok());
    s.once('connect_error', (e) => ko(e));
  });
  await pause(100);
  return s;
}

export function attendre<T>(
  s: Socket,
  evenement: string,
  filtre: (d: T) => boolean = () => true,
  ms = 3000,
): Promise<T> {
  return new Promise((ok, ko) => {
    const f = (d: T) => {
      if (!filtre(d)) return;
      clearTimeout(minuterie);
      s.off(evenement, f);
      ok(d);
    };
    const minuterie = setTimeout(() => {
      s.off(evenement, f);
      ko(new Error(`« ${evenement} » non reçu en ${ms} ms`));
    }, ms);
    s.on(evenement, f);
  });
}

/** Note tous les événements reçus : [nom, charge]. */
export function toutNoter(s: Socket): [string, unknown][] {
  const recus: [string, unknown][] = [];
  s.onAny((nom: string, donnees: unknown) => recus.push([nom, donnees]));
  return recus;
}

let dernierHorodatage = 0;

/** Position du taxi à l'abscisse m de sa ligne (décalée de decalageLat degrés vers le nord). */
export async function envoyerPosition(
  s: Socket,
  pool: Pool,
  redis: Redis,
  taxi: Taxi,
  m: number,
  decalageLat = 0,
): Promise<unknown> {
  // Au plus une position par seconde (D6d) : on recule last_seen au lieu d'attendre.
  const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
  if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  dernierHorodatage = Math.max(Date.now(), dernierHorodatage + 1);
  const r = await pool.query<{ lon: number; lat: number }>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [taxi.ligneId, m],
  );
  return s.timeout(5000).emitWithAck('position', {
    lon: r.rows[0].lon,
    lat: r.rows[0].lat + decalageLat,
    vitesse: 0,
    horodatage: dernierHorodatage,
  });
}
