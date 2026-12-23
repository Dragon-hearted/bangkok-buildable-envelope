import { Map, NavigationControl, setWorkerUrl, type ErrorEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef } from 'react';
import type { LonLat } from '../core/geo/projection';
import type { SiteStore } from '../state/store';
import { createViewControl, START_VIEW, type ViewControl } from './camera';
import { createPhotoreal, type Photoreal } from './photoreal';
import { EDGE_PX, pickEdge } from './pickEdge';
import { createPlotDraw, type PlotDraw } from './plotDraw';
import { createSiteLayers, type SiteLayers } from './siteLayers';

// MapLibre cannot locate its own worker file once Vite has bundled it.
setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
/** The site data's licence notice; the base style adds OpenFreeMap's own (OpenFreeMap, OpenMapTiles, OpenStreetMap). */
const DATA_ATTRIBUTION = 'Site data © OpenStreetMap contributors, © Overture Maps Foundation (ODbL)';
/** The usual longest gap between the two clicks of a double-click (the Windows and macOS default). */
const DOUBLE_CLICK_MS = 500;

export interface MapController {
  draw: PlotDraw;
  layers: SiteLayers;
  /** The photoreal view (Google 3D Tiles), off by default. */
  photoreal: Photoreal;
  /** Tilt, rotate, top and 3D view, back to the plot (S12). */
  view: ViewControl;
  /** An empty control under MapLibre's zoom and compass buttons, for the view buttons (rendered by React). */
  viewSlot: HTMLElement;
  /** Page coordinates (CSS pixels) of a lon/lat point. */
  toScreen(p: LonLat): [number, number];
  /** Every map layer in drawing order, with its layout visibility (null when the style leaves it unset). */
  getLayers(): { id: string; visibility: string | null }[];
  /** Test hook: a layer's paint properties, as set (null where the style default applies). */
  getPaint(id: string, properties: string[]): Record<string, unknown>;
  /** Resolves when the map has drawn the latest state and has no tile or source still loading (its 'idle' event). */
  whenIdle(): Promise<void>;
}

/** What went wrong with the base map: it never loaded ('failed'), or some tiles, fonts or icons did not ('tiles'). */
export interface MapProblem {
  kind: 'failed' | 'tiles';
  message: string;
}

interface Props {
  store: SiteStore;
  /** Must be stable. */
  onReady(map: MapController | null): void;
  /** Must be stable. */
  onProblem(problem: MapProblem): void;
}

function describe(e: ErrorEvent): string {
  const err = e.error as (Error & { status?: number; url?: string }) | undefined;
  const status = err?.status ? `HTTP ${err.status}` : '';
  return [err?.message, status].filter(Boolean).join(', ') || 'unknown error';
}

/** Full-screen 3D map of Asok / Phrom Phong, kept in step with the store. */
export default function MapView({ store, onReady, onProblem }: Props) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: Map;
    try {
      map = new Map({
        container: container.current!,
        style: STYLE,
        // Close enough that the buildings read in 3D, and that a plot drawn here is plot-sized (under 5 ha).
        ...START_VIEW,
        attributionControl: { compact: false, customAttribution: DATA_ATTRIBUTION },
      });
    } catch (err) {
      // No WebGL (or it is switched off): MapLibre throws in the constructor.
      onProblem({ kind: 'failed', message: err instanceof Error ? err.message : String(err) });
      return;
    }
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    // The view buttons go right under the zoom and compass buttons, so MapLibre stacks them in its own corner.
    const viewSlot = document.createElement('div');
    viewSlot.className = 'maplibregl-ctrl view-slot';
    map.addControl({ onAdd: () => viewSlot, onRemove: () => viewSlot.remove() }, 'top-right');
    // The phone layout lifts the bottom notices clear of MapLibre's attribution, whose height depends on wrapping.
    const attribution = map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-bottom-right');
    const attributionHeight = attribution
      ? new ResizeObserver(() => document.documentElement.style.setProperty('--attrib-h', `${attribution.offsetHeight}px`))
      : undefined;
    if (attribution) attributionHeight?.observe(attribution);

    // With a listener, MapLibre reports load failures here instead of on the console.
    let loaded = false;
    map.on('error', (e) => onProblem({ kind: loaded ? 'tiles' : 'failed', message: describe(e) }));

    let draw: PlotDraw | undefined;
    let photoreal: Photoreal | undefined;
    let unsubscribe: (() => void) | undefined;
    let leavePage: (() => void) | undefined;
    map.once('load', () => {
      loaded = true;
      draw = createPlotDraw(map, {
        onPlot: (ring, fresh) => store.setPlot(ring, { fresh }),
        onError: store.setPlotError,
        onDrag: store.setDragging,
        onGesture: store.setGesture,
        onDrawing: store.setDrawing,
      });
      const layers = createSiteLayers(map);
      layers.update(store.getState());
      photoreal = createPhotoreal(map, undefined, (on) => layers.setPhotoreal(on));
      // Mark roads pauses corner editing, so terra-draw's midpoint handles cannot take the click.
      let roadMode = false;
      let drawing = false;
      let plot = store.getState().plot;
      /** The mouse (or a hovering pen) over the map, in CSS px from its corner, and the edge under it in Mark roads mode. */
      let pointer: { x: number; y: number } | null = null;
      let hoverEdge: number | null = null;
      /** The edge whose number in Edit road is under the mouse. */
      let numberEdge: number | null = null;
      const edgeOfNumber = (target: EventTarget | null) => {
        const number = target instanceof Element ? target.closest<HTMLElement>('[data-edge]') : null;
        return number && Number(number.dataset.edge);
      };
      /**
       * Highlight the edge under the pointer, or the one whose number is under the pointer or has the keyboard focus. A
       * mouse click leaves the focus on the number too, but then the highlight goes when the pointer does.
       */
      const highlight = () => {
        const { plot: ring, drawing: placing } = store.getState();
        const focused = edgeOfNumber(document.activeElement);
        const edge = hoverEdge ?? numberEdge ?? (focused !== null && document.activeElement!.matches(':focus-visible') ? focused : null);
        layers.setHotEdge(edge !== null && ring && edge < ring.length && !placing ? edge : null, hoverEdge !== null);
      };
      const hover = (edge: number | null) => {
        if (edge === hoverEdge) return;
        hoverEdge = edge;
        map.getCanvas().style.cursor = edge === null ? '' : 'pointer';
        highlight();
      };
      const sync = () => {
        const state = store.getState();
        // Until the next mouse move: after a plot change, the edge under the pointer is another one, or none.
        if (!state.roadMode || state.drawing !== null || state.plot !== plot) hover(null);
        plot = state.plot;
        // A double-click on the last corner finishes the plot; it must not zoom in as well (S12).
        if ((state.drawing !== null) !== drawing) {
          drawing = state.drawing !== null;
          if (drawing) map.doubleClickZoom.disable();
          // Back on once a double-click whose first click finished the plot is over: its dblclick comes with the
          // second click, within the usual 500 ms double-click time.
          else setTimeout(() => store.getState().drawing === null && map.doubleClickZoom.enable(), DOUBLE_CLICK_MS);
        }
        // terra-draw reports each plot it holds, so the store's plot is the same array. A different one came from
        // undo, redo or Clear plot (S11): terra-draw shows it, editable, without reporting it back.
        if (draw && state.plot !== draw.shown()) draw.showPlot(state.plot);
        layers.update(state);
        highlight();
        if (state.roadMode !== roadMode) {
          roadMode = state.roadMode;
          draw?.setEditing(!roadMode);
          if (!roadMode) map.getCanvas().style.cursor = '';
        }
      };
      unsubscribe = store.subscribe(sync);
      // Edge labels sit a fixed number of pixels outside the plot, so they move when the camera does.
      map.on('moveend', () => layers.placeLabels());

      /** The plot edge under a map point, in Mark roads mode only (a click within 8 px of a corner is ambiguous). */
      const edgeAt = (point: { x: number; y: number }) => {
        // A pointer moves in fractions of a pixel, but a click comes in whole ones: the same rounding for both, or
        // the edge that lights up would not always be the one a click marks.
        const at: [number, number] = [Math.floor(point.x), Math.floor(point.y)];
        const { plot, roadMode: on } = store.getState();
        if (!on || !plot || !draw || draw.isDrawing()) return null;
        const corners = plot.map((p): [number, number] => {
          const { x, y } = map.project(p);
          return [x, y];
        });
        return pickEdge(corners, at, EDGE_PX, 8);
      };

      map.on('click', (e) => {
        const edge = edgeAt(e.point);
        if (edge !== null) store.toggleRoadEdge(edge);
      });
      // Pointer events, not the map's mousemove: a tap sends a mousemove too, and a finger does not hover.
      const canvas = map.getCanvas();
      const pointed = (e: PointerEvent) => {
        pointer = e.pointerType === 'touch' ? null : { x: e.offsetX, y: e.offsetY };
        hover(pointer && edgeAt(pointer));
      };
      canvas.addEventListener('pointermove', pointed);
      canvas.addEventListener('pointerdown', pointed);
      canvas.addEventListener('pointerleave', () => {
        pointer = null;
        hover(null);
      });
      // The camera moved under a still pointer (a zoom, Back to plot).
      map.on('moveend', () => hover(pointer && edgeAt(pointer)));
      // Onto a number, off it, or off the page (relatedTarget is then null). A finger does not hover.
      const overNumber = (e: PointerEvent) => {
        const edge = e.pointerType === 'touch' ? null : edgeOfNumber(e.type === 'pointerout' ? e.relatedTarget : e.target);
        if (edge === numberEdge) return;
        numberEdge = edge;
        highlight();
      };
      const onPage = new AbortController();
      const { signal } = onPage;
      document.addEventListener('focusin', highlight, { signal });
      document.addEventListener('focusout', highlight, { signal });
      document.addEventListener('pointerover', overNumber, { signal });
      document.addEventListener('pointerout', overNumber, { signal });
      leavePage = () => onPage.abort();

      onReady({
        draw,
        layers,
        photoreal,
        view: createViewControl(map, (ring) => layers.fitPlot(ring)),
        viewSlot,
        toScreen(p) {
          const rect = map.getCanvasContainer().getBoundingClientRect();
          const { x, y } = map.project(p);
          return [rect.left + x, rect.top + y];
        },
        getPaint: (id, properties) => Object.fromEntries(properties.map((p) => [p, map.getPaintProperty(id, p as Parameters<typeof map.getPaintProperty>[1]) ?? null])),
        getLayers: () =>
          map.getLayersOrder().map((id) => ({ id, visibility: (map.getLayoutProperty(id, 'visibility') as string | undefined) ?? null })),
        // Two frames first, so a result computed in the next frame has reached the map's sources.
        whenIdle: () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                map.once('idle', () => resolve());
                map.triggerRepaint();
              }),
            ),
          ),
      });
    });

    return () => {
      onReady(null);
      attributionHeight?.disconnect();
      document.documentElement.style.removeProperty('--attrib-h');
      unsubscribe?.();
      leavePage?.();
      photoreal?.destroy();
      draw?.destroy();
      map.remove();
    };
  }, [store, onReady, onProblem]);

  return <div ref={container} className="map" />;
}
