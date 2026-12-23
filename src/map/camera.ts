// The on-screen view controls (S12): tilt, rotate, top view, 3D view and back to the plot.
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LonLat } from '../core/geo/projection';

/** The opening view; 3D view goes back to its pitch and bearing. */
export const START_VIEW = { center: [100.5648, 13.7316] as LonLat, zoom: 17, pitch: 60, bearing: -15 };
export const TILT_STEP = 15;
export const ROTATE_STEP = 30;
/** Brief, so a press feels direct. MapLibre skips the animation when the user prefers reduced motion. */
const DURATION = 400;

export interface Camera {
  pitch: number;
  bearing: number;
  zoom: number;
  center: LonLat;
  minPitch: number;
  maxPitch: number;
}

export interface ViewControl {
  camera(): Camera;
  /** Runs after every camera move ends (a button, a gesture, a demo). Returns the unsubscribe. */
  onMoveEnd(listener: () => void): () => void;
  /** Tilt by `degrees` (more is towards the horizon), within the map's pitch range. */
  tilt(degrees: number): void;
  /** Turn by `degrees` (more is clockwise, as Shift+→ does). */
  rotate(degrees: number): void;
  /** Straight down, north up: a 2D plan. */
  topView(): void;
  /** The opening tilt and bearing. */
  view3d(): void;
  /** Fit the plot in view, keeping the tilt and bearing; with no plot, the site centre. */
  toPlot(plot: LonLat[] | null): void;
}

export function createViewControl(map: MapLibreMap, fitPlot: (ring: LonLat[]) => void): ViewControl {
  /**
   * Where the last press is heading. A second press during the animation steps from there, not from the halfway
   * point, so two presses of Tilt down give exactly 30 degrees. Any move's end clears it.
   */
  let target: { pitch: number; bearing: number } | null = null;
  map.on('moveend', () => {
    target = null;
  });
  const go = (pitch: number, bearing: number) => {
    map.easeTo({ pitch, bearing, duration: DURATION });
    // An interrupted animation's moveend fires inside easeTo; a jump (reduced motion) has ended there too.
    target = map.isMoving() ? { pitch, bearing } : null;
  };
  const now = () => target ?? { pitch: map.getPitch(), bearing: map.getBearing() };
  const clampPitch = (p: number) => Math.min(map.getMaxPitch(), Math.max(map.getMinPitch(), p));

  return {
    camera() {
      const { lng, lat } = map.getCenter();
      return {
        pitch: map.getPitch(),
        bearing: map.getBearing(),
        zoom: map.getZoom(),
        center: [lng, lat],
        minPitch: map.getMinPitch(),
        maxPitch: map.getMaxPitch(),
      };
    },
    onMoveEnd(listener) {
      map.on('moveend', listener);
      return () => void map.off('moveend', listener);
    },
    tilt(degrees) {
      const { pitch, bearing } = now();
      go(clampPitch(pitch + degrees), bearing);
    },
    rotate(degrees) {
      const { pitch, bearing } = now();
      go(pitch, bearing + degrees);
    },
    topView: () => go(0, 0),
    view3d: () => go(START_VIEW.pitch, START_VIEW.bearing),
    toPlot(plot) {
      target = null;
      if (plot && plot.length >= 3) fitPlot(plot);
      else map.easeTo({ center: START_VIEW.center, zoom: START_VIEW.zoom, duration: DURATION });
    },
  };
}
