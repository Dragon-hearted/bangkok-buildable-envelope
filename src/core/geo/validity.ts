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

/** Why `ring` (open or closed) cannot be a plot, or null if it can. */
export function ringError(ring: LonLat[]): string | null {
  if (!ring.every((p) => p.every(Number.isFinite))) return 'The plot has a bad coordinate.';
  const points = openRing(ring);
  const n = points.length;
  if (n < 3) return 'A plot needs at least 3 corners.';

  const at = (i: number) => points[i % n];
  for (let i = 0; i < n; i++) {
    // Neighbouring edges share a corner; they only fail if the second doubles back on the first.
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    const back = (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) > 0;
    if (back && cross(a, b, c) === 0) return SELF_INTERSECTS;

    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsTouch(a, b, at(j), at(j + 1))) return SELF_INTERSECTS;
    }
  }
  return null;
}
