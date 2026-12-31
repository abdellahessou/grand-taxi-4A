import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';
import type { Point } from '../reservations/reservations.service';

/*
 * EF-86 : clients qui cherchent un taxi, dans Redis seulement.
 *   attente:{clientId}   texte JSON (Attente), effacé seul après attente_client_s sans renouvellement
 *   attentes             ZSET   membre = clientId, score = échéance (ms) : la liste sans SCAN
 * Rien n'est écrit dans PostgreSQL : une position n'a pas à survivre à la recherche du client
 * (loi 09-08), et une app fermée ne peut pas prévenir le serveur. L'expiration de Redis s'en charge.
 */
export const cleAttente = (clientId: string) => `attente:${clientId}`;
export const CLE_ATTENTES = 'attentes';

export interface Attente {
  /** Identifiant tiré au hasard, donné au chauffeur à la place de l'identifiant du client. */
  id: string;
  clientId: string;
  nbPlaces: number;
  position: Point;
  destination: Point;
  /** Début de l'attente (ms), gardé aux renouvellements. */
  depuis: number;
}

@Injectable()
export class AttenteStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /**
   * Crée l'attente ou la renouvelle pour dureeS secondes. L'identifiant ne change pas tant que la
   * destination et le nombre de places restent les mêmes ; s'ils changent, il est renouvelé, pour
   * qu'un chauffeur ne propose pas une course sur des informations dépassées.
   */
  async poser(
    clientId: string,
    d: Pick<Attente, 'nbPlaces' | 'position' | 'destination'>,
    dureeS: number,
  ): Promise<Attente> {
    const avant = await this.duClient(clientId);
    const meme = avant !== null && memeDemande(avant, d);
    const attente: Attente = {
      id: meme ? avant.id : randomUUID(),
      clientId,
      nbPlaces: d.nbPlaces,
      position: { lon: d.position.lon, lat: d.position.lat },
      destination: { lon: d.destination.lon, lat: d.destination.lat },
      depuis: meme ? avant.depuis : Date.now(),
    };
    await this.redis
      .multi()
      .set(cleAttente(clientId), JSON.stringify(attente), 'EX', dureeS)
      .zadd(CLE_ATTENTES, Date.now() + dureeS * 1000, clientId)
      .exec();
    return attente;
  }

  /** Renvoie true si le client attendait. */
  async retirer(clientId: string): Promise<boolean> {
    const r = await this.redis
      .multi()
      .del(cleAttente(clientId))
      .zrem(CLE_ATTENTES, clientId)
      .exec();
    return r?.[0][1] === 1;
  }

  async duClient(clientId: string): Promise<Attente | null> {
    const v = await this.redis.get(cleAttente(clientId));
    return v === null ? null : (JSON.parse(v) as Attente);
  }

  /** Toutes les attentes en cours. Les entrées échues de l'index sont retirées au passage. */
  async lister(): Promise<Attente[]> {
    await this.redis.zremrangebyscore(CLE_ATTENTES, '-inf', Date.now());
    const clients = await this.redis.zrange(CLE_ATTENTES, 0, -1);
    if (clients.length === 0) return [];
    const valeurs = await this.redis.mget(...clients.map(cleAttente));
    return valeurs.flatMap((v) => (v === null ? [] : [JSON.parse(v) as Attente]));
  }
}

export function memeDemande(
  a: Pick<Attente, 'nbPlaces' | 'destination'>,
  b: Pick<Attente, 'nbPlaces' | 'destination'>,
): boolean {
  return (
    a.nbPlaces === b.nbPlaces &&
    a.destination.lon === b.destination.lon &&
    a.destination.lat === b.destination.lat
  );
}
