import 'leaflet/dist/leaflet.css';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import type { LigneDetail } from '../api/types';

/**
 * D4 a : tracé et arrêts d'une ligne sur fond OpenStreetMap (sans clé ni service payant).
 * GeoJSON est en [lon, lat], Leaflet attend [lat, lon].
 */
export function CarteLigne({ ligne }: { ligne: LigneDetail }) {
  const points = ligne.trace.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]);
  const lats = points.map((p) => p[0]);
  const lons = points.map((p) => p[1]);
  const limites: [[number, number], [number, number]] = [
    [Math.min(...lats), Math.min(...lons)],
    [Math.max(...lats), Math.max(...lons)],
  ];
  return (
    <MapContainer key={ligne.id} bounds={limites} className="carte-ligne" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Polyline positions={points} pathOptions={{ color: 'var(--bleu)', weight: 4 }} />
      {ligne.arrets.map((a) => (
        <CircleMarker
          key={a.id}
          center={[a.position.coordinates[1], a.position.coordinates[0]]}
          radius={6}
          pathOptions={{ color: 'var(--rouge)' }}
        >
          <Tooltip>
            {a.ordre}. {a.nom}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
