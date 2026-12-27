import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Echeance } from '../api/types';
import { useApi } from '../auth/session';
import { Barre } from '../commun/Barre';
import { ChampRecherche } from '../commun/ChampRecherche';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, Vide } from '../commun/Etat';
import { FiltreSegments } from '../commun/FiltreSegments';
import { jour, nomComplet, sansAccents, telephoneLisible, type Personne } from '../commun/format';
import { Icone, type NomIcone } from '../commun/Icone';
import { Identite } from '../commun/Identite';
import { Pastille, type Ton } from '../commun/Pastille';
import { Tableau } from '../commun/Tableau';

/** Paramètre alerte_echeance_j de l'API : une pièce apparaît 30 jours avant sa fin. */
const ALERTE_J = 30;
const PROCHE_J = 15;

/** « dans 12 j », « aujourd'hui », « expiré depuis 3 j ». */
export function delai(jours: number): string {
  if (jours === 0) return "expire aujourd'hui";
  return jours > 0 ? `dans ${jours} j` : `expiré depuis ${-jours} j`;
}

type Urgence = 'expiree' | 'proche' | 'aSurveiller';

export const urgence = (jours: number): Urgence =>
  jours < 0 ? 'expiree' : jours <= PROCHE_J ? 'proche' : 'aSurveiller';

const STYLES: Record<Urgence, { ton: Ton; icone: NomIcone; barre: 'rouge' | 'ambre' | 'bleu' }> = {
  expiree: { ton: 'refus', icone: 'alerte', barre: 'rouge' },
  proche: { ton: 'attente', icone: 'attente', barre: 'ambre' },
  aSurveiller: { ton: 'info', icone: 'oeil', barre: 'bleu' },
};

const piece = (e: Echeance) =>
  e.type === 'PERMIS' ? 'Permis de confiance' : `Agrément ${e.agrement?.numero}`;

/** Personne à contacter : le chauffeur, ou le titulaire de l'agrément (sans téléphone connu). */
const contact = (e: Echeance): Personne =>
  e.chauffeur ?? { nom: e.agrement?.titulaire, telephone: null };

/** Recherche dans la page : l'API renvoie toutes les échéances, sans limite de nombre. */
export function correspond(e: Echeance, saisie: string): boolean {
  const mots = sansAccents(saisie).split(/\s+/).filter(Boolean);
  const numero = saisie.replace(/[\s.-]/g, '').replace(/^0(?=\d)/, '');
  const telephone = e.chauffeur?.telephone ?? '';
  if (/^\+?\d{4,}$/.test(numero) && telephone.includes(numero)) return true;
  const texte = sansAccents(
    [nomComplet(contact(e)), piece(e), e.agrement?.numeroTaxi, e.agrement?.immatriculation].join(' '),
  );
  return mots.every((m) => texte.includes(m));
}

/**
 * EF-54 / RM-22 : permis de confiance et agréments qui expirent dans les 30 jours
 * (paramètre alerte_echeance_j) ou ont expiré, du plus urgent au moins urgent. D11 a : c'est
 * une alerte seulement ; bloquer le service à l'échéance reste l'hypothèse HR-14.
 */
export function PageEcheances() {
  const api = useApi();
  const [type, setType] = useState<'' | Echeance['type']>('');
  const [saisie, setSaisie] = useState('');
  const q = useQuery({
    queryKey: ['echeances'],
    queryFn: () => api.get<Echeance[]>('/admin/echeances'),
  });
  const toutes = q.data ?? [];
  const compte = (u: Urgence) => toutes.filter((e) => urgence(e.joursRestants) === u).length;
  const cherchees = toutes.filter((e) => correspond(e, saisie));
  const visibles = cherchees.filter((e) => !type || e.type === type);
  const parType = (t: Echeance['type']) => cherchees.filter((e) => e.type === t).length;
  const expirees = compte('expiree');

  return (
    <section>
      <EnTetePage titre="Échéances">
        Permis et agréments expirés, ou qui expirent dans les {ALERTE_J} jours. Contacter le
        chauffeur ou le titulaire de l'agrément.
      </EnTetePage>
      <Etat requete={q}>
        {!toutes.length && <Vide titre="Aucune échéance proche." />}
        {!!toutes.length && (
          <>
            <div className="urgences">
              <Compteur urgence="expiree" nombre={expirees} titre={expirees > 1 ? 'Expirées' : 'Expirée'}>
                à traiter aujourd'hui
              </Compteur>
              <Compteur urgence="proche" nombre={compte('proche')} titre={`Dans ${PROCHE_J} jours`}>
                à prévenir cette semaine
              </Compteur>
              <Compteur urgence="aSurveiller" nombre={compte('aSurveiller')} titre={`Dans ${ALERTE_J} jours`}>
                à surveiller
              </Compteur>
            </div>
            <div className="filtres" role="search">
              <FiltreSegments
                libelle="Type de pièce"
                valeur={type}
                surChoix={setType}
                segments={[
                  { valeur: '', libelle: 'Toutes', nombre: cherchees.length },
                  { valeur: 'PERMIS', libelle: 'Permis', nombre: parType('PERMIS') },
                  { valeur: 'AGREMENT', libelle: 'Agréments', nombre: parType('AGREMENT') },
                ]}
              />
              <ChampRecherche
                libelle="Nom, téléphone ou n° de taxi"
                valeur={saisie}
                surChangement={setSaisie}
              />
            </div>
            {!visibles.length && (
              <Vide titre="Aucune échéance trouvée.">
                Aucune pièce ne correspond à la recherche et au filtre.
              </Vide>
            )}
            {!!visibles.length && <Pieces echeances={visibles} />}
          </>
        )}
      </Etat>
    </section>
  );
}

function Compteur({
  urgence: u,
  nombre,
  titre,
  children,
}: {
  urgence: Urgence;
  nombre: number;
  titre: string;
  children: string;
}) {
  return (
    <div>
      <span className={`symbole ${STYLES[u].ton}`}>
        <Icone nom={STYLES[u].icone} taille={22} />
      </span>
      <p>
        <strong>{nombre}</strong> <b>{titre}</b> <small>{children}</small>
      </p>
    </div>
  );
}

function Pieces({ echeances }: { echeances: Echeance[] }) {
  return (
    <Tableau>
      <thead>
        <tr>
          <th>Concerne</th>
          <th>Pièce</th>
          <th>Fin</th>
          <th>Délai</th>
          <th>Temps écoulé sur {ALERTE_J} jours</th>
        </tr>
      </thead>
      <tbody>
        {echeances.map((e) => {
          const style = STYLES[urgence(e.joursRestants)];
          const taxi = e.agrement?.numeroTaxi;
          return (
            <tr key={`${e.type}-${e.chauffeur?.id ?? e.agrement?.id}`}>
              <td>
                <Identite
                  personne={contact(e)}
                  detail={
                    e.chauffeur
                      ? nomComplet(e.chauffeur) && telephoneLisible(e.chauffeur.telephone)
                      : taxi
                        ? `taxi n° ${taxi}`
                        : 'aucun taxi'
                  }
                />
              </td>
              <td data-libelle="Pièce">{piece(e)}</td>
              <td data-libelle="Fin">{jour(e.dateFin)}</td>
              <td data-libelle="Délai">
                <Pastille ton={style.ton} icone={style.icone}>
                  {delai(e.joursRestants)}
                </Pastille>
              </td>
              <td className="ecoule">
                <Barre part={1 - e.joursRestants / ALERTE_J} ton={style.barre} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </Tableau>
  );
}
