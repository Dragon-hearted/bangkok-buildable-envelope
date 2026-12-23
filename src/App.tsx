import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { compute } from './core/compute';
import type { EnvelopeKind } from './core/types';
import MapView, { type MapController, type MapProblem } from './map/MapView';
import { photorealKey, type Photoreal, type PhotorealState } from './map/photoreal';
import { demoPlot, type DemoId } from './state/demoPlots';
import { loadSiteData } from './state/siteData';
import { createSiteStore, summarize } from './state/store';
import type { EnvelopeVisibility } from './ui/EnvelopePanel';
import HelpCard from './ui/HelpCard';
import { keyAction, pressable, typingIn, type KeyAction } from './ui/keys';
import { useSection } from './ui/Disclosure';
import { isCompact, useCompact } from './ui/layout';
import MapNotice, { PhotorealNotice } from './ui/MapNotice';
import { GoogleAttribution } from './ui/PhotorealToggle';
import ResultsCard from './ui/ResultsCard';
import Sidebar, { type DrawControls } from './ui/Sidebar';
import ViewMenu from './ui/ViewMenu';
import ZoneBanner from './ui/ZoneBanner';

/** Before the map is ready: off, or unconfigured without a key. */
const PHOTOREAL_BEFORE_MAP: PhotorealState = { status: photorealKey() ? 'off' : 'unconfigured', attribution: '', failure: null };
const noSubscribe = () => () => {};
const beforeMap = () => PHOTOREAL_BEFORE_MAP;

function usePhotoreal(photoreal: Photoreal | undefined): PhotorealState {
  return useSyncExternalStore(photoreal?.subscribe ?? noSubscribe, photoreal?.getState ?? beforeMap);
}

export default function App() {
  const [store] = useState(() => createSiteStore({ compute }));
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [map, setMap] = useState<MapController | null>(null);
  const [mapProblem, setMapProblem] = useState<MapProblem | null>(null);
  const compact = useCompact();
  const road = useSection('road');
  const photoreal = usePhotoreal(map?.photoreal);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpButton = useRef<HTMLButtonElement>(null);
  const closeHelp = useCallback((refocus: boolean) => {
    setHelpOpen(false);
    if (refocus) helpButton.current?.focus();
  }, []);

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

  // The map shows the selected design's envelope only. The View menu can show the other or hide both, until another
  // design is selected or this one becomes the other kind of building.
  const selected = state.result?.designs.find((d) => d.id === state.selectedDesign);
  const kind: EnvelopeKind = selected?.highRise ? 'highRise' : 'ordinary';
  const shownFor = `${state.selectedDesign} ${kind}`;
  const [override, setOverride] = useState<{ for: string; show: EnvelopeVisibility } | null>(null);
  if (override && override.for !== shownFor) setOverride(null);
  const show = override?.show ?? { ordinary: kind === 'ordinary', highRise: kind === 'highRise' };
  const showEnvelope = (k: EnvelopeKind) => (on: boolean) => setOverride({ for: shownFor, show: { ...show, [k]: on } });
  useEffect(() => map?.layers.setEnvelopeVisible('ordinary', show.ordinary), [map, show.ordinary]);
  useEffect(() => map?.layers.setEnvelopeVisible('highRise', show.highRise), [map, show.highRise]);

  // Quiet until asked for. The edge chips name edges by number, so the numbers show while roads are edited.
  const [contours, setContours] = useState(false);
  const [edgeNumbers, setEdgeNumbers] = useState(false);
  const [places, setPlaces] = useState(false);
  const numbersShown = edgeNumbers || state.roadMode || road.open;
  useEffect(() => map?.layers.setContours(contours), [map, contours]);

  // On a phone the folded sheet is taller while roads are marked, and the attribution sits on it: no corner of the plot
  // may end up under them. Runs when the mode starts and when the sheet changes size, not when the user moves the map.
  const marking = compact && state.roadMode;
  useEffect(() => {
    const sheet = document.querySelector('.panel');
    if (!map || !marking || !sheet) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      // The attribution follows the sheet one frame later.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          const { plot } = store.getState();
          if (plot && sheet.classList.contains('collapsed')) map.layers.uncoverPlot(plot);
        });
      });
    });
    observer.observe(sheet);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map, marking, store]);
  useEffect(() => map?.layers.setEdgeNumbers(numbersShown), [map, numbersShown]);
  useEffect(() => map?.layers.setPlaces(places), [map, places]);

  /**
   * A plot set from outside (a demo, the test hook): through terra-draw, so it is editable, then the camera. It
   * ends a drawing; a refused one leaves the plot (and the drawing) as they were.
   */
  const placePlot = useCallback(
    (ring: [number, number][], bearing?: number): boolean => {
      if (!map || !map.draw.setPlot(ring)) return false;
      const { plot } = store.getState();
      // On a phone the camera waits a frame: a demo collapses the sheet, and the plot is fitted above it (S12).
      if (plot && isCompact()) requestAnimationFrame(() => map.layers.focus(plot, bearing));
      else if (plot) map.layers.focus(plot, bearing);
      return true;
    },
    [map, store],
  );

  /** One click: the demo's plot, its road edges (named and sized from the map data) and its building type. */
  const loadDemo = useCallback(
    (id: DemoId) => {
      const demo = demoPlot(id);
      if (!demo) return;
      // One undo step brings back everything from before the demo (S11).
      store.group(() => {
        if (!placePlot(demo.plot, demo.bearing)) return;
        for (const i of demo.roadEdges) store.setRoadEdge(i);
        store.setType(demo.type);
        // A demo shows the real rules: previews switched off for another plot do not carry over (S8 W1).
        store.setDisabledRules([]);
      });
    },
    [placePlot, store],
  );

  // A demo link, /app/?demo=<id>: the same as the demo's button, once, when the map is ready and the site data (the
  // road widths) has loaded or failed. Taken from the ref first, so Clear, undo or a second effect never reruns it.
  const demoLink = useRef(new URLSearchParams(window.location.search).get('demo'));
  const dataSettled = state.data !== null || state.dataError !== null;
  useEffect(() => {
    const id = demoLink.current;
    if (!map || !dataSettled || id === null) return;
    demoLink.current = null;
    loadDemo(id as DemoId); // an unknown id is ignored there
  }, [map, dataSettled, loadDemo]);

  const drawControls = useMemo<DrawControls>(
    () => ({
      // Mark roads goes off: map clicks place corners while drawing (S11).
      start: () => {
        store.setRoadMode(false);
        map?.draw.startDraw();
      },
      undoCorner: () => map?.draw.undoCorner(),
      finish: () => map?.draw.finishDraw(),
      cancel: () => map?.draw.cancelDraw(),
      focusMap: () => map?.draw.focusMap(),
    }),
    [map, store],
  );

  // The keyboard shortcuts (S11): never while typing in a field, so the field's own undo works there.
  useEffect(() => {
    if (!map) return;
    const run: Record<KeyAction, () => void> = {
      undo: store.undo,
      redo: store.redo,
      'undo-corner': () => map.draw.undoCorner(),
      'redo-corner': () => map.draw.redoCorner(),
      finish: () => map.draw.finishDraw(),
      cancel: () => map.draw.cancelDraw(),
      'end-marking': () => store.setRoadMode(false),
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || typingIn(e.target)) return;
      const action = keyAction(e, map.draw.isDrawing(), store.getState().roadMode);
      if (!action || (action === 'finish' && pressable(e.target))) return;
      e.preventDefault();
      run[action]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [map, store]);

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
      undo: () => store.undo(),
      redo: () => store.redo(),
      getDrawing: () => (map.draw.isDrawing() ? { placed: store.getState().drawing?.corners ?? 0, points: map.draw.preview() } : null),
      getPlot: () => store.getState().plot,
      setRoadEdge: (edgeIndex, opts) => store.setRoadEdge(edgeIndex, opts),
      clearRoadEdges: () => store.clearRoadEdges(),
      setType: (type) => store.setType(type),
      setDisabledRules: (ids) => store.setDisabledRules(ids),
      setFloors: (design, n) => store.setFloors(design, n),
      selectDesign: (id) => store.selectDesign(id),
      getMassing: () => map.layers.massing(),
      getCamera: () => map.view.camera(),
      getResult() {
        store.flush();
        const { status, attribution } = map.photoreal.getState();
        return { ...summarize(store.getState()), photoreal: status, photorealAttribution: attribution };
      },
      setPhotoreal: (on, options) => map.photoreal.set(on, options),
      photorealProject: (p) => map.photoreal.project(p),
      photorealLift: () => map.photoreal.lift(),
      takeComputeTimes() {
        const out = times;
        times = [];
        return out;
      },
      toScreen: (p) => map.toScreen(p),
      getLayers: () => map.getLayers(),
      getPaint: (id, properties) => map.getPaint(id, properties),
      whenIdle: () => map.whenIdle(),
    };
    return () => {
      unsubscribe();
      delete window.__site;
    };
  }, [map, store, placePlot, loadDemo]);

  return (
    <>
      <MapView store={store} onReady={setMap} onProblem={onProblem} />
      {/* On a phone the zone and the result stack over the map, top left; on a desktop they are in the panel. */}
      {compact && state.plot && (
        <div className="map-top">
          <ZoneBanner zone={state.zone} />
          {state.result && (
            <ResultsCard
              result={state.result}
              type={state.type}
              zone={state.zone}
              zoneUnchecked={state.dataError !== null}
              missingWidths={state.roadEdges.filter((e) => e.widthM === null).length}
              designsStale={state.designsStale}
              oldPlot={state.drawing !== null}
              selected={state.selectedDesign}
              onSelect={store.selectDesign}
              onRulesOn={() => store.setDisabledRules([])}
              onMarkRoads={state.roadMode || state.drawing ? undefined : () => store.setRoadMode(true)}
            />
          )}
        </div>
      )}
      <MapNotice
        ready={map !== null}
        problem={mapProblem?.kind === 'tiles' && tilesDismissed ? null : mapProblem}
        onDismiss={() => setTilesDismissed(true)}
      />
      <GoogleAttribution state={photoreal} />
      {photoreal.status === 'failed' && photoreal.failure && (
        <PhotorealNotice reason={photoreal.failure} onDismiss={() => map?.photoreal.set(false)} />
      )}
      {map && (
        <ViewMenu
          slot={map.viewSlot}
          view={map.view}
          plot={state.plot}
          helpOpen={helpOpen}
          onHelp={() => setHelpOpen((open) => !open)}
          helpRef={helpButton}
          photoreal={photoreal}
          onPhotoreal={(on) => map.photoreal.set(on)}
          switches={[
            { label: 'Show the ordinary envelope', on: show.ordinary, set: showEnvelope('ordinary') },
            { label: 'Show the high-rise envelope', on: show.highRise, set: showEnvelope('highRise') },
            { label: 'Show height contours', on: contours, set: setContours },
            {
              label: 'Show edge numbers',
              on: numbersShown,
              set: setEdgeNumbers,
              locked: state.roadMode || road.open ? 'On while Edit road is open' : undefined,
            },
            { label: 'Show shops and places', on: places, set: setPlaces },
          ]}
        />
      )}
      {helpOpen && <HelpCard onClose={closeHelp} />}
      <Sidebar state={state} store={store} ready={map !== null} draw={drawControls} onDemo={loadDemo} road={road} />
    </>
  );
}
