/**
 * Icônes du back-office : tracés SVG de 24 × 24 dessinés dans les maquettes. Une dizaine de
 * tracés ne justifie pas une bibliothèque d'icônes. Toujours décoratives (aria-hidden) : le
 * texte voisin ou l'aria-label du bouton donne le sens.
 */
const TRACES = {
  carte: 'M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4zM9 4v13M15 7v13',
  statistiques: 'M4 20V11M10 20V4M16 20v-7M21 20H3',
  chauffeurs:
    'M5 11l1.6-4.5A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.5L19 11M4 11h16v6H4zM7 17v2M17 17v2M10 5V3h4v2',
  echeances: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',
  lignes:
    'M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6',
  signalements: 'M6 21V4M6 5h11l-2 4 2 4H6',
  comptes:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 15c2 .8 3 2.5 3 5',
  evaluations:
    'M12 4l2.4 5 5.4.7-4 3.8 1 5.5-4.8-2.7L7.2 19l1-5.5-4-3.8 5.4-.7z',
  annulations: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6',
  parametres:
    'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  profil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c.5-3.5 3.5-5.5 8-5.5s7.5 2 8 5.5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  fermer: 'M6 6l12 12M18 6L6 18',
  deconnexion: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  recherche: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  valide: 'M5 12.5l4.5 4.5L19 7.5',
  attente: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  interdit: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12',
  alerte: 'M12 4L2.5 20h19zM12 10v4M12 17h.01',
  plus: 'M12 5v14M5 12h14',
  importer: 'M12 15V4M8 8l4-4 4 4M5 15v5h14v-5',
  pause: 'M9 5v14M15 5v14',
  lecture: 'M8 5l11 7-11 7z',
  retour: 'M15 5l-7 7 7 7',
  crayon: 'M4 20l1-4L16 5l3 3L8 19z',
  oeil: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  cle: 'M14 10a4 4 0 1 0-3.5 4L13 16h2v2h2v2h3v-3l-6-6',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
} as const;

export type NomIcone = keyof typeof TRACES;

export function Icone({ nom, taille = 18 }: { nom: NomIcone; taille?: number }) {
  return (
    <svg
      className="icone"
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={TRACES[nom]} />
    </svg>
  );
}
