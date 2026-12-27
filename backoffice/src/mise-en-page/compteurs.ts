import { useQuery } from '@tanstack/react-query';
import type { Role } from '../api/client';
import type { CompteursSignalements, Echeance } from '../api/types';
import { useApi } from '../auth/session';

/**
 * Compteurs du menu : signalements ouverts et, pour l'ADMIN seulement, échéances proches ou
 * dépassées (la route des échéances est réservée à l'ADMIN : le SUPPORT ne l'appelle jamais).
 * Les clés sont celles des pages : une action faite dans une page met donc le menu à jour, et
 * l'ouverture d'une page ne double pas la requête. Un compteur en erreur est simplement absent.
 */
export function useCompteurs(role: Role): Record<string, number | undefined> {
  const api = useApi();
  const signalements = useQuery({
    queryKey: ['signalements', 'compteurs'],
    queryFn: () => api.get<CompteursSignalements>('/admin/signalements/compteurs'),
  });
  const echeances = useQuery({
    queryKey: ['echeances'],
    queryFn: () => api.get<Echeance[]>('/admin/echeances'),
    enabled: role === 'ADMIN',
  });
  return {
    '/signalements': signalements.data?.OUVERT,
    '/echeances': echeances.data?.length,
  };
}
