import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import Redis from 'ioredis';
import { CLE_EXPIRATIONS } from '../../src/reservations/reservations.service';
import { Compte, Points, Taxi } from './fixtures';

export interface ResultatTour {
  crees: number;
  refus409: number;
  autres: number[];
  placesAccordees: number;
  surreservations: number;
  compteursCoherents: boolean;
}

/**
 * ENF-01 : un taxi avec une seule place libre, N clients qui envoient POST /reservations
 * au même instant (vraies requêtes HTTP sur l'API démarrée). Surréservation = places
 * accordées au-delà de la place libre. Attendu : 1 création, N − 1 refus 409, 0 surréservation.
 */
export async function tourDernierePlace(
  urlApi: string,
  pool: Pool,
  redis: Redis,
  taxi: Taxi,
  clients: Compte[],
  points: Points,
): Promise<ResultatTour> {
  // Remise à zéro : capacité − 1 places occupées, aucune réservation.
  const anciennes = await pool.query<{ id: string }>(
    'DELETE FROM reservation WHERE service_id = $1 RETURNING id',
    [taxi.serviceId],
  );
  if (anciennes.rows.length > 0) {
    await redis.zrem(CLE_EXPIRATIONS, ...anciennes.rows.map((r) => r.id));
  }
  await pool.query(
    'UPDATE service_taxi SET places_occupees = capacite - 1, places_reservees = 0 WHERE id = $1',
    [taxi.serviceId],
  );

  const statuts = await Promise.all(
    clients.map(async (c) => {
      const r = await fetch(`${urlApi}/reservations`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.jeton}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId: taxi.serviceId,
          nbPlaces: 1,
          priseEnCharge: points.pec,
          depose: points.depose,
          cleIdempotence: randomUUID(),
        }),
      });
      await r.arrayBuffer();
      return r.status;
    }),
  );

  const actives = await pool.query<{ n: number }>(
    `SELECT coalesce(sum(nb_places), 0)::int AS n FROM reservation
      WHERE service_id = $1 AND etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')`,
    [taxi.serviceId],
  );
  const s = await pool.query<{
    capacite: number;
    places_occupees: number;
    places_reservees: number;
  }>('SELECT capacite, places_occupees, places_reservees FROM service_taxi WHERE id = $1', [
    taxi.serviceId,
  ]);
  const placesAccordees = actives.rows[0].n;
  const svc = s.rows[0];
  return {
    crees: statuts.filter((x) => x === 201).length,
    refus409: statuts.filter((x) => x === 409).length,
    autres: statuts.filter((x) => x !== 201 && x !== 409),
    placesAccordees,
    surreservations: Math.max(0, placesAccordees - 1),
    compteursCoherents:
      svc.places_reservees === placesAccordees &&
      svc.places_occupees + svc.places_reservees <= svc.capacite,
  };
}
