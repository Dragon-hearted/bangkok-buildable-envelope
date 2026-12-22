// Plot setbacks in metres. Booleans run on Clipper2's integer grid (clipper2-ts, SCALE units per metre), and every
// result is checked; half-plane cuts are exact.
import {
  area,
  booleanOpWithPolyTree,
  ClipType,
  FillRule,
  type Path64,
  type PolyPath64,
  PolyTree64,
  union,
} from 'clipper2-ts';
import type { MultiPolygonXY } from '../types';
import type { XY } from './projection';

/** Clipper integer units per metre (0.1 mm). */
export const SCALE = 10_000;
/** Largest gap between a drawn arc and the true circle. */
export const ARC_TOLERANCE_M = 0.01;
/** Pieces smaller than this are dropped as slivers. */
export const MIN_PIECE_M2 = 0.01;
/** A result may reach this far into area it must not hold: the grid moves points by under 0.1 mm. */
export const CHECK_SLACK_M = 0.001;
/** A result's boundary may stray this far from the constraint it lies on: the arc overshoot plus the grid. */
export const TIGHT_M = ARC_TOLERANCE_M + CHECK_SLACK_M;
/** Spacing of the points tested along a result edge that no single constraint covers end to end. */
const GAP_STEP_M = 0.2;
/** Sub-unit grid shifts (in grid units). Only a run that fails its check moves on to the next one, in this order. */
const SHIFTS: XY[] = [
  [0, 0],
  [0.37, 0.71],
  [-0.63, 0.29],
  [0.19, -0.47],
  [-0.29, -0.83],
  [0.83, 0.13],
  [-0.11, 0.53],
  [0.61, -0.21],
];

/** A measure of a result in metres (see Check). */
export type Violation = (mp: MultiPolygonXY) => number;

/** How a difference result is checked. */
export interface Check {
  /** How far the result reaches into area it must not hold; passes at CHECK_SLACK_M or less. */
  excess?: Violation;
  /**
   * How far any stretch of the result's boundary lies from every constraint (a plot edge, a setback offset, a disc
   * arc, a plane line); passes at TIGHT_M or less. A boundary away from every constraint means missing area.
   */
  gap?: Violation;
}

/**
 * A convex function of position that is about 0 on one kind of boundary a correct result may have (within TIGHT_M),
 * and not below −CHECK_SLACK_M anywhere in a result that passes its excess check.
 */
type Constraint = (p: XY) => number;

const toPath = (ring: XY[], [sx, sy]: XY): Path64 =>
  ring.map(([x, y]) => ({
    x: Math.round(x * SCALE + sx),
    y: Math.round(y * SCALE + sy),
  }));

const toRing = (path: Path64, [sx, sy]: XY): XY[] => path.map((p) => [(p.x - sx) / SCALE, (p.y - sy) / SCALE]);

function cleanPath(path: Path64): Path64 {
  const out: Path64 = [];
  for (const p of path) {
    const last = out[out.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) out.push(p);
  }
  while (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
  return out;
}

/** A Clipper polygon tree to polygons with their holes (islands in a hole become polygons too). Drops slivers. */
function treeToMultiPolygon(node: PolyPath64, shift: XY, out: MultiPolygonXY = []): MultiPolygonXY {
  const keep = (path: Path64 | null) => {
    const clean = cleanPath(path ?? []);
    return clean.length >= 3 && Math.abs(area(clean)) >= MIN_PIECE_M2 * SCALE * SCALE ? clean : null;
  };
  for (let i = 0; i < node.count; i++) {
    const outer = node.child(i);
    const ring = keep(outer.poly);
    if (!ring) continue; // a sliver: whatever it holds is smaller still
    const holes: XY[][] = [];
    for (let j = 0; j < outer.count; j++) {
      const hole = keep(outer.child(j).poly);
      if (hole) holes.push(toRing(hole, shift));
      treeToMultiPolygon(outer.child(j), shift, out);
    }
    out.push([toRing(ring, shift), ...holes]);
  }
  return out;
}

/** One Clipper run of subject (even-odd over its rings) minus the union of the clip rings, on a shifted grid. */
function differenceOnce(subject: XY[][], clip: XY[][], shift: XY): MultiPolygonXY {
  let s = subject.map((ring) => toPath(ring, shift));
  // One fill rule serves both operands: even-odd turns the subject into rings whose windings say outer or hole, and
  // non-zero then reads them that way. Every clip ring is turned counter-clockwise, so overlaps add up, not cancel.
  if (s.length > 1) s = union(s, FillRule.EvenOdd);
  const c = clip.map((ring) => {
    const path = toPath(ring, shift);
    return area(path) < 0 ? path.reverse() : path;
  });
  const tree = new PolyTree64();
  booleanOpWithPolyTree(ClipType.Difference, s, c, tree, FillRule.NonZero);
  return treeToMultiPolygon(tree, shift);
}

const pointSegDist = ([px, py]: XY, [ax, ay]: XY, [bx, by]: XY): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

const cross = (o: XY, p: XY, q: XY) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);

const lerp = (a: XY, b: XY, t: number): XY => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];

/** Distance between the segments a-b and c-d (0 if they cross). */
function segDist(a: XY, b: XY, c: XY, d: XY): number {
  const [d1, d2, d3, d4] = [cross(c, d, a), cross(c, d, b), cross(a, b, c), cross(a, b, d)];
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pointSegDist(a, c, d), pointSegDist(b, c, d), pointSegDist(c, a, b), pointSegDist(d, a, b));
}

const edgesOf = (rings: XY[][]): [XY, XY][] =>
  rings.flatMap((ring) => ring.map((a, i): [XY, XY] => [a, ring[(i + 1) % ring.length]]));

/** Every result edge must stay radii[k][i] from edge i of rings[k]. */
function edgeExcess(rings: XY[][], radii: number[][]): Violation {
  return (mp) => {
    let worst = -Infinity;
    for (const out of mp.flat()) {
      for (let j = 0; j < out.length; j++) {
        const [a, b] = [out[j], out[(j + 1) % out.length]];
        for (let k = 0; k < rings.length; k++) {
          const ring = rings[k];
          for (let i = 0; i < ring.length; i++) {
            const r = radii[k][i] ?? 0;
            if (r > 0) worst = Math.max(worst, r - segDist(a, b, ring[i], ring[(i + 1) % ring.length]));
          }
        }
      }
    }
    return worst;
  };
}

/** For each edge i of rings[k]: the distance to it less radii[k][i] (0 on its setback line, its arcs, or the edge). */
const edgeConstraints = (rings: XY[][], radii: number[][]): Constraint[] =>
  rings.flatMap((ring, k) =>
    ring.map((a, i): Constraint => {
      const b = ring[(i + 1) % ring.length];
      const r = radii[k][i] ?? 0;
      return (p) => pointSegDist(p, a, b) - r;
    }),
  );

/**
 * How far any stretch of the result's boundary lies from every constraint, in metres. A constraint is convex, so an
 * edge whose two ends lie within TIGHT_M of the same constraint lies within it all along; other edges (such as one
 * running across two collinear plot edges) are tested at points GAP_STEP_M apart.
 */
function gapFrom(constraints: Constraint[]): Violation {
  return (mp) => {
    let worst = 0;
    for (const ring of mp.flat()) {
      const at = ring.map((p) => constraints.map((c) => c(p)));
      for (let j = 0; j < ring.length; j++) {
        const [a, b] = [ring[j], ring[(j + 1) % ring.length]];
        const [fa, fb] = [at[j], at[(j + 1) % ring.length]];
        if (fa.some((f, i) => f <= TIGHT_M && fb[i] <= TIGHT_M)) continue;
        const steps = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / GAP_STEP_M));
        for (let s = 0; s <= steps; s++) {
          const p = lerp(a, b, s / steps);
          worst = Math.max(worst, Math.min(...constraints.map((c) => c(p))));
        }
      }
    }
    return worst;
  };
}

/** Distance from p to the nearest of the edges. */
const distToEdges = (p: XY, edges: [XY, XY][]) =>
  edges.reduce((m, [a, b]) => Math.min(m, pointSegDist(p, a, b)), Infinity);

/** Where on a-b (0 to 1) it meets c-d: the crossing, or the ends of a collinear overlap. */
function contacts(a: XY, b: XY, c: XY, d: XY): number[] {
  const [rx, ry] = [b[0] - a[0], b[1] - a[1]];
  const [sx, sy] = [d[0] - c[0], d[1] - c[1]];
  const denom = rx * sy - ry * sx;
  const [qx, qy] = [c[0] - a[0], c[1] - a[1]];
  const l2 = rx * rx + ry * ry;
  if (!l2) return [];
  if (Math.abs(denom) > 1e-12 * l2) {
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * ry - qy * rx) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t] : [];
  }
  if (Math.abs(qx * ry - qy * rx) > 1e-9 * l2) return []; // parallel, apart
  return [c, d].map((p) => ((p[0] - a[0]) * rx + (p[1] - a[1]) * ry) / l2).filter((t) => t > 0 && t < 1);
}

/** How far past a subject edge outsideM looks for the result (well clear of the 0.1 mm grid). */
const PROBE_M = 0.01;

/**
 * How far the result reaches outside the subject (even-odd over its rings), in metres. Tests the result's vertices;
 * its edges, cut where they meet the subject's edges (each stretch between two contacts is wholly in or out, so
 * points on it tell which); the subject's vertices, none of which may lie inside the result away from its boundary;
 * and a point PROBE_M past the middle of each subject edge, on its outer side, which the result must not hold. The
 * last two catch what the edges cannot: a filled-in notch, a dropped hole, or a hole returned as an outer ring.
 */
export function outsideM(subject: XY[][], mp: MultiPolygonXY): number {
  const edges = edgesOf(subject);
  const outside = (p: XY) => subject.filter((ring) => pointInRing(p, ring)).length % 2 === 0;
  let worst = -Infinity;
  for (const ring of mp.flat()) {
    for (let j = 0; j < ring.length; j++) {
      const [a, b] = [ring[j], ring[(j + 1) % ring.length]];
      if (outside(a)) worst = Math.max(worst, distToEdges(a, edges));
      const ts = [0, 1, ...edges.flatMap(([c, d]) => contacts(a, b, c, d))].sort((x, y) => x - y);
      for (let k = 1; k < ts.length; k++) {
        if (ts[k] - ts[k - 1] < 1e-9) continue;
        for (const f of [0.25, 0.5, 0.75]) {
          const p = lerp(a, b, ts[k - 1] + f * (ts[k] - ts[k - 1]));
          if (outside(p)) worst = Math.max(worst, distToEdges(p, edges));
        }
      }
    }
  }
  const resultEdges = edgesOf(mp.flat());
  for (const v of subject.flat()) {
    if (pointInMultiPolygon(v, mp)) worst = Math.max(worst, distToEdges(v, resultEdges));
  }
  for (const [a, b] of edges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 4 * PROBE_M) continue;
    const [m, nx, ny] = [lerp(a, b, 0.5), (-(b[1] - a[1]) / len) * PROBE_M, ((b[0] - a[0]) / len) * PROBE_M];
    const [p, q]: XY[] = [
      [m[0] + nx, m[1] + ny],
      [m[0] - nx, m[1] - ny],
    ];
    if (outside(p) === outside(q)) continue; // no clear outer side (a sliver of the subject)
    const out = outside(p) ? p : q;
    if (pointInMultiPolygon(out, mp)) worst = Math.max(worst, PROBE_M + distToEdges(out, resultEdges));
  }
  return worst;
}

/**
 * subject minus the union of the clip rings (rings in metres, any winding; the subject is read even-odd). Each run is
 * checked: nothing outside the subject (outsideM), the caller's excess at most CHECK_SLACK_M, and the caller's gap at
 * most TIGHT_M. The first run that passes is returned; a failed run is retried on a grid shifted by a fraction of a
 * unit. If none passes, onCheckFailed is called and the least bad run is returned: the largest run that passed the
 * excess checks (it holds no forbidden area but misses some), or else the run that breaks them least.
 */
export function difference(
  subject: XY[][],
  clip: XY[][],
  check: Check = {},
  onCheckFailed?: () => void,
): MultiPolygonXY {
  let safe: { mp: MultiPolygonXY; area: number } | null = null;
  let leastBad: { mp: MultiPolygonXY; excess: number } = { mp: [], excess: Infinity };
  for (const shift of SHIFTS) {
    const mp = differenceOnce(subject, clip, shift);
    const excess = Math.max(check.excess?.(mp) ?? -Infinity, outsideM(subject, mp));
    if (excess > CHECK_SLACK_M) {
      if (excess < leastBad.excess) leastBad = { mp, excess };
      continue;
    }
    if ((check.gap?.(mp) ?? 0) <= TIGHT_M) return mp;
    const areaM2 = multiPolygonAreaM2(mp);
    if (!safe || areaM2 > safe.area) safe = { mp, area: areaM2 };
  }
  onCheckFailed?.();
  return safe?.mp ?? leastBad.mp;
}

/**
 * Circumscribed polygon of a disc, CCW. Every vertex is at r + tol and every side at least r from the centre, so it
 * contains the disc and overshoots it by at most ARC_TOLERANCE_M.
 */
export function discRing([cx, cy]: XY, r: number): XY[] {
  const outer = r + ARC_TOLERANCE_M;
  const k = Math.max(3, Math.ceil(Math.PI / Math.acos(r / outer)));
  return Array.from({ length: k }, (_, j): XY => {
    const t = (2 * Math.PI * j) / k;
    return [cx + outer * Math.cos(t), cy + outer * Math.sin(t)];
  });
}

/**
 * Convex rings whose union is every point within radii[i] of edge i: a rectangle per edge, plus a disc at each
 * vertex with the larger radius of its two edges (the round ends of both edges' capsules). Every vertex needs its
 * disc, convex ones too: with short edges the ring can come back within r of a vertex beside both rectangles.
 */
function edgeKeepOut(ring: XY[], radii: number[]): XY[][] {
  const n = ring.length;
  const dir = ring.map((a, i): XY => {
    const b = ring[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return len > 0 ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len] : [0, 0];
  });
  const out: XY[][] = [];
  for (let i = 0; i < n; i++) {
    const r = radii[i] ?? 0;
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const [dx, dy] = dir[i];
    if (r > 0 && (dx || dy)) {
      const [nx, ny] = [-dy * r, dx * r];
      out.push([
        [a[0] - nx, a[1] - ny],
        [b[0] - nx, b[1] - ny],
        [b[0] + nx, b[1] + ny],
        [a[0] + nx, a[1] + ny],
      ]);
    }
    const prev = (i - 1 + n) % n;
    const vr = Math.max(radii[prev] ?? 0, r);
    if (vr > 0) out.push(discRing(a, vr));
  }
  return out;
}

/** No result edge within radii[k][i] of edge i of rings[k], and every stretch of boundary on one of their setbacks. */
const edgeCheck = (rings: XY[][], radii: number[][]): Check => ({
  excess: edgeExcess(rings, radii),
  gap: gapFrom(edgeConstraints(rings, radii)),
});

/**
 * The part of the plot at least radii[i] from edge i (edge i runs ring[i] to ring[i + 1]). onCheckFailed is
 * called if no Clipper run passed the check (see difference); the result may then be wrong.
 */
export function setbackPolygon(ring: XY[], radii: number[], onCheckFailed?: () => void): MultiPolygonXY {
  return difference([ring], edgeKeepOut(ring, radii), edgeCheck([ring], [radii]), onCheckFailed);
}

/**
 * Shrink every piece by d metres: keep the points at least d from every ring edge. Convex corners stay sharp,
 * reflex corners round. Clipper's own offset is not used: its round joins put their vertices on the circle, so their
 * chords would keep points up to the arc tolerance closer than d to a reflex corner.
 */
export function insetMultiPolygon(mp: MultiPolygonXY, d: number, onCheckFailed?: () => void): MultiPolygonXY {
  if (d <= 0) return mp;
  const rings = mp.flat();
  const radii = rings.map((ring) => ring.map(() => d));
  return difference(
    rings,
    rings.flatMap((ring, k) => edgeKeepOut(ring, radii[k])),
    edgeCheck(rings, radii),
    onCheckFailed,
  );
}

/**
 * A far road boundary as a line: through p, unit normal n pointing to the plot. s(P) = (P − p)·n is the
 * perpendicular distance, and near is the road width: the plot edge's own line is s = near. Only points with
 * s ≥ near are measured to this line (from anywhere else the perpendicular does not cross this road, as beside a jog).
 */
export interface Line {
  p: XY;
  n: XY;
  near: number;
}

const signedDistance = (l: Line, [x, y]: XY) => (x - l.p[0]) * l.n[0] + (y - l.p[1]) * l.n[1];

/**
 * The part of a simple ring where f ≥ 0, as simple pieces. The ring's crossings with the line f = 0 are sorted
 * along the line and paired; walking the ring, each exit jumps along the line to its paired entry. Returns null
 * if the pairing is inconsistent (then the caller falls back to Clipper).
 */
function keepSide(ring: XY[], f: (p: XY) => number, along: (p: XY) => number): XY[][] | null {
  const v = ring.map(f);
  if (v.every((x) => x >= 0)) return [ring];
  if (v.every((x) => x < 0)) return [];
  const nodes: { p: XY; exit: boolean; entry: boolean; partner: number }[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (v[i] >= 0) nodes.push({ p: ring[i], exit: false, entry: false, partner: -1 });
    if (v[i] >= 0 !== v[j] >= 0) {
      const t = v[i] / (v[i] - v[j]);
      const p: XY = [ring[i][0] + t * (ring[j][0] - ring[i][0]), ring[i][1] + t * (ring[j][1] - ring[i][1])];
      nodes.push({ p, exit: v[i] >= 0, entry: v[i] < 0, partner: -1 });
    }
  }
  const crossings = nodes
    .map((_, k) => k)
    .filter((k) => nodes[k].exit || nodes[k].entry)
    .sort((a, b) => along(nodes[a].p) - along(nodes[b].p));
  for (let k = 0; k < crossings.length; k += 2) {
    const [a, b] = [crossings[k], crossings[k + 1]];
    if (b === undefined || nodes[a].exit === nodes[b].exit) return null;
    nodes[a].partner = b;
    nodes[b].partner = a;
  }
  // Only kept vertices and crossings are in nodes, so stepping forward from an entry or a kept vertex stays inside.
  const seen = new Array<boolean>(nodes.length).fill(false);
  const pieces: XY[][] = [];
  for (let start = 0; start < nodes.length; start++) {
    if (seen[start] || nodes[start].exit) continue;
    const piece: XY[] = [];
    let k = start;
    while (!seen[k]) {
      seen[k] = true;
      piece.push(nodes[k].p);
      k = nodes[k].exit ? nodes[k].partner : (k + 1) % nodes.length;
    }
    if (k !== start) return null;
    pieces.push(piece);
  }
  return pieces;
}

/** The band near ≤ s ≤ r as a long rectangle covering the polygon (the Clipper fallback of cutByLines). */
function bandRing(l: Line, r: number, mp: MultiPolygonXY): XY[] {
  const pts = mp.flat(2);
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const reach = Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) + 1;
  const s = signedDistance(l, [cx, cy]);
  const o: XY = [cx - s * l.n[0], cy - s * l.n[1]]; // the centre projected on the line
  const t: XY = [-l.n[1], l.n[0]];
  const at = (u: number, d: number): XY => [o[0] + t[0] * u + l.n[0] * d, o[1] + t[1] * u + l.n[1] * d];
  return [at(-reach, l.near), at(-reach, r), at(reach, r), at(reach, l.near)]; // CCW, like every clip ring
}

/** How deep a result edge reaches into a band near < s < r of any line, in metres. */
function bandExcess(lines: Line[], r: number): Violation {
  return (mp) => {
    let worst = -Infinity;
    for (const ring of mp.flat()) {
      for (let j = 0; j < ring.length; j++) {
        for (const l of lines) {
          const [s1, s2] = [signedDistance(l, ring[j]), signedDistance(l, ring[(j + 1) % ring.length])];
          // s runs linearly along the edge: its deepest point is the one closest to the band's middle.
          const s = Math.min(Math.max((l.near + r) / 2, Math.min(s1, s2)), Math.max(s1, s2));
          worst = Math.max(worst, Math.min(s - l.near, r - s));
        }
      }
    }
    return worst;
  };
}

/**
 * Removes the points closer than r to a line, among those it measures (s ≥ near). Exact half-plane cuts for
 * polygons without holes; Clipper (difference, checked) otherwise.
 */
export function cutByLines(mp: MultiPolygonXY, lines: Line[], r: number, onCheckFailed?: () => void): MultiPolygonXY {
  const active = lines.filter((l) => r > l.near);
  if (!active.length || !mp.length) return mp;
  const viaClipper = () => {
    const subject = mp.flat();
    // The result's boundary runs along the polygon's own edges or a band edge (s = near or s = r).
    const onBand = active.flatMap((l): Constraint[] => [
      (p) => Math.abs(signedDistance(l, p) - l.near),
      (p) => Math.abs(signedDistance(l, p) - r),
    ]);
    const onSubject = edgeConstraints(
      subject,
      subject.map((ring) => ring.map(() => 0)),
    );
    const check = { excess: bandExcess(active, r), gap: gapFrom([...onSubject, ...onBand]) };
    return difference(subject, active.map((l) => bandRing(l, r, mp)), check, onCheckFailed);
  };
  if (mp.some((polygon) => polygon.length > 1)) return viaClipper();
  let pieces = mp.map((polygon) => polygon[0]);
  for (const l of active) {
    const along = ([x, y]: XY) => -x * l.n[1] + y * l.n[0];
    const next: XY[][] = [];
    for (const ring of pieces) {
      const far = keepSide(ring, (p) => signedDistance(l, p) - r, along);
      const beside = keepSide(ring, (p) => l.near - signedDistance(l, p), along);
      if (!far || !beside) return viaClipper();
      next.push(...far, ...beside);
    }
    pieces = next;
  }
  return pieces.filter((ring) => Math.abs(ringSignedArea(ring)) >= MIN_PIECE_M2).map((ring) => [ring]);
}

/** The largest r that cutByLines leaves the polygon whole for (Infinity if no line measures any of it). */
export function lineGapM(mp: MultiPolygonXY, lines: Line[]): number {
  const pts = mp.flat(2);
  let gap = Infinity;
  for (const l of lines) {
    const s = pts.map((p) => signedDistance(l, p));
    const lo = Math.min(...s);
    const hi = Math.max(...s);
    if (hi < l.near) continue;
    gap = Math.min(gap, Math.max(lo, l.near));
  }
  return gap;
}

/** Signed area in m²: positive for a CCW ring. */
export function ringSignedArea(ring: XY[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    twice += x1 * y2 - x2 * y1;
  }
  return twice / 2;
}

/** Area in m² (outer rings minus holes). */
export function multiPolygonAreaM2(mp: MultiPolygonXY): number {
  return mp.reduce(
    (sum, [outer, ...holes]) =>
      sum + Math.abs(ringSignedArea(outer)) - holes.reduce((h, ring) => h + Math.abs(ringSignedArea(ring)), 0),
    0,
  );
}

function pointInRing([px, py]: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInMultiPolygon(p: XY, mp: MultiPolygonXY): boolean {
  return mp.some(([outer, ...holes]) => pointInRing(p, outer) && !holes.some((h) => pointInRing(p, h)));
}
