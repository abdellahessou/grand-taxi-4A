import { io, Socket } from 'socket.io-client';
import { Identite } from './comptes';

/** Appels REST et WebSocket du simulateur, comme les ferait une vraie app. */

export interface Reponse<T> {
  statut: number;
  corps: T;
}

export class Api {
  constructor(readonly url: string) {}

  async appel<T = Record<string, unknown>>(
    methode: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    chemin: string,
    qui: Identite,
    corps?: unknown,
  ): Promise<Reponse<T>> {
    const r = await fetch(`${this.url}${chemin}`, {
      method: methode,
      headers: {
        Authorization: `Bearer ${await qui.jeton()}`,
        ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : null) as T };
  }

  /**
   * Connexion WebSocket authentifiée (D3d) qui se maintient seule :
   * - coupure réseau : reconnexion automatique de socket.io (1, 2, 4 s…, ENF-06) ;
   * - jeton expiré (« jeton:expire », fermeture par le serveur) ou refusé : nouveau jeton,
   *   puis reconnexion, comme le fera l'app après POST /auth/rafraichir.
   */
  socket(qui: Identite): Socket {
    const s = io(this.url, {
      transports: ['websocket'],
      auth: (cb) => {
        qui
          .jeton()
          .then((token) => cb({ token }))
          .catch(() => cb({}));
      },
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
    });
    s.on('jeton:expire', () => qui.oublier());
    s.on('disconnect', (raison) => {
      if (raison === 'io server disconnect') {
        qui.oublier();
        setTimeout(() => s.connect(), 500);
      }
    });
    s.on('connect_error', (err) => {
      if (err.message === 'Jeton invalide ou expiré') {
        qui.oublier();
        setTimeout(() => s.connect(), 1000);
      }
    });
    return s;
  }
}

export function attendreConnexion(s: Socket, ms = 5000): Promise<void> {
  if (s.connected) return Promise.resolve();
  return new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new Error('WebSocket : pas de connexion')), ms);
    s.once('connect', () => {
      clearTimeout(t);
      ok();
    });
  });
}

export const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
