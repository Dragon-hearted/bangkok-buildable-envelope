import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
  type GeoJSONStoreFeatures,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import type { LonLat } from '../core/geo/projection';
import { openRing } from '../core/geo/validity';
import { MAX_CORNERS, plotError } from '../state/plotCheck';
import { COLOURS } from './colours';

/** terra-draw refuses coordinates with more decimals than its adapter precision. */
const PRECISION = 9;
const round = (v: number) => Number(v.toFixed(PRECISION));
const COLOUR = COLOURS.plot;

export interface PlotEvents {
  /** The plot's corners (not closed), or null when there is no plot. */
  onPlot(ring: LonLat[] | null): void;
  onError(message: string | null): void;
  /** A drag of a corner, a midpoint or the plot starts (true) or ends (false). */
  onDrag?(dragging: boolean): void;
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
  let dragging = false;
  let destroyed = false;
  /**
   * Runs fn once terra-draw has finished the event it is handling. Selecting, deselecting or changing modes inside
   * its own change or finish handler leaves it holding the ids of handles it has just removed: every later mouse move
   * then throws "No feature with this id" (S8 cycle 2 C1).
   */
  const afterEvent = (fn: () => void) =>
    setTimeout(() => {
      if (!destroyed) fn();
    }, 0);
  let syncPending = false;
  const scheduleSync = () => {
    if (syncPending) return;
    syncPending = true;
    afterEvent(() => {
      syncPending = false;
      syncMidpoints();
    });
  };
  const dragEnd = () => {
    if (!dragging) return;
    dragging = false;
    events.onDrag?.(false);
    scheduleSync();
  };
  // The finish event ends a drag; a pointer released anywhere ends it too (a refused last move, a click on a midpoint).
  window.addEventListener('pointerup', dragEnd);
  /**
   * terra-draw listens on the canvas, so a button let go over a panel or outside the window never reached it: its drag
   * went on, and the corner followed the mouse with no button held (S8 cycle 3 C1). Capturing the pointer on a press
   * sends every move and the release to the canvas. The browser frees it on pointerup and pointercancel.
   */
  const canvas = map.getCanvas();
  const capture = (e: PointerEvent) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is no longer down (a synthetic event): there is nothing to capture.
    }
  };
  canvas.addEventListener('pointerdown', capture);

  const validation = (feature: GeoJSONStoreFeatures, { updateType }: { updateType: unknown }) => {
    if (`${updateType}` === 'provisional' && !dragging) {
      dragging = true;
      events.onDrag?.(true);
    }
    const error = plotError(ringOf(feature));
    // The 'finish' check on release sees the last good shape: keep the message up.
    if (error || `${updateType}` !== 'finish') events.onError(error);
    return { valid: !error };
  };

  /**
   * At MAX_CORNERS the edge midpoints go: terra-draw throws an uncaught error when validation refuses a midpoint it
   * inserts, and a 41st corner is refused (S8 C1).
   */
  const selectFlags = (midpoints: boolean) => ({
    polygon: {
      feature: {
        selfIntersectable: true, // refused by `validation` instead, so we can say why (crossing, size)
        validation,
        coordinates: { draggable: true, deletable: true, midpoints: midpoints ? { draggable: true } : false },
      },
    },
  });
  let midpointsOn = true;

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
        flags: selectFlags(true),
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

  /** Midpoints on below MAX_CORNERS corners, off at it. Not mid-drag: the handles are rebuilt by reselecting. */
  function syncMidpoints() {
    if (plotId === null || dragging) return;
    const feature = draw.getSnapshotFeature(plotId);
    const want = feature ? ringOf(feature).length < MAX_CORNERS : true;
    if (want === midpointsOn) return;
    midpointsOn = want;
    draw.updateModeOptions<typeof TerraDrawSelectMode>('select', { flags: selectFlags(want) });
    if (draw.getMode() === 'select') {
      draw.deselectFeature(plotId);
      draw.selectFeature(plotId);
    }
  }

  function edit(id: string | number) {
    plotId = id;
    draw.setMode('select');
    draw.selectFeature(id);
    scheduleSync();
    events.onPlot(ringOf(draw.getSnapshotFeature(id)!));
  }

  draw.start();
  draw.setMode('select');

  draw.on('finish', (id, { action }) => {
    if (action !== 'draw') {
      dragEnd();
      return;
    }
    // The mode change to select (or the removal of a refused ring) waits until terra-draw is done with the click.
    afterEvent(() => {
      const feature = draw.getSnapshotFeature(id);
      if (!feature) return;
      const error = plotError(ringOf(feature));
      events.onError(error);
      if (error) draw.removeFeatures([id]);
      else edit(id);
    });
  });

  draw.on('change', (ids) => {
    if (plotId === null || !ids.includes(plotId)) return;
    const feature = draw.getSnapshotFeature(plotId);
    if (feature) events.onPlot(ringOf(feature));
    scheduleSync(); // a right-click delete below the cap brings the midpoints back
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
      const error = plotError(ring);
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
      window.removeEventListener('pointerup', dragEnd);
      canvas.removeEventListener('pointerdown', capture);
      dragEnd();
      destroyed = true;
      draw.stop();
    },
  };
}
