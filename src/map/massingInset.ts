// The massing is drawn a hair inside its true floor plates (S8 W4). A plate that fills its envelope band has walls
// in the same plane as the band's translucent walls, and the two extrusion layers then fight over the depth buffer:
// jagged orange streaks inside the tinted massing. 0.1 m apart they no longer tie. 0.1 m is about a seventh of a
// pixel at the closest zoom the app frames a plot at, and the numbers (core) still use the true plates.
import { area, ClipperOffset, EndType, JoinType, type Path64, type PolyPath64, PolyTree64 } from 'clipper2-ts';
import type { XY } from '../core/geo/projection';
import type { MultiPolygonXY } from '../core/types';

export const MASSING_INSET_M = 0.1;

/** Clipper grid: millimetres. */
export const SCALE = 1000;

export const toPath = (ring: XY[]): Path64 => ring.map(([x, y]) => ({ x: Math.round(x * SCALE), y: Math.round(y * SCALE) }));
/** An open ring (as core keeps them), outer rings counter-clockwise and holes clockwise. */
const toRing = (path: Path64, outer: boolean): XY[] => {
  const ring = path.map((p): XY => [p.x / SCALE, p.y / SCALE]);
  return (area(path) > 0) === outer ? ring : ring.reverse();
};

/** Outer rings with their holes, and the islands inside those holes, as GeoJSON-style polygons. */
export function polygonsOf(node: PolyPath64, out: XY[][][]) {
  for (let i = 0; i < node.count; i++) {
    const outer = node.child(i);
    if (!outer.polygon) continue;
    const holes: XY[][] = [];
    for (let j = 0; j < outer.count; j++) {
      const hole = outer.child(j);
      if (hole.polygon) holes.push(toRing(hole.polygon, false));
      polygonsOf(hole, out);
    }
    out.push([toRing(outer.polygon, true), ...holes]);
  }
}

/** `mp` shrunk by d metres, for drawing only. Slivers thinner than 2d disappear. */
export function insetForDisplay(mp: MultiPolygonXY, d = MASSING_INSET_M): MultiPolygonXY {
  if (!mp.length || d <= 0) return mp;
  const offset = new ClipperOffset(2);
  for (const polygon of mp) offset.addPaths(polygon.map(toPath), JoinType.Miter, EndType.Polygon);
  const tree = new PolyTree64();
  offset.execute(-d * SCALE, tree);
  const out: XY[][][] = [];
  polygonsOf(tree, out);
  return out;
}
