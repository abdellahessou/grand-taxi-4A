import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Role } from '../api/client';
import { useApi } from '../auth/session';
import { Confirmation } from './Confirmation';
import type { Personne } from './format';
import { Identite } from './Identite';

export type Cible = Personne & { id: string; role: Role };

/**
 * Suspendre révoque les refresh tokens, mais le jeton d'accès en cours reste valable jusqu'à sa
 * fin (15 minutes au plus, voir l'API) : la fenêtre ne promet pas une coupure immédiate.
 */
const EFFETS: Partial<Record<Role, string>> = {
  CLIENT: 'Le client ne pourra plus se connecter ni réserver.',
  CHAUFFEUR: 'Le chauffeur ne pourra plus se connecter ni recevoir de demandes.',
  SUPPORT: 'Cette personne ne pourra plus se connecter au back-office.',
};

/**
 * EF-32 : suspension avec confirmation et réactivation directe, les mêmes dans Comptes,
 * Signalements et Annulations répétées, pour l'ADMIN et le SUPPORT.
 */
export function useSuspension() {
  const api = useApi();
  const qc = useQueryClient();
  const [cible, setCible] = useState<Cible | null>(null);
  const m = useMutation({
    mutationFn: (v: { id: string; suspendu: boolean }) =>
      api.patch(`/admin/utilisateurs/${v.id}/suspension`, { suspendu: v.suspendu }),
    onSuccess: () => {
      setCible(null);
      for (const cle of ['comptes', 'signalements', 'annulations', 'chauffeurs']) {
        void qc.invalidateQueries({ queryKey: [cle] });
      }
    },
  });
  return {
    suspendre: (c: Cible) => {
      m.reset();
      setCible(c);
    },
    reactiver: (id: string) => m.mutate({ id, suspendu: false }),
    enCours: m.isPending,
    /** Erreur d'une réactivation ; celle d'une suspension s'affiche dans la fenêtre. */
    erreur: cible ? null : m.error,
    fenetre: cible && (
      <Confirmation
        titre={cible.role === 'CHAUFFEUR' ? 'Suspendre ce chauffeur ?' : 'Suspendre ce compte ?'}
        texte={`${EFFETS[cible.role] ?? ''} Un accès déjà ouvert s'arrête en 15 minutes au plus. Vous pourrez réactiver le compte à tout moment.`}
        action="Suspendre le compte"
        enCours={m.isPending}
        erreur={m.error}
        surConfirmer={() => m.mutate({ id: cible.id, suspendu: true })}
        surFermer={() => setCible(null)}
      >
        <Identite personne={cible} />
      </Confirmation>
    ),
  };
}
