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
        Les bornes sont des hypothèses de travail (HR-13). Le détour du taxi n'est pas réglable :
        aucun détour (RM-09).
      </EnTetePage>
      <Etat requete={q}>
        {q.data?.map((p) => <LigneParametre key={p.cle} p={p} />)}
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
  const valide = Number.isInteger(n) && n >= p.min && n <= p.max;

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (valide) m.mutate(n);
  }

  return (
    <form className="carte parametre" onSubmit={enregistrer}>
      <label>
        <strong>{p.libelle}</strong>
        <span className="discret">
          entre {p.min} et {p.max} {p.unite}
        </span>
        <span className="saisie">
          <input
            type="number"
            min={p.min}
            max={p.max}
            step={1}
            value={valeur}
            onChange={(e) => setValeur(e.target.value)}
            aria-invalid={!valide}
          />
          {p.unite}
        </span>
      </label>
      <button type="submit" disabled={!valide || n === p.valeur || m.isPending}>
        Enregistrer
      </button>
      <p className="discret">
        Dernière modification : {dateHeure(p.modifieLe)}
        {p.modifiePar ? ` par ${p.modifiePar}` : ' (valeur initiale)'}
      </p>
      <ErreurAction erreur={m.error} />
    </form>
  );
}
