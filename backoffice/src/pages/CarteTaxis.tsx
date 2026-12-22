import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { memo, useEffect, useMemo } from 'react';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { EtatCarte, LigneDetail, TaxiCarte } from '../api/types';
import { APPARENCES, htmlMarqueur, rangerStations } from './etats-taxi';

const RABAT: [number, number] = [33.99, -6.85];
const COULEURS_LIGNES = ['#1f4fd8', '#7b3fc4', '#d9480f', '#0b8a6e', '#b8860b', '#c2185b'];
/** Pas de la grille des taxis d'une station, en pixels : largeur d'un marqueur et de son numéro. */
const PAS_X = 34;
const PAS_Y = 42;
/** États dessinés par-dessus les autres : un taxi en déviation ne se cache pas sous un autre. */
const A_SURVEILLER = new Set<EtatCarte>(['EN_DEVIATION', 'NON_A_JOUR']);

/** EF-70 (6-D) : tracés des lignes et marqueurs des taxis, sur fond OpenStreetMap. */
export function CarteTaxis({
  lignes,
  taxis,
  choisi,
  surChoix,
}: {
  lignes: LigneDetail[];
  taxis: TaxiCarte[];
  choisi: string | null;
  surChoix: (serviceId: string) => void;
}) {
  const rangs = useMemo(() => rangerStations(taxis), [taxis]);
  return (
    <MapContainer center={RABAT} zoom={13} zoomSnap={0.5} className="fond">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Cadrage lignes={lignes} />
      <Traces lignes={lignes} />
      {taxis.map((t) => {
        if (!t.position) return null;
        const [colonne, rangee] = rangs.get(t.serviceId) ?? [0, 0];
        return (
          <MarqueurTaxi
            key={t.serviceId}
            taxi={t}
            colonne={colonne}
            rangee={rangee}
            choisi={t.serviceId === choisi}
            surChoix={surChoix}
          />
        );
      })}
    </MapContainer>
  );
}

const points = (l: LigneDetail) =>
  l.trace.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]);

/** Cadre la carte sur les lignes montrées, seulement quand elles changent : un relevé ne bouge
 * jamais la vue que l'administrateur a choisie. */
function Cadrage({ lignes }: { lignes: LigneDetail[] }) {
  const carte = useMap();
  const cle = lignes.map((l) => l.id).join();
  useEffect(() => {
    const tous = lignes.flatMap(points);
    if (tous.length > 0) carte.fitBounds(L.latLngBounds(tous), { padding: [30, 30], animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cle résume lignes
  }, [carte, cle]);
  return null;
}

const Traces = memo(function Traces({ lignes }: { lignes: LigneDetail[] }) {
  return lignes.map((l, i) => (
    <Polyline
      key={l.id}
      positions={points(l)}
      pathOptions={{ color: COULEURS_LIGNES[i % COULEURS_LIGNES.length], weight: 4, opacity: 0.7 }}
    >
      <Tooltip sticky>{l.nom}</Tooltip>
    </Polyline>
  ));
});

/**
 * memo : react-query garde le même objet pour un taxi inchangé entre deux relevés, son marqueur
 * n'est alors pas redessiné. L'icône n'est refaite que si l'état, le numéro ou le rang change ;
 * un simple déplacement ne fait que bouger l'élément existant.
 */
const MarqueurTaxi = memo(function MarqueurTaxi({
  taxi,
  colonne,
  rangee,
  choisi,
  surChoix,
}: {
  taxi: TaxiCarte;
  colonne: number;
  rangee: number;
  choisi: boolean;
  surChoix: (serviceId: string) => void;
}) {
  const { serviceId, numeroTaxi, etat } = taxi;
  const icone = useMemo(
    () =>
      L.divIcon({
        className: `marqueur-taxi${choisi ? ' choisi' : ''}`,
        html: htmlMarqueur(etat, numeroTaxi),
        iconSize: [24, 24],
        iconAnchor: [12 - colonne * PAS_X, 12 - rangee * PAS_Y],
      }),
    [etat, numeroTaxi, choisi, colonne, rangee],
  );
  const actions = useMemo(
    () => ({
      click: () => surChoix(serviceId),
      // Leaflet rend le marqueur accessible au clavier, mais Entrée n'y déclenche pas de clic.
      keydown: (e: L.LeafletKeyboardEvent) => {
        if (e.originalEvent.key === 'Enter') surChoix(serviceId);
      },
    }),
    [surChoix, serviceId],
  );
  return (
    <Marker
      // Leaflet ne lit title qu'à la création du marqueur : la clé le recrée si l'état change.
      key={etat}
      position={[taxi.position!.lat, taxi.position!.lon]}
      icon={icone}
      title={`Taxi n° ${numeroTaxi} · ${APPARENCES[etat].libelle}`}
      zIndexOffset={choisi ? 2000 : A_SURVEILLER.has(etat) ? 1000 : 0}
      eventHandlers={actions}
    />
  );
});
