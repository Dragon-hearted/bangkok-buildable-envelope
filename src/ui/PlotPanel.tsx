import type { MouseEvent } from 'react';
import { ringAreaM2, type LonLat } from '../core/geo/projection';
import { formatThaiArea } from '../core/geo/units';
import { DEMO_PLOTS, type DemoId } from '../state/demoPlots';
import { MAX_CORNERS } from '../state/plotCheck';
import type { DrawingState } from '../state/store';
import { area } from './format';
import type { DrawControls } from './Sidebar';

interface Props {
  plot: LonLat[] | null;
  error: string | null;
  ready: boolean;
  /** Mark roads is on: corner editing is paused. */
  roadMode: boolean;
  /** A new plot is being drawn, or null (S11). */
  drawing: DrawingState | null;
  canUndo: boolean;
  canRedo: boolean;
  draw: DrawControls;
  onDemo(id: DemoId): void;
  onUndo(): void;
  onRedo(): void;
  onClear(): void;
}

function hint(plot: LonLat[] | null, roadMode: boolean, drawing: boolean): string {
  // S11: the keys are named here, as there is no menu to find them in.
  if (drawing)
    return 'Click each corner on the map (tap on a touch screen). To close the plot, press Enter or Finish plot, or click the first corner. Backspace undoes a corner; Escape cancels.';
  if (!plot) return 'Press Draw plot, click each corner on the map, then click the first corner again to close. Or load a demo plot.';
  // S5 W8: in Mark roads mode corners cannot be dragged, so the hint must not say they can.
  if (roadMode) return 'Corner editing is paused while Mark roads is on. Choose Edit corners under Road edges to reshape the plot.';
  // S8 C1: at the cap the midpoint handles are gone, so say why.
  if (plot.length >= MAX_CORNERS)
    return `Drag a corner, or right-click one to remove it. The plot has ${MAX_CORNERS} corners, the most the tool takes, so edge midpoints add no more.`;
  return 'Drag a corner, or an edge midpoint to add a corner. Right-click a corner to remove it.';
}

const corners = (n: number) => `${n} corner${n === 1 ? '' : 's'}`;

export default function PlotPanel({ plot, error, ready, roadMode, drawing, canUndo, canRedo, draw, onDemo, onUndo, onRedo, onClear }: Props) {
  const m2 = plot ? ringAreaM2(plot) : 0;
  /**
   * A click or tap on a drawing button gives the focus back to the map, so Enter then closes the plot instead of
   * pressing the button again (S11 W2). A key press on a button the user tabbed to (detail 0) leaves it there.
   */
  const thenMap = (fn: () => void) => (e: MouseEvent) => {
    fn();
    if (e.detail > 0) draw.focusMap();
  };

  return (
    <section className="plot-panel">
      <h2>Plot</h2>
      <div className="plot-actions">
        <div className="plot-buttons main-buttons">
          <button type="button" onClick={draw.start} disabled={!ready}>
            Draw plot
          </button>
          {plot && !drawing && (
            <button type="button" onClick={onClear} title="Remove the plot and its road edges (Undo brings them back)">
              Clear plot
            </button>
          )}
          {/* While drawing, undo means undo corner: these act on the inputs only. */}
          <span className="history" role="group" aria-label="Undo and redo">
            <button type="button" onClick={onUndo} disabled={!canUndo || drawing !== null} title="Undo the last change (Ctrl+Z or ⌘Z)">
              Undo
            </button>
            <button type="button" onClick={onRedo} disabled={!canRedo || drawing !== null} title="Redo (Ctrl+Shift+Z, ⌘⇧Z or Ctrl+Y)">
              Redo
            </button>
          </span>
        </div>
        {drawing && (
          <div className="drawing" role="group" aria-label="New plot" data-testid="drawing">
            <p className="drawing-count" data-testid="drawing-corners">
              New plot: {corners(drawing.corners)} placed
            </p>
            <div className="plot-buttons">
              <button type="button" onClick={thenMap(draw.undoCorner)} disabled={drawing.corners === 0} title="Backspace or Ctrl+Z">
                Undo corner
              </button>
              <button
                type="button"
                onClick={thenMap(draw.finish)}
                disabled={drawing.corners < 3}
                aria-describedby={drawing.corners < 3 ? 'finish-why' : undefined}
                title="Enter"
              >
                Finish plot
              </button>
              <button type="button" onClick={thenMap(draw.cancel)} title={plot ? 'Escape: keep the plot from before' : 'Escape'}>
                Cancel
              </button>
            </div>
            {drawing.corners < 3 && (
              <p className="muted drawing-why" id="finish-why" data-testid="finish-why">
                Add at least 3 corners
              </p>
            )}
          </div>
        )}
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
        {hint(plot, roadMode, drawing !== null)}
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
