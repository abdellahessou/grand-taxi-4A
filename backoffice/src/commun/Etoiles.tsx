const ETOILE =
  'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z';

/** Note sur 5 : cinq étoiles, lues « 4 sur 5 » par un lecteur d'écran. */
export function Etoiles({ note }: { note: number }) {
  return (
    <span className="etoiles" role="img" aria-label={`${note} sur 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg
          key={n}
          width="17"
          height="17"
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={n <= note ? 'pleine' : undefined}
        >
          <path d={ETOILE} />
        </svg>
      ))}
    </span>
  );
}
