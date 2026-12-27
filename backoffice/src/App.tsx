import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import type { ClientApi } from './api/client';
import { PageMotDePasseImpose } from './auth/MotDePasseImpose';
import { PageConnexion } from './auth/PageConnexion';
import { FournisseurSession, useSession } from './auth/session';
import { Chargement } from './commun/Etat';
import { Cadre } from './mise-en-page/Cadre';
import { accueil, menuPour } from './mise-en-page/menu';
import { PageAnnulations } from './pages/Annulations';
import { PageChauffeurs } from './pages/Chauffeurs';
import { PageComptes } from './pages/Comptes';
import { PageEcheances } from './pages/Echeances';
import { PageEvaluations } from './pages/Evaluations';
import { PageLignes } from './pages/Lignes';
import { PageParametres } from './pages/Parametres';
import { PageProfil } from './pages/Profil';
import { PageSignalements } from './pages/Signalements';

// recharts pèse lourd : il n'est chargé qu'à l'ouverture des statistiques.
const PageStatistiques = lazy(() =>
  import('./pages/Statistiques').then((m) => ({ default: m.PageStatistiques })),
);

// Leaflet n'est chargé qu'à l'ouverture de la carte, comme dans la fiche d'une ligne.
const PageCarte = lazy(() => import('./pages/Carte').then((m) => ({ default: m.PageCarte })));

const PAGES: Record<string, React.ComponentType> = {
  '/chauffeurs': PageChauffeurs,
  '/carte': PageCarte,
  '/echeances': PageEcheances,
  '/lignes': PageLignes,
  '/parametres': PageParametres,
  '/statistiques': PageStatistiques,
  '/signalements': PageSignalements,
  '/comptes': PageComptes,
  '/evaluations': PageEvaluations,
  '/annulations': PageAnnulations,
  '/profil': PageProfil,
};

function Routage() {
  const { utilisateur } = useSession();
  if (!utilisateur) return <PageConnexion />;
  if (utilisateur.doitChangerMotDePasse) return <PageMotDePasseImpose />;
  return (
    <Routes>
      <Route element={<Cadre />}>
        {menuPour(utilisateur.role).map((e) => {
          const Page = PAGES[e.chemin]!;
          return (
            <Route
              key={e.chemin}
              path={e.chemin}
              element={
                <Suspense fallback={<Chargement />}>
                  <Page />
                </Suspense>
              }
            />
          );
        })}
        <Route path="*" element={<Navigate to={accueil(utilisateur.role)} replace />} />
      </Route>
    </Routes>
  );
}

export function App({ api }: { api: ClientApi }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <QueryClientProvider client={qc}>
      <FournisseurSession api={api}>
        <Routage />
      </FournisseurSession>
    </QueryClientProvider>
  );
}
