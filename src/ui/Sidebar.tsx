import type { EnvelopeKind } from '../core/types';
import type { SiteState, SiteStore } from '../state/store';
import DesignPanel from './DesignPanel';
import EnvelopePanel,{ type EnvelopeVisibility } from './EnvelopePanel';
import PlotPanel from './PlotPanel';
import RoadEdgesPanel from './RoadEdgesPanel';
import RulesPanel from './RulesPanel';
import SitePanel from './SitePanel';
import TypeSelector from './TypeSelector';

interface Props {
  state: SiteState;
  store: SiteStore;
  ready: boolean;
  onDraw(): void;
  show: EnvelopeVisibility;
  onShow(kind: EnvelopeKind, visible: boolean): void;
}

/** Warnings the UI knows before compute runs. */
function inputWarnings(state: SiteState): string[] {
  const out = state.roadEdges
    .filter((e) => e.widthM === null)
    .map((e) => `Edge ${e.edgeIndex + 1}: the road width is missing, so this edge is not treated as a road yet.`);
  if (state.dataError) out.unshift(`The site data did not load (${state.dataError}): the zone and station checks are off.`);
  return out;
}

export default function Sidebar({ state, store, ready, onDraw, show, onShow }: Props) {
  const { plot } = state;
  return (
    <aside className="panel">
      <header>
        <h1>Bangkok buildable envelope</h1>
        <p className="subtitle">Zone ย.10-7 · Asok / Phrom Phong · 2013 Bangkok plan</p>
      </header>
      <PlotPanel plot={plot} error={state.plotError} ready={ready} onDraw={onDraw} />
      {plot && (
        <>
          <TypeSelector type={state.type} onChange={store.setType} />
          <RoadEdgesPanel
            plot={plot}
            roadEdges={state.roadEdges}
            roadMode={state.roadMode}
            onRoadMode={store.setRoadMode}
            onToggle={store.toggleRoadEdge}
            onName={(i, roadName) => store.setRoadEdge(i, { roadName })}
            onWidth={(i, widthM) => store.setRoadEdge(i, { widthM })}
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
            />
          )}
          {state.result && <RulesPanel rules={state.result.rules} disabledRules={state.disabledRules} onToggle={store.toggleRule} />}
        </>
      )}
    </aside>
  );
}
