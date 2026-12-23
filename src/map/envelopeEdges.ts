// The envelope's edges: a thin, solid rim along the footprint and along the top edge of every height step, so each
// envelope's stepped shape reads crisply through its translucent faces. MapLibre's line layers lie flat on the
// ground, so the rims are fill-extrusions: a narrow band just inside each band's outline, extruded only over the top
// of that band (and the bottom of the lowest one).
import { booleanOpWithPolyTree, ClipperOffset, ClipType, EndType, FillRule, JoinType, type Paths64, PolyTree64 } from 'clipper2-ts';
import type { XY } from '../core/geo/projection';
import type { Band, MultiPolygonXY } from '../core/types';
import { polygonsOf, SCALE, toPath } from './massingInset';

/**
 * Width (inward) and height of a rim. 0.6 m reads as a 1 to 2 px line at the zooms the app frames a plot at (0.36 to
 * 0.7 m a pixel at zoom 17.7 to 16.7): thinner ones (0.3 m) broke up into dashes there.
 */
export const EDGE_WIDTH_M = 0.6;
export const EDGE_HEIGHT_M = 0.6;
/**
 * A rim stands this far outside its band's walls and above its top, so the two never share a plane: shared planes
 * fight over the depth buffer (S8 W4, the same 0.1 m as the massing inset).
 */
export const EDGE_OUT_M = 0.1;
/** The step edge is cut back this much more where the band above stands on it, so no sliver is left there. */
const CUT_SLACK_M = 0.02;
/**
 * A band's top counts as a step when the band above is, on average along the outline, at least this far in (its lost
 * area over the outline's length). The 2x plane (Reg 55 ข้อ 44) makes 1 m terraces 0.5 m in on the road sides only,
 * about 0.1 to 0.25 m on average: a slope, not a step. A rim on each of them would hatch the slope solid (1 m is
 * about 2 px at the framing zoom) and cost about 10 ms a frame on a big plot's 160 bands.
 */
export const MIN_STEP_M = 0.3;
/**
 * On such a slope, a contour every 10 m of height instead: a closed ring, a floor outline on every side (about 20 px
 * apart at the framing zoom), so a sloped envelope reads as one tapering shape. Ledge-only contours (the road side
 * alone) hung in the air like loose stripes (S13 C1).
 */
export const CONTOUR_M = 10;
/**
 * With the contours off, the selected design's envelope keeps the ring of every 40 m: without any, the high-rise
 * slope above design B was a pale haze with no shape (UI polish slice 2, on the Sukhumvit and corner demos).
 */
export const MAIN_CONTOUR_M = 40;
/**
 * No rim or ring on a smaller band: the 2x plane narrows an envelope to a tip under 1 m² at the top, and the rim there
 * was a speck floating in the sky. 16 m² (4 x 4 m) is 6 to 11 px across at the framing zoom, where the two sides of a
 * rim, 1 to 2 px each, still read as a ring. A small plot is framed closer and its real roof can be under that (10.8 m²
 * on 7 x 15 m), so there the limit is a tenth of the envelope's own ground band. The footprint always keeps its rim.
 */
export const MIN_RIM_BAND_M2 = 16;
export const MIN_RIM_BAND_SHARE = 0.1;

export interface EdgePiece {
  baseM: number;
  topM: number;
  polygon: MultiPolygonXY;
  /** The height of a contour ring on a slope; 0 for a real edge (footprint, step or roof), which always shows. */
  contourM: number;
}

const paths = (mp: MultiPolygonXY): Paths64 => mp.flatMap((polygon) => polygon.map(toPath));

/** The length of every ring of mp, holes included. */
function outlineM(mp: MultiPolygonXY): number {
  let sum = 0;
  for (const ring of mp.flat()) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % ring.length];
      sum += Math.hypot(bx - ax, by - ay);
    }
  }
  return sum;
}

function offset(p: Paths64, d: number): Paths64 {
  if (!p.length) return [];
  const o = new ClipperOffset(2);
  o.addPaths(p, JoinType.Miter, EndType.Polygon);
  const out: Paths64 = [];
  o.execute(d * SCALE, out);
  return out;
}

/** subject minus every clip, as open rings (outer counter-clockwise, holes clockwise). */
function minus(subject: Paths64, clips: Paths64): MultiPolygonXY {
  if (!subject.length) return [];
  const tree = new PolyTree64();
  booleanOpWithPolyTree(ClipType.Difference, subject, clips, tree, FillRule.NonZero);
  const out: XY[][][] = [];
  polygonsOf(tree, out);
  return out;
}

/**
 * The rims of one envelope, bottom up: the footprint (the bottom of the lowest band), the roof, the part of each
 * band's outline that is a step edge (MIN_STEP_M), and on a slope a closed contour ring every CONTOUR_M. Where the
 * band above stands on the same wall of a step there is no rim. Two or three offsets and one difference per rim;
 * bands with no rim cost one outline sum.
 */
export function envelopeEdges(bands: readonly Band[]): EdgePiece[] {
  const solid = bands.filter((b) => b.polygon.length);
  const out: EdgePiece[] = [];
  const minBandM2 = solid.length ? Math.min(MIN_RIM_BAND_M2, MIN_RIM_BAND_SHARE * solid[0].areaM2) : 0;
  solid.forEach((band, i) => {
    const above = solid[i + 1] && solid[i + 1].baseM <= band.topM + 1e-6 ? solid[i + 1] : undefined;
    const lost = above ? band.areaM2 - above.areaM2 : Infinity;
    const readable = band.areaM2 >= minBandM2;
    const step = readable && lost >= MIN_STEP_M * outlineM(band.polygon);
    const contour = readable && !step && lost > 0.01 && Math.abs(band.topM / CONTOUR_M - Math.round(band.topM / CONTOUR_M)) < 1e-6;
    if (i > 0 && !step && !contour) return;
    const shape = paths(band.polygon);
    const outer = offset(shape, EDGE_OUT_M);
    const inner = offset(shape, -EDGE_WIDTH_M);
    const height = Math.min(EDGE_HEIGHT_M, band.topM - band.baseM);
    if (i === 0) {
      const ring = minus(outer, inner);
      if (ring.length) out.push({ baseM: band.baseM, topM: band.baseM + height, polygon: ring, contourM: 0 });
    }
    if (!step && !contour) return;
    const cut = above ? offset(paths(above.polygon), EDGE_OUT_M + CUT_SLACK_M) : [];
    // A contour is a closed ring, a floor outline on every side; a step loses the part the band above stands on.
    const edge = minus(outer, step ? [...inner, ...cut] : inner);
    if (edge.length) out.push({ baseM: band.topM - height, topM: band.topM + EDGE_OUT_M, polygon: edge, contourM: contour ? Math.round(band.topM) : 0 });
  });
  return out;
}
