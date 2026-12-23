// What each colour on the map means. Bottom right, over the map, always available (on a phone, top left, folded).
import { useEffect, useState, type CSSProperties } from 'react';
import { COLOURS, PHOTOREAL_COLOURS } from '../map/colours';
import { useCompact } from './layout';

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

/** The context buildings are hidden in the photoreal view, so their entries go too. */
const CONTEXT_BUILDINGS = new Set(['real', 'estimated']);

/** In the photoreal view the envelopes are drawn in their deeper colours (src/map/siteLayers.ts), so the swatches follow. */
const PHOTOREAL_SWATCH: Record<string, CSSProperties> = {
  ordinary: fill(PHOTOREAL_COLOURS.ordinary, 0.75),
  highrise: fill(PHOTOREAL_COLOURS.highRise, 0.75),
};

export default function Legend({ photoreal = false }: { photoreal?: boolean }) {
  const items = photoreal
    ? ITEMS.filter((i) => !CONTEXT_BUILDINGS.has(i.key)).map((i) => ({ ...i, swatch: PHOTOREAL_SWATCH[i.key] ?? i.swatch }))
    : ITEMS;
  // Open on a desktop; on a phone folded behind its Legend button, so it does not cover the map (S12).
  const compact = useCompact();
  const [open, setOpen] = useState(!compact);
  useEffect(() => setOpen(!compact), [compact]);
  return (
    <details
      className={`map-legend${photoreal ? ' photoreal' : ''}`}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      data-testid="legend"
    >
      <summary>Legend</summary>
      {photoreal && (
        <p className="legend-view" data-testid="legend-photoreal">
          Photorealistic 3D Tiles from Google
        </p>
      )}
      <ul>
        {items.map((i) => (
          <li key={i.key} data-testid={`legend-${i.key}`}>
            <span className={`swatch${i.className ? ` ${i.className}` : ''}`} style={i.swatch} />
            {i.label}
          </li>
        ))}
      </ul>
      {!photoreal && (
        <p className="legend-note">Est. height: 94% of the buildings have no height in the map data and are drawn 9 m tall.</p>
      )}
    </details>
  );
}
