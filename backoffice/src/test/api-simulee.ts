import { ClientApi, type StockageSession, type Utilisateur } from '../api/client';

/**
 * D6 a : API simulée sans msw. Chaque route « MÉTHODE /chemin » répond par une fonction ;
 * les appels sont gardés pour vérifier ce que l'écran a envoyé.
 */
export interface Appel {
  methode: string;
  chemin: string;
  corps: unknown;
  auth: string | null;
}

type Reponse = { statut?: number; corps?: unknown };
type Gestionnaire = (a: Appel) => Reponse | Promise<Reponse>;

export class ApiSimulee {
  appels: Appel[] = [];
  routes = new Map<string, Gestionnaire>();

  /**
   * Une fonction, une réponse { statut, corps } (objet qui a la clé statut), ou un corps JSON
   * servi avec 200.
   */
  sur(route: string, g: Gestionnaire | Reponse | unknown): this {
    const estReponse = typeof g === 'object' && g !== null && 'statut' in g;
    this.routes.set(
      route,
      typeof g === 'function'
        ? (g as Gestionnaire)
        : estReponse
          ? () => g as Reponse
          : () => ({ corps: g }),
    );
    return this;
  }

  fetch: typeof fetch = async (entree, init) => {
    const url = new URL(String(entree), 'http://localhost');
    const methode = init?.method ?? 'GET';
    const chemin = url.pathname.replace(/^\/api/, '') + url.search;
    const entetes = (init?.headers ?? {}) as Record<string, string>;
    const a: Appel = {
      methode,
      chemin,
      corps: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: entetes.Authorization ?? null,
    };
    this.appels.push(a);
    const g = this.routes.get(`${methode} ${chemin}`) ?? this.routes.get(`${methode} ${url.pathname.replace(/^\/api/, '')}`);
    if (!g) return new Response(JSON.stringify({ message: `non simulé : ${methode} ${chemin}` }), { status: 404 });
    const r = await g(a);
    const statut = r.statut ?? 200;
    return new Response(r.corps === undefined || statut === 204 ? null : JSON.stringify(r.corps), { status: statut });
  };

  appelsA(methode: string, debut: string) {
    return this.appels.filter((a) => a.methode === methode && a.chemin.startsWith(debut));
  }
}

export function stockageMemoire(initial: string | null = null): StockageSession & { valeur: string | null } {
  return {
    valeur: initial,
    lire() {
      return this.valeur;
    },
    ecrire(v) {
      this.valeur = v;
    },
  };
}

export const ADMIN: Utilisateur = { id: 'u-admin', telephone: '0600000001', role: 'ADMIN' };
export const SUPPORT: Utilisateur = { id: 'u-support', telephone: '0600000002', role: 'SUPPORT' };

/** Client déjà connecté (refresh en sessionStorage), qui obtiendra un jeton d'accès au premier appel. */
export function clientConnecte(sim: ApiSimulee, u: Utilisateur) {
  sim.sur('POST /auth/rafraichir', { acces: 'acces-1', refresh: 'refresh-2' });
  return new ClientApi(
    sim.fetch,
    stockageMemoire(JSON.stringify({ refresh: 'refresh-1', utilisateur: u })),
  );
}
