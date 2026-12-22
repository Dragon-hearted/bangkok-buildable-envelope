import type { LonLat } from './projection';

export const SELF_INTERSECTS = 'The plot crosses itself. Edges must not cross or touch.';

// Plain 2D tests on lon/lat: crossing is unchanged by the local scaling to metres.
const cross = (o: LonLat, a: LonLat, b: LonLat) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const same = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1];

/** `p` is collinear with a-b; is it within the segment? */
const within = (a: LonLat, b: LonLat, p: LonLat) =>
  Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) &&
  Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);

function segmentsTouch(a: LonLat, b: LonLat, c: LonLat, d: LonLat): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return (
    (d1 === 0 && within(c, d, a)) ||
    (d2 === 0 && within(c, d, b)) ||
    (d3 === 0 && within(a, b, c)) ||
    (d4 === 0 && within(a, b, d))
  );
}

/** The ring's vertices without repeated neighbours or a closing point. */
export function openRing(ring: LonLat[]): LonLat[] {
  const points = ring.filter((p, i) => i === 0 || !same(p, ring[i - 1]));
  if (points.length > 1 && same(points[0], points.at(-1)!)) points.pop();
  return points;
}

/**
 * SELF_INTERSECTS if two edges of `points` cross or touch, else null. Closed: the last corner joins the first.
 * Open: a path still being drawn (S11), where the last corner meeting the first is a touch, not a close.
 */
function crossing(points: LonLat[], closed: boolean): string | null {
  const n = points.length;
  const edges = closed ? n : n - 1;
  const at = (i: number) => points[i % n];
  for (let i = 0; i < edges; i++) {
    const [a, b] = [at(i), at(i + 1)];
    // Neighbouring edges share a corner; they only fail if the second doubles back on the first.
    if (closed || i + 1 < edges) {
      const c = at(i + 2);
      const back = (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) > 0;
      if (back && cross(a, b, c) === 0) return SELF_INTERSECTS;
    }

    for (let j = i + 2; j < edges; j++) {
      if (closed && i === 0 && j === n - 1) continue;
      if (segmentsTouch(a, b, at(j), at(j + 1))) return SELF_INTERSECTS;
    }
  }
  return null;
}

/** Why `ring` (open or closed) cannot be a plot, or null if it can. */
export function ringError(ring: LonLat[]): string | null {
  if (!ring.every((p) => p.every(Number.isFinite))) return 'The plot has a bad coordinate.';
  const points = openRing(ring);
  if (points.length < 3) return 'A plot needs at least 3 corners.';
  return crossing(points, true);
}

/**
 * Why the corners placed so far, in order and not closed, cannot go on to make a plot: SELF_INTERSECTS when an
 * edge crosses or touches an earlier one, or null. Used per click while drawing (S11), with the same segment test
 * as ringError. Repeated neighbours are dropped; a last corner back on the first is a touch here.
 */
export function pathError(path: LonLat[]): string | null {
  if (!path.every((p) => p.every(Number.isFinite))) return 'The plot has a bad coordinate.';
  const points = path.filter((p, i) => i === 0 || !same(p, path[i - 1]));
  return crossing(points, false);
}
