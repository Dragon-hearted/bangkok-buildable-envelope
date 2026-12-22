import { Map, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef } from 'react';
import type { LonLat } from '../core/geo/projection';
import type { SiteStore } from '../state/store';
import { EDGE_PX, pickEdge } from './pickEdge';
import { createPlotDraw, type PlotDraw } from './plotDraw';
import { createSiteLayers, type SiteLayers } from './siteLayers';

// MapLibre cannot locate its own worker file once Vite has bundled it.
setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export interface MapController {
  draw: PlotDraw;
  layers: SiteLayers;
  /** Page coordinates (CSS pixels) of a lon/lat point. */
  toScreen(p: LonLat): [number, number];
}

interface Props {
  store: SiteStore;
  /** Must be stable. */
  onReady(map: MapController | null): void;
}

/** Full-screen 3D map of Asok / Phrom Phong, kept in step with the store. */
export default function MapView({ store, onReady }: Props) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const map = new Map({
      container: container.current!,
      style: STYLE,
      center: [100.565, 13.732],
      zoom: 16,
      pitch: 60,
      bearing: -15,
    });
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');

    let draw: PlotDraw | undefined;
    let unsubscribe: (() => void) | undefined;
    map.once('load', () => {
      draw = createPlotDraw(map, { onPlot: store.setPlot, onError: store.setPlotError });
      const layers = createSiteLayers(map);
      layers.update(store.getState());
      // Mark roads pauses corner editing, so terra-draw's midpoint handles cannot take the click.
      let roadMode = false;
      const sync = () => {
        const state = store.getState();
        layers.update(state);
        if (state.roadMode !== roadMode) {
          roadMode = state.roadMode;
          draw?.setEditing(!roadMode);
          if (!roadMode) map.getCanvas().style.cursor = '';
        }
      };
      unsubscribe = store.subscribe(sync);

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
        toScreen(p) {
          const rect = map.getCanvasContainer().getBoundingClientRect();
          const { x, y } = map.project(p);
          return [rect.left + x, rect.top + y];
        },
      });
    });

    return () => {
      onReady(null);
      unsubscribe?.();
      draw?.destroy();
      map.remove();
    };
  }, [store, onReady]);

  return <div ref={container} className="map" />;
}
