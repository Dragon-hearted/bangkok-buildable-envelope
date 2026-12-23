// Concept designs: A (low-rise, ordinary envelope, under 23 m) and B (high-rise envelope). Massing only (plan N3).
import { buildChecklist, designClass, openSpaceNeedM2, sizeException } from './checklist';
import { bandAt, fmt, HIGH_RISE_CAP_M, LENGTH_EPS_M, sideSetbackM, sliceAt } from './envelope';
import { cutByLines, insetMultiPolygon, type Line, lineGapM, multiPolygonAreaM2, ringSignedArea } from './geo/setback';
import { RULES, type RuleId, ruleValue } from './rules/data';
import type {
  BuildingType,
  Design,
  DesignFloor,
  DesignId,
  Envelope,
  EnvelopeKind,
  HighRiseAccess,
  MultiPolygonXY,
  SiteGeometry,
} from './types';

const HIGH_RISE_M = RULES['reg33-high-rise'].value;
const EXTRA_LARGE_M2 = RULES['reg33-extra-large'].value;

/** Plan AS3: unit and room sizes are design assumptions, not rules. */
export const UNIT_MIX = {
  condo: { netToGross: 0.7, sizeM2: 35 },
  hotel: { netToGross: 0.6, sizeM2: 30 },
} as const;
/** A plate under this is no floor (m²). */
const MIN_FLOOR_M2 = 1;
/** Default counts stop before a floor that the 2x plane cuts below this share of the ground floor (a sliver). */
export const MIN_FLOOR_SHARE = 0.25;
/** Open space may fall short by this much (m²) before the footprint is inset further. */
const AREA_TOL_M2 = 0.01;

export interface DesignContext {
  site: SiteGeometry;
  type: BuildingType;
  off: ReadonlySet<RuleId>;
  plotAreaM2: number;
  maxGfaM2: number;
  /** The computed high-rise envelope: design B reuses its first band when access passes. */
  highRise: Envelope;
  access: HighRiseAccess;
  stationDistanceM: number | null;
  floorsOverride?: { A?: number; B?: number };
  /** The plot is not usable: both designs come back empty. */
  degenerate: boolean;
  /** Called if a polygon boolean failed its check (warning geometry-check-failed). */
  onCheckFailed?: () => void;
}

const mm = (x: number) => Math.round(x * 1000) / 1000;
const area = multiPolygonAreaM2;

export function floorToFloorM(type: BuildingType): number {
  return Number(ruleValue('floor-height', type));
}

/** Units (condo) or rooms (hotel) from the GFA, per AS3. */
export function unitCount(type: BuildingType, gfaM2: number): { units: number | null; rooms: number | null } {
  if (type === 'office') return { units: null, rooms: null };
  const mix = UNIT_MIX[type];
  const n = Math.floor((gfaM2 * mix.netToGross) / mix.sizeM2 + 1e-9);
  return type === 'condo' ? { units: n, rooms: null } : { units: null, rooms: n };
}

/**
 * The 2x plane (Reg 55 ข้อ 44) on any plate: the envelope's plane step at height z (envelope.ts applyPlane), so the
 * floors can share one inset plate without a sliceAt call each.
 */
function planeCutter(c: DesignContext) {
  const lines: Line[] = c.site.planeSegments.map((s) => ({ p: s.a, n: s.n, near: s.widthM }));
  const on = lines.length > 0 && !c.off.has('reg55-height-plane');
  return (mp: MultiPolygonXY, z: number): MultiPolygonXY => {
    if (!on || !mp.length) return mp;
    const r = z / RULES['reg55-height-plane'].value;
    return r <= lineGapM(mp, lines) ? mp : cutByLines(mp, lines, r, c.onCheckFailed);
  };
}
type Cut = ReturnType<typeof planeCutter>;

/**
 * n floors on a plate, each cut by the 2x plane at its top. Above topLimitM, or once the plane closes, a floor
 * repeats the last plate that fit (beyondEnvelope), so the checks fail instead of the floor being clipped.
 */
function stack(cut: Cut, plate: MultiPolygonXY, n: number, ftf: number, topLimitM: number): DesignFloor[] {
  const floors: DesignFloor[] = [];
  let last: { polygon: MultiPolygonXY; areaM2: number } = { polygon: [], areaM2: 0 };
  for (let i = 0; i < n; i++) {
    const topM = mm((i + 1) * ftf);
    const polygon = topM <= topLimitM + 1e-6 ? cut(plate, topM) : [];
    const areaM2 = area(polygon);
    const fits = areaM2 >= MIN_FLOOR_M2;
    if (fits) last = { polygon, areaM2 };
    floors.push({ index: i, baseM: mm(i * ftf), topM, ...last, beyondEnvelope: !fits });
  }
  return floors;
}

const gfaOf = (floors: DesignFloor[]) => floors.reduce((s, f) => s + f.areaM2, 0);

interface Count {
  n: number;
  /** Ends "the next floor would ...". */
  stop: string;
  gfaM2: number;
  /** GFA with the floor that was refused. */
  gfaNextM2: number;
  /** Stopped by a floor-area limit (FAR, art. 17 (8)/(10), extra-large, open space), not by the envelope. */
  byLimit: boolean;
}

/** Adds floors while they fit the plate under the plane, are no sliver, and limit() lets them. */
function countFloors(
  cut: Cut,
  plate: MultiPolygonXY,
  maxN: number,
  ftf: number,
  limit: (gfaAfterM2: number, footprintM2: number) => string | null,
  atMax: string,
): Count {
  let gfa = 0;
  let footprint = 0;
  for (let i = 0; i < maxN; i++) {
    const a = area(cut(plate, mm((i + 1) * ftf)));
    const done = (stop: string, byLimit = false): Count => ({ n: i, stop, gfaM2: gfa, gfaNextM2: gfa + a, byLimit });
    if (a < MIN_FLOOR_M2) return done('be cut away by the 2x plane (Reg 55 ข้อ 44)');
    if (i > 0 && a < MIN_FLOOR_SHARE * footprint)
      return done(`be under ${MIN_FLOOR_SHARE * 100}% of the ground floor under the 2x plane (Reg 55 ข้อ 44)`);
    const why = limit(gfa + a, i === 0 ? a : footprint);
    if (why) return done(why, true);
    gfa += a;
    if (i === 0) footprint = a;
  }
  return { n: maxN, stop: atMax, gfaM2: gfa, gfaNextM2: gfa, byLimit: false };
}

/**
 * The reasons a floor is refused: FAR 8, the art. 17 (8) / (10) sizes where their exception is not met, and over
 * 30,000 m² without an 18 m road (Reg 33 ข้อ 2). capM2 is the floor area those limits allow.
 */
function sizeLimit(c: DesignContext) {
  const hotelCapped = c.type === 'hotel' && !sizeException(c.site, c.stationDistanceM, 'plan-hotel-rooms').met;
  const officeCapped = c.type === 'office' && !sizeException(c.site, c.stationDistanceM, 'plan-office-area').met;
  const maxRooms = RULES['plan-hotel-rooms'].value;
  const maxOffice = RULES['plan-office-area'].value;
  const access = RULES['reg33-access'].params;
  const accessCapped = !c.site.roadGroups.some(
    (g) => g.widthM >= access.largeRoadM && g.frontageM >= access.minFrontageM - LENGTH_EPS_M,
  );
  const check = (gfa: number): string | null => {
    if (gfa > c.maxGfaM2 + 1e-6) return `go over FAR ${RULES['plan-far'].value} (plan art. 17)`;
    if (hotelCapped && (unitCount('hotel', gfa).rooms ?? 0) > maxRooms)
      return `give over ${maxRooms} rooms, not allowed on this site (plan art. 17 (8))`;
    if (officeCapped && gfa > maxOffice)
      return `go over ${maxOffice.toLocaleString('en-US')} m² of office, not allowed on this site (plan art. 17 (10))`;
    if (accessCapped && gfa > access.largeGfaM2) {
      const over = access.largeGfaM2.toLocaleString('en-US');
      return `go over ${over} m², which needs a ${access.largeRoadM} m road (Reg 33 ข้อ 2)`;
    }
    return null;
  };
  const capM2 = Math.min(
    c.maxGfaM2,
    hotelCapped ? (maxRooms * UNIT_MIX.hotel.sizeM2) / UNIT_MIX.hotel.netToGross : Infinity,
    officeCapped ? maxOffice : Infinity,
    accessCapped ? access.largeGfaM2 : Infinity,
  );
  return { check, capM2 };
}

/**
 * Inset distance that removes dA m² from a plate: A(d) ≈ A − P·d + K·d², with K from the corners (sharp convex
 * corners add tan(turn/2), round reflex ones take turn/2).
 */
function insetForArea(mp: MultiPolygonXY, dA: number): number {
  let P = 0;
  let K = 0;
  for (const polygon of mp) {
    const sign = ringSignedArea(polygon[0]) >= 0 ? 1 : -1;
    for (const ring of polygon) {
      const n = ring.length;
      for (let i = 0; i < n; i++) {
        const [a, b, q] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
        const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], q[0] - b[0], q[1] - b[1]];
        P += Math.hypot(vx, vy);
        const turn = sign * Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        K += turn > 0 ? Math.min(Math.tan(turn / 2), 20) : turn / 2;
      }
    }
  }
  if (P <= 0 || dA <= 0) return 0;
  return (2 * dA) / (P + Math.sqrt(Math.max(0, P * P - 4 * K * dA)));
}

/**
 * Shrinks the plate by a uniform inset until the open space (plot minus footprint) meets need(footprint, gfa).
 * The inset distance comes from an area model and is checked on the real inset, a few rounds at most.
 */
function fitOpenSpace(
  c: DesignContext,
  plate: MultiPolygonXY,
  measure: (mp: MultiPolygonXY) => { footprintM2: number; gfaM2: number },
  need: (footprintM2: number, gfaM2: number) => number,
  gfaFollowsFootprint: boolean,
): { plate: MultiPolygonXY; insetM: number } {
  let fp = plate;
  let d = 0;
  let m = measure(fp);
  for (let round = 0; round < 6; round++) {
    if (c.plotAreaM2 - m.footprintM2 >= need(m.footprintM2, m.gfaM2) - AREA_TOL_M2) break;
    const gfaAt = (f: number) => (gfaFollowsFootprint && m.footprintM2 > 0 ? (m.gfaM2 * f) / m.footprintM2 : m.gfaM2);
    let [lo, hi] = [0, m.footprintM2];
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (c.plotAreaM2 - mid >= need(mid, gfaAt(mid))) lo = mid;
      else hi = mid;
    }
    d += insetForArea(fp, m.footprintM2 - lo) * 1.01 + 0.002;
    fp = insetMultiPolygon(plate, d, c.onCheckFailed);
    if (area(fp) < MIN_FLOOR_M2) return { plate: [], insetM: d };
    m = measure(fp);
  }
  return { plate: fp, insetM: d };
}

/** A whole floor count from SiteInput.floorsOverride, clamped to 1 .. the tool's height cap. */
function forcedCount(v: number | undefined, ftf: number): number | undefined {
  if (v === undefined || !Number.isFinite(v)) return undefined;
  return Math.min(Math.floor(HIGH_RISE_CAP_M / ftf + 1e-9), Math.max(1, Math.round(v)));
}

const floorsText = (n: number) => `${n} floor${n === 1 ? '' : 's'}`;

function finish(
  c: DesignContext,
  id: DesignId,
  kind: EnvelopeKind,
  ftf: number,
  floors: DesignFloor[],
  defaultFloorCount: number,
  overridden: boolean,
  insetM: number,
  reason: string,
): Design {
  const gfaM2 = gfaOf(floors);
  const heightM = mm(floors.length * ftf);
  const footprintM2 = floors[0]?.areaM2 ?? 0;
  const openSpaceM2 = Math.max(0, c.plotAreaM2 - footprintM2);
  const { units, rooms } = unitCount(c.type, gfaM2);
  const cls = designClass(heightM, gfaM2, Math.max(0, ...floors.map((f) => f.areaM2)));
  const d = { floors, gfaM2, heightM, footprintM2, openSpaceM2, units, rooms };
  return {
    id,
    name: id === 'A' ? 'Low-rise' : 'High-rise',
    envelope: kind,
    floorToFloorM: ftf,
    floorCount: floors.length,
    defaultFloorCount,
    overridden,
    ...d,
    far: c.plotAreaM2 > 0 ? gfaM2 / c.plotAreaM2 : 0,
    insetM,
    highRise: cls.highRise,
    extraLarge: cls.extraLarge,
    reason,
    checklist: buildChecklist(d, {
      site: c.site,
      type: c.type,
      plotAreaM2: c.plotAreaM2,
      stationDistanceM: c.stationDistanceM,
      off: c.off,
    }),
  };
}

function reasonText(
  n: number,
  forced: number | undefined,
  count: Count,
  insetM: number,
  floors: DesignFloor[],
): string {
  const whole = count.n === 0 && count.byLimit; // one full floor broke a floor-area limit: the inset serves it too
  const parts = [
    forced !== undefined
      ? `${floorsText(forced)}, set by hand (the tool picks ${n}).`
      : whole
        ? `${floorsText(n)}: one full floor would ${count.stop}, so the plate is inset to fit.`
        : `${floorsText(n)}: the next floor would ${count.stop}.`,
  ];
  if (insetM > 0)
    parts.push(
      `Footprint inset ${fmt(Math.ceil(insetM * 100) / 100)} m from the envelope to meet the open space` +
        `${whole ? ' and that limit' : ''}.`,
    );
  const beyond = floors.findIndex((f) => f.beyondEnvelope);
  if (beyond >= 0)
    parts.push(
      beyond === 0
        ? 'No floor fits the envelope.'
        : `Floors ${beyond + 1}-${floors.length} are above the envelope and repeat floor ${beyond}'s plate.`,
    );
  return parts.join(' ');
}

/** Design A: the most floors under 23 m in the ordinary envelope, kept out of the extra-large class. */
function designA(c: DesignContext, cut: Cut): Design {
  const ftf = floorToFloorM(c.type);
  const maxN = Math.floor((HIGH_RISE_M - 1e-6) / ftf);
  const forced = forcedCount(c.floorsOverride?.A, ftf);
  // ข้อ 50 sets the side setback by the whole building's height, so the plate depends on the floor count.
  const plates = new Map<number, MultiPolygonXY>();
  const plateFor = (n: number) => {
    const h = mm(n * ftf);
    const key = sideSetbackM(h);
    if (!plates.has(key)) plates.set(key, sliceAt(c.site, 'ordinary', ftf, c.off, h, c.onCheckFailed));
    return plates.get(key)!;
  };
  const size = sizeLimit(c);
  const limit = (gfa: number, footprint: number) =>
    size.check(gfa) ??
    (gfa >= EXTRA_LARGE_M2 || footprint >= EXTRA_LARGE_M2
      ? `make it extra-large (${EXTRA_LARGE_M2.toLocaleString('en-US')} m² or more, Reg 33 ข้อ 1)`
      : null);

  let plate = plateFor(maxN);
  const atMax = `reach ${HIGH_RISE_M} m and be a high-rise (Reg 33 ข้อ 1)`;
  let count = countFloors(cut, plate, maxN, ftf, limit, atMax);
  let n = Math.max(1, count.n);
  if (sideSetbackM(mm(n * ftf)) !== sideSetbackM(mm(maxN * ftf))) {
    // Up to 9 m the sides need only 2 m: count again on the wider plate, staying at or under n floors.
    plate = plateFor(n);
    count = countFloors(cut, plate, n, ftf, limit, count.stop);
    n = Math.max(1, count.n);
  }
  const none = (reason: string, insetM = 0) => finish(c, 'A', 'ordinary', ftf, [], 0, false, insetM, reason);
  if (area(plate) < MIN_FLOOR_M2)
    return none('Nothing is buildable after the road and side setbacks (Reg 55 ข้อ 41, ข้อ 50).');

  const floorsOn = (mp: MultiPolygonXY, k: number) => stack(cut, mp, k, ftf, HIGH_RISE_M);
  const first = floorsOn(plate, n);
  const reg33 = designClass(mm(n * ftf), gfaOf(first), first[0].areaM2).reg33;
  // Even one full floor breaks a floor-area limit (a big plot): inset the plate until one floor fits under it.
  const oneFloorCapM2 = count.n === 0 && count.byLimit ? Math.min(size.capM2, EXTRA_LARGE_M2 - 1) : Infinity;
  const fit = fitOpenSpace(
    c,
    plate,
    (mp) => {
      const f = floorsOn(mp, n);
      return { footprintM2: f[0].areaM2, gfaM2: gfaOf(f) };
    },
    (fp, gfa) => Math.max(openSpaceNeedM2(c.type, c.plotAreaM2, fp, gfa, reg33), c.plotAreaM2 - oneFloorCapM2),
    true,
  );
  if (!fit.plate.length) return none('The open space cannot be met: the inset footprint vanishes.', fit.insetM);
  const floors = floorsOn(fit.plate, forced ?? n);
  const reason = reasonText(n, forced, count, fit.insetM, floors);
  return finish(c, 'A', 'ordinary', ftf, floors, n, forced !== undefined, fit.insetM, reason);
}

/** Design B: floors in the high-rise envelope until FAR 8, the open space or the envelope stops them. */
function designB(c: DesignContext, cut: Cut): Design {
  const ftf = floorToFloorM(c.type);
  const maxN = Math.floor(HIGH_RISE_CAP_M / ftf + 1e-9);
  const forced = forcedCount(c.floorsOverride?.B, ftf);
  const accessOk = c.access.ok || c.off.has('reg33-access');
  // When access fails the high-rise envelope is empty: B is still drawn from the high-rise geometry, and fails access.
  const plate = accessOk
    ? (bandAt(c.highRise, ftf)?.polygon ?? [])
    : sliceAt(c.site, 'highRise', ftf, c.off, ftf, c.onCheckFailed);
  const accessNote = accessOk
    ? ''
    : 'High-rise access fails here (Reg 33 ข้อ 2), so no high-rise may be built: B is drawn as if access passed. ';
  const none = (reason: string, insetM = 0) =>
    finish(c, 'B', 'highRise', ftf, [], 0, false, insetM, accessNote + reason);
  if (area(plate) < MIN_FLOOR_M2) return none('Nothing is buildable after the 6 m high-rise setbacks (Reg 33 ข้อ 4).');

  const size = sizeLimit(c);
  const atMax = `go over this tool's ${HIGH_RISE_CAP_M} m cap`;
  // B aims at Reg 33 ข้อ 6 (share of the plot), which also covers Reg 55 ข้อ 33 if B ends up ordinary.
  const need = (fp: number, gfa: number) => openSpaceNeedM2(c.type, c.plotAreaM2, fp, gfa, true);

  // The floor area B aims for, then the inset its open space needs, then the floors on the inset plate.
  const first = countFloors(cut, plate, maxN, ftf, (gfa) => size.check(gfa), atMax);
  const targetM2 = first.byLimit ? Math.min(first.gfaNextM2, size.capM2) : first.gfaM2;
  const oneFloorCapM2 = first.n === 0 && first.byLimit ? size.capM2 : Infinity;
  const fit = fitOpenSpace(
    c,
    plate,
    (mp) => ({ footprintM2: area(mp), gfaM2: targetM2 }),
    (fp, gfa) => Math.max(need(fp, gfa), c.plotAreaM2 - oneFloorCapM2),
    false,
  );
  if (!fit.plate.length) return none('The open space cannot be met: the inset footprint vanishes.', fit.insetM);
  const osrMin = RULES['plan-osr'].value / 100;
  const count = countFloors(
    cut,
    fit.plate,
    maxN,
    ftf,
    (gfa, fp) =>
      size.check(gfa) ??
      (c.plotAreaM2 - fp < osrMin * gfa ? 'need more open space than the plot has left (plan art. 17 (2))' : null),
    atMax,
  );
  const n = Math.max(1, count.n);
  const floors = stack(cut, fit.plate, forced ?? n, ftf, HIGH_RISE_CAP_M);
  const reason = accessNote + reasonText(n, forced, count, fit.insetM, floors);
  return finish(c, 'B', 'highRise', ftf, floors, n, forced !== undefined, fit.insetM, reason);
}

/** Designs A and B for the chosen type. Each floor stays inside its envelope slice unless set by hand above it. */
export function buildDesigns(c: DesignContext): [Design, Design] {
  if (c.degenerate) {
    const none = (id: DesignId, kind: EnvelopeKind) =>
      finish(c, id, kind, floorToFloorM(c.type), [], 0, false, 0, 'The plot is not a usable polygon.');
    return [none('A', 'ordinary'), none('B', 'highRise')];
  }
  const cut = planeCutter(c);
  return [designA(c, cut), designB(c, cut)];
}
