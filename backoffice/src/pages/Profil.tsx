import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Profil } from '../api/types';
import { useApi, useSession } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat } from '../commun/Etat';
import { dateHeure } from '../commun/format';
import { FormulaireMotDePasse } from '../commun/FormulaireMotDePasse';

const ROLES: Record<string, string> = { ADMIN: 'Administrateur', SUPPORT: 'Support' };

/**
 * 6-B : profil de l'ADMIN et du SUPPORT (GET /moi). Téléphone, rôle, date de création,
 * changement du mot de passe (PATCH /moi/mot-de-passe) et déconnexion. Le nombre de courses
 * de GET /moi vaut toujours 0 pour ces rôles : il n'est pas affiché.
 */
export function PageProfil() {
  const api = useApi();
  const { deconnecter } = useSession();
  const [message, setMessage] = useState<string | null>(null);
  const profil = useQuery({ queryKey: ['moi'], queryFn: () => api.get<Profil>('/moi') });

  return (
    <section>
      <EnTetePage titre="Mon profil" />
      <Etat requete={profil}>
        {profil.data && (
          <dl className="profil">
            {(profil.data.prenom || profil.data.nom) && (
              <>
                <dt>Nom</dt>
                <dd>{[profil.data.prenom, profil.data.nom].filter(Boolean).join(' ')}</dd>
              </>
            )}
            <dt>Téléphone</dt>
            <dd>{profil.data.telephone}</dd>
            <dt>Rôle</dt>
            <dd>{ROLES[profil.data.role] ?? profil.data.role}</dd>
            <dt>Compte créé le</dt>
            <dd>{dateHeure(profil.data.creeLe)}</dd>
          </dl>
        )}
      </Etat>
      <FormulaireMotDePasse
        onSucces={() => setMessage('Mot de passe changé. Vos autres sessions ont été fermées.')}
      />
      {message && <p role="status">{message}</p>}
      <button type="button" className="secondaire" onClick={() => void deconnecter()}>
        Se déconnecter
      </button>
    </section>
  );
}
