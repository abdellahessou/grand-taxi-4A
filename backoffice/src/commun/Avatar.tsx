import { Icone } from './Icone';

/** « Salma Bennani » donne « SB » ; vide si le compte n'a ni prénom ni nom. */
export function initiales(prenom?: string | null, nom?: string | null): string {
  return [prenom, nom]
    .map((x) => x?.trim().charAt(0) ?? '')
    .join('')
    .toLocaleUpperCase('fr-FR');
}

/** Rond décoratif à côté d'un nom : les initiales, ou une silhouette quand le nom est inconnu. */
export function Avatar({ texte, jaune = false }: { texte: string; jaune?: boolean }) {
  return (
    <span className={`avatar${jaune ? ' jaune' : ''}`} aria-hidden="true">
      {texte || <Icone nom="profil" />}
    </span>
  );
}
