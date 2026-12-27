import type { ReactNode } from 'react';
import { LIBELLES_STATUT } from './format';
import { Icone, type NomIcone } from './Icone';

export type Ton = 'succes' | 'attente' | 'refus' | 'info' | 'neutre';

const ICONES: Record<Ton, NomIcone> = {
  succes: 'valide',
  attente: 'attente',
  refus: 'interdit',
  info: 'info',
  neutre: 'info',
};

/** État affiché avec une icône et un texte : la couleur seule ne suffit jamais. */
export function Pastille({ ton, icone, children }: { ton: Ton; icone?: NomIcone; children: ReactNode }) {
  return (
    <span className={`pastille ${ton}`}>
      <Icone nom={icone ?? ICONES[ton]} taille={13} />
      {children}
    </span>
  );
}

const STATUTS: Record<string, { ton: Ton; icone?: NomIcone }> = {
  VALIDE: { ton: 'succes' },
  TRAITE: { ton: 'succes' },
  EN_ATTENTE: { ton: 'attente' },
  OUVERT: { ton: 'attente' },
  REFUSE: { ton: 'refus', icone: 'fermer' },
  CLASSE: { ton: 'neutre' },
};

/** Statut renvoyé par l'API (dossier d'un chauffeur, signalement). */
export function PastilleStatut({ statut }: { statut: string }) {
  return (
    <Pastille {...(STATUTS[statut] ?? { ton: 'neutre' })}>{LIBELLES_STATUT[statut] ?? statut}</Pastille>
  );
}

/** État d'un compte : actif ou suspendu. */
export const PastilleSuspension = ({ suspendu }: { suspendu: boolean }) =>
  suspendu ? <Pastille ton="refus">Suspendu</Pastille> : <Pastille ton="succes">Actif</Pastille>;
