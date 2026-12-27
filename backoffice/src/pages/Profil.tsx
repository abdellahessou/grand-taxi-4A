import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Profil } from '../api/types';
import { useApi, useSession } from '../auth/session';
import { Avatar, initiales } from '../commun/Avatar';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat } from '../commun/Etat';
import { jour, nomComplet, telephoneLisible } from '../commun/format';
import { FormulaireMotDePasse } from '../commun/FormulaireMotDePasse';
import { Icone } from '../commun/Icone';

const ROLES: Record<string, { nom: string; acces: string }> = {
  ADMIN: { nom: 'Administrateur', acces: 'Accès à toutes les pages' },
  SUPPORT: { nom: 'Support', acces: 'Accès aux pages de modération' },
};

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

  const p = profil.data;
  const role = p && (ROLES[p.role] ?? { nom: p.role, acces: '' });
  const nom = p && (nomComplet(p) || role!.nom);

  return (
    <section>
      <EnTetePage titre="Mon profil">Vos informations et votre mot de passe.</EnTetePage>
      <div className="profil">
        <div className="carte">
          <Etat requete={profil}>
            {p && (
              <>
                <div className="qui">
                  <Avatar jaune texte={initiales(p.prenom, p.nom) || role!.nom.charAt(0)} />
                  <div>
                    <h2>{nom}</h2>
                    <span className="aide">{role!.acces}</span>
                  </div>
                </div>
                <dl>
                  <div>
                    <dt>Téléphone</dt>
                    <dd>{telephoneLisible(p.telephone)}</dd>
                  </div>
                  <div>
                    <dt>Compte créé le</dt>
                    <dd>{jour(p.creeLe)}</dd>
                  </div>
                  <div>
                    <dt>Rôle</dt>
                    <dd>{role!.nom}</dd>
                  </div>
                </dl>
              </>
            )}
          </Etat>
          <button type="button" className="secondaire" onClick={() => void deconnecter()}>
            <Icone nom="deconnexion" />
            Se déconnecter
          </button>
        </div>
        <div className="carte">
          <FormulaireMotDePasse
            onSucces={() => setMessage('Mot de passe changé. Vos autres sessions ont été fermées.')}
          >
            <h2>Changer le mot de passe</h2>
          </FormulaireMotDePasse>
          {message && (
            <p role="status" className="reussite">
              <Icone nom="valide" />
              {message}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
