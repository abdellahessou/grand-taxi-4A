import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { CreneauPrevu, Erreurs, PrevisionDemande, SemainePrevue } from '../api/types';
import { useApi } from '../auth/session';
import { Etat } from '../commun/Etat';
import { FiltreSegments } from '../commun/FiltreSegments';
import { nombre } from '../commun/format';
import { Icone } from '../commun/Icone';
import { Pastille } from '../commun/Pastille';
import { Tableau } from '../commun/Tableau';
import { CourbePrevision } from './graphiques';

const COMMANDES = `npm run migrer
npm run simulateur -- --historique --debut 2026-09-21 --jours 91 --graine 42
npm run prevision`;

/** Écart relatif du modèle avec une référence ; négatif si l'erreur du modèle est plus petite. */
export function ecart(modele: number, reference: number): string {
  const pct = ((modele - reference) / reference) * 100;
  const texte = pct.toLocaleString('fr-FR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  });
  return nombre(modele, 3) === nombre(reference, 3) ? `${texte} % (égalité)` : `${texte} %`;
}

const heureDe = (c: CreneauPrevu) => `${c.debut.slice(11, 13)} h`;
const jourDe = (c: CreneauPrevu) => c.debut.slice(0, 10);

function libelleJour(jour: string): string {
  return new Date(jour).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  });
}

/** Sommes par heure. « reelles » est absent quand la semaine n'a pas de demande réelle. */
export function parHeure(creneaux: CreneauPrevu[]) {
  const heures = [...new Set(creneaux.map(heureDe))].sort();
  return heures.map((heure) => {
    const c = creneaux.filter((x) => heureDe(x) === heure);
    return {
      heure,
      prevues: c.reduce((s, x) => s + x.prevues, 0),
      ...(c[0]!.reelles === undefined ? {} : { reelles: c.reduce((s, x) => s + (x.reelles ?? 0), 0) }),
    };
  });
}

type Lignes = { id: string; nom: string }[];

const SEMAINES = { test: 'Semaine de test', suivante: '7 jours suivants' } as const;
type Choix = keyof typeof SEMAINES;

/** Une semaine : choix du jour, courbe de la somme des lignes, tableau par ligne et par heure. */
function Semaine({
  titre,
  semaine,
  lignes,
  choix,
}: {
  titre: string;
  semaine: SemainePrevue;
  lignes: Lignes;
  /** Boutons « Semaine de test / 7 jours suivants ». */
  choix: ReactNode;
}) {
  const [jour, setJour] = useState('');
  const jours = [...new Set(semaine.creneaux.map(jourDe))].sort();
  const choisis = semaine.creneaux.filter(
    (c) => (!jour || jourDe(c) === jour) && lignes.some((l) => l.id === c.ligneId),
  );
  const reel = choisis.some((c) => c.reelles !== undefined);
  const total = parHeure(choisis);
  const colonnes = lignes.map((l) => ({
    ...l,
    heures: new Map(parHeure(choisis.filter((c) => c.ligneId === l.id)).map((h) => [h.heure, h])),
  }));
  return (
    <section aria-label={titre}>
      <div className="bloc">
        <header>
          <h3>
            {titre}
            {!reel && <Pastille ton="neutre">prévision</Pastille>}
          </h3>
          <div className="filtres">
            {choix}
            <label>
              Jour
              <select value={jour} onChange={(e) => setJour(e.target.value)}>
                <option value="">Semaine entière (somme des 7 jours)</option>
                {jours.map((j) => (
                  <option key={j} value={j}>
                    {libelleJour(j)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>
        <p className="discret">
          Demandes par heure, {lignes.length === 1 ? lignes[0]!.nom : 'somme des lignes'},{' '}
          {jour ? `le ${libelleJour(jour)}` : `du ${libelleJour(semaine.du)} au ${libelleJour(semaine.au)}`}.
          {reel
            ? ' Le modèle n’a pas appris cette semaine.'
            : ' Ces jours suivent l’historique : il n’y a pas de demande à comparer.'}
        </p>
        <CourbePrevision donnees={total} reel={reel} />
      </div>
      <Tableau className="chiffres" titre="Par heure et par ligne">
        <thead>
          <tr>
            <th rowSpan={reel ? 2 : 1}>Heure</th>
            {lignes.map((l) => (
              <th key={l.id} colSpan={reel ? 2 : 1}>
                {l.nom}
              </th>
            ))}
          </tr>
          {reel && (
            <tr>
              {lignes.flatMap((l) => [<th key={`${l.id} r`}>Simulé</th>, <th key={`${l.id} p`}>Prévu</th>])}
            </tr>
          )}
        </thead>
        <tbody>
          {total.map(({ heure }) => (
            <tr key={heure}>
              <th scope="row">{heure}</th>
              {colonnes.flatMap((l) => {
                const h = l.heures.get(heure);
                return [
                  ...(reel ? [<td key={`${l.id} r`} data-libelle={`${l.nom} · simulé`}>{h?.reelles ?? '—'}</td>] : []),
                  <td key={`${l.id} p`} data-libelle={`${l.nom} · prévu`}>{h ? nombre(h.prevues, 1) : '—'}</td>,
                ];
              })}
            </tr>
          ))}
        </tbody>
      </Tableau>
    </section>
  );
}

function LigneMae({ nom, e, choisie }: { nom: string; e: Erreurs; choisie: boolean }) {
  return (
    <tr className={choisie ? 'choisie' : undefined}>
      <th scope="row">{nom}</th>
      <td data-libelle="Modèle">
        <strong>{nombre(e.modele, 3)}</strong>
      </td>
      <td data-libelle="Moyenne par jour de semaine">{nombre(e.referenceJour, 3)}</td>
      <td data-libelle="Écart du modèle">{ecart(e.modele, e.referenceJour)}</td>
      <td data-libelle="Moyenne par type de jour">{nombre(e.referenceType, 3)}</td>
      <td data-libelle="Écart du modèle">{ecart(e.modele, e.referenceType)}</td>
    </tr>
  );
}

function Resultats({ p, ligneId }: { p: PrevisionDemande & { etat: 'PRETE' }; ligneId: string }) {
  const lignes = p.lignes.filter((l) => !ligneId || l.id === ligneId);
  const [semaine, setSemaine] = useState<Choix>('test');
  return (
    <>
      {lignes.length === 0 ? (
        <p>Aucune prévision pour cette ligne : elle n’est pas dans l’historique simulé.</p>
      ) : (
        <>
          <Semaine
            key={semaine}
            titre={SEMAINES[semaine]}
            semaine={p[semaine]}
            lignes={lignes}
            choix={
              <FiltreSegments
                libelle="Semaine affichée"
                valeur={semaine}
                surChoix={setSemaine}
                segments={[
                  { valeur: 'test', libelle: SEMAINES.test },
                  { valeur: 'suivante', libelle: SEMAINES.suivante },
                ]}
              />
            }
          />
          <p className="discret">
            De 01 h à 05 h, aucun taxi n’est en service dans l’historique simulé : ces heures ne sont pas prévues.
          </p>
        </>
      )}
      <Tableau
        className="chiffres"
        titre="Erreur moyenne de la prévision (MAE)"
        texte={
          <>
            En demandes par heure et par ligne, du {libelleJour(p.test.du)} au {libelleJour(p.test.au)}. Le modèle est
            comparé à deux moyennes simples : par jour de semaine et par type de jour. Un écart négatif veut dire que
            le modèle se trompe moins que la moyenne. Chiffres calculés sur l’historique présent en base (graine 42
            avec la commande du README).
          </>
        }
      >
        <thead>
          <tr>
            <th>Ligne</th>
            <th>Modèle</th>
            <th>Jour de semaine</th>
            <th>Écart</th>
            <th>Type de jour</th>
            <th>Écart</th>
          </tr>
        </thead>
        <tbody>
          <LigneMae nom="Toutes les lignes" e={p.mae.global} choisie={!ligneId} />
          {p.mae.parLigne.map((e) => (
            <LigneMae
              key={e.ligneId}
              nom={p.lignes.find((l) => l.id === e.ligneId)?.nom ?? e.ligneId}
              e={e}
              choisie={e.ligneId === ligneId}
            />
          ))}
        </tbody>
      </Tableau>
    </>
  );
}

/**
 * EF-45 (6-E) : prévision de la demande, à part des statistiques de la page. Celles-ci comptent
 * toutes les réservations de la période choisie ; la prévision ne porte que sur l'historique
 * simulé et sur ses propres semaines. La mention « données simulées » reste hors de <Etat> : elle
 * s'affiche aussi pendant le chargement, en cas d'erreur et sans prévision.
 */
export function SectionPrevision({ ligneId }: { ligneId: string }) {
  const api = useApi();
  const q = useQuery({
    queryKey: ['previsions'],
    queryFn: () => api.get<PrevisionDemande>('/admin/previsions'),
  });
  return (
    <section className="prevision" aria-label="Prévision de la demande">
      <h2>Prévision de la demande</h2>
      <p className="simulees">
        <Icone nom="info" />
        <span>
          <strong>Données simulées</strong> : la demande et la prévision viennent de l’historique du simulateur, pas de
          vraies réservations.
        </span>
      </p>
      <Etat requete={q}>
        {q.data &&
          (q.data.etat === 'PRETE' ? (
            <Resultats p={q.data} ligneId={ligneId} />
          ) : (
            <>
              <p>
                {q.data.etat === 'AUCUNE'
                  ? 'Aucune prévision en base.'
                  : 'Les prévisions en base ne correspondent plus à l’historique simulé.'}{' '}
                Lancez ces commandes dans le dossier <code>backend</code>, puis rechargez la page. La deuxième remplace
                l’historique simulé ; si vous venez de le générer, la dernière suffit.
              </p>
              <pre className="commandes">{COMMANDES}</pre>
            </>
          ))}
      </Etat>
    </section>
  );
}
