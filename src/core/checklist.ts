// Pass/fail checklist for one design. Distances are measured here from the design's own floor plates to the plot
// edges, with code independent of the envelope's construction, so a wrong envelope shows up as a failed check.
import { fmt, LENGTH_EPS_M, sideSetbackM } from './envelope';
import type { XY } from './geo/projection';
import { RULES, type RuleDef, type RuleId, ruleValue } from './rules/data';
import type {
  BuildingType,
  CheckId,
  CheckItem,
  CheckStatus,
  DesignFloor,
  MultiPolygonXY,
  RoadGroup,
  SiteGeometry,
} from './types';

/** Distance slack: the polygon grid moves points by under 0.1 mm and arcs overshoot by at most 1 cm. */
export const DIST_TOL_M = 0.01;
/** Slack for the 2x plane ratio (the plates are cut exactly at each floor top). */
const RATIO_TOL = 1e-3;

const HIGH_RISE_M = RULES['reg33-high-rise'].value;
const EXTRA_LARGE_M2 = RULES['reg33-extra-large'].value;
const pct = (id: 'reg55-open-space' | 'reg33-open-space', type: BuildingType) => Number(ruleValue(id, type)) / 100;
const m2 = (x: number) => `${Math.round(x).toLocaleString('en-US')} m²`;
const roadLabel = (g: RoadGroup) => g.name || 'unnamed road';

export interface CheckContext {
  site: SiteGeometry;
  type: BuildingType;
  plotAreaM2: number;
  stationDistanceM: number | null;
  /** Rules switched off in preview: the design ignores them, the checklist does not. */
  off: ReadonlySet<RuleId>;
}

/** What the checklist reads from a design. */
export interface DesignMetrics {
  floors: DesignFloor[];
  gfaM2: number;
  heightM: number;
  footprintM2: number;
  openSpaceM2: number;
  units: number | null;
  rooms: number | null;
}

/** Reg 33 ข้อ 1 classes. Either one brings in Reg 33 ข้อ 2-6. */
export function designClass(heightM: number, gfaM2: number, largestFloorM2: number) {
  const highRise = heightM >= HIGH_RISE_M;
  const extraLarge = gfaM2 >= EXTRA_LARGE_M2 || largestFloorM2 >= EXTRA_LARGE_M2;
  return { highRise, extraLarge, reg33: highRise || extraLarge };
}

/**
 * Open space a design needs (m²): plan OSR 4% of GFA (art. 17 (2)), and the national minimum, Reg 33 ข้อ 6
 * (share of the plot) for a high-rise or extra-large building, else Reg 55 ข้อ 33 (share of the largest floor).
 */
export function openSpaceNeedM2(
  type: BuildingType,
  plotAreaM2: number,
  largestFloorM2: number,
  gfaM2: number,
  reg33: boolean,
): number {
  const national = reg33 ? pct('reg33-open-space', type) * plotAreaM2 : pct('reg55-open-space', type) * largestFloorM2;
  return Math.max(national, (RULES['plan-osr'].value / 100) * gfaM2);
}

/**
 * Plan art. 17 (8) / (10) exception: a road ≥ 12 m with frontage ≥ 12 m (art. 36 (2)) or a platform within 500 m
 * (art. 37).
 */
export function sizeException(
  site: SiteGeometry,
  stationDistanceM: number | null,
  id: 'plan-hotel-rooms' | 'plan-office-area',
): { met: boolean; text: string } {
  const p = RULES[id].params;
  const road = site.roadGroups
    .filter((g) => g.widthM >= p.roadM && g.frontageM >= p.frontageM - LENGTH_EPS_M)
    .sort((x, y) => y.widthM - x.widthM)[0];
  const stationOk = stationDistanceM !== null && stationDistanceM <= p.stationM;
  if (road) return { met: true, text: `${roadLabel(road)} is ${fmt(road.widthM)} m wide (≥ ${p.roadM} m)` };
  if (stationOk) return { met: true, text: `a platform is ${fmt(stationDistanceM)} m away (≤ ${p.stationM} m)` };
  const station =
    stationDistanceM === null
      ? 'the station distance is unknown'
      : `the nearest platform is ${fmt(stationDistanceM)} m away (> ${p.stationM} m)`;
  return { met: false, text: `no road ≥ ${p.roadM} m with ≥ ${p.frontageM} m frontage, and ${station}` };
}

// ---- Independent distance code -------------------------------------------------------------------------------

function pointSegmentM([px, py]: XY, [ax, ay]: XY, [bx, by]: XY): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

const orient = (a: XY, b: XY, c: XY) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));

function segmentsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

function segmentSegmentM(a: XY, b: XY, c: XY, d: XY): number {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(pointSegmentM(a, c, d), pointSegmentM(b, c, d), pointSegmentM(c, a, b), pointSegmentM(d, a, b));
}

/** Shortest distance from a floor plate's outline to the segment a-b. */
export function plateToSegmentM(mp: MultiPolygonXY, a: XY, b: XY): number {
  let best = Infinity;
  for (const ring of mp.flat()) {
    for (let i = 0; i < ring.length; i++) {
      best = Math.min(best, segmentSegmentM(ring[i], ring[(i + 1) % ring.length], a, b));
    }
  }
  return best;
}

/**
 * Smallest perpendicular distance s = (P − p)·n over the plate's points that the line measures: those on the plot
 * side of the road edge's own line (s ≥ near), as the envelope reads ข้อ 44. A piece beside the road can touch
 * that line (s = near) without facing the road, so a point counts only from DIST_TOL_M past it.
 */
function planeDistanceM(mp: MultiPolygonXY, p: XY, n: XY, near: number): number {
  const from = near + DIST_TOL_M;
  let best = Infinity;
  for (const ring of mp.flat()) {
    for (let i = 0; i < ring.length; i++) {
      const [u, v] = [ring[i], ring[(i + 1) % ring.length]];
      const s1 = (u[0] - p[0]) * n[0] + (u[1] - p[1]) * n[1];
      const s2 = (v[0] - p[0]) * n[0] + (v[1] - p[1]) * n[1];
      if (Math.max(s1, s2) <= from) continue; // beside the road, not facing it
      best = Math.min(best, Math.max(from, Math.min(s1, s2)));
    }
  }
  return best;
}

// ---- Checklist -----------------------------------------------------------------------------------------------

/** One item's values; doc and clause come from the rule. */
interface Measure {
  measured: number | null;
  limit: number | null;
  unit: string;
  op: CheckItem['op'];
  status: CheckStatus;
  byException?: boolean;
  note: string;
}

const atMost = (x: number, limit: number, tol = 1e-9): CheckStatus => (x <= limit + tol ? 'pass' : 'fail');
const atLeast = (x: number, limit: number, tol = 1e-9): CheckStatus => (x >= limit - tol ? 'pass' : 'fail');
/** An item with nothing to measure. */
const nothing = (unit: string, note: string, limit: number | null = null): Measure => ({
  measured: null,
  limit,
  unit,
  op: null,
  status: 'info',
  note,
});

export function buildChecklist(d: DesignMetrics, c: CheckContext): CheckItem[] {
  const { site, type, plotAreaM2, off } = c;
  const built = d.floors.filter((f) => f.areaM2 > 0);
  const largestFloorM2 = Math.max(0, ...d.floors.map((f) => f.areaM2));
  const cls = designClass(d.heightM, d.gfaM2, largestFloorM2);
  const far = plotAreaM2 > 0 ? d.gfaM2 / plotAreaM2 : 0;
  const noFloors = 'The design has no floors.';
  const reg33Only = 'Applies to high-rise or extra-large buildings only; this design is neither.';
  const items: CheckItem[] = [];
  const add = (id: CheckId, ruleId: RuleId, label: string, m: Measure) => {
    const def: RuleDef = RULES[ruleId];
    const offNote = off.has(ruleId)
      ? ' Switched off in preview: the design ignores this rule, the check does not.'
      : '';
    items.push({ id, label, ...m, doc: def.doc, clause: def.clause, ruleId, note: m.note + offNote });
  };

  // Distance from the design (every distinct plate) to each plot edge.
  const plates = [...new Set(built.map((f) => f.polygon))];
  const edgeDist = site.edges.map((e) =>
    plates.length ? Math.min(...plates.map((mp) => plateToSegmentM(mp, e.a, e.b))) : null,
  );
  // Numbered from 1, as on the map and in the road list.
  const edgeName = (i: number) => {
    const r = site.edges[i].road;
    return r ? `edge ${i + 1} (${r.name || 'unnamed road'}, ${fmt(r.widthM)} m road)` : `edge ${i + 1}`;
  };

  // FAR (plan art. 17).
  const farMax = RULES['plan-far'].value;
  add('far', 'plan-far', 'Floor area ratio', {
    measured: far,
    limit: farMax,
    unit: ': 1',
    op: '≤',
    status: atMost(far, farMax, 1e-6),
    note: `GFA ${m2(d.gfaM2)} on a ${m2(plotAreaM2)} plot (max ${m2(plotAreaM2 * farMax)}).`,
  });

  // Plan OSR and planting (art. 17 (2)).
  const osrMin = RULES['plan-osr'].value;
  const osr = d.gfaM2 > 0 ? (100 * d.openSpaceM2) / d.gfaM2 : null;
  add(
    'osr',
    'plan-osr',
    'Open space ratio',
    osr === null
      ? nothing('% of total floor area', noFloors, osrMin)
      : {
          measured: osr,
          limit: osrMin,
          unit: '% of total floor area',
          op: '≥',
          status: atLeast(osr, osrMin, 1e-6),
          note:
            `Open space ${m2(d.openSpaceM2)} (plot minus footprint) ` +
            `needs at least ${m2((osrMin / 100) * d.gfaM2)}.`,
        },
  );
  const plantMin = RULES['plan-planting'].value;
  add(
    'planting',
    'plan-planting',
    'Permeable planting',
    nothing(
      '% of open space',
      `Allocated, not measured: the massing draws no landscape, so ${m2((plantMin / 100) * d.openSpaceM2)} ` +
        '(half of the open space) is to be set aside as permeable ground for planting.',
      plantMin,
    ),
  );

  // National open space: Reg 33 ข้อ 6 (share of the plot) for high-rise or extra-large,
  // else Reg 55 ข้อ 33 (share of the largest floor).
  {
    const id = cls.reg33 ? 'reg33-open-space' : 'reg55-open-space';
    const base = cls.reg33 ? plotAreaM2 : largestFloorM2;
    const need = 100 * pct(id, type);
    const what = cls.reg33 ? 'the plot' : 'the largest floor';
    const unit = `% of ${what}`;
    const hotel = type === 'hotel' ? ` ${RULES[id].interpretation}` : '';
    const measured = (100 * d.openSpaceM2) / base;
    add(
      'open-space',
      id,
      'Open space (national minimum)',
      base > 0
        ? {
            measured,
            limit: need,
            unit,
            op: '≥',
            status: atLeast(measured, need, 1e-6),
            note:
              `Open space ${m2(d.openSpaceM2)} against ${m2(base)} (${what}): ` +
              `needs ${m2((need / 100) * base)}.${hotel}`,
          }
        : nothing(unit, noFloors, need),
    );
  }

  // Side setbacks (Reg 55 ข้อ 50, walls with openings, AS2): the closest side edge.
  {
    const sides = site.edges.filter((e) => !e.road).map((e) => e.index);
    let measured: number | null = null;
    let worst = -1;
    for (const i of sides) {
      const v = edgeDist[i];
      if (v !== null && (measured === null || v < measured)) [measured, worst] = [v, i];
    }
    const at = worst < 0 ? '' : `Closest side: ${edgeName(worst)}, ${fmt(measured ?? 0)} m.`;
    const need = sideSetbackM(d.heightM);
    add(
      'side-setback',
      'reg55-side-setback',
      'Side setback',
      !sides.length
        ? nothing('m', 'Every plot edge is a road edge.')
        : measured === null
          ? nothing('m', noFloors)
          : cls.highRise
            ? {
                ...nothing(
                  'm',
                  `${at} ข้อ 50 covers buildings under 23 m; for a high-rise ` +
                    'the 6 m of Reg 33 ข้อ 4 governs (see that item).',
                ),
                measured,
              }
            : {
                measured,
                limit: need,
                unit: 'm',
                op: '≥',
                status: atLeast(measured, need, DIST_TOL_M),
                note: `${at} A ${fmt(d.heightM)} m building needs ${need} m (assumption: walls with openings).`,
              },
    );
  }

  // Road setbacks (Reg 55 ข้อ 41, converted to the plot edge, AS1): the road edge with the least margin.
  {
    const roads = site.edges.filter((e) => e.road);
    let worst: { i: number; dist: number; need: number } | null = null;
    for (const e of roads) {
      const dist = edgeDist[e.index];
      if (dist === null) continue;
      const need = Math.round(e.road!.setback41M * 1000) / 1000;
      if (!worst || dist - need < worst.dist - worst.need) worst = { i: e.index, dist, need };
    }
    add(
      'road-setback',
      'reg55-road-setback',
      'Road setback',
      !roads.length
        ? nothing('m', 'No plot edge is marked as a road.')
        : !worst
          ? nothing('m', noFloors)
          : {
              measured: worst.dist,
              limit: worst.need,
              unit: 'm',
              op: '≥',
              status: atLeast(worst.dist, worst.need, DIST_TOL_M),
              note:
                `Least margin: ${edgeName(worst.i)}, ${fmt(worst.dist)} m from the plot edge ` +
                `(needs ${fmt(worst.need)} m).`,
            },
    );
  }

  // 2x plane (Reg 55 ข้อ 44): each floor top against each far road boundary line.
  {
    const max = RULES['reg55-height-plane'].value;
    let worst: { ratio: number; floor: DesignFloor; s: number } | null = null;
    for (const f of built) {
      for (const seg of site.planeSegments) {
        const s = planeDistanceM(f.polygon, seg.a, seg.n, seg.widthM);
        if (Number.isFinite(s) && (!worst || f.topM / s > worst.ratio)) worst = { ratio: f.topM / s, floor: f, s };
      }
    }
    // In metres, the top against 2x its distance: "2 × distance ≤ 2 × distance" said nothing.
    const unit = 'm';
    add(
      'height-plane',
      'reg55-height-plane',
      'Height vs far road boundary',
      !site.planeSegments.length
        ? nothing(unit, 'No plot edge is marked as a road, so there is no plane.')
        : !worst
          ? nothing(unit, noFloors)
          : {
              measured: worst.floor.topM,
              limit: max * worst.s,
              unit,
              op: '≤',
              status: atMost(worst.ratio, max, RATIO_TOL),
              note:
                `Tightest: floor ${worst.floor.index + 1}, ${fmt(worst.s)} m from the far road boundary. ` +
                `Its top may be ${max} × ${fmt(worst.s)} m high.`,
            },
    );
  }

  // Classes (Reg 33 ข้อ 1): info, with the relation that holds.
  add('high-rise', 'reg33-high-rise', 'High-rise class', {
    measured: d.heightM,
    limit: HIGH_RISE_M,
    unit: 'm',
    op: cls.highRise ? '≥' : '<',
    status: 'info',
    note: cls.highRise
      ? `${fmt(d.heightM)} m to the roof deck: a high-rise, so Reg 33 ข้อ 2-6 apply.`
      : `${fmt(d.heightM)} m to the roof deck: not a high-rise.`,
  });
  add('extra-large', 'reg33-extra-large', 'Extra-large class', {
    measured: d.gfaM2,
    limit: EXTRA_LARGE_M2,
    unit: 'm²',
    op: cls.extraLarge ? '≥' : '<',
    status: 'info',
    note:
      `GFA ${m2(d.gfaM2)}, largest floor ${m2(largestFloorM2)}: ` +
      (cls.extraLarge
        ? `extra-large, so Reg 33 ข้อ 2-6 apply${cls.highRise ? '' : ' even under 23 m'}.`
        : 'not extra-large.'),
  });

  // Reg 33 consequences: access (ข้อ 2), fire ring (ข้อ 3, AS5), 6 m setback (ข้อ 4), FAR 10 (ข้อ 5).
  // Where Reg 33 does not apply there is no relation to give (op null): "2 m ≥ 6 m" would be false.
  {
    const p = RULES['reg33-access'].params;
    const large = d.gfaM2 > p.largeGfaM2;
    const needW = large ? p.largeRoadM : p.minRoadM;
    const fronting = site.roadGroups
      .filter((g) => g.frontageM >= p.minFrontageM - LENGTH_EPS_M)
      .sort((x, y) => y.widthM - x.widthM);
    const best = fronting[0] ?? [...site.roadGroups].sort((x, y) => y.widthM - x.widthM)[0];
    const ok = !!fronting[0] && fronting[0].widthM >= needW;
    const where = best
      ? `${roadLabel(best)}: ${fmt(best.widthM)} m wide with ${fmt(best.frontageM)} m of frontage ` +
        `(needs ≥ ${needW} m and ≥ ${p.minFrontageM} m${large ? `; over ${m2(p.largeGfaM2)} of floor area` : ''}).`
      : 'No plot edge is marked as a road.';
    add('access', 'reg33-access', 'High-rise road access', {
      measured: best ? best.widthM : null,
      limit: needW,
      unit: 'm road',
      op: cls.reg33 ? '≥' : null,
      status: cls.reg33 ? (ok ? 'pass' : 'fail') : 'info',
      note: cls.reg33
        ? `${where} Not checked: the onward link to another ≥ ${needW} m road, and ข้อ 2 ¶3.`
        : `${reg33Only} ${where}`,
    });
  }
  {
    const all = edgeDist.filter((v): v is number => v !== null);
    const measured = all.length ? Math.min(...all) : null;
    const need = RULES['reg33-setback'].value;
    const status: CheckStatus = !cls.reg33 || measured === null ? 'info' : atLeast(measured, need, DIST_TOL_M);
    const at =
      measured === null ? noFloors : `Closest plot edge: ${edgeName(edgeDist.indexOf(measured))}, ${fmt(measured)} m.`;
    add('high-rise-setback', 'reg33-setback', 'High-rise setback', {
      measured,
      limit: need,
      unit: 'm',
      op: cls.reg33 ? '≥' : null,
      status,
      note: cls.reg33 ? at : `${reg33Only} ${at}`,
    });
    add('fire-ring', 'reg33-fire-ring', 'Fire-truck way around the building', {
      measured,
      limit: RULES['reg33-fire-ring'].value,
      unit: 'm',
      op: cls.reg33 ? '≥' : null,
      status,
      note: cls.reg33
        ? `Assumption: taken as met by the 6 m setback strip, which must be kept clear as a fire-truck way. ${at}`
        : `${reg33Only} ${at}`,
    });
  }
  {
    const cap = RULES['reg33-far-cap'].value;
    add('far-cap', 'reg33-far-cap', 'National FAR cap', {
      measured: far,
      limit: cap,
      unit: ': 1',
      op: cls.reg33 ? '≤' : null,
      status: cls.reg33 ? atMost(far, cap, 1e-6) : 'info',
      note: cls.reg33 ? 'FAR 8 (plan art. 17) is lower, so this binds only if FAR 8 fails.' : reg33Only,
    });
  }

  // Plan art. 17 (8) hotels over 80 rooms, (10) offices over 10,000 m², with the road or station exception.
  if (type === 'hotel') {
    const max = RULES['plan-hotel-rooms'].value;
    const ex = sizeException(site, c.stationDistanceM, 'plan-hotel-rooms');
    const rooms = d.rooms ?? 0;
    add('hotel-rooms', 'plan-hotel-rooms', 'Hotel rooms', {
      measured: rooms,
      limit: max,
      unit: 'rooms',
      op: '≤',
      status: rooms <= max || ex.met ? 'pass' : 'fail',
      byException: rooms > max && ex.met,
      note:
        `${rooms} rooms (an estimate)` +
        (rooms <= max
          ? '.'
          : ex.met
            ? `: over ${max} is allowed here because ${ex.text}.`
            : `: over ${max} is not allowed here: ${ex.text}.`),
    });
  }
  if (type === 'office') {
    const max = RULES['plan-office-area'].value;
    const ex = sizeException(site, c.stationDistanceM, 'plan-office-area');
    add('office-area', 'plan-office-area', 'Office floor area', {
      measured: d.gfaM2,
      limit: max,
      unit: 'm²',
      op: '≤',
      status: d.gfaM2 <= max || ex.met ? 'pass' : 'fail',
      byException: d.gfaM2 > max && ex.met,
      note:
        'GFA stands in for the business operating area (conservative).' +
        (d.gfaM2 <= max
          ? ''
          : ex.met
            ? ` Over ${m2(max)} is allowed here because ${ex.text}.`
            : ` Over ${m2(max)} is not allowed here: ${ex.text}.`),
    });
  }

  // Information only (secondary sources).
  add('parking', 'parking', 'Parking (estimate)', {
    ...nothing(
      'spaces',
      'Secondary source, clause not confirmed: 1 space per 120 m² in large buildings ' +
        '(units of 60 m² or more: 1 each). Not checked; the massing has no parking layout ' +
        'and GFA is assumed to include any parking.',
    ),
    measured: Math.ceil(d.gfaM2 / 120),
  });
  add(
    'eia',
    'eia',
    'Environmental impact assessment',
    nothing(
      '',
      (cls.reg33 ? 'High-rise or extra-large: an EIA may be needed (item 27). ' : '') +
        (type === 'condo'
          ? `${d.units ?? 0} units, ${m2(d.gfaM2)}: the 80-unit / 4,000 m² condominium threshold is not confirmed. `
          : '') +
        'Secondary source; not checked.',
    ),
  );

  return items;
}
