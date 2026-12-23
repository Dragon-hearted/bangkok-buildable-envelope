// Step 2: the road the plot faces, in one line, and the building type. Marking and editing roads opens in place.
import type { MouseEvent } from 'react';
import type { LonLat } from '../core/geo/projection';
import type { RoadEdgeState } from '../state/roadEdges';
import type { SiteState, SiteStore } from '../state/store';
import { DisclosureButton, DisclosureRegion, type Section } from './Disclosure';
import { oneDecimal } from './format';
import { NoRoad } from './ResultsCard';
import RoadEdgesPanel from './RoadEdgesPanel';
import { StepHeading } from './StepHeading';
import TypeSelector from './TypeSelector';

/** One line per road: two edges on the same road with the same width read as one. */
function roadLines(edges: RoadEdgeState[]): { name: string; width: string }[] {
  const lines = new Map<string, { name: string; width: string }>();
  for (const e of edges) {
    const name = e.roadName || 'Unnamed road';
    const width = e.widthM === null ? 'width missing' : `${oneDecimal(e.widthM)} m${e.widthSource === 'user' ? '' : ', est.'}`;
    lines.set(`${name}|${width}`, { name, width });
  }
  return [...lines.values()];
}

const MAX_LINES = 3;

function RoadSummary({ edges }: { edges: RoadEdgeState[] }) {
  const lines = roadLines(edges);
  const more = lines.length - MAX_LINES;
  return (
    <ul className="road-summary" data-testid="road-summary">
      {lines.slice(0, MAX_LINES).map((l) => (
        <li key={l.name + l.width}>
          {l.name} · {l.width}
        </li>
      ))}
      {more > 0 && <li>and {more} more under Edit road</li>}
      {!lines.length && <li>No road marked</li>}
    </ul>
  );
}

/** Edges marked as roads whose width the tool cannot use, when another road does count (else NoRoad says it). */
function MissingWidth({ edges }: { edges: RoadEdgeState[] }) {
  const n = edges.filter((e) => e.widthM === null).map((e) => e.edgeIndex + 1);
  if (!n.length) return null;
  const one = n.length === 1;
  return (
    <p className="hint" data-testid="road-width-missing">
      {one ? `Edge ${n[0]} has` : `Edges ${n.join(', ')} have`} no usable road width, so {one ? 'it is' : 'they are'} not
      treated as a road yet. Enter the width under Edit road.
    </p>
  );
}

interface Props {
  plot: LonLat[];
  state: SiteState;
  store: SiteStore;
  section: Section;
  compact: boolean;
  /** Marking starts from the button here: a phone folds its sheet, so the map can be tapped. */
  onMarking(): void;
}

export default function RoadStep({ plot, state, store, section, compact, onMarking }: Props) {
  const { roadEdges, result, roadMode } = state;
  const drawing = state.drawing !== null;
  const missing = roadEdges.filter((e) => e.widthM === null).length;
  // On a phone the strip over the map says that no road counts.
  const noRoad = result !== null && !result.site.roadGroups.length;
  const alert = noRoad ? !compact && <NoRoad result={result} missingWidths={missing} /> : missing > 0 && <MissingWidth edges={roadEdges} />;
  // One button that starts and ends the mode, so it keeps the focus. Only the first click of a double-click counts.
  const flipMode = (e: MouseEvent) => {
    if (e.detail > 1) return;
    store.setRoadMode(!roadMode);
    if (roadMode) return;
    // The edge numbers help on a desktop. On a phone the map does, and the folded sheet keeps the mode line and Done.
    if (!compact) section.setOpen(true);
    onMarking();
  };
  return (
    <section className="step road-step">
      <StepHeading n={2}>Road and building type</StepHeading>
      {(compact || roadEdges.length > 0) && <RoadSummary edges={roadEdges} />}
      {alert && (
        <div className="road-alert" data-testid="road-alert">
          {alert}
        </div>
      )}
      <p className="road-mode" role="status" data-testid="road-mode-on">
        {roadMode && (
          <>
            <strong>Marking roads.</strong> {compact ? 'Tap' : 'Click'} each plot edge on the map that faces a public road, then press Done.
          </>
        )}
      </p>
      <div className="plot-buttons">
        <button
          type="button"
          // The next step after a plot is drawn, until a road is marked. While marking, the next step is on the map.
          className={roadMode || roadEdges.length ? undefined : 'primary'}
          data-testid={roadMode ? 'road-done' : 'mark-roads'}
          disabled={drawing}
          title={
            drawing
              ? 'Finish or cancel the new plot first'
              : roadMode
                ? 'Stop marking roads: drag corners again'
                : 'Then click each plot edge on the map that faces a public road'
          }
          onClick={flipMode}
        >
          {roadMode ? 'Done' : 'Mark roads'}
        </button>
        <DisclosureButton section={section} className="edit-road" title="Road names, widths and edge numbers">
          Edit road
        </DisclosureButton>
      </div>
      <DisclosureRegion section={section}>
        <RoadEdgesPanel
          plot={plot}
          roadEdges={roadEdges}
          roadMode={state.roadMode}
          drawing={drawing}
          onRoadMode={store.setRoadMode}
          onToggle={store.toggleRoadEdge}
          onName={(i, roadName) => store.setRoadEdge(i, { roadName })}
          onWidth={(i, widthM) => store.setRoadEdge(i, { widthM })}
          onFieldDone={store.endEdit}
          roadsLoaded={state.dataError === null}
        />
      </DisclosureRegion>
      <TypeSelector type={state.type} onChange={store.setType} />
    </section>
  );
}
