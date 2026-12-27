export interface Segment<T extends string> {
  valeur: T;
  libelle: string;
  /** Compteur calculé par l'API ; absent tant qu'il n'est pas connu. */
  nombre?: number;
}

/** Filtre à choix unique (« Tous / Actifs / Suspendus »), avec un compteur par choix. */
export function FiltreSegments<T extends string>({
  libelle,
  segments,
  valeur,
  surChoix,
}: {
  libelle: string;
  segments: Segment<T>[];
  valeur: T;
  surChoix: (valeur: T) => void;
}) {
  return (
    <div className="segments" role="group" aria-label={libelle}>
      {segments.map((s) => (
        <button
          key={s.valeur}
          type="button"
          aria-pressed={s.valeur === valeur}
          onClick={() => surChoix(s.valeur)}
        >
          {s.libelle} {s.nombre !== undefined && <span className="nombre">{s.nombre}</span>}
        </button>
      ))}
    </div>
  );
}
