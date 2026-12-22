import { ringAreaM2, type LonLat } from '../core/geo/projection';
import { formatThaiArea } from '../core/geo/units';
import { DEMO_PLOTS, type DemoId } from '../state/demoPlots';
import { MAX_CORNERS } from '../state/plotCheck';
import { area } from './format';

interface Props {
  plot: LonLat[] | null;
  error: string | null;
  ready: boolean;
  /** Mark roads is on: corner editing is paused. */
  roadMode: boolean;
  onDraw(): void;
  onDemo(id: DemoId): void;
}

function hint(plot: LonLat[] | null, roadMode: boolean): string {
  if (!plot) return 'Press Draw plot, click each corner on the map, then click the first corner again to close. Or load a demo plot.';
  // S5 W8: in Mark roads mode corners cannot be dragged, so the hint must not say they can.
  if (roadMode) return 'Corner editing is paused while Mark roads is on. Choose Edit corners under Road edges to reshape the plot.';
  // S8 C1: at the cap the midpoint handles are gone, so say why.
  if (plot.length >= MAX_CORNERS)
    return `Drag a corner, or right-click one to remove it. The plot has ${MAX_CORNERS} corners, the most the tool takes, so edge midpoints add no more.`;
  return 'Drag a corner, or an edge midpoint to add a corner. Right-click a corner to remove it.';
}

export default function PlotPanel({ plot, error, ready, roadMode, onDraw, onDemo }: Props) {
  const m2 = plot ? ringAreaM2(plot) : 0;

  return (
    <section className="plot-panel">
      <h2>Plot</h2>
      <div className="plot-actions">
        <button type="button" onClick={onDraw} disabled={!ready}>
          Draw plot
        </button>
        <div className="demos" role="group" aria-label="Demo plots">
          <span className="demos-label">Or load a demo plot:</span>
          {DEMO_PLOTS.map((d) => (
            <button
              key={d.id}
              type="button"
              className="demo"
              title={d.about}
              aria-label={`Demo plot: ${d.label}`}
              data-testid={`demo-${d.id}`}
              disabled={!ready}
              onClick={() => onDemo(d.id)}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
      <p className="hint" data-testid="plot-hint">
        {hint(plot, roadMode)}
      </p>
      {plot && (
        <dl>
          <dt>Area</dt>
          <dd data-testid="area-m2">{area(m2)}</dd>
          <dt>Thai units</dt>
          <dd data-testid="area-thai">{formatThaiArea(m2)}</dd>
          <dt>Corners</dt>
          <dd data-testid="vertex-count">{plot.length}</dd>
        </dl>
      )}
      {error && (
        <p className="error" role="alert" data-testid="plot-error">
          {error}
        </p>
      )}
    </section>
  );
}
