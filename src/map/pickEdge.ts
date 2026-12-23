// Which plot edge a click on the map means, in screen pixels.
type Px = [number, number];

/** Clicks this close to an edge pick it. */
export const EDGE_PX = 10;
/** Clicks this close to a corner pick nothing: the corner belongs to two edges and is a drag handle. */
export const CORNER_PX = 12;

function distToSegment([px, py]: Px, [ax, ay]: Px, [bx, by]: Px): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** The corner and midpoint handles show with the pointer this close to the plot. */
export const NEAR_PX = 24;
/** Once shown, they stay until it is this far off, so a pointer resting on the 24 px line does not make them flicker. */
export const LEAVE_PX = 32;

function inside(corners: Px[], [px, py]: Px): boolean {
  let odd = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [ax, ay] = corners[i];
    const [bx, by] = corners[j];
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

/** Is the pointer on the plot, or near it? was: the answer before this move (LEAVE_PX then applies). */
export function nearPlot(corners: Px[], pointer: Px, was: boolean): boolean {
  const limit = was ? LEAVE_PX : NEAR_PX;
  return inside(corners, pointer) || corners.some((a, i) => distToSegment(pointer, a, corners[(i + 1) % corners.length]) <= limit);
}

/** The index of the edge nearest the click (edge i runs from corner i to corner i + 1), or null. */
export function pickEdge(corners: Px[], click: Px, edgePx = EDGE_PX, cornerPx = CORNER_PX): number | null {
  const n = corners.length;
  if (n < 3) return null;
  if (corners.some(([x, y]) => Math.hypot(x - click[0], y - click[1]) <= cornerPx)) return null;
  let best: number | null = null;
  let bestD = edgePx;
  for (let i = 0; i < n; i++) {
    const d = distToSegment(click, corners[i], corners[(i + 1) % n]);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
