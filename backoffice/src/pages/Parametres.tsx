import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { Parametre } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction } from '../commun/Etat';
import { dateHeure } from '../commun/format';

/**
 * EF-29 (D8 a) : seuils modifiables, dans des bornes qui restent des hypothèses (HR-13). La
 * liste vient de l'API : marche_max_m et deviation_s (6-C) s'affichent sans code de plus.
 * Le détour du taxi n'est pas réglable : aucun détour (RM-09).
 */
export function PageParametres() {
  const api = useApi();
  const q = useQuery({
    queryKey: ['parametres'],
    queryFn: () => api.get<Parametre[]>('/admin/parametres'),
  });
  return (
    <section>
      <EnTetePage titre="Paramètres">
        Régler les délais et les distances de la plateforme. Chaque valeur reste entre ses deux
        limites, qui sont des hypothèses de travail (HR-13). Le détour du taxi n'est pas réglable :
        aucun détour (RM-09).
      </EnTetePage>
      <Etat requete={q}>
        <div className="reglages">
          {q.data?.map((p) => <LigneParametre key={p.cle} p={p} />)}
        </div>
      </Etat>
    </section>
  );
}

function LigneParametre({ p }: { p: Parametre }) {
  const api = useApi();
  const qc = useQueryClient();
  const [valeur, setValeur] = useState(String(p.valeur));
  const m = useMutation({
    mutationFn: (v: number) => api.patch<Parametre>(`/admin/parametres/${p.cle}`, { valeur: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['parametres'] }),
  });
  const n = Number(valeur);
  const valide = valeur !== '' && Number.isInteger(n) && n >= p.min && n <= p.max;

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (valide) m.mutate(n);
  }

  const change = n !== p.valeur;
  const bornes = `bornes-${p.cle}`;

  return (
    <form className="reglage" onSubmit={enregistrer}>
      <div className="quoi">
        <h2>{p.libelle}</h2>
        <p className="aide">
          Dernière modification : {dateHeure(p.modifieLe)}
          {p.modifiePar ? ` par ${p.modifiePar}` : ' (valeur initiale)'}
        </p>
        <span id={bornes} className="hors-ecran">
          entre {p.min} et {p.max} {p.unite}
        </span>
      </div>
      <div className="curseur">
        <input
          type="range"
          aria-label={`${p.libelle}, curseur`}
          aria-valuetext={`${valeur} ${p.unite}`}
          min={p.min}
          max={p.max}
          step={1}
          // Champ vidé pendant la frappe : le curseur attend à la valeur enregistrée.
          value={valeur === '' ? p.valeur : valeur}
          onChange={(e) => setValeur(e.target.value)}
        />
        <span aria-hidden="true">
          {p.min} {p.unite}
        </span>
        <span aria-hidden="true">
          {p.max} {p.unite}
        </span>
      </div>
      <label>
        <input
          type="number"
          aria-label={p.libelle}
          aria-describedby={bornes}
          min={p.min}
          max={p.max}
          step={1}
          value={valeur}
          onChange={(e) => setValeur(e.target.value)}
          aria-invalid={!valide}
        />
        <span>{p.unite}</span>
      </label>
      <button
        type="submit"
        className={change && valide ? undefined : 'secondaire'}
        disabled={!valide || !change || m.isPending}
      >
        Enregistrer
      </button>
      {!valide && (
        <p className="erreur">
          Un nombre entier de {p.min} à {p.max} {p.unite}.
        </p>
      )}
      <ErreurAction erreur={m.error} />
    </form>
  );
}
