import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
  type GeoJSONStoreFeatures,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import type { LonLat } from '../core/geo/projection';
import { openRing, ringError } from '../core/geo/validity';

/** terra-draw refuses coordinates with more decimals than its adapter precision. */
const PRECISION = 9;
const round = (v: number) => Number(v.toFixed(PRECISION));
const COLOUR = '#d9480f';

export interface PlotEvents {
  /** The plot's corners (not closed), or null when there is no plot. */
  onPlot(ring: LonLat[] | null): void;
  onError(message: string | null): void;
}

export interface PlotDraw {
  startDraw(): void;
  /** True while a new plot is being drawn (clicks then add corners). */
  isDrawing(): boolean;
  /**
   * Corner editing on (select mode, with corner and midpoint handles) or paused (static mode: the plot is
   * shown, and clicks on it go to the map, so a click on an edge midpoint does not add a corner).
   */
  setEditing(on: boolean): void;
  setPlot(ring: LonLat[]): void;
  destroy(): void;
}

const ringOf = (feature: GeoJSONStoreFeatures) =>
  openRing((feature.geometry.coordinates as LonLat[][])[0]);

/** One editable plot polygon on the map. Call after the map style has loaded. */
export function createPlotDraw(map: MapLibreMap, events: PlotEvents): PlotDraw {
  let plotId: string | number | null = null;

  const draw = new TerraDraw({
    adapter: new TerraDrawMapLibreGLAdapter({ map, coordinatePrecision: PRECISION }),
    modes: [
      new TerraDrawPolygonMode({
        styles: { fillColor: COLOUR, outlineColor: COLOUR, outlineWidth: 3 },
      }),
      new TerraDrawSelectMode({
        allowManualDeselection: false, // the plot stays editable
        keyEvents: null,
        styles: {
          selectedPolygonColor: COLOUR,
          selectedPolygonFillOpacity: 0.35,
          selectedPolygonOutlineColor: COLOUR,
          selectedPolygonOutlineWidth: 3,
          selectionPointColor: '#ffffff',
          selectionPointOutlineColor: COLOUR,
          midPointColor: COLOUR,
          midPointOutlineColor: '#ffffff',
        },
        flags: {
          polygon: {
            feature: {
              selfIntersectable: true, // refused by `validation` instead, so we can say why
              validation: (feature, { updateType }) => {
                const error = ringError(ringOf(feature));
                // The 'finish' check on release sees the last good shape: keep the message up.
                if (error || `${updateType}` !== 'finish') events.onError(error);
                return { valid: !error };
              },
              coordinates: { draggable: true, deletable: true, midpoints: { draggable: true } },
            },
          },
        },
      }),
    ],
  });

  /** Removes the plot and leaves draw mode ready for a new one. */
  function reset() {
    plotId = null;
    draw.setMode('polygon'); // leaving select mode drops its selection handles
    draw.clear();
    events.onPlot(null);
  }

  function edit(id: string | number) {
    plotId = id;
    draw.setMode('select');
    draw.selectFeature(id);
    events.onPlot(ringOf(draw.getSnapshotFeature(id)!));
  }

  draw.start();
  draw.setMode('select');

  draw.on('finish', (id, { action }) => {
    if (action !== 'draw') return;
    const error = ringError(ringOf(draw.getSnapshotFeature(id)!));
    events.onError(error);
    if (error) draw.removeFeatures([id]);
    else edit(id);
  });

  draw.on('change', (ids) => {
    if (plotId === null || !ids.includes(plotId)) return;
    const feature = draw.getSnapshotFeature(plotId);
    if (feature) events.onPlot(ringOf(feature));
  });

  return {
    startDraw() {
      reset();
      events.onError(null);
    },

    isDrawing: () => draw.getMode() === 'polygon',

    setEditing(on) {
      if (plotId === null || draw.getMode() === 'polygon') return;
      if (on && draw.getMode() !== 'select') {
        draw.setMode('select');
        draw.selectFeature(plotId);
      } else if (!on && draw.getMode() !== 'static') {
        draw.setMode('static');
      }
    },

    setPlot(ring) {
      const error = ringError(ring);
      events.onError(error);
      if (error) return; // the current plot stays
      const points = openRing(ring.map(([lon, lat]): LonLat => [round(lon), round(lat)]));
      reset();
      const id = draw.getFeatureId();
      const [result] = draw.addFeatures([
        {
          id,
          type: 'Feature',
          properties: { mode: 'polygon' },
          geometry: { type: 'Polygon', coordinates: [[...points, points[0]]] },
        },
      ]);
      if (result.valid) edit(id);
      else events.onError(`The plot was not accepted: ${result.reason}`);
    },

    destroy() {
      draw.stop();
    },
  };
}
