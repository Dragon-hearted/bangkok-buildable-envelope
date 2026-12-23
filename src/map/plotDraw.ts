import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
  type GeoJSONStoreFeatures,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { ringAreaM2, type LonLat } from '../core/geo/projection';
import { openRing, ringError } from '../core/geo/validity';
import { cornerError, MAX_CORNERS, plotError } from '../state/plotCheck';
import type { DrawingState } from '../state/store';
import { COLOURS } from './colours';
import { nearPlot } from './pickEdge';

/**
 * The app owns double-click zoom (MapView: off while drawing, on otherwise, S12). terra-draw turns it off whenever a
 * mode starts, and one of its modes always runs, so before this a double-click never zoomed.
 */
class Adapter extends TerraDrawMapLibreGLAdapter<MapLibreMap> {
  override setDoubleClickToZoom() {}
}

/** terra-draw refuses coordinates with more decimals than its adapter precision. */
const PRECISION = 9;
const round = (v: number) => Number(v.toFixed(PRECISION));
const COLOUR = COLOURS.plot;
/** The drawing's outline while the pointer is where a click would be refused (the beyond-envelope red). */
const REFUSED = '#e03131';

/**
 * How near (CSS px) a mouse click must be to the first corner to close the plot, or to the last one to finish it, as
 * a double-click does. terra-draw's default of 40 px closed the plot on clicks meant as new corners, about 24 m away
 * at the opening zoom (S11 candidate review), and 22 px still turned a 19 px square into a triangle (S11 W1): at
 * the opening zoom a pixel is 0.6 to 0.7 m, and Bangkok plots have sides under 14 m. 10 px is a generous aim for a
 * mouse (the corner dot is 6 px across), and Enter or Finish plot close without aiming at all.
 */
export const CLOSE_PX = 10;
/**
 * A finger cannot aim to 10 px, so a touch or pen tap closes within 22 px of the first corner: a 44 px target, the
 * usual minimum for a finger. terra-draw takes one distance for every pointer, so this one is applied in the click
 * check (drawValidation).
 */
export const TOUCH_CLOSE_PX = 22;
/** A press let go within this distance (CSS px) of where it began is a tap or a click, not a pan. */
const TAP_PX = 10;
/** terra-draw's layers with the corner and midpoint handles. It finds a handle by its position, shown or not. */
const HANDLE_LAYERS = ['td-point', 'td-point-marker'] as const;
/** A click this near (CSS px) the last corner is the same corner (a slip, a double-click): no edge, no message. */
const SAME_SPOT_PX = 4;

type Project = (lng: number, lat: number) => { x: number; y: number };

export interface PlotEvents {
  /**
   * The plot's corners (not closed): an edit on the map (a drag, a midpoint, a removed corner), or a new plot
   * (fresh: drawn, a demo, the test hook), which starts with no road edges.
   */
  onPlot(ring: LonLat[], fresh: boolean): void;
  onError(message: string | null): void;
  /** A drag of a corner, a midpoint or the plot starts (true) or ends (false). */
  onDrag?(dragging: boolean): void;
  /** A pointer is pressed on the map (true) or let go (false): the edits in between are one undo step (S11). */
  onGesture?(on: boolean): void;
  /** A drawing starts or changes (corners placed or undone), or ends (null). */
  onDrawing?(drawing: DrawingState | null): void;
}

export interface PlotDraw {
  /**
   * Start drawing a new plot. The plot now stays (faint, not editable) until the new one is accepted, and comes
   * back on cancel. Pressed while drawing: start over.
   */
  startDraw(): void;
  /** True while a new plot is being drawn (clicks then add corners). */
  isDrawing(): boolean;
  /** Remove the last corner placed. Harmless with none. */
  undoCorner(): void;
  /** Put back the last corner undone, if no corner was placed since. */
  redoCorner(): void;
  /** Close the plot from the corners placed (Enter, Finish plot). Refused with the message; the drawing stays. */
  finishDraw(): void;
  /** Focus the map, so Enter closes the plot rather than pressing a button clicked last (S11 W2). */
  focusMap(): void;
  /** End the drawing (Escape, Cancel): the plot from before is back and editable, or there is none. */
  cancelDraw(): void;
  /**
   * Corner editing on (select mode, with corner and midpoint handles) or paused (static mode: the plot is
   * shown, and clicks on it go to the map, so a click on an edge midpoint does not add a corner).
   */
  setEditing(on: boolean): void;
  /** When the corner and midpoint handles show: only when needed ('auto', the default), or always ('on'). */
  setHandles(mode: 'auto' | 'on'): void;
  /** Check a ring and make it the plot, as if drawn (a demo, the test hook). False, with the message, if refused. */
  setPlot(ring: LonLat[]): boolean;
  /** Show the store's plot, or none, without reporting it back (undo, redo, Clear plot). Ends a drawing. */
  showPlot(ring: LonLat[] | null): void;
  /** The ring last reported or shown, by identity: while it is the store's plot, the two are in step. */
  shown(): LonLat[] | null;
  /** Test hook: every point of the drawing as terra-draw holds it (the corners, the pointer's point, the first again). */
  preview(): LonLat[] | null;
  destroy(): void;
}

const ringOf = (feature: GeoJSONStoreFeatures) =>
  openRing((feature.geometry.coordinates as LonLat[][])[0]);

const sameRing = (a: LonLat[], b: LonLat[] | null) =>
  b !== null && a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

const polygonFeature = (id: string | number, points: LonLat[]): GeoJSONStoreFeatures => ({
  id,
  type: 'Feature',
  properties: { mode: 'polygon' },
  geometry: { type: 'Polygon', coordinates: [[...points, points[0]]] },
});

/**
 * Why a click adding the last corner of `path` (the corners placed, then the new one) is refused: a message, ''
 * for a click on the last corner again (refused with no message), or null when it is taken. The same messages
 * and checks as a finished plot (plotCheck).
 */
function clickRefusal(path: LonLat[], project: Project, closePx: number): string | null {
  const n = path.length;
  if (n < 2) return null;
  const next = path[n - 1];
  const px = (a: LonLat, b: LonLat) => pixels(project, a, b);
  // terra-draw's close preview (the pointer on the first or the last corner) puts the next point on the first.
  if (n > 3 && next[0] === path[0][0] && next[1] === path[0][1]) return plotError(path.slice(0, -1));
  if (px(next, path[n - 2]) < SAME_SPOT_PX) return '';
  // Two corners, and a click back on the first: closing with too few corners (terra-draw would add a corner).
  if (n === 3 && px(next, path[0]) < closePx) return plotError(path.slice(0, 2));
  return cornerError(path);
}

/** Screen distance (CSS px) between two lon/lat points. */
function pixels(project: Project, a: LonLat, b: LonLat): number {
  const p = project(a[0], a[1]);
  const q = project(b[0], b[1]);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

/** One editable plot polygon on the map, and the drawing of a new one. Call after the map style has loaded. */
export function createPlotDraw(map: MapLibreMap, events: PlotEvents): PlotDraw {
  let plotId: string | number | null = null;
  /** The ring last reported (onPlot) or shown (showPlot). */
  let lastRing: LonLat[] | null = null;
  /** Corner editing is on (off while Mark roads is on). */
  let editing = true;
  let dragging = false;
  let destroyed = false;
  /** Undo or redo corner is replaying corners that were taken before: no click to check. */
  let replaying = false;
  /** A click where the pointer is now would be refused: the drawing's outline turns red. */
  let hoverRefused = false;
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
  /**
   * terra-draw listens on the canvas, so a button let go over a panel or outside the window never reached it: its drag
   * went on, and the corner followed the mouse with no button held (S8 cycle 3 C1). Capturing the pointer on a press
   * sends every move and the release to the canvas. The browser frees it on pointerup and pointercancel.
   */
  const canvas = map.getCanvas();
  let gesture = false;

  let handleMode: 'auto' | 'on' = 'auto';
  let handlesShown = true;
  /** The mouse (or a hovering pen) over the map, in CSS px from its corner; null when it is elsewhere. */
  let hover: [number, number] | null = null;
  /** It is on the plot or close to it. */
  let near = false;
  /** The last tap was on the plot or close to it: a finger does not hover, so the handles stay until a tap elsewhere. */
  let tapped = false;
  /** Where a press away from the plot began, until it moves or a second finger joins it (then it is no tap). */
  let pressedAway: [number, number] | null = null;
  /** The plot's corners on screen, kept until the camera or the plot changes. */
  let projected: { ring: LonLat[]; corners: [number, number][] } | null = null;
  const isNear = (point: [number, number], was: boolean) => {
    if (!lastRing) return false;
    if (projected?.ring !== lastRing) {
      const corners = lastRing.map(([lng, lat]): [number, number] => {
        const { x, y } = map.project([lng, lat]);
        return [x, y];
      });
      projected = { ring: lastRing, corners };
    }
    return nearPlot(projected.corners, point, was);
  };
  /** Show or hide the handles, touching the map only when that changes. */
  const applyHandles = () => {
    // Mark roads (not editing) has no handles to hide.
    const show = handleMode === 'on' || !editing || dragging || near || tapped || drawingNow();
    if (show === handlesShown) return;
    handlesShown = show;
    for (const id of HANDLE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
  };
  /** Measure again where the mouse is: it moved, or the camera or the plot did. Not in a press: a drag keeps them as they are. */
  const updateHandles = () => {
    if (gesture) return;
    near = hover !== null && isNear(hover, near);
    applyHandles();
  };
  const hovered = (e: PointerEvent) => {
    if (pressedAway && Math.hypot(e.offsetX - pressedAway[0], e.offsetY - pressedAway[1]) > TAP_PX) pressedAway = null;
    if (e.pointerType === 'touch') return;
    hover = [e.offsetX, e.offsetY];
    updateHandles();
  };
  const cameraMoving = () => {
    projected = null;
  };
  /** The last press on the map was a finger or a pen, which aim less finely than a mouse (TOUCH_CLOSE_PX). */
  let coarse = false;
  /** The press is MapLibre's rotate and tilt (a right button, or Ctrl): it never moves a corner (S12 W5). */
  let turning = false;
  const pressed = (e: PointerEvent) => {
    coarse = e.pointerType !== 'mouse';
    turning = e.button !== 0 || e.ctrlKey;
    // terra-draw commits its preview point as the corner, and only moves it to a tap when no mouse has moved since.
    // After a mouse hover (a laptop with a touch screen), or unstick, it sits elsewhere: on the first corner, the far
    // tap closed the plot (S11 cycle 2 N1). So a finger or pen moves it to the tap before terra-draw sees the tap.
    if (coarse && e.isPrimary && drawingNow() && placedCorners().length > 0) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const { lng, lat } = map.unproject([x, y]);
      polygon.onMouseMove({ lng: round(lng), lat: round(lat), containerX: x, containerY: y, button: 'neither', heldKeys: [], isContextMenu: false });
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is no longer down (a synthetic event): there is nothing to capture.
    }
    if (!drawingNow()) {
      const at: [number, number] = [e.offsetX, e.offsetY];
      const on = isNear(at, near);
      if (coarse) tapped ||= on;
      else near = on;
      pressedAway = on || !e.isPrimary ? null : at;
      applyHandles();
    }
    if (!gesture) {
      gesture = true;
      events.onGesture?.(true);
    }
  };
  // The finish event ends a drag; a pointer released anywhere ends it too (a refused last move, a click on a midpoint).
  // terra-draw has handled the release on the canvas by then, so the gesture's edits are all in.
  const released = () => {
    dragEnd();
    if (gesture) {
      gesture = false;
      events.onGesture?.(false);
    }
    if (pressedAway) tapped = false;
    pressedAway = null;
    updateHandles();
  };
  canvas.addEventListener('pointerdown', pressed);
  canvas.addEventListener('pointermove', hovered);
  map.on('move', cameraMoving);
  map.on('moveend', updateHandles);
  window.addEventListener('pointerup', released);
  window.addEventListener('pointercancel', released);

  const validation = (feature: GeoJSONStoreFeatures, { updateType }: { updateType: unknown }) => {
    if (`${updateType}` === 'provisional' && !dragging) {
      dragging = true;
      if (coarse) tapped = true;
      applyHandles(); // terra-draw takes a corner from up to 40 px away, further than the handles show
      events.onDrag?.(true);
    }
    const error = plotError(ringOf(feature));
    // The 'finish' check on release sees the last good shape: keep the message up.
    if (error || `${updateType}` !== 'finish') events.onError(error);
    return { valid: !error };
  };

  /**
   * Each click while drawing is checked as it comes (S11): a corner whose edge would cross or touch an earlier one,
   * or pass the corner cap, is refused with the message, and the corners placed so far stay. Closing (terra-draw's
   * 'finish') is checked as a whole plot, and a refused close leaves the drawing open. The preview that follows
   * the pointer is never refused (it would stick); it turns red where a click would be.
   */
  const drawValidation = (
    feature: GeoJSONStoreFeatures,
    { updateType, project }: { updateType: unknown; project: Project },
  ) => {
    const type = `${updateType}`;
    // A plot added whole (setPlot, showPlot) comes here too, as 'provisional': setPlot has checked it.
    if (!feature.properties.currentlyDrawing) return { valid: true };
    const coordinates = (feature.geometry.coordinates as LonLat[][])[0];
    if (type === 'finish') {
      const error = plotError(coordinates);
      events.onError(error);
      return { valid: !error };
    }
    // The corners placed, then the pointer (provisional) or the new corner (commit): terra-draw keeps the
    // pointer's point after the placed corners, and the first corner again at the end.
    const placed = Number(feature.properties.committedCoordinateCount ?? 0);
    const path = coordinates.slice(0, placed + 1);
    if (type === 'provisional') {
      hoverRefused = Boolean(clickRefusal(path, project, CLOSE_PX)); // hover is a mouse's
      if (hoverRefused) canvas.style.cursor = 'not-allowed'; // after terra-draw's own cursor for this move
      return { valid: true };
    }
    if (replaying) return { valid: true };
    // A tap near the first corner, beyond terra-draw's mouse distance: a close, as Finish plot does it.
    if (coarse && placed >= 3 && pixels(project, path[placed], path[0]) < TOUCH_CLOSE_PX) {
      afterEvent(finish);
      return { valid: false };
    }
    const error = clickRefusal(path, project, coarse ? TOUCH_CLOSE_PX : CLOSE_PX);
    if (error === '') return { valid: false };
    events.onError(error);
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

  const drawingNow = () => draw.getMode() === 'polygon';
  // While drawing, the plot from before stays on the map, faint, so the new one can be drawn against it.
  const faint = (f: GeoJSONStoreFeatures) => f.id === plotId && drawingNow();
  const polygon = new TerraDrawPolygonMode({
    pointerDistance: CLOSE_PX,
    // The app owns the keys (S11): Escape, Enter, Backspace and undo go through one handler, so none fires twice.
    keyEvents: null,
    validation: drawValidation,
    styles: {
      fillColor: COLOUR,
      fillOpacity: (f) => (faint(f) ? 0.08 : 0.3),
      outlineColor: (f) => (f.properties.currentlyDrawing && hoverRefused ? REFUSED : COLOUR),
      outlineWidth: (f) => (faint(f) ? 1.5 : 3),
    },
  });

  const draw = new TerraDraw({
    adapter: new Adapter({ map, coordinatePrecision: PRECISION }),
    modes: [
      polygon,
      new TerraDrawSelectMode({
        allowManualDeselection: false, // the plot stays editable
        // A right-drag or Ctrl+drag from a corner rotates the map, as the help card says, and moves no corner.
        pointerEvents: { rightClick: true, contextMenu: false, leftClick: true, onDragStart: () => !turning, onDrag: true, onDragEnd: true },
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

  /** The drawing for the panel: corners placed (one terra-draw history entry per corner) and their area, or null. */
  function reportDrawing() {
    updateHandles(); // a drawing started or ended, or the plot is another one
    if (!drawingNow()) {
      events.onDrawing?.(null);
      return;
    }
    const placed = placedCorners();
    events.onDrawing?.({
      corners: polygon.undoSize(),
      canRedo: polygon.redoSize() > 0,
      // The corners Finish plot would close, measured as the plot is. A ring that crosses itself has no area to show.
      areaM2: ringError(placed) ? undefined : ringAreaM2(placed),
    });
  }
  // terra-draw reports a placed corner's change before it records the corner in its history, so the count waits.
  let reportPending = false;
  const scheduleReport = () => {
    if (reportPending) return;
    reportPending = true;
    afterEvent(() => {
      reportPending = false;
      reportDrawing();
    });
  };

  const drawingFeature = () =>
    draw.getSnapshot().find((f) => f.properties.currentlyDrawing && f.geometry.type === 'Polygon');

  /** The corners placed in the drawing, in order, without the pointer's point. */
  function placedCorners(): LonLat[] {
    const feature = drawingFeature();
    if (!feature) return [];
    const placed = Number(feature.properties.committedCoordinateCount ?? 0);
    return (feature.geometry.coordinates as LonLat[][])[0].slice(0, placed);
  }

  /** The plot editable (select mode, its handles) or shown only (static mode), as Mark roads asks. */
  function applyEditing() {
    if (plotId === null) return;
    if (editing) {
      if (draw.getMode() !== 'select') {
        draw.setMode('select');
        draw.selectFeature(plotId);
      }
    } else if (draw.getMode() !== 'static') {
      draw.setMode('static');
    }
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

  /** Feature `id` is the plot: report it, then make it editable (the selection's change events then match). */
  function edit(id: string | number, fresh: boolean) {
    plotId = id;
    const ring = ringOf(draw.getSnapshotFeature(id)!);
    lastRing = ring;
    events.onPlot(ring, fresh);
    applyEditing();
    scheduleSync();
    reportDrawing();
  }

  /**
   * Replace the plot with `ring`, ending a drawing. The old plot goes only once the new one is in. Returns the new
   * feature's id, or null if terra-draw refused it (the old plot then stays).
   */
  function replace(ring: LonLat[]): string | number | null {
    const points = openRing(ring.map(([lon, lat]): LonLat => [round(lon), round(lat)]));
    const old = plotId;
    plotId = null;
    draw.setMode('static'); // ends a drawing (its corners go) and drops the select handles
    const id = draw.getFeatureId();
    const [result] = draw.addFeatures([polygonFeature(id, points)]);
    if (!result.valid) {
      plotId = old;
      applyEditing();
      reportDrawing();
      events.onError(`The plot was not accepted: ${result.reason}`);
      return null;
    }
    if (old !== null) draw.removeFeatures([old]);
    return id;
  }

  /** Close the plot from the corners placed, checked as a whole plot. Refused: the message, and the drawing stays. */
  function finish() {
    if (!drawingNow()) return;
    const corners = placedCorners();
    const error = plotError(corners);
    events.onError(error);
    if (error) return;
    const id = replace(corners);
    if (id === null) return;
    tapped = coarse; // the taps that drew it were on it
    edit(id, true);
  }

  draw.start();
  draw.setMode('select');
  applyHandles();

  draw.on('finish', (id, { action }) => {
    if (action !== 'draw') {
      dragEnd();
      return;
    }
    // terra-draw closed the drawing after the 'finish' check took it. The old plot goes and the mode changes once
    // terra-draw is done with the click.
    afterEvent(() => {
      if (!draw.getSnapshotFeature(id)) return;
      const old = plotId;
      if (old !== null && old !== id) draw.removeFeatures([old]);
      events.onError(null);
      tapped = coarse; // the taps that drew it were on it
      edit(id, true);
    });
  });

  draw.on('change', (ids) => {
    if (drawingNow()) {
      scheduleReport();
      return;
    }
    if (plotId === null || !ids.includes(plotId)) return;
    const feature = draw.getSnapshotFeature(plotId);
    // A selection or style change leaves the corners as they were: nothing to report.
    if (feature && !sameRing(ringOf(feature), lastRing)) {
      lastRing = ringOf(feature);
      events.onPlot(lastRing, false);
    }
    scheduleSync(); // a right-click delete below the cap brings the midpoints back
  });

  /**
   * The preview edge follows the pointer only over the map: once the mouse leaves the canvas (for a panel, the
   * legend, or out of the window), it goes back to the last corner instead of staying stretched to where the
   * pointer left (S11 candidate review). Mouse only: a finger has no hover, and lifts off after every tap.
   */
  const unstick = (e: PointerEvent) => {
    hover = null;
    updateHandles();
    if (e.pointerType !== 'mouse' || !drawingNow()) return;
    const last = placedCorners().at(-1);
    if (!last) return;
    const { x, y } = map.project(last);
    polygon.onMouseMove({ lng: last[0], lat: last[1], containerX: x, containerY: y, button: 'neither', heldKeys: [], isContextMenu: false });
  };
  canvas.addEventListener('pointerleave', unstick);

  return {
    startDraw() {
      events.onError(null);
      hoverRefused = false;
      // Leaving select mode drops its handles; leaving polygon mode drops a drawing (pressed again: start over).
      draw.setMode('static');
      draw.setMode('polygon');
      // Enter then reaches the map, not the Draw plot button that has the focus.
      canvas.focus({ preventScroll: true });
      reportDrawing();
    },

    isDrawing: drawingNow,

    undoCorner() {
      if (!drawingNow()) return;
      replaying = true;
      try {
        polygon.undo();
      } finally {
        replaying = false;
      }
      events.onError(null);
      reportDrawing();
    },

    redoCorner() {
      if (!drawingNow() || polygon.redoSize() === 0) return;
      replaying = true;
      try {
        polygon.redo();
      } finally {
        replaying = false;
      }
      events.onError(null); // a refusal from before the redo no longer applies (S11 W4)
      reportDrawing();
    },

    finishDraw: finish,

    focusMap: () => canvas.focus({ preventScroll: true }),

    cancelDraw() {
      if (!drawingNow()) return;
      draw.setMode('static'); // the corners placed go
      events.onError(null);
      applyEditing();
      reportDrawing();
    },

    setEditing(on) {
      editing = on;
      applyHandles();
      if (drawingNow()) return;
      applyEditing();
    },

    setHandles(mode) {
      handleMode = mode;
      applyHandles();
    },

    setPlot(ring) {
      const error = plotError(ring);
      events.onError(error);
      if (error) return false; // the current plot, or the drawing, stays
      const id = replace(ring);
      if (id === null) return false;
      tapped = false;
      edit(id, true);
      return true;
    },

    showPlot(ring) {
      const old = plotId;
      plotId = null;
      lastRing = ring;
      if (!ring) tapped = false;
      draw.setMode('static');
      if (old !== null) draw.removeFeatures([old]);
      if (ring) {
        const id = draw.getFeatureId();
        const [result] = draw.addFeatures([polygonFeature(id, openRing(ring))]);
        if (result.valid) {
          plotId = id;
          applyEditing();
          scheduleSync();
        }
      }
      reportDrawing();
    },

    shown: () => lastRing,

    preview() {
      const feature = drawingFeature();
      return feature ? (feature.geometry.coordinates as LonLat[][])[0] : null;
    },

    destroy() {
      window.removeEventListener('pointerup', released);
      window.removeEventListener('pointercancel', released);
      canvas.removeEventListener('pointerdown', pressed);
      canvas.removeEventListener('pointermove', hovered);
      map.off('move', cameraMoving);
      map.off('moveend', updateHandles);
      canvas.removeEventListener('pointerleave', unstick);
      released();
      destroyed = true;
      draw.stop();
    },
  };
}
