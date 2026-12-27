import { Icone } from './Icone';

/** Champ de recherche avec une loupe. Le libellé sert aussi de texte d'aide dans le champ. */
export function ChampRecherche({
  libelle,
  valeur,
  surChangement,
}: {
  libelle: string;
  valeur: string;
  surChangement: (valeur: string) => void;
}) {
  return (
    <label className="champ-recherche">
      <Icone nom="recherche" />
      <input
        type="search"
        aria-label={libelle}
        placeholder={libelle}
        value={valeur}
        onChange={(e) => surChangement(e.target.value)}
      />
    </label>
  );
}
