import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { ChauffeurDossier, StatutValidation } from '../api/types';
import { useApi } from '../auth/session';
import { Avatar, initiales } from '../commun/Avatar';
import { ChampRecherche } from '../commun/ChampRecherche';
import { Confirmation } from '../commun/Confirmation';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { FiltreSegments } from '../commun/FiltreSegments';
import { jour, nomComplet, quantite, sansAccents, telephoneLisible } from '../commun/format';
import { Icone } from '../commun/Icone';
import { ListeDetail } from '../commun/ListeDetail';
import { Pastille, PastilleStatut } from '../commun/Pastille';
import { NouveauChauffeur } from './NouveauChauffeur';

type Objet = 'chauffeurs' | 'vehicules' | 'agrements';

/** Pièce à valider ou à refuser. [nom] complète « Valider … » et « Refuser … ». */
interface Piece {
  objet: Objet;
  id: string;
  statut: StatutValidation;
  nom: string;
}

/** Recherche par nom (sans accents), téléphone, CIN ou numéro de taxi. */
export function correspond(c: ChauffeurDossier, saisie: string): boolean {
  const texte = sansAccents(saisie.trim()).replace(/\s+/g, ' ');
  if (!texte) return true;
  // Un numéro se tape avec ou sans espaces, et sous sa forme nationale (06…) ou internationale.
  const colle = texte.replace(/[\s.-]/g, '');
  const telephone = c.telephone.replace(/^\+212/, '0');
  return (
    sansAccents(`${c.prenom ?? ''} ${c.nom ?? ''} ${c.prenom ?? ''}`).includes(texte) ||
    c.telephone.includes(colle) ||
    telephone.includes(colle) ||
    sansAccents(c.cin ?? '').includes(colle) ||
    c.vehicules.some((v) => sansAccents(v.numeroTaxi) === colle)
  );
}

const taxis = (c: ChauffeurDossier) =>
  c.vehicules.length > 0
    ? `Taxi ${c.vehicules.map((v) => v.numeroTaxi).join(', ')}`
    : 'Aucun véhicule';

/**
 * EF-27 / RM-14 : le chauffeur, chacun de ses véhicules et chaque agrément sont validés
 * séparément. Un chauffeur ne peut ouvrir un service qu'avec les trois au statut Validé.
 * 6-A (RM-19) : les comptes sont créés ici par l'ADMIN, déjà validés. Le CIN est affiché en
 * entier : la page est réservée à l'ADMIN. L'API renvoie tous les dossiers, sans limite : la
 * recherche et les compteurs peuvent donc se faire ici sans rien oublier.
 */
export function PageChauffeurs() {
  const api = useApi();
  const qc = useQueryClient();
  const [filtre, setFiltre] = useState<StatutValidation | 'TOUS'>('TOUS');
  const [recherche, setRecherche] = useState('');
  const [creation, setCreation] = useState(false);
  const [aRefuser, setARefuser] = useState<Piece | null>(null);
  const q = useQuery({
    queryKey: ['chauffeurs'],
    queryFn: () => api.get<ChauffeurDossier[]>('/admin/chauffeurs'),
  });
  const statut = useMutation({
    mutationFn: (v: { objet: Objet; id: string; statut: StatutValidation }) =>
      api.patch(`/admin/${v.objet}/${v.id}/statut`, { statut: v.statut }),
    onSuccess: async (_, v) => {
      setARefuser(null);
      await qc.invalidateQueries({ queryKey: ['chauffeurs'] });
      // Le bouton utilisé a disparu : le focus passe à celui qui reste pour la même pièce.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          document.getElementById(`piece-${v.id}`)?.querySelector('button')?.focus();
        }
      });
    },
  });

  const trouves = (q.data ?? []).filter((c) => correspond(c, recherche));
  const visibles = trouves.filter((c) => filtre === 'TOUS' || c.statut === filtre);
  const nombre = (s: StatutValidation) => q.data && trouves.filter((c) => c.statut === s).length;

  const boutons = (p: Piece, libelle = '') => (
    <div className="actions" id={`piece-${p.id}`}>
      {p.statut !== 'REFUSE' && (
        <button
          type="button"
          className="danger"
          aria-label={`Refuser ${p.nom}`}
          onClick={() => {
            statut.reset();
            setARefuser(p);
          }}
        >
          <Icone nom="fermer" />
          Refuser
        </button>
      )}
      {p.statut !== 'VALIDE' && (
        <button
          type="button"
          aria-label={`Valider ${p.nom}`}
          disabled={statut.isPending}
          onClick={() => statut.mutate({ objet: p.objet, id: p.id, statut: 'VALIDE' })}
        >
          <Icone nom="valide" />
          Valider{libelle}
        </button>
      )}
    </div>
  );

  return (
    <section>
      <EnTetePage
        titre="Chauffeurs"
        actions={
          !creation && (
            <button type="button" onClick={() => setCreation(true)}>
              <Icone nom="plus" />
              Nouveau chauffeur
            </button>
          )
        }
      >
        Vérifier les dossiers, les véhicules et les agréments.
      </EnTetePage>
      {creation && <NouveauChauffeur onFermer={() => setCreation(false)} />}
      <div className="filtres" role="search">
        <FiltreSegments
          libelle="Statut du chauffeur"
          valeur={filtre}
          surChoix={setFiltre}
          segments={[
            { valeur: 'TOUS', libelle: 'Tous', nombre: q.data && trouves.length },
            { valeur: 'EN_ATTENTE', libelle: 'En attente', nombre: nombre('EN_ATTENTE') },
            { valeur: 'VALIDE', libelle: 'Validés', nombre: nombre('VALIDE') },
            { valeur: 'REFUSE', libelle: 'Refusés', nombre: nombre('REFUSE') },
          ]}
        />
        <ChampRecherche
          libelle="Nom, téléphone, CIN ou n° de taxi"
          valeur={recherche}
          surChangement={setRecherche}
        />
      </div>
      <ErreurAction erreur={aRefuser ? null : statut.error} />
      {aRefuser && (
        <Confirmation
          titre={`Refuser ${aRefuser.nom} ?`}
          texte="Sans cette pièce validée, le chauffeur ne peut pas commencer un nouveau service. Vous pourrez la valider plus tard."
          action="Refuser"
          enCours={statut.isPending}
          erreur={statut.error}
          surConfirmer={() => statut.mutate({ objet: aRefuser.objet, id: aRefuser.id, statut: 'REFUSE' })}
          surFermer={() => setARefuser(null)}
        />
      )}
      <Etat requete={q}>
        {visibles.length === 0 ? (
          <Vide titre="Aucun dossier.">
            {!!q.data?.length && 'Aucun chauffeur ne correspond à la recherche et au filtre.'}
          </Vide>
        ) : (
          <ListeDetail
            libelle="Liste des chauffeurs"
            groupes={[{ cle: 'tous', elements: visibles }]}
            cle={(c) => c.id}
            nomDetail={(c) => `Dossier de ${nomComplet(c) || c.telephone}`}
            pied={quantite(visibles.length, 'chauffeur')}
            ligne={(c) => (
              <>
                <Avatar texte={initiales(c.prenom, c.nom)} />
                <span className="texte">
                  <strong>{nomComplet(c) || telephoneLisible(c.telephone)}</strong>
                  <small>{taxis(c)}</small>
                </span>
                {c.suspendu ? <Pastille ton="refus">Suspendu</Pastille> : <PastilleStatut statut={c.statut} />}
              </>
            )}
            detail={(c) => <Dossier c={c} boutons={boutons} />}
          />
        )}
      </Etat>
    </section>
  );
}

function Dossier({
  c,
  boutons,
}: {
  c: ChauffeurDossier;
  boutons: (p: Piece, libelle?: string) => ReactNode;
}) {
  return (
    <>
      <header className="titre-detail">
        <Avatar texte={initiales(c.prenom, c.nom)} jaune />
        <div>
          <h2>{nomComplet(c) || telephoneLisible(c.telephone)}</h2>
          <p className="discret">{telephoneLisible(c.telephone)}</p>
        </div>
        {boutons(
          { objet: 'chauffeurs', id: c.id, statut: c.statut, nom: `le chauffeur ${c.telephone}` },
          ' le chauffeur',
        )}
      </header>
      <Piece titre="Chauffeur" statut={c.statut} suspendu={c.suspendu}>
        <Champ nom="CIN">{c.cin ?? 'non renseigné'}</Champ>
        <Champ nom="Permis de confiance">{c.numeroPermis}</Champ>
        <Champ nom="Valable jusqu'au">{c.permisFin ? jour(c.permisFin) : 'non renseigné'}</Champ>
      </Piece>
      {c.vehicules.map((v) => (
        <div key={v.id}>
          <Piece
            titre={`Véhicule, taxi n° ${v.numeroTaxi}`}
            statut={v.statut}
            actions={boutons({
              objet: 'vehicules',
              id: v.id,
              statut: v.statut,
              nom: `le véhicule ${v.immatriculation}`,
            })}
          >
            <Champ nom="Immatriculation">{v.immatriculation}</Champ>
            <Champ nom="Places">{v.capacite}</Champ>
          </Piece>
          <Piece
            titre={`Agrément ${v.agrement.numero}`}
            statut={v.agrement.statut}
            actions={boutons({
              objet: 'agrements',
              id: v.agrement.id,
              statut: v.agrement.statut,
              nom: `l'agrément ${v.agrement.numero}`,
            })}
          >
            <Champ nom="Titulaire">{v.agrement.titulaire}</Champ>
            <Champ nom="Valable jusqu'au">{jour(v.agrement.dateFin)}</Champ>
            <Champ nom="Taxi lié">n° {v.numeroTaxi}</Champ>
          </Piece>
        </div>
      ))}
      <p className="note-info">
        <Icone nom="info" />
        Le chauffeur peut commencer son service quand les trois pièces sont validées.
      </p>
    </>
  );
}

function Piece({
  titre,
  statut,
  suspendu = false,
  actions,
  children,
}: {
  titre: string;
  statut: StatutValidation;
  suspendu?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="piece">
      <header>
        <h3>{titre}</h3>
        {suspendu && <Pastille ton="refus">Suspendu</Pastille>}
        <PastilleStatut statut={statut} />
        {actions}
      </header>
      <dl>{children}</dl>
    </section>
  );
}

const Champ = ({ nom, children }: { nom: string; children: ReactNode }) => (
  <div>
    <dt>{nom}</dt>
    <dd>{children}</dd>
  </div>
);
