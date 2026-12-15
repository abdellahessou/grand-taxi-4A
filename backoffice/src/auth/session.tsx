import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ClientApi, Utilisateur } from '../api/client';

/** Session du back-office : le client API et l'utilisateur connecté (ADMIN ou SUPPORT). */
interface Session {
  api: ClientApi;
  utilisateur: Utilisateur | null;
  connecter(telephone: string, motDePasse: string): Promise<void>;
  deconnecter(): Promise<void>;
}

const ContexteSession = createContext<Session | null>(null);

export function FournisseurSession({ api, children }: { api: ClientApi; children: ReactNode }) {
  const [utilisateur, setUtilisateur] = useState<Utilisateur | null>(api.utilisateur);
  // Un refresh refusé (compte suspendu, session révoquée) ramène à l'écran de connexion.
  useEffect(() => api.ecouterSessionPerdue(() => setUtilisateur(null)), [api]);

  const connecter = useCallback(
    async (telephone: string, motDePasse: string) => {
      setUtilisateur(await api.connecter(telephone, motDePasse));
    },
    [api],
  );
  const deconnecter = useCallback(async () => {
    await api.deconnecter();
    setUtilisateur(null);
  }, [api]);

  const valeur = useMemo(
    () => ({ api, utilisateur, connecter, deconnecter }),
    [api, utilisateur, connecter, deconnecter],
  );
  return <ContexteSession.Provider value={valeur}>{children}</ContexteSession.Provider>;
}

export function useSession(): Session {
  const s = useContext(ContexteSession);
  if (!s) throw new Error('useSession hors de FournisseurSession');
  return s;
}

export const useApi = () => useSession().api;
