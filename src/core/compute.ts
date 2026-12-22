// compute(input) -> result: rules with reasons, both envelopes, max GFA, designs A and B, and warnings. Pure and deterministic.
import { buildDesigns } from './designs';
import {
  buildEnvelope,
  buildSiteGeometry,
  emptyEnvelope,
  fmt,
  HIGH_RISE_CAP_M,
  highRiseAccess,
  LENGTH_EPS_M,
} from './envelope';
import { ringSignedArea } from './geo/setback';
import { RULE_IDS, RULES, type RuleDef, type RuleId, ruleValue } from './rules/data';
import type {
  Applies,
  BuildingType,
  Envelope,
  HighRiseAccess,
  RoadGroup,
  RuleResult,
  SiteGeometry,
  SiteInput,
  SiteResult,
  SiteWarning,
} from './types';

interface Ctx {
  input: SiteInput;
  type: BuildingType;
  site: SiteGeometry;
  access: HighRiseAccess;
  off: ReadonlySet<RuleId>;
  plotAreaM2: number;
  maxGfaM2: number;
  cornerOver60: RoadGroup[];
  highRise: Envelope;
}

type Verdict = {
  applies: Applies;
  reason: string;
  value?: number | string | null;
};

const m2 = (x: number) => `${Math.round(x).toLocaleString('en-US')} m²`;
const roadLabel = (g: RoadGroup) => g.name || 'unnamed road';
const TYPE_LABEL: Record<BuildingType, string> = {
  condo: 'Condominium',
  hotel: 'Hotel',
  office: 'Office',
};

function highRisePossible(c: Ctx) {
  return c.access.ok || c.off.has('reg33-access');
}

/** Plan art. 17 (8) / (10) exception: a ≥ 12 m road with ≥ 12 m frontage (art. 36 (2)) or a platform within 500 m (art. 37). */
function sizeException(c: Ctx, id: 'plan-hotel-rooms' | 'plan-office-area'): string {
  const p = RULES[id].params;
  const road = c.site.roadGroups
    .filter((g) => g.widthM >= p.roadM && g.frontageM >= p.frontageM - LENGTH_EPS_M)
    .sort((x, y) => y.widthM - x.widthM)[0];
  const station = c.input.stationDistanceM;
  const stationOk = station !== null && station <= p.stationM;
  const roadText = road
    ? `met by ${roadLabel(road)} (${fmt(road.widthM)} m, ${fmt(road.frontageM)} m frontage)`
    : `not met (needs a ≥ ${p.roadM} m road with ≥ ${p.frontageM} m frontage; connecting roads not checked)`;
  const stationText =
    station === null
      ? 'distance unknown'
      : `${stationOk ? 'met' : 'not met'} (nearest platform ${fmt(station)} m, limit ${p.stationM} m)`;
  const limit = id === 'plan-hotel-rooms' ? 'more than 80 rooms' : 'more than 10,000 m²';
  return `${road || stationOk ? `Allowed to have ${limit}.` : `Not allowed ${limit}.`} Road: ${roadText}. Station: ${stationText}.`;
}

const VERDICTS: Record<RuleId, (c: Ctx) => Verdict> = {
  'plan-use': (c) => ({
    applies: 'yes',
    reason: {
      condo:
        'Condominiums are not on the art. 17 list of prohibited uses; ย.10 is a very-high-density residential zone.',
      hotel: 'Hotels are allowed; above 80 rooms see art. 17 (8).',
      office: 'Offices are allowed; above 10,000 m² see art. 17 (10).',
    }[c.type],
  }),
  'plan-hotel-rooms': (c) =>
    c.type === 'hotel'
      ? { applies: 'yes', reason: sizeException(c, 'plan-hotel-rooms') }
      : { applies: 'no', reason: 'Applies to hotels only.' },
  'plan-office-area': (c) =>
    c.type === 'office'
      ? { applies: 'yes', reason: sizeException(c, 'plan-office-area') }
      : { applies: 'no', reason: 'Applies to offices only.' },
  'plan-far': (c) => ({
    applies: 'yes',
    reason: `Max floor area = ${m2(c.plotAreaM2)} × ${RULES['plan-far'].value} = ${m2(c.maxGfaM2)}.`,
  }),
  'plan-osr': (c) => ({
    applies: 'yes',
    reason: `At the max floor area that is at least ${m2((c.maxGfaM2 * RULES['plan-osr'].value) / 100)} of open space, and never less than the Building Control Act minimum.`,
  }),
  'plan-planting': () => ({
    applies: 'yes',
    reason: 'Half of the open space must be permeable ground for planting.',
  }),
  'plan-far-bonus': () => ({
    applies: 'info',
    reason: 'Not modelled: max FAR stays 8.',
  }),
  'reg55-open-space': (c) => ({
    applies: 'yes',
    reason:
      `${TYPE_LABEL[c.type]}: ${ruleValue('reg55-open-space', c.type)}% of the largest floor, for a building under 23 m and under 10,000 m².` +
      (c.type === 'hotel' ? ` ${RULES['reg55-open-space'].interpretation}` : ''),
  }),
  'reg33-open-space': (c) =>
    highRisePossible(c)
      ? {
          applies: 'yes',
          reason:
            `${TYPE_LABEL[c.type]}: ${ruleValue('reg33-open-space', c.type)}% of the plot = ${m2((c.plotAreaM2 * Number(ruleValue('reg33-open-space', c.type))) / 100)}, for a high-rise or extra-large building.` +
            (c.type === 'hotel' ? ` ${RULES['reg33-open-space'].interpretation}` : ''),
        }
      : {
          applies: 'no',
          reason: 'No high-rise or extra-large building is allowed here (Reg 33 ข้อ 2 fails).',
        },
  'reg55-road-setback': (c) => {
    if (!c.site.roadGroups.length) return { applies: 'no', reason: 'No plot edge is marked as a road.' };
    const parts = c.site.roadGroups.map((g) => {
      const s = c.site.edges[g.edgeIndices[0]].road!.setback41M;
      const p = RULES['reg55-road-setback'].params;
      const how =
        g.widthM < p.under10RoadM
          ? `${p.under10CentreM} m from the centreline − ${fmt(g.widthM)}/2`
          : g.widthM <= p.midMaxRoadM
            ? `1/10 × ${fmt(g.widthM)} m from the road boundary`
            : `${p.wideBoundaryM} m from the road boundary`;
      return {
        s,
        text: `${roadLabel(g)} (${fmt(g.widthM)} m): ${fmt(s)} m from the plot edge (${how})`,
      };
    });
    const values = [...new Set(parts.map((p) => Math.round(p.s * 100) / 100))];
    return {
      applies: 'yes',
      value: values.length === 1 ? values[0] : values.join(' / '),
      reason: `${parts.map((p) => p.text).join('; ')}. Assumption: the plot edge is taken as the road boundary.`,
    };
  },
  'reg55-height-plane': (c) => {
    if (!c.site.roadGroups.length)
      return {
        applies: 'no',
        reason: 'No plot edge is marked as a road, so there is no plane.',
      };
    const parts = c.site.roadGroups
      .filter((g) => g.ownPlane)
      .map((g) => {
        const s = c.site.edges[g.edgeIndices[0]].road!.setback41M;
        const hr = RULES['reg33-setback'].value;
        return (
          `${roadLabel(g)} (${fmt(g.widthM)} m): setback h/2 − ${fmt(g.widthM)} m, beyond the ข้อ 41 setback above ${fmt(2 * (g.widthM + s))} m ` +
          `and beyond the ${hr} m high-rise setback above ${fmt(2 * (g.widthM + Math.max(s, hr)))} m`
        );
      });
    return {
      applies: 'yes',
      reason: `${parts.join('; ')}. Height is measured at the top of each 1 m band.`,
    };
  },
  'reg55-two-roads': (c) => {
    const relieved = c.site.roadGroups.filter((g) => !g.ownPlane);
    const wide = [...c.site.roadGroups].sort((x, y) => y.widthM - x.widthM)[0];
    if (relieved.length)
      return {
        applies: 'yes',
        reason: `Corner plot: the plane is measured to ${roadLabel(wide)} (${fmt(wide.widthM)} m) instead of ${relieved.map((g) => `${roadLabel(g)} (${fmt(g.widthM)} m)`).join(', ')}. Frontage on the narrower road is ≤ 60 m.`,
      };
    if (c.cornerOver60.length)
      return {
        applies: 'yes',
        reason: `Frontage on ${c.cornerOver60.map(roadLabel).join(', ')} is over 60 m, so the relief is not applied and each road keeps its own plane (conservative).`,
      };
    return {
      applies: 'no',
      reason: 'The plot is not on a corner of two roads of unequal width.',
    };
  },
  'reg55-side-setback': () => ({
    applies: 'yes',
    reason:
      'Edges not marked as road: 2 m for a building up to 9 m, 3 m over 9 m (assumption: walls with openings). The envelope steps at 9 m; a building over 9 m needs 3 m over its whole height.',
  }),
  'reg33-high-rise': () => ({
    applies: 'info',
    reason: 'Design A stays under 23 m; anything from 23 m up is a high-rise and uses the high-rise envelope.',
  }),
  'reg33-extra-large': (c) => ({
    applies: 'info',
    reason: `Max floor area here is ${m2(c.maxGfaM2)}${c.maxGfaM2 >= RULES['reg33-extra-large'].value ? ', so a building using all of it is extra-large' : ''}. From 10,000 m² the Reg 33 rules apply even under 23 m.`,
  }),
  'reg33-access': (c) => ({ applies: 'yes', reason: c.access.reason }),
  'reg33-fire-ring': (c) =>
    highRisePossible(c)
      ? {
          applies: 'yes',
          reason: 'Assumption: taken as met by the 6 m setback strip around the building.',
        }
      : {
          applies: 'no',
          reason: 'No high-rise or extra-large building is allowed here (Reg 33 ข้อ 2 fails).',
        },
  'reg33-setback': (c) =>
    highRisePossible(c)
      ? {
          applies: 'yes',
          reason: `6 m from every plot edge for a high-rise or extra-large building. High-rise envelope: up to ${fmt(c.highRise.maxHeightM)} m.`,
        }
      : {
          applies: 'no',
          reason: 'No high-rise or extra-large building is allowed here (Reg 33 ข้อ 2 fails).',
        },
  'reg33-far-cap': () => ({
    applies: 'info',
    reason: 'FAR 8 (plan art. 17) is below 10, so this never binds in ย.10.',
  }),
  'floor-height': (c) => ({
    applies: 'info',
    reason: `${TYPE_LABEL[c.type]}: a design assumption, not a legal rule.`,
  }),
  parking: () => ({
    applies: 'info',
    reason: 'Secondary source; not checked.',
  }),
  eia: () => ({ applies: 'info', reason: 'Secondary source; not checked.' }),
  'height-limits': () => ({
    applies: 'info',
    reason: 'Not checked.',
  }),
};

function ruleResult(id: RuleId, c: Ctx): RuleResult {
  const def: RuleDef = RULES[id];
  const v = VERDICTS[id](c);
  const disabled = c.off.has(id);
  return {
    id,
    nameTh: def.nameTh,
    nameEn: def.nameEn,
    value: v.value !== undefined ? v.value : ruleValue(id, c.type),
    unit: def.unit,
    applies: v.applies,
    disabled,
    doc: def.doc,
    clause: def.clause,
    sourceUrl: def.sourceUrl,
    confidence: def.confidence,
    kind: def.kind,
    reason: disabled ? `Switched off in preview. ${v.reason}` : v.reason,
  };
}

export interface ComputeOptions {
  /**
   * Designs to return as they are, in place of building them: the app passes the last designs while a corner of a
   * slow plot is dragged, and computes them in full when the drag ends (S8 C1). Left out, compute builds them.
   */
  designs?: SiteResult['designs'];
}

export function compute(input: SiteInput, opts: ComputeOptions = {}): SiteResult {
  const off = new Set(input.disabledRules ?? []);
  const { site, ignoredRoadEdges, cornerOver60 } = buildSiteGeometry(input.plot, input.roadEdges);
  const plotAreaM2 = Math.abs(ringSignedArea(site.ringXY));
  const maxGfaM2 = plotAreaM2 * RULES['plan-far'].value;
  const warnings: SiteWarning[] = [];

  const degenerate = site.ringXY.length < 3 || plotAreaM2 < 1;
  if (degenerate)
    warnings.push({
      code: 'plot-degenerate',
      message: 'The plot needs at least 3 corners and an area of 1 m² or more.',
    });
  if (ignoredRoadEdges.length)
    warnings.push({
      code: 'road-edge-invalid',
      message: `Ignored road edge ${ignoredRoadEdges.map((r) => r.edgeIndex).join(', ')}: no such plot edge, or the width is not positive.`,
    });
  if (!site.roadGroups.length && !degenerate)
    warnings.push({
      code: 'no-road-edge',
      message:
        'No plot edge is marked as a road: road setbacks and the 2x plane are not applied, and a high-rise has no access.',
    });
  if (input.insideZone === 'partial')
    warnings.push({
      code: 'zone-partial',
      message: 'The plot is partly outside zone ย.10-7: the rules shown are for ย.10 only.',
    });
  if (input.insideZone === 'outside')
    warnings.push({
      code: 'zone-outside',
      message: 'The plot is outside zone ย.10-7: the zone rules shown do not apply there.',
    });
  for (const g of cornerOver60)
    warnings.push({
      code: 'corner-over-60m',
      message: `Frontage on ${roadLabel(g)} is over 60 m, so Reg 55 ข้อ 46 is not applied: each road keeps its own 2x plane.`,
    });

  const access = highRiseAccess(site);
  const noPlot = 'The plot is not a usable polygon.';
  const ordinary = degenerate ? emptyEnvelope('ordinary', noPlot) : buildEnvelope(site, 'ordinary', off, access);
  const highRise = degenerate ? emptyEnvelope('highRise', noPlot) : buildEnvelope(site, 'highRise', off, access);
  if (highRise.capped)
    warnings.push({
      code: 'high-rise-capped',
      message: `The high-rise envelope is cut at the tool's ${HIGH_RISE_CAP_M} m cap.`,
    });
  let designCheckFailed = false;
  const designs = opts.designs ?? buildDesigns({
    site,
    type: input.type,
    off,
    plotAreaM2,
    maxGfaM2,
    highRise,
    access,
    stationDistanceM: input.stationDistanceM,
    floorsOverride: input.floorsOverride,
    degenerate,
    onCheckFailed: () => {
      designCheckFailed = true;
    },
  });
  const unchecked = [ordinary, highRise]
    .filter((e) => e.geometryCheckFailed)
    .map((e) => (e.kind === 'highRise' ? 'high-rise' : 'ordinary'));
  const failed = [
    ...(unchecked.length ? [`${unchecked.join(' and ')} envelope`] : []),
    ...(designCheckFailed ? ['design floor plates'] : []),
  ];
  if (failed.length)
    warnings.push({
      code: 'geometry-check-failed',
      message:
        `The ${failed.join(' and the ')} failed the geometry check: the polygon library returned a shape ` +
        'that breaks a setback on every try, so some bands may be wrong. Moving a plot corner slightly usually clears it.',
    });

  const ctx: Ctx = {
    input,
    type: input.type,
    site,
    access,
    off,
    plotAreaM2,
    maxGfaM2,
    cornerOver60,
    highRise,
  };
  return {
    plotAreaM2,
    site,
    rules: RULE_IDS.map((id) => ruleResult(id, ctx)),
    envelope: { ordinary, highRise },
    access,
    maxGfaM2,
    designs,
    warnings,
  };
}
