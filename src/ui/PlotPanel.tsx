// Step 1, the plot: draw it, its area and zone, undo and redo. Demo plots and the rest are one click away in More.
// While a new plot is drawn, the step holds only the drawing: the count, its area, one hint, three buttons and More.
import type { MouseEvent, ReactNode } from 'react';
import { ringAreaM2, type LonLat } from '../core/geo/projection';
import { formatThaiArea } from '../core/geo/units';
import type { ZoneStatus } from '../core/types';
import { DEMO_PLOTS, type DemoId } from '../state/demoPlots';
import { MAX_CORNERS } from '../state/plotCheck';
import type { DrawingState } from '../state/store';
import { DisclosureButton, DisclosureRegion, useSection } from './Disclosure';
import { area } from './format';
import { Scope } from './ResultsCard';
import type { DrawControls } from './Sidebar';
import { StepHeading } from './StepHeading';
import ZoneBanner from './ZoneBanner';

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
  zone: ZoneStatus | null;
  /** The site data failed, so the zone was never checked. */
  zoneUnchecked: boolean;
  /** The phone layout: the zone is over the map, and Clear plot stays in sight. */
  compact: boolean;
  draw: DrawControls;
  onDemo(id: DemoId): void;
  onUndo(): void;
  onRedo(): void;
  onClear(): void;
}

/** S11: the ways to place, close, undo and cancel, with the keys, for a screen reader. In sight, each button's title names its key. */
const DRAWING_KEYS =
  'Click each corner on the map (tap on a touch screen). To close the plot, press Enter or Finish plot, or click the first corner. Backspace undoes a corner; Escape cancels.';

function hint(plot: LonLat[] | null, roadMode: boolean): string {
  if (!plot) return 'Press Draw plot, then click each corner on the map.';
  // S5 W8: in Mark roads mode corners cannot be dragged, so the hint must not say they can.
  if (roadMode) return 'Corner editing is paused while Mark roads is on. Choose Edit corners under Edit road to reshape the plot.';
  // S8 C1: at the cap the midpoint handles are gone, so say why.
  if (plot.length >= MAX_CORNERS)
    return `Drag a corner, or right-click one to remove it. The plot has ${MAX_CORNERS} corners, the most the tool takes, so edge midpoints add no more.`;
  return 'Drag a corner to reshape the plot.';
}

const corners = (n: number) => `${n} corner${n === 1 ? '' : 's'}`;

/**
 * What a drawing does not need: starting over, the undo of the inputs (off meanwhile) and the demos. Its own section
 * state, so it is closed at each start, and the plot's More is as it was after Cancel.
 */
function DrawingMore({ ready, onStart, children }: { ready: boolean; onStart(): void; children: ReactNode }) {
  const more = useSection('more');
  const startOver = () => {
    more.setOpen(false);
    onStart();
  };
  return (
    <>
      <div className="plot-actions">
        <DisclosureButton section={more} title="Start over, demo plots">
          More
        </DisclosureButton>
      </div>
      <DisclosureRegion section={more} className="more">
        <div className="plot-buttons">
          <button type="button" onClick={startOver} disabled={!ready} title="Start the new plot again">
            Draw plot
          </button>
          {children}
        </div>
      </DisclosureRegion>
    </>
  );
}

export default function PlotPanel(props: Props) {
  const { plot, error, ready, roadMode, drawing, canUndo, canRedo, zone, zoneUnchecked, compact, draw } = props;
  const more = useSection('more');
  const m2 = plot ? ringAreaM2(plot) : 0;
  /**
   * A click or tap on a drawing button gives the focus back to the map, so Enter then closes the plot instead of
   * pressing the button again (S11 W2). A key press on a button the user tabbed to (detail 0) leaves it there.
   */
  const thenMap = (fn: () => void) => (e: MouseEvent) => {
    fn();
    if (e.detail > 0) draw.focusMap();
  };

  const clear = (
    <button type="button" onClick={props.onClear} title="Remove the plot and its road edges (Undo brings them back)">
      Clear plot
    </button>
  );
  const demos = (
    <div className="demos" role="group" aria-label="Demo plots">
      <span className="demos-label">{plot ? 'Open a demo plot' : 'Or open a demo plot'}</span>
      {DEMO_PLOTS.map((d) => (
        <button
          key={d.id}
          type="button"
          className="demo"
          title={d.about}
          aria-label={`Demo plot: ${d.label}`}
          data-testid={`demo-${d.id}`}
          disabled={!ready}
          onClick={() => props.onDemo(d.id)}
        >
          {d.label}
        </button>
      ))}
    </div>
  );

  const history = (
    // While drawing, undo means undo corner: these act on the inputs only.
    <span className="history" role="group" aria-label="Undo and redo">
      <button type="button" onClick={props.onUndo} disabled={!canUndo || drawing !== null} title="Undo the last change (Ctrl+Z or ⌘Z)">
        Undo
      </button>
      <button type="button" onClick={props.onRedo} disabled={!canRedo || drawing !== null} title="Redo (Ctrl+Shift+Z, ⌘⇧Z or Ctrl+Y)">
        Redo
      </button>
    </span>
  );

  if (drawing) {
    const few = drawing.corners < 3;
    return (
      <section className="step plot-panel">
        <div className="drawing plot-actions" role="group" aria-label="New plot" data-testid="drawing">
          <h2 className="drawing-count" data-testid="drawing-corners">
            New plot: {corners(drawing.corners)} placed
          </h2>
          <p className="hint" aria-hidden="true" data-testid="drawing-hint">
            Click each corner. To close, click the first one.
          </p>
          <p className="sr-only" data-testid="plot-hint">
            {DRAWING_KEYS}
          </p>
          {/* One line in every state, so the buttons under it stay where they are. */}
          <p className="drawing-area" data-testid="drawing-area">
            {few ? (
              <span className="muted" id="finish-why" data-testid="finish-why">
                Add at least 3 corners
              </span>
            ) : drawing.areaM2 === undefined ? (
              'No area: the closing side would cross'
            ) : (
              <>
                Area inside the corners so far: <span data-testid="drawing-m2">{area(drawing.areaM2)}</span>
              </>
            )}
          </p>
          <div className="plot-buttons">
            <button
              type="button"
              className="primary"
              onClick={thenMap(draw.finish)}
              disabled={few}
              aria-describedby={few ? 'finish-why' : undefined}
              title="Enter"
            >
              Finish plot
            </button>
            <button type="button" onClick={thenMap(draw.undoCorner)} disabled={drawing.corners === 0} title="Backspace or Ctrl+Z">
              Undo corner
            </button>
            <button type="button" onClick={thenMap(draw.cancel)} title={plot ? 'Escape: keep the plot from before' : 'Escape'}>
              Cancel
            </button>
          </div>
        </div>
        {error && (
          <p className="error" role="alert" data-testid="plot-error">
            {error}
          </p>
        )}
        <DrawingMore ready={ready} onStart={draw.start}>
          {history}
          {demos}
        </DrawingMore>
      </section>
    );
  }

  return (
    <section className="step plot-panel">
      {plot ? <StepHeading n={1}>Plot</StepHeading> : <h2 className="question">What can you build on this plot?</h2>}
      {plot && (
        <div className="plot-facts">
          <p className="plot-stats">
            <span data-testid="area-m2">{area(m2)}</span> ·{' '}
            <span>
              <span data-testid="vertex-count">{plot.length}</span> corners
            </span>
          </p>
          {!compact && <ZoneBanner zone={zone} />}
        </div>
      )}
      {plot && !compact && <Scope zone={zone} zoneUnchecked={zoneUnchecked} />}
      <p className="hint" data-testid="plot-hint">
        {hint(plot, roadMode)}
      </p>
      {error && (
        <p className="error" role="alert" data-testid="plot-error">
          {error}
        </p>
      )}
      <div className="plot-actions">
        <div className="plot-buttons main-buttons">
          <button type="button" className={plot ? undefined : 'primary'} onClick={draw.start} disabled={!ready}>
            Draw plot
          </button>
          {plot && compact && clear}
          {history}
          {plot && (
            <DisclosureButton section={more} title="Clear plot, demo plots, Thai units">
              More
            </DisclosureButton>
          )}
        </div>
        {!plot && demos}
      </div>
      {plot && (
        <DisclosureRegion section={more} className="more">
          {!compact && <div className="plot-buttons">{clear}</div>}
          {demos}
          <dl>
            <dt>Thai units</dt>
            <dd data-testid="area-thai">{formatThaiArea(m2)}</dd>
          </dl>
          {plot.length < MAX_CORNERS && (
            <p className="hint">Drag the middle of an edge to add a corner. Right-click a corner to remove it.</p>
          )}
        </DisclosureRegion>
      )}
      {!plot && (
        <p className="hint scope-note">Covers zone ย.10-7 (Asok / Phrom Phong) only. A concept tool, not a permit check.</p>
      )}
    </section>
  );
}
