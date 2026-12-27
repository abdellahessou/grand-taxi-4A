import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Compte, CompteursComptes, MotDePasseTemporaire as Mdp } from '../api/types';
import { useApi, useSession } from '../auth/session';
import { ChampRecherche } from '../commun/ChampRecherche';
import { useDiffere } from '../commun/differer';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { FiltreSegments } from '../commun/FiltreSegments';
import { jour, nomComplet, quantite, telephoneLisible } from '../commun/format';
import { Icone } from '../commun/Icone';
import { Identite } from '../commun/Identite';
import { MotDePasseTemporaire } from '../commun/MotDePasseTemporaire';
import { PastilleSuspension } from '../commun/Pastille';
import { useSuspension } from '../commun/suspension';
import { Tableau } from '../commun/Tableau';

type Role = Compte['role'];
type EtatCompte = 'tous' | 'actifs' | 'suspendus';

const ROLES: Record<Role, string> = {
  CLIENT: 'Client',
  CHAUFFEUR: 'Chauffeur',
  SUPPORT: 'Support',
  ADMIN: 'Administrateur',
};
const TYPES: Record<Role, string> = {
  CLIENT: 'Clients',
  CHAUFFEUR: 'Chauffeurs',
  SUPPORT: 'Support',
  ADMIN: 'Administrateurs',
};

/** Un numéro (chiffres, espaces, points, tirets) se cherche par téléphone, le reste par nom. */
export function criteres(saisie: string, role: Role | ''): Record<string, string> {
  const texte = saisie.trim();
  const numero = texte.replace(/[\s.\-()]/g, '');
  return {
    ...(texte && (/^\+?\d+$/.test(numero) ? { telephone: numero.slice(0, 20) } : { nom: texte })),
    ...(role && { role }),
  };
}

const adresse = (chemin: string, q: Record<string, string>) => {
  const p = new URLSearchParams(q).toString();
  return p ? `${chemin}?${p}` : chemin;
};

/**
 * EF-32 : recherche par nom ou téléphone, filtres, suspension et réactivation. Recherche, filtres
 * et compteurs sont faits par l'API : la liste s'arrête à 50 comptes, un tri dans le navigateur
 * en oublierait. Un compte ADMIN ne se suspend pas, ni son propre compte (refus de l'API).
 * 6-A : CIN masqué par l'API pour le SUPPORT (RM-21) ; mot de passe oublié d'un client ou d'un
 * chauffeur : le support génère un mot de passe temporaire (EF-59).
 */
export function PageComptes() {
  const api = useApi();
  const { utilisateur } = useSession();
  const qc = useQueryClient();
  const [saisie, setSaisie] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [etat, setEtat] = useState<EtatCompte>('tous');
  const recherche = criteres(useDiffere(saisie), role);
  const filtres = {
    ...recherche,
    ...(etat !== 'tous' && { suspendu: String(etat === 'suspendus') }),
  };
  const q = useQuery({
    queryKey: ['comptes', 'liste', filtres],
    queryFn: ({ signal }) => api.get<Compte[]>(adresse('/admin/utilisateurs', filtres), signal),
    placeholderData: keepPreviousData,
  });
  const compteurs = useQuery({
    queryKey: ['comptes', 'compteurs', recherche],
    queryFn: ({ signal }) =>
      api.get<CompteursComptes>(adresse('/admin/utilisateurs/compteurs', recherche), signal),
    placeholderData: keepPreviousData,
  });
  const suspension = useSuspension();
  const [genere, setGenere] = useState<(Mdp & { pour: string }) | null>(null);
  const reinitialiser = useMutation({
    mutationFn: (c: Compte) =>
      api.post<Mdp>(`/admin/utilisateurs/${c.id}/mot-de-passe-temporaire`),
    onSuccess: (r, c) => {
      setGenere({ ...r, pour: nomComplet(c) || telephoneLisible(c.telephone) });
      void qc.invalidateQueries({ queryKey: ['comptes'] });
    },
  });

  const n = compteurs.data;
  const filtree = saisie.trim() !== '' || role !== '' || etat !== 'tous';
  const total = n && { tous: n.total, actifs: n.actifs, suspendus: n.suspendus }[etat];
  function effacer() {
    setSaisie('');
    setRole('');
    setEtat('tous');
  }

  return (
    <section>
      <EnTetePage titre="Comptes">
        Rechercher un compte, le suspendre ou lui donner un nouveau mot de passe.
      </EnTetePage>
      <div className="filtres" role="search">
        <ChampRecherche libelle="Nom ou téléphone" valeur={saisie} surChangement={setSaisie} />
        <select
          aria-label="Type de compte"
          value={role}
          onChange={(e) => setRole(e.target.value as Role | '')}
        >
          <option value="">Tous les types</option>
          {(Object.keys(TYPES) as Role[]).map((r) => (
            <option key={r} value={r}>
              {TYPES[r]}
            </option>
          ))}
        </select>
        <FiltreSegments
          libelle="État du compte"
          valeur={etat}
          surChoix={setEtat}
          segments={[
            { valeur: 'tous', libelle: 'Tous', nombre: n?.total },
            { valeur: 'actifs', libelle: 'Actifs', nombre: n?.actifs },
            { valeur: 'suspendus', libelle: 'Suspendus', nombre: n?.suspendus },
          ]}
        />
        {filtree && (
          <button type="button" className="discret" onClick={effacer}>
            <Icone nom="fermer" />
            Effacer les filtres
          </button>
        )}
      </div>
      <ErreurAction erreur={suspension.erreur ?? reinitialiser.error} />
      {suspension.fenetre}
      {genere && (
        <MotDePasseTemporaire
          pour={genere.pour}
          motDePasse={genere.motDePasseTemporaire}
          expireLe={genere.expireLe}
          onFermer={() => setGenere(null)}
        />
      )}
      <Etat requete={q}>
        {q.data?.length === 0 && (
          <Vide titre="Aucun compte.">
            {filtree && 'Aucun compte ne correspond à la recherche et aux filtres.'}
          </Vide>
        )}
        {!!q.data?.length && (
          <Tableau
            className="comptes"
            aria-busy={q.isPlaceholderData}
            pied={
              total !== undefined && total > q.data.length
                ? `${quantite(q.data.length, 'compte affiché', 'comptes affichés')} sur ${total}, du plus récent au plus ancien. Précisez la recherche pour voir les autres.`
                : quantite(q.data.length, 'compte affiché', 'comptes affichés')
            }
          >
            <thead>
              <tr>
                <th>Compte</th>
                <th>Type</th>
                <th>CIN</th>
                <th>Créé le</th>
                <th>État</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((c) => {
                const soi = c.id === utilisateur?.id;
                const protege = c.role === 'ADMIN' || soi;
                // EF-59 : seulement les comptes des apps, jamais un compte du back-office.
                const reinitialisable = c.role === 'CLIENT' || c.role === 'CHAUFFEUR';
                return (
                  <tr key={c.id}>
                    <td className="principale">
                      <Identite personne={c} />
                    </td>
                    <td className="type">{ROLES[c.role]}</td>
                    <td className="cin" data-libelle="CIN">
                      {c.cin ?? (
                        <span className="discret">
                          {c.role === 'CHAUFFEUR' ? 'non renseigné' : 'sans objet'}
                        </span>
                      )}
                    </td>
                    <td className="cree">{jour(c.creeLe)}</td>
                    <td className="etat">
                      <PastilleSuspension suspendu={c.suspendu} />
                      {c.motDePasseTemporaire && (
                        <span className="detail">Mot de passe temporaire</span>
                      )}
                    </td>
                    <td className="actions">
                      <div className="boutons">
                        {!protege &&
                          (c.suspendu ? (
                            <button
                              type="button"
                              className="secondaire"
                              aria-label={`Réactiver ${c.telephone}`}
                              disabled={suspension.enCours}
                              onClick={() => suspension.reactiver(c.id)}
                            >
                              Réactiver
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="danger"
                              aria-label={`Suspendre ${c.telephone}`}
                              onClick={() => suspension.suspendre(c)}
                            >
                              Suspendre
                            </button>
                          ))}
                        {reinitialisable && (
                          <button
                            type="button"
                            className="discret"
                            aria-label={`Mot de passe temporaire pour ${c.telephone}`}
                            disabled={reinitialiser.isPending}
                            onClick={() => reinitialiser.mutate(c)}
                          >
                            <Icone nom="cle" />
                            Mot de passe
                          </button>
                        )}
                        {protege && !reinitialisable && (
                          <span className="discret">{soi ? 'Votre compte' : 'Compte protégé'}</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>
        )}
      </Etat>
    </section>
  );
}
