// Which plots the tool takes: a simple ring (core validity) of a believable size and shape for one building plot.
import { ringAreaM2, type LonLat } from '../core/geo/projection';
import { openRing, pathError, ringError } from '../core/geo/validity';

/** Smaller plots are taken as a slip of the mouse: at the default zoom 100 m² is a few pixels. */
export const MIN_PLOT_M2 = 100;
/** 5 ha, a large city block. Bigger plots are taken as a drawing slip, and they would slow every edit. */
export const MAX_PLOT_M2 = 50_000;
/**
 * Compute runs on the main thread on every edit, and its time grows steeply with the corner count on a jagged
 * plot (S8 C1: about 100 ms at 40 corners, 4 s at 200). 40 is far more than a real plot boundary needs.
 */
export const MAX_CORNERS = 40;

const fmt = (x: number, digits = 1) => x.toLocaleString('en-US', { maximumFractionDigits: digits });

/** Why `ring` cannot be a plot, or null if it can. The same message serves a drawn, dragged or loaded plot. */
export function plotError(ring: LonLat[]): string | null {
  if (!Array.isArray(ring) || !ring.every((p) => Array.isArray(p) && p.length >= 2)) return 'The plot has a bad coordinate.';
  if (!ring.every((p) => p.every(Number.isFinite))) return 'The plot has a bad coordinate.';
  // Before the crossing check, which is quadratic in the corner count.
  const corners = openRing(ring).length;
  if (corners > MAX_CORNERS) {
    return `A plot can have at most ${MAX_CORNERS} corners; this plot has ${corners}. Draw a simpler plot.`;
  }
  const error = ringError(ring);
  if (error) return error;
  const area = ringAreaM2(ring);
  if (area < MIN_PLOT_M2) {
    return `This plot would be ${fmt(area)} m², under the ${MIN_PLOT_M2} m² the tool takes. Draw a larger plot.`;
  }
  if (area > MAX_PLOT_M2) {
    return `This plot would be ${fmt(area / 10_000, 2)} ha, over the 5 ha (50,000 m²) the tool takes. Draw a smaller plot.`;
  }
  return null;
}

/**
 * Why a corner cannot be added to a plot being drawn, or null if it can (S11: a bad click is refused, and the
 * corners placed so far stay). `path` is the corners placed so far with the new one last, not closed. The same
 * messages as plotError: the corner cap, or an edge that crosses or touches an earlier one.
 */
export function cornerError(path: LonLat[]): string | null {
  if (openRing(path).length > MAX_CORNERS) return plotError(path);
  return pathError(path);
}
