import { useEffect, useRef, useState } from 'react';
import type { EnvelopeKind } from '../core/types';
import type { PhotorealState } from '../map/photoreal';
import type { DemoId } from '../state/demoPlots';
import type { SiteState, SiteStore } from '../state/store';
import DesignPanel from './DesignPanel';
import EnvelopePanel, { type EnvelopeVisibility } from './EnvelopePanel';
import { useCompact, usePublishHeight } from './layout';
import PhotorealToggle from './PhotorealToggle';
import PlotPanel from './PlotPanel';
import RoadEdgesPanel from './RoadEdgesPanel';
import RulesPanel from './RulesPanel';
import SitePanel from './SitePanel';
import TypeSelector from './TypeSelector';

/** The drawing of a new plot, on the map (S11). */
export interface DrawControls {
  start(): void;
  undoCorner(): void;
  finish(): void;
  cancel(): void;
  /** Focus the map canvas, so Enter closes the plot. */
  focusMap(): void;
}

interface Props {
  state: SiteState;
  store: SiteStore;
  ready: boolean;
  draw: DrawControls;
  onDemo(id: DemoId): void;
  show: EnvelopeVisibility;
  onShow(kind: EnvelopeKind, visible: boolean): void;
  photoreal: PhotorealState;
  onPhotoreal(on: boolean): void;
}

/** Warnings the UI knows before compute runs. */
function inputWarnings(state: SiteState): string[] {
  return state.roadEdges
    .filter((e) => e.widthM === null)
    .map((e) =>
      e.userWidth
        ? `Edge ${e.edgeIndex + 1}: the road width is missing or not usable (above 0, up to 100 m), so this edge is not treated as a road yet.`
        : `Edge ${e.edgeIndex + 1}: the road width is missing, so this edge is not treated as a road yet.`,
    );
}

/** The site data: loading, or why it failed and what that turns off. */
function DataStatus({ state }: { state: SiteState }) {
  if (state.dataError)
    return (
      <div className="error data-status" role="alert" data-testid="data-error">
        <p>
          <strong>The site data did not load</strong> ({state.dataError}). Without it there are no context buildings,
          road estimates, zone or station checks. You can still draw a plot and type the road widths.
        </p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  if (!state.data)
    return (
      <p className="status data-status" role="status" data-testid="data-loading">
        <span className="spinner" aria-hidden="true" /> Loading the site data: buildings, roads, stations and the zone…
      </p>
    );
  return null;
}

export default function Sidebar({ state, store, ready, draw, onDemo, show, onShow, photoreal, onPhotoreal }: Props) {
  const { plot } = state;
  // On a phone the sidebar is a bottom sheet (S12): collapsed, it shows the title and the plot buttons over the map.
  const compact = useCompact();
  const [expanded, setExpanded] = useState(false);
  const drawing = state.drawing !== null;
  // While drawing, taps must reach the map: the sheet folds down to the drawing's own buttons.
  useEffect(() => {
    if (drawing) setExpanded(false);
  }, [drawing]);
  const sheet = useRef<HTMLElement>(null);
  // The attribution, the legend and the camera fit sit above it.
  usePublishHeight(sheet, '--sheet-h', compact);
  const classes = ['panel', expanded ? 'expanded' : 'collapsed', drawing && 'is-drawing', plot && 'has-plot'].filter(Boolean).join(' ');
  return (
    <aside className={classes} aria-label="Inputs and details" ref={sheet}>
      <button
        type="button"
        className="sheet-toggle"
        aria-expanded={expanded}
        title={expanded ? 'Fold the sheet down to show more of the map' : 'Road edges, building type, site, envelope, designs and rules'}
        data-testid="sheet-toggle"
        onClick={() => setExpanded((open) => !open)}
      >
        <span className="sheet-grip" aria-hidden="true" />
        {expanded ? 'Hide details' : 'Show details'}
      </button>
      <header>
        <h1>Bangkok buildable envelope</h1>
        <p className="subtitle">Zone ย.10-7 · Asok / Phrom Phong · 2013 Bangkok plan</p>
      </header>
      <PhotorealToggle state={photoreal} ready={ready} onChange={onPhotoreal} />
      <DataStatus state={state} />
      <PlotPanel
        plot={plot}
        error={state.plotError}
        ready={ready}
        roadMode={state.roadMode}
        drawing={state.drawing}
        canUndo={state.canUndo}
        canRedo={state.canRedo}
        draw={draw}
        onDemo={(id) => {
          setExpanded(false); // the plot, its envelope and the result then show on the map
          onDemo(id);
        }}
        onUndo={store.undo}
        onRedo={store.redo}
        onClear={store.clearPlot}
      />
      {plot && (
        <>
          <TypeSelector type={state.type} onChange={store.setType} />
          <RoadEdgesPanel
            plot={plot}
            roadEdges={state.roadEdges}
            roadMode={state.roadMode}
            drawing={state.drawing !== null}
            onRoadMode={store.setRoadMode}
            onToggle={store.toggleRoadEdge}
            onName={(i, roadName) => store.setRoadEdge(i, { roadName })}
            onWidth={(i, widthM) => store.setRoadEdge(i, { widthM })}
            onFieldDone={store.endEdit}
            roadsLoaded={state.dataError === null}
          />
          <SitePanel zone={state.zone} station={state.station} dataLoaded={state.data !== null || state.dataError !== null} />
          <EnvelopePanel
            result={state.result}
            computeError={state.computeError}
            inputWarnings={inputWarnings(state)}
            show={show}
            onShow={onShow}
          />
          {state.result && (
            <DesignPanel
              designs={state.result.designs}
              type={state.type}
              selected={state.selectedDesign}
              floorsOverride={state.floorsOverride}
              onSelect={store.selectDesign}
              onFloors={store.setFloors}
              stale={state.designsStale}
            />
          )}
          {state.result && <RulesPanel rules={state.result.rules} disabledRules={state.disabledRules} onToggle={store.toggleRule} />}
        </>
      )}
    </aside>
  );
}
