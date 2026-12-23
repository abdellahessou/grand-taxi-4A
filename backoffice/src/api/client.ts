/**
 * Client HTTP du back-office (5D). fetch est injecté pour les tests (D6 a).
 *
 * D3 a : le jeton d'accès reste en mémoire ; le refresh est gardé en sessionStorage, pour
 * survivre à un rechargement de la page et disparaître à la fermeture de l'onglet. Un 401
 * déclenche un seul rafraîchissement, partagé par toutes les requêtes en attente ; s'il
 * échoue, la session est perdue et l'écran de connexion revient.
 */

export type Role = 'CLIENT' | 'CHAUFFEUR' | 'ADMIN' | 'SUPPORT';

export interface Utilisateur {
  id: string;
  telephone: string;
  role: Role;
  /**
   * P5 (6-B) : vrai tant que le mot de passe temporaire n'a pas été remplacé (EF-51). Seul
   * l'écran de changement est alors montré : l'API refuse tout le reste (403
   * MOT_DE_PASSE_A_CHANGER).
   */
  doitChangerMotDePasse?: boolean;
}

interface Jetons {
  acces: string;
  refresh: string;
}

export class ErreurApi extends Error {
  constructor(
    message: string,
    readonly statut: number | null,
    /** 6-B : code métier de l'API (SERVICES_OUVERTS, LIGNE_UTILISEE, MOT_DE_PASSE_A_CHANGER…). */
    readonly code?: string,
    /** 6-B : corps complet de la réponse d'erreur (liste des services ouverts, par exemple). */
    readonly corps?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ErreurApi';
  }
}

/** Ce que le navigateur garde d'une session (sessionStorage, D3 a). */
export interface StockageSession {
  lire(): string | null;
  ecrire(valeur: string | null): void;
}

export const CLE_SESSION = 'grandtaxi.backoffice.session';

export const stockageNavigateur: StockageSession = {
  lire: () => sessionStorage.getItem(CLE_SESSION),
  ecrire: (v) => (v === null ? sessionStorage.removeItem(CLE_SESSION) : sessionStorage.setItem(CLE_SESSION, v)),
};

interface SessionGardee {
  refresh: string;
  utilisateur: Utilisateur;
}

/** Erreur construite à partir d'une réponse NestJS ({ message: string | string[], code? }). */
async function erreurDe(r: Response): Promise<ErreurApi> {
  let corps: { message?: string | string[]; code?: string } | undefined;
  try {
    corps = (await r.json()) as typeof corps;
  } catch {
    // Corps vide ou non JSON.
  }
  const m = corps?.message;
  const message = Array.isArray(m) ? m.join(' · ') : m || `Erreur ${r.status}`;
  return new ErreurApi(message, r.status, corps?.code, corps as Record<string, unknown> | undefined);
}

export class ClientApi {
  private acces: string | null = null;
  private refresh: string | null = null;
  private enCours: Promise<boolean> | null = null;
  utilisateur: Utilisateur | null = null;
  private ecouteurs = new Set<() => void>();
  private ecouteursMdp = new Set<() => void>();

  /** P5 : prévient quand l'API exige le changement du mot de passe temporaire. */
  ecouterMotDePasseAChanger(f: () => void): () => void {
    this.ecouteursMdp.add(f);
    return () => this.ecouteursMdp.delete(f);
  }

  /** Prévient quand la session est perdue (refresh refusé) ; renvoie de quoi se désabonner. */
  ecouterSessionPerdue(f: () => void): () => void {
    this.ecouteurs.add(f);
    return () => this.ecouteurs.delete(f);
  }

  constructor(
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
    private readonly stockage: StockageSession = stockageNavigateur,
    private readonly base = '/api',
  ) {
    const brut = this.stockage.lire();
    if (brut) {
      try {
        const s = JSON.parse(brut) as SessionGardee;
        this.refresh = s.refresh;
        this.utilisateur = s.utilisateur;
      } catch {
        this.stockage.ecrire(null);
      }
    }
  }

  get connecte(): boolean {
    return this.utilisateur !== null;
  }

  private garder(j: Jetons, u: Utilisateur) {
    this.acces = j.acces;
    this.refresh = j.refresh;
    this.utilisateur = u;
    this.stockage.ecrire(JSON.stringify({ refresh: j.refresh, utilisateur: u } satisfies SessionGardee));
  }

  oublier() {
    this.acces = null;
    this.refresh = null;
    this.utilisateur = null;
    this.stockage.ecrire(null);
  }

  private async envoyer(
    methode: string,
    chemin: string,
    corps?: unknown,
    signal?: AbortSignal,
  ): Promise<Response> {
    const entetes: Record<string, string> = {};
    if (corps !== undefined) entetes['Content-Type'] = 'application/json';
    if (this.acces) entetes.Authorization = `Bearer ${this.acces}`;
    try {
      return await this.fetchFn(`${this.base}${chemin}`, {
        method: methode,
        headers: entetes,
        body: corps === undefined ? undefined : JSON.stringify(corps),
        signal,
      });
    } catch {
      throw new ErreurApi('API injoignable : vérifiez la connexion', null);
    }
  }

  /** Un seul rafraîchissement à la fois ; vrai si un nouveau jeton d'accès est disponible. */
  private rafraichir(): Promise<boolean> {
    if (!this.refresh) return Promise.resolve(false);
    this.enCours ??= (async () => {
      try {
        const r = await this.envoyer('POST', '/auth/rafraichir', { refreshToken: this.refresh });
        if (!r.ok) return false;
        const j = (await r.json()) as Jetons;
        this.garder(j, this.utilisateur!);
        return true;
      } catch {
        return false;
      } finally {
        this.enCours = null;
      }
    })();
    return this.enCours;
  }

  /**
   * Requête authentifiée ; renvoie le corps JSON, ou null pour une réponse vide (204).
   * 6-D : signal permet d'abandonner une requête restée sans réponse.
   */
  async requete<T>(
    methode: string,
    chemin: string,
    corps?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    if (!this.acces && this.refresh) await this.rafraichir();
    let r = await this.envoyer(methode, chemin, corps, signal);
    if (r.status === 401 && this.refresh) {
      if (await this.rafraichir()) {
        r = await this.envoyer(methode, chemin, corps, signal);
      } else {
        this.oublier();
        this.ecouteurs.forEach((f) => f());
        throw new ErreurApi('Session expirée : reconnectez-vous', 401);
      }
    }
    if (!r.ok) {
      const e = await erreurDe(r);
      if (e.code === 'MOT_DE_PASSE_A_CHANGER' && this.utilisateur) {
        this.garderUtilisateur({ ...this.utilisateur, doitChangerMotDePasse: true });
        this.ecouteursMdp.forEach((f) => f());
      }
      throw e;
    }
    const texte = await r.text();
    return (texte ? JSON.parse(texte) : null) as T;
  }

  get = <T>(chemin: string, signal?: AbortSignal) =>
    this.requete<T>('GET', chemin, undefined, signal);
  post = <T>(chemin: string, corps?: unknown) => this.requete<T>('POST', chemin, corps);
  patch = <T>(chemin: string, corps: unknown) => this.requete<T>('PATCH', chemin, corps);
  put = <T>(chemin: string, corps: unknown) => this.requete<T>('PUT', chemin, corps);
  supprimer = <T>(chemin: string) => this.requete<T>('DELETE', chemin);

  /** Met à jour l'utilisateur gardé (sessionStorage) sans toucher aux jetons. */
  private garderUtilisateur(u: Utilisateur) {
    this.utilisateur = u;
    if (this.refresh) {
      this.stockage.ecrire(JSON.stringify({ refresh: this.refresh, utilisateur: u } satisfies SessionGardee));
    }
  }

  /**
   * 6-B : PATCH /moi/mot-de-passe. L'API révoque tous les refresh tokens du compte et renvoie
   * une nouvelle paire de jetons : elle remplace l'ancienne, sinon le prochain rafraîchissement
   * échouerait et la session serait perdue. Le drapeau du mot de passe temporaire tombe.
   */
  async changerMotDePasse(ancien: string, nouveau: string): Promise<Utilisateur> {
    const r = await this.requete<{ jetons: Jetons }>('PATCH', '/moi/mot-de-passe', { ancien, nouveau });
    const { doitChangerMotDePasse: _leve, ...u } = this.utilisateur!;
    void _leve;
    this.garder(r.jetons, u);
    return u;
  }

  /**
   * Connexion réservée à ADMIN et SUPPORT. Un autre rôle est refusé et son refresh révoqué
   * tout de suite, comme dans les apps mobiles (5A).
   */
  async connecter(telephone: string, motDePasse: string): Promise<Utilisateur> {
    const r = await this.envoyer('POST', '/auth/connexion', { telephone, motDePasse });
    if (!r.ok) throw await erreurDe(r);
    const corps = (await r.json()) as {
      utilisateur: Utilisateur;
      jetons: Jetons;
      doitChangerMotDePasse?: boolean;
    };
    if (corps.utilisateur.role !== 'ADMIN' && corps.utilisateur.role !== 'SUPPORT') {
      await this.envoyer('POST', '/auth/deconnexion', { refreshToken: corps.jetons.refresh }).catch(() => undefined);
      throw new ErreurApi(
        `Ce compte est un compte ${corps.utilisateur.role === 'CHAUFFEUR' ? 'chauffeur' : 'client'} : le back-office est réservé à l'administration et au support.`,
        403,
      );
    }
    const u: Utilisateur = corps.doitChangerMotDePasse
      ? { ...corps.utilisateur, doitChangerMotDePasse: true }
      : corps.utilisateur;
    this.garder(corps.jetons, u);
    return u;
  }

  async deconnecter(): Promise<void> {
    const refresh = this.refresh;
    this.oublier();
    if (refresh) await this.envoyer('POST', '/auth/deconnexion', { refreshToken: refresh }).catch(() => undefined);
  }
}
