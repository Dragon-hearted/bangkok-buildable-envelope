import { Map, NavigationControl, setWorkerUrl, type ErrorEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef } from 'react';
import type { LonLat } from '../core/geo/projection';
import type { SiteStore } from '../state/store';
import { createPhotoreal, type Photoreal } from './photoreal';
import { EDGE_PX, pickEdge } from './pickEdge';
import { createPlotDraw, type PlotDraw } from './plotDraw';
import { createSiteLayers, type SiteLayers } from './siteLayers';

// MapLibre cannot locate its own worker file once Vite has bundled it.
setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
/** The site data's licence notice; the base style adds OpenFreeMap's own (OpenFreeMap, OpenMapTiles, OpenStreetMap). */
const DATA_ATTRIBUTION = 'Site data © OpenStreetMap contributors, © Overture Maps Foundation (ODbL)';

export interface MapController {
  draw: PlotDraw;
  layers: SiteLayers;
  /** The photoreal view (Google 3D Tiles), off by default. */
  photoreal: Photoreal;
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
        center: [100.5648, 13.7316],
        zoom: 17,
        pitch: 60,
        bearing: -15,
        attributionControl: { compact: false, customAttribution: DATA_ATTRIBUTION },
      });
    } catch (err) {
      // No WebGL (or it is switched off): MapLibre throws in the constructor.
      onProblem({ kind: 'failed', message: err instanceof Error ? err.message : String(err) });
      return;
    }
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');

    // With a listener, MapLibre reports load failures here instead of on the console.
    let loaded = false;
    map.on('error', (e) => onProblem({ kind: loaded ? 'tiles' : 'failed', message: describe(e) }));

    let draw: PlotDraw | undefined;
    let photoreal: Photoreal | undefined;
    let unsubscribe: (() => void) | undefined;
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
      const sync = () => {
        const state = store.getState();
        // terra-draw reports each plot it holds, so the store's plot is the same array. A different one came from
        // undo, redo or Clear plot (S11): terra-draw shows it, editable, without reporting it back.
        if (draw && state.plot !== draw.shown()) draw.showPlot(state.plot);
        layers.update(state);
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
        const { plot, roadMode: on } = store.getState();
        if (!on || !plot || !draw || draw.isDrawing()) return null;
        const corners = plot.map((p): [number, number] => {
          const { x, y } = map.project(p);
          return [x, y];
        });
        return pickEdge(corners, [point.x, point.y], EDGE_PX, 8);
      };

      map.on('click', (e) => {
        const edge = edgeAt(e.point);
        if (edge !== null) store.toggleRoadEdge(edge);
      });
      map.on('mousemove', (e) => {
        if (store.getState().roadMode) map.getCanvas().style.cursor = edgeAt(e.point) === null ? '' : 'pointer';
      });

      onReady({
        draw,
        layers,
        photoreal,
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
      unsubscribe?.();
      photoreal?.destroy();
      draw?.destroy();
      map.remove();
    };
  }, [store, onReady, onProblem]);

  return <div ref={container} className="map" />;
}
