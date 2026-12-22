// Site geometry (metric plot, road groups, 2x-plane segments) and the stepped envelopes.
import { type LonLat, localProjection, type XY } from './geo/projection';
import { cutByLines, type Line, lineGapM, multiPolygonAreaM2, ringSignedArea, setbackPolygon } from './geo/setback';
import { RULES, type RuleId } from './rules/data';
import type {
  Band,
  EdgeInfo,
  Envelope,
  EnvelopeKind,
  HighRiseAccess,
  MultiPolygonXY,
  PlaneSegment,
  RoadEdgeInput,
  RoadGroup,
  SiteGeometry,
} from './types';

/** Hard cap for the high-rise envelope when nothing closes it (2x plane off). Bangkok's tallest towers are about 300 m. */
export const HIGH_RISE_CAP_M = 300;
/** Two road groups whose edges come this close count as a corner (allows a short corner splay edge). */
export const CORNER_GAP_M = 10;
/** Height of one envelope band. */
export const BAND_M = 1;
/** Slack for length tests (frontage ≥ 12 m, length ≤ 60 m): projection round-off is far below this. */
export const LENGTH_EPS_M = 0.005;

const HIGH_RISE_M = RULES['reg33-high-rise'].value;

export const fmt = (x: number) => String(Math.round(x * 10) / 10);

/**
 * Reg 55 ข้อ 41 as a distance from the plot edge. The plot edge is the near road boundary (AS1), so a distance
 * X from the centreline is X − W/2 from the plot edge. Paragraph 2 (buildings over 2 storeys or 8 m, commercial,
 * public) is applied to every type: road < 10 m, 6 m from the centreline; 10-20 m, W/10 from the road boundary;
 * over 20 m, 2 m from the road boundary. Paragraph 1 (road < 6 m, 3 m from the centreline) is weaker and kept for completeness.
 */
export function roadSetback41M(widthM: number): number {
  const p = RULES['reg55-road-setback'].params;
  if (widthM < p.under10RoadM) {
    const fromCentre = Math.max(p.under10CentreM, widthM < p.narrowRoadM ? p.narrowCentreM : 0);
    return Math.max(0, fromCentre - widthM / 2);
  }
  if (widthM <= p.midMaxRoadM) return p.midFraction * widthM;
  return p.wideBoundaryM;
}

/** Reg 55 ข้อ 50 for walls with openings (AS2): 2 m for a building up to 9 m, 3 m over 9 m and under 23 m. */
export function sideSetbackM(buildingHeightM: number): number {
  const p = RULES['reg55-side-setback'].params;
  return buildingHeightM <= p.lowMaxHeightM ? p.lowSetbackM : p.midSetbackM;
}

/** Drops a closing vertex only, so edge indices keep following the input ring. */
function openRing(plot: LonLat[]): LonLat[] {
  const pts = [...plot];
  if (pts.length > 1 && pts[0][0] === pts.at(-1)![0] && pts[0][1] === pts.at(-1)![1]) pts.pop();
  return pts;
}

/** Longest run of consecutive edges (wrapping round the ring) that belong to the group. */
function longestRunM(indices: number[], edges: EdgeInfo[]): number {
  const n = edges.length;
  const member = new Set(indices);
  if (member.size === n) return edges.reduce((s, e) => s + e.lengthM, 0);
  let best = 0;
  for (const i of indices) {
    if (member.has((i - 1 + n) % n)) continue; // not the start of a run
    let run = 0;
    for (let j = i; member.has(j); j = (j + 1) % n) run += edges[j].lengthM;
    best = Math.max(best, run);
  }
  return best;
}

function minVertexGapM(g: RoadGroup, h: RoadGroup, edges: EdgeInfo[]): number {
  const pts = (grp: RoadGroup) => grp.edgeIndices.flatMap((i) => [edges[i].a, edges[i].b]);
  let min = Infinity;
  for (const p of pts(g)) for (const q of pts(h)) min = Math.min(min, Math.hypot(p[0] - q[0], p[1] - q[1]));
  return min;
}

export interface SiteBuild {
  site: SiteGeometry;
  /** Road edges dropped: index out of range or width not positive. */
  ignoredRoadEdges: RoadEdgeInput[];
  /** Narrower corner roads denied the ข้อ 46 relief because the frontage on them is over 60 m. */
  cornerOver60: RoadGroup[];
}

/** Projects the plot, attaches the road edges, groups them by road and places the 2x-plane segments. */
export function buildSiteGeometry(plot: LonLat[], roadEdges: RoadEdgeInput[]): SiteBuild {
  const pts = openRing(plot);
  const origin: LonLat = pts.length
    ? [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
    : [0, 0];
  const { toXY } = localProjection(origin);
  const ringXY = pts.map(toXY);
  const winding = ringSignedArea(ringXY) >= 0 ? 1 : -1;
  const n = ringXY.length;
  const edges: EdgeInfo[] = ringXY.map((a, i) => {
    const b = ringXY[(i + 1) % n];
    return {
      index: i,
      a,
      b,
      lengthM: Math.hypot(b[0] - a[0], b[1] - a[1]),
      road: null,
    };
  });

  const ignoredRoadEdges: RoadEdgeInput[] = [];
  const byEdge = new Map<number, RoadEdgeInput>();
  for (const r of roadEdges) {
    const ok = Number.isInteger(r.edgeIndex) && r.edgeIndex >= 0 && r.edgeIndex < n && r.widthM > 0;
    if (ok && Number.isFinite(r.widthM)) byEdge.set(r.edgeIndex, r);
    else ignoredRoadEdges.push(r);
  }

  // One group per road: same name and same width.
  const roadGroups: RoadGroup[] = [];
  const groupOf = new Map<string, RoadGroup>();
  for (const [i, r] of [...byEdge].sort((x, y) => x[0] - y[0])) {
    const name = r.roadName.trim();
    const key = `${name.toLowerCase()}|${r.widthM}`;
    let g = groupOf.get(key);
    if (!g) {
      g = {
        id: roadGroups.length,
        name,
        widthM: r.widthM,
        edgeIndices: [],
        frontageM: 0,
        ownPlane: true,
      };
      roadGroups.push(g);
      groupOf.set(key, g);
    }
    g.edgeIndices.push(i);
    edges[i].road = {
      name,
      widthM: r.widthM,
      widthSource: r.widthSource,
      groupId: g.id,
      setback41M: roadSetback41M(r.widthM),
    };
  }
  for (const g of roadGroups) g.frontageM = longestRunM(g.edgeIndices, edges);

  // Reg 55 ข้อ 46: on a corner of two roads of unequal width the plane is measured to the wider road, if the
  // building is at most 60 m long on the narrower one. The plot frontage on the narrower road stands in for the
  // building length; over 60 m, the narrower road keeps its own plane (ข้อ 44, conservative) and a warning says so.
  const cornerOver60: RoadGroup[] = [];
  const widest = Math.max(0, ...roadGroups.map((g) => g.widthM));
  const maxLength = RULES['reg55-two-roads'].value;
  for (const g of roadGroups) {
    if (g.widthM >= widest) continue;
    const corner = roadGroups.some((w) => w.widthM === widest && minVertexGapM(g, w, edges) <= CORNER_GAP_M);
    if (!corner) continue; // ข้อ 45 (plot between two roads) is not modelled: keep this road's plane.
    const along = g.edgeIndices.reduce((s, i) => s + edges[i].lengthM, 0);
    if (along <= maxLength + LENGTH_EPS_M) g.ownPlane = false;
    else cornerOver60.push(g);
  }

  // The far road boundary: the plot edge moved outward by the road width (AS1).
  const planeSegments: PlaneSegment[] = [];
  for (const e of edges) {
    if (!e.road || !roadGroups[e.road.groupId].ownPlane || e.lengthM === 0) continue;
    const [dx, dy] = [(e.b[0] - e.a[0]) / e.lengthM, (e.b[1] - e.a[1]) / e.lengthM];
    const out: XY = winding === 1 ? [dy, -dx] : [-dy, dx];
    const w = e.road.widthM;
    planeSegments.push({
      a: [e.a[0] + out[0] * w, e.a[1] + out[1] * w],
      b: [e.b[0] + out[0] * w, e.b[1] + out[1] * w],
      n: [-out[0], -out[1]],
      widthM: w,
      groupId: e.road.groupId,
    });
  }

  return {
    site: { origin, ringXY, winding, edges, roadGroups, planeSegments },
    ignoredRoadEdges,
    cornerOver60,
  };
}

/** Reg 33 ข้อ 2: a road group at least 10 m wide with at least 12 m of frontage. */
export function highRiseAccess(site: SiteGeometry): HighRiseAccess {
  const p = RULES['reg33-access'].params;
  const label = (g: RoadGroup) => g.name || 'unnamed road';
  const passing = site.roadGroups
    .filter((g) => g.widthM >= p.minRoadM && g.frontageM >= p.minFrontageM - LENGTH_EPS_M)
    .sort((x, y) => y.widthM - x.widthM || y.frontageM - x.frontageM);
  if (passing.length) {
    const g = passing[0];
    return {
      ok: true,
      groupId: g.id,
      roadName: g.name,
      roadWidthM: g.widthM,
      frontageM: g.frontageM,
      reason:
        `Reg 33 ข้อ 2 passes: ${label(g)} is ${fmt(g.widthM)} m wide (≥ ${p.minRoadM} m) with ${fmt(g.frontageM)} m of frontage (≥ ${p.minFrontageM} m). ` +
        `Not checked: that the road runs on to another ≥ ${p.minRoadM} m road, and ข้อ 2 ¶3, that the plot stays at least ${p.minFrontageM} m wide ` +
        `all the way from the road to the building, kept clear for fire engines (it matters for flag-shaped plots). ` +
        `Over ${p.largeGfaM2.toLocaleString('en-US')} m² of floor area the roads must be ≥ ${p.largeRoadM} m.`,
    };
  }
  if (!site.roadGroups.length) {
    return {
      ok: false,
      groupId: null,
      roadName: null,
      roadWidthM: 0,
      frontageM: 0,
      reason: `Reg 33 ข้อ 2 fails: no plot edge is marked as a road. A high-rise or extra-large building needs a public road ≥ ${p.minRoadM} m wide with ≥ ${p.minFrontageM} m of frontage.`,
    };
  }
  const g = [...site.roadGroups].sort((x, y) => y.widthM - x.widthM || y.frontageM - x.frontageM)[0];
  const widthOk = g.widthM >= p.minRoadM;
  const frontOk = g.frontageM >= p.minFrontageM - LENGTH_EPS_M;
  return {
    ok: false,
    groupId: g.id,
    roadName: g.name,
    roadWidthM: g.widthM,
    frontageM: g.frontageM,
    reason:
      `Reg 33 ข้อ 2 fails: ${label(g)} is ${fmt(g.widthM)} m wide (${widthOk ? 'ok' : `needs ≥ ${p.minRoadM} m`}) ` +
      `with ${fmt(g.frontageM)} m of frontage (${frontOk ? 'ok' : `needs ≥ ${p.minFrontageM} m`}). No high-rise or extra-large building is allowed here.`,
  };
}

/** Setback of each edge for a building of the given total height. */
function edgeRadii(site: SiteGeometry, kind: EnvelopeKind, buildingHeightM: number, off: ReadonlySet<RuleId>) {
  const side = off.has('reg55-side-setback') ? 0 : sideSetbackM(buildingHeightM);
  const hr = off.has('reg33-setback') ? 0 : RULES['reg33-setback'].value;
  return site.edges.map((e) => {
    const road = e.road && !off.has('reg55-road-setback') ? e.road.setback41M : 0;
    if (kind === 'highRise') return e.road ? Math.max(hr, road) : hr;
    return e.road ? road : side;
  });
}

/** Radius of the 2x plane around the far road boundaries at height h (ข้อ 44: distance ≥ h/2), 0 if none. */
function planeRadius(site: SiteGeometry, h: number, off: ReadonlySet<RuleId>): number {
  if (off.has('reg55-height-plane') || !site.planeSegments.length) return 0;
  return h / RULES['reg55-height-plane'].value;
}

/**
 * ข้อ 44 measures perpendicular to the far boundary line, and the road runs on past the plot, so each far segment
 * stands for its whole line. A point is measured to it only from the plot side of the edge's own line (s ≥ near).
 * Each road edge is taken to face a straight road along its own line: a short jog edge marked as a road adds a
 * plane along the jog's line, which is stricter than the real road.
 */
function planeLines(site: SiteGeometry): Line[] {
  return site.planeSegments.map((s) => ({ p: s.a, n: s.n, near: s.widthM }));
}

/** A setback polygon and the plane radius up to which the plane leaves it whole. */
interface Base {
  polygon: MultiPolygonXY;
  planeGapM: number;
}

function makeBase(site: SiteGeometry, radii: number[], onCheckFailed?: () => void): Base {
  const polygon = setbackPolygon(site.ringXY, radii, onCheckFailed);
  return { polygon, planeGapM: lineGapM(polygon, planeLines(site)) };
}

/** base minus the 2x plane at radius r, or base itself when the plane does not reach it. Returns whether it cut. */
function applyPlane(
  site: SiteGeometry,
  base: Base,
  r: number,
  onCheckFailed?: () => void,
): { polygon: MultiPolygonXY; cut: boolean } {
  if (r <= 0 || r <= base.planeGapM) return { polygon: base.polygon, cut: false };
  return { polygon: cutByLines(base.polygon, planeLines(site), r, onCheckFailed), cut: true };
}

/**
 * The buildable polygon at height topM, for a building whose total height is buildingHeightM (default topM).
 * Side setbacks follow the building height (ข้อ 50 applies to the whole building); the 2x plane follows topM.
 * Does not check high-rise access: the caller decides whether a high-rise is allowed. onCheckFailed is called if
 * the geometry check failed (see difference in geo/setback.ts): the caller should then warn geometry-check-failed.
 */
export function sliceAt(
  site: SiteGeometry,
  kind: EnvelopeKind,
  topM: number,
  off: ReadonlySet<RuleId> = new Set(),
  buildingHeightM = topM,
  onCheckFailed?: () => void,
): MultiPolygonXY {
  if (site.ringXY.length < 3) return [];
  const base = makeBase(site, edgeRadii(site, kind, buildingHeightM, off), onCheckFailed);
  return applyPlane(site, base, planeRadius(site, topM, off), onCheckFailed).polygon;
}

export function emptyEnvelope(kind: EnvelopeKind, reason: string): Envelope {
  return { kind, bands: [], maxHeightM: 0, reason, capped: false, geometryCheckFailed: false };
}

/**
 * Bands every 1 m from the ground. Ordinary: up to 23 m. High-rise: until the 2x plane closes it or HIGH_RISE_CAP_M.
 * A band's polygon is reused (and the band extended) while its setback vector stays the same.
 */
export function buildEnvelope(
  site: SiteGeometry,
  kind: EnvelopeKind,
  off: ReadonlySet<RuleId>,
  access: HighRiseAccess,
): Envelope {
  if (site.ringXY.length < 3) return emptyEnvelope(kind, 'The plot is not a polygon.');
  if (kind === 'highRise' && !access.ok && !off.has('reg33-access')) return emptyEnvelope(kind, access.reason);

  const topLimit = kind === 'ordinary' ? HIGH_RISE_M : HIGH_RISE_CAP_M;
  const bases = new Map<string, Base>();
  const bands: Band[] = [];
  let lastKey = '';
  let reason: string | null = null;
  let geometryCheckFailed = false;
  const onCheckFailed = () => {
    geometryCheckFailed = true;
  };

  for (let top = BAND_M; top <= topLimit; top += BAND_M) {
    const radii = edgeRadii(site, kind, top, off);
    const edgeKey = radii.join(',');
    let base = bases.get(edgeKey);
    if (!base) {
      base = makeBase(site, radii, onCheckFailed);
      bases.set(edgeKey, base);
    }
    const r = planeRadius(site, top, off);
    const { polygon, cut } = applyPlane(site, base, r, onCheckFailed);
    const key = cut ? `${edgeKey}|${r}` : edgeKey;
    if (key === lastKey) {
      bands[bands.length - 1].topM = top;
      continue;
    }
    const areaM2 = multiPolygonAreaM2(polygon);
    if (!polygon.length) {
      reason = bands.length
        ? `Nothing is buildable above ${fmt(top - BAND_M)} m: the ${cut ? '2x plane (Reg 55 ข้อ 44) and the ' : ''}setbacks close the envelope.`
        : kind === 'ordinary'
          ? 'Nothing is buildable after the road and side setbacks (Reg 55 ข้อ 41, ข้อ 50).'
          : 'Nothing is buildable after the 6 m high-rise setbacks (Reg 33 ข้อ 4).';
      break;
    }
    bands.push({ baseM: top - BAND_M, topM: top, polygon, areaM2 });
    lastKey = key;
  }

  const maxHeightM = bands.length ? bands[bands.length - 1].topM : 0;
  const capped = kind === 'highRise' && maxHeightM >= topLimit;
  if (!reason && kind === 'ordinary') reason = `Stops at ${HIGH_RISE_M} m: taller is a high-rise (Reg 33 ข้อ 1).`;
  if (!reason && capped)
    reason = `Stopped at the ${HIGH_RISE_CAP_M} m cap of this tool: nothing closes the envelope (the 2x plane is off or there is no road).`;
  return { kind, bands, maxHeightM, reason, capped, geometryCheckFailed };
}

/** The band that holds height z (bands cover (baseM, topM]; z = 0 falls in the first band). */
export function bandAt(env: Envelope, z: number): Band | null {
  if (z < 0) return null;
  return env.bands.find((b) => z <= b.topM) ?? null;
}

/** Metric multipolygon to GeoJSON MultiPolygon coordinates (closed lon/lat rings). */
export function toLonLatMultiPolygon(mp: MultiPolygonXY, origin: LonLat): LonLat[][][] {
  const { toLonLat } = localProjection(origin);
  return mp.map((polygon) =>
    polygon.map((ring) => {
      const ll = ring.map(toLonLat);
      return ll.length ? [...ll, ll[0]] : ll;
    }),
  );
}
