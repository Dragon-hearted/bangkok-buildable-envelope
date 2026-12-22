import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { compute } from './core/compute';
import type { EnvelopeKind } from './core/types';
import MapView, { type MapController, type MapProblem } from './map/MapView';
import { demoPlot, type DemoId } from './state/demoPlots';
import { loadSiteData } from './state/siteData';
import { createSiteStore, summarize } from './state/store';
import type { EnvelopeVisibility } from './ui/EnvelopePanel';
import Legend from './ui/Legend';
import MapNotice from './ui/MapNotice';
import ResultsCard from './ui/ResultsCard';
import Sidebar from './ui/Sidebar';
import ZoneBanner from './ui/ZoneBanner';

export default function App() {
  const [store] = useState(() => createSiteStore({ compute }));
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [map, setMap] = useState<MapController | null>(null);
  const [mapProblem, setMapProblem] = useState<MapProblem | null>(null);
  const [show, setShow] = useState<EnvelopeVisibility>({ ordinary: true, highRise: true });

  useEffect(() => {
    let live = true;
    loadSiteData().then(
      (data) => live && store.setData(data),
      (err: unknown) => live && store.setDataError(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
    };
  }, [store]);

  // The first problem stays: every failed tile reports again, and the notice must not flicker. A map that failed
  // before it loaded and then loaded after all only lost some tiles. A dismissed tile notice stays dismissed.
  const [tilesDismissed, setTilesDismissed] = useState(false);
  const onProblem = useCallback((p: MapProblem) => setMapProblem((prev) => prev ?? p), []);
  useEffect(() => {
    if (map) setMapProblem((p) => (p?.kind === 'failed' ? { kind: 'tiles', message: p.message } : p));
  }, [map]);

  useEffect(() => {
    if (!map) return;
    for (const kind of ['ordinary', 'highRise'] as const) map.layers.setEnvelopeVisible(kind, show[kind]);
  }, [map, show]);

  /** A plot set from outside (a demo, the test hook): through terra-draw, so it is editable, then the camera. */
  const placePlot = useCallback(
    (ring: [number, number][], bearing?: number): boolean => {
      if (!map) return false;
      map.draw.setPlot(ring);
      const { plot, plotError } = store.getState();
      if (!plot || plotError) return false;
      map.layers.focus(plot, bearing);
      return true;
    },
    [map, store],
  );

  /** One click: the demo's plot, its road edges (named and sized from the map data) and its building type. */
  const loadDemo = useCallback(
    (id: DemoId) => {
      const demo = demoPlot(id);
      if (!demo || !placePlot(demo.plot, demo.bearing)) return;
      for (const i of demo.roadEdges) store.setRoadEdge(i);
      store.setType(demo.type);
      // A demo shows the real rules: previews switched off for another plot do not carry over (S8 W1).
      store.setDisabledRules([]);
    },
    [placePlot, store],
  );

  // Test hook for the e2e tests.
  useEffect(() => {
    if (!map) return;
    // compute() durations, one per recompute, for the frame-time measurement (e2e/break-perf.spec.ts).
    let times: number[] = [];
    let seen = store.getState().computeCount;
    const unsubscribe = store.subscribe(() => {
      const { computeCount, computeMs } = store.getState();
      if (computeCount === seen) return;
      seen = computeCount;
      if (computeMs !== null) times.push(computeMs);
      if (times.length > 10_000) times = times.slice(-5_000);
    });
    window.__site = {
      setPlot: (ring) => void placePlot(ring),
      loadDemo,
      getPlot: () => store.getState().plot,
      setRoadEdge: (edgeIndex, opts) => store.setRoadEdge(edgeIndex, opts),
      clearRoadEdges: () => store.clearRoadEdges(),
      setType: (type) => store.setType(type),
      setDisabledRules: (ids) => store.setDisabledRules(ids),
      setFloors: (design, n) => store.setFloors(design, n),
      selectDesign: (id) => store.selectDesign(id),
      getMassing: () => map.layers.massing(),
      getResult() {
        store.flush();
        return summarize(store.getState());
      },
      takeComputeTimes() {
        const out = times;
        times = [];
        return out;
      },
      toScreen: (p) => map.toScreen(p),
      whenIdle: () => map.whenIdle(),
    };
    return () => {
      unsubscribe();
      delete window.__site;
    };
  }, [map, store, placePlot, loadDemo]);

  const onShow = useCallback((kind: EnvelopeKind, visible: boolean) => setShow((s) => ({ ...s, [kind]: visible })), []);

  return (
    <>
      <MapView store={store} onReady={setMap} onProblem={onProblem} />
      {state.plot && <ZoneBanner zone={state.zone} />}
      <MapNotice
        ready={map !== null}
        problem={mapProblem?.kind === 'tiles' && tilesDismissed ? null : mapProblem}
        onDismiss={() => setTilesDismissed(true)}
      />
      <Legend />
      {state.plot && state.result && (
        <ResultsCard
          result={state.result}
          type={state.type}
          zone={state.zone}
          zoneUnchecked={state.dataError !== null}
          missingWidths={state.roadEdges.filter((e) => e.widthM === null).length}
          designsStale={state.designsStale}
          selected={state.selectedDesign}
          onSelect={store.selectDesign}
        />
      )}
      <Sidebar
        state={state}
        store={store}
        ready={map !== null}
        onDraw={() => map?.draw.startDraw()}
        onDemo={loadDemo}
        show={show}
        onShow={onShow}
      />
    </>
  );
}
