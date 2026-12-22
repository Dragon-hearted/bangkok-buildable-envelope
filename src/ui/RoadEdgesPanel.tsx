import { useEffect, useState } from 'react';
import { localProjection, type LonLat } from '../core/geo/projection';
import { NEAREST_ROAD_MAX_M } from '../state/nearestRoad';
import { MAX_ROAD_WIDTH_M, parseWidth, usableWidth, type RoadEdgeState } from '../state/roadEdges';
import { oneDecimal } from './format';

interface Props {
  plot: LonLat[];
  roadEdges: RoadEdgeState[];
  /** Map clicks mark road edges (true) or edit corners (false). */
  roadMode: boolean;
  /** A new plot is being drawn: map clicks place its corners, so Mark roads is off until it ends (S11). */
  drawing?: boolean;
  onRoadMode(on: boolean): void;
  onToggle(edgeIndex: number): void;
  onName(edgeIndex: number, name: string): void;
  onWidth(edgeIndex: number, widthM: number | null): void;
  /** A name or width field lost the focus: typing there again is a new undo step (S11 W3). */
  onFieldDone?(): void;
  /** False when the road data failed to load: there is nothing to estimate from. */
  roadsLoaded?: boolean;
}

function edgeLengthM(plot: LonLat[], i: number): number {
  const a = plot[i];
  const { toXY } = localProjection(a);
  const [x, y] = toXY(plot[(i + 1) % plot.length]);
  return Math.hypot(x, y);
}

const HOW: Record<string, (e: RoadEdgeState) => string> = {
  measured: () => 'measured between its two carriageways in the map data',
  class: (e) => `default width for a ${e.estimate?.roadClass ?? ''} road`,
  tag: () => 'width tag in the map data',
  lanes: () => 'lane count in the map data',
};

/** Where the width comes from, in words. The estimate is for where the edge is now. */
export function widthSourceText(e: RoadEdgeState, roadsLoaded = true): string {
  const noRoad = roadsLoaded ? `no road within ${NEAREST_ROAD_MAX_M} m in the map data` : 'the road data did not load';
  if (e.widthM === null) {
    return e.userWidth
      ? `Not usable: enter the road width in metres, above 0 and up to ${MAX_ROAD_WIDTH_M}.`
      : `Missing: ${noRoad}. Enter the width.`;
  }
  if (e.userWidth) {
    const data = e.estimate ? `map data: ${e.estimate.name || 'unnamed road'}, ${e.estimate.widthM} m` : noRoad;
    return `Entered by you (${data}).`;
  }
  const how = HOW[e.widthSource]?.(e) ?? e.widthSource;
  const away = e.estimate ? `, road line ${oneDecimal(e.estimate.distanceM)} m from the edge` : '';
  return `Estimated: ${how}${away}.`;
}

function RoadEdgeFields({ edge, lengthM, roadsLoaded, onName, onWidth, onFieldDone }: {
  roadsLoaded: boolean;
  edge: RoadEdgeState;
  lengthM: number;
  onName(name: string): void;
  onWidth(widthM: number | null): void;
  onFieldDone?(): void;
}) {
  const n = edge.edgeIndex + 1;
  // The field keeps what was typed ("0", "12.", "12,5", "5000"), and follows the store only when the width changes
  // from outside (the test hook, or the estimate after a plot edit). A width the engine cannot use is stored as
  // missing. A text field, as a number field drops a decimal comma ("1,5" became 15, S8 W5).
  const [draft, setDraft] = useState(edge.widthM === null ? '' : String(edge.widthM));
  useEffect(() => {
    const typed = parseWidth(draft);
    const usable = usableWidth(typed) ? typed : null;
    if (usable !== edge.widthM) setDraft(edge.widthM === null ? '' : String(edge.widthM));
  }, [edge.widthM]);

  const missing = edge.widthM === null;
  return (
    <li className={`road-edge${missing ? ' missing' : ''}`} data-testid={`road-edge-${edge.edgeIndex}`}>
      <div className="road-edge-head">
        <strong>Edge {n}</strong>
        <span className="muted">{oneDecimal(lengthM)} m long</span>
      </div>
      <div className="road-edge-fields">
        <label>
          Road
          <input
            type="text"
            value={edge.roadName}
            placeholder="unnamed road"
            aria-label={`Edge ${n} road name`}
            onChange={(ev) => onName(ev.target.value)}
            onBlur={onFieldDone}
          />
        </label>
        <label className="width">
          Width (m)
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={draft}
            aria-label={`Edge ${n} road width in metres`}
            aria-invalid={missing}
            onChange={(ev) => {
              setDraft(ev.target.value);
              onWidth(parseWidth(ev.target.value));
            }}
            onBlur={onFieldDone}
          />
        </label>
      </div>
      <p className={`source ${edge.widthSource === 'user' ? 'user' : 'estimated'}`} data-testid={`road-source-${edge.edgeIndex}`}>
        {widthSourceText(edge, roadsLoaded)}
      </p>
    </li>
  );
}

export default function RoadEdgesPanel({
  plot,
  roadEdges,
  roadMode,
  drawing = false,
  onRoadMode,
  onToggle,
  onName,
  onWidth,
  onFieldDone,
  roadsLoaded = true,
}: Props) {
  const isRoad = new Set(roadEdges.map((e) => e.edgeIndex));
  return (
    <section>
      <h2>Road edges</h2>
      <div className="segmented" role="radiogroup" aria-label="Map clicks">
        <label className={roadMode ? undefined : 'on'}>
          <input type="radio" name="map-clicks" checked={!roadMode} onChange={() => onRoadMode(false)} />
          Edit corners
        </label>
        <label className={roadMode ? 'on' : undefined} title={drawing ? 'Finish or cancel the new plot first' : undefined}>
          <input type="radio" name="map-clicks" checked={roadMode} disabled={drawing} onChange={() => onRoadMode(true)} />
          Mark roads
        </label>
      </div>
      <p className="hint" data-testid="road-mode-hint">
        {roadMode
          ? 'Click anywhere along a plot edge that faces a public road to mark it; click it again to unmark it. Corner editing is paused: choose Edit corners to reshape the plot.'
          : 'Choose Mark roads, then click each plot edge that faces a public road. Or press an edge number here.'}
      </p>
      <div className="chips" role="group" aria-label="Plot edges">
        {plot.map((_, i) => (
          <button
            key={i}
            type="button"
            className="chip"
            aria-pressed={isRoad.has(i)}
            aria-label={`Edge ${i + 1} faces a road`}
            onClick={() => onToggle(i)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      {roadEdges.length > 0 ? (
        <ul className="road-edges">
          {roadEdges.map((e) => (
            <RoadEdgeFields
              roadsLoaded={roadsLoaded}
              key={e.edgeIndex}
              edge={e}
              lengthM={edgeLengthM(plot, e.edgeIndex)}
              onName={(name) => onName(e.edgeIndex, name)}
              onWidth={(w) => onWidth(e.edgeIndex, w)}
              onFieldDone={onFieldDone}
            />
          ))}
        </ul>
      ) : (
        <p className="hint">No road edge yet: road setbacks and the 2x plane are off, and a high-rise has no access.</p>
      )}
    </section>
  );
}
