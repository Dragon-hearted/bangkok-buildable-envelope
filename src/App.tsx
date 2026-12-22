import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { compute } from './core/compute';
import type { EnvelopeKind } from './core/types';
import MapView, { type MapController } from './map/MapView';
import { loadSiteData } from './state/siteData';
import { createSiteStore, summarize } from './state/store';
import type { EnvelopeVisibility } from './ui/EnvelopePanel';
import Sidebar from './ui/Sidebar';
import ZoneBanner from './ui/ZoneBanner';

export default function App() {
  const [store] = useState(() => createSiteStore({ compute }));
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [map, setMap] = useState<MapController | null>(null);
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

  useEffect(() => {
    if (!map) return;
    for (const kind of ['ordinary', 'highRise'] as const) map.layers.setEnvelopeVisible(kind, show[kind]);
  }, [map, show]);

  // Test hook for the e2e tests.
  useEffect(() => {
    if (!map) return;
    window.__site = {
      setPlot(ring) {
        map.draw.setPlot(ring);
        const { plot, plotError } = store.getState();
        if (plot && !plotError) map.layers.focus(plot);
      },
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
      toScreen: (p) => map.toScreen(p),
    };
    return () => {
      delete window.__site;
    };
  }, [map, store]);

  const onShow = useCallback((kind: EnvelopeKind, visible: boolean) => setShow((s) => ({ ...s, [kind]: visible })), []);

  return (
    <>
      <MapView store={store} onReady={setMap} />
      {state.plot && <ZoneBanner zone={state.zone} />}
      <Sidebar
        state={state}
        store={store}
        ready={map !== null}
        onDraw={() => map?.draw.startDraw()}
        show={show}
        onShow={onShow}
      />
    </>
  );
}
