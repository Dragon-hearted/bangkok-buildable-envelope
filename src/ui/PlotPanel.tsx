import { ringAreaM2, type LonLat } from '../core/geo/projection';
import { formatThaiArea } from '../core/geo/units';

interface Props {
  plot: LonLat[] | null;
  error: string | null;
  ready: boolean;
  onDraw(): void;
}

const oneDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 };

export default function PlotPanel({ plot, error, ready, onDraw }: Props) {
  const area = plot ? ringAreaM2(plot) : 0;

  return (
    <aside className="panel">
      <h1>Bangkok buildable envelope</h1>
      <button type="button" onClick={onDraw} disabled={!ready}>
        Draw plot
      </button>
      <p className="hint">
        {plot
          ? 'Drag a corner or an edge midpoint to reshape. Right-click a corner to remove it.'
          : 'Press Draw plot, click each corner, then click the first corner again to close.'}
      </p>
      {plot && (
        <dl>
          <dt>Area</dt>
          <dd data-testid="area-m2">{area.toLocaleString('en-US', oneDecimal)} m²</dd>
          <dt>Thai units</dt>
          <dd data-testid="area-thai">{formatThaiArea(area)}</dd>
          <dt>Corners</dt>
          <dd data-testid="vertex-count">{plot.length}</dd>
        </dl>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </aside>
  );
}
