// What each colour on the map means. Bottom right, over the map, always available.
import type { CSSProperties } from 'react';
import { COLOURS } from '../map/colours';

const fill = (background: string, opacity = 1): CSSProperties => ({ background, opacity });

const ITEMS: { key: string; label: string; swatch: CSSProperties; className?: string }[] = [
  { key: 'ordinary', label: 'Ordinary envelope', swatch: fill(COLOURS.ordinary, 0.75) },
  { key: 'highrise', label: 'High-rise envelope', swatch: fill(COLOURS.highRise, 0.75) },
  { key: 'massing', label: 'Design massing', swatch: fill(COLOURS.massing) },
  { key: 'beyond', label: 'Floor beyond envelope', swatch: fill(COLOURS.beyondEnvelope) },
  { key: 'real', label: 'Building, real height', swatch: fill(COLOURS.building) },
  { key: 'estimated', label: 'Building, est. height', swatch: fill(COLOURS.buildingEstimated), className: 'light' },
  { key: 'plot', label: 'Plot', swatch: { borderColor: COLOURS.plot }, className: 'outline' },
  { key: 'road', label: 'Road edge', swatch: { background: COLOURS.roadEdge }, className: 'bar' },
  { key: 'zone', label: 'Zone ย.10-7 line', swatch: { borderColor: COLOURS.zone }, className: 'line' },
  { key: 'stations', label: 'BTS / MRT station', swatch: { background: `linear-gradient(90deg, ${COLOURS.bts} 50%, ${COLOURS.mrt} 50%)` }, className: 'dot' },
];

export default function Legend() {
  return (
    <details className="map-legend" open data-testid="legend">
      <summary>Legend</summary>
      <ul>
        {ITEMS.map((i) => (
          <li key={i.key} data-testid={`legend-${i.key}`}>
            <span className={`swatch${i.className ? ` ${i.className}` : ''}`} style={i.swatch} />
            {i.label}
          </li>
        ))}
      </ul>
      <p className="legend-note">Est. height: 94% of the buildings have no height in the map data and are drawn 9 m tall.</p>
    </details>
  );
}
