import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { LigneDetail } from '../api/types';

type Limites = [[number, number], [number, number]];

/**
 * Sur téléphone, la fiche est d'abord cachée : la carte se crée sans taille. Elle est recadrée
 * quand elle en reçoit une, et quand la largeur change.
 */
function Recadrage({ limites }: { limites: Limites }) {
  const carte = useMap();
  const cle = JSON.stringify(limites);
  useEffect(() => {
    const zone = carte.getContainer();
    const suivi = new ResizeObserver(() => {
      if (zone.clientWidth === 0) return;
      carte.invalidateSize({ animate: false });
      carte.fitBounds(JSON.parse(cle) as Limites, { animate: false, padding: [16, 16] });
    });
    suivi.observe(zone);
    return () => suivi.disconnect();
  }, [carte, cle]);
  return null;
}

/**
 * D4 a : tracé et arrêts d'une ligne sur fond OpenStreetMap (sans clé ni service payant).
 * GeoJSON est en [lon, lat], Leaflet attend [lat, lon].
 */
export function CarteLigne({ ligne }: { ligne: LigneDetail }) {
  const points = ligne.trace.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]);
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  const limites: Limites = [
    [Math.min(...lats), Math.min(...lons)],
    [Math.max(...lats), Math.max(...lons)],
  ];
  return (
    <MapContainer key={ligne.id} bounds={limites} className="carte-ligne" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Recadrage limites={limites} />
      <Polyline positions={points} pathOptions={{ color: 'var(--bleu)', weight: 4 }} />
      {ligne.arrets.map((a) => (
        <CircleMarker
          key={a.id}
          center={[a.position.coordinates[1], a.position.coordinates[0]]}
          radius={7}
          pathOptions={{ color: 'var(--noir)', weight: 4, fillColor: '#fff', fillOpacity: 1 }}
        >
          <Tooltip>
            {a.ordre}. {a.nom}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
