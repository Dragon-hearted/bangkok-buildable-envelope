import type { LonLat, XY } from './geo/projection';
import type { Confidence, RuleId, RuleKind } from './rules/data';

export type { LonLat, XY };

export type BuildingType = 'condo' | 'hotel' | 'office';
export type WidthSource = 'tag' | 'lanes' | 'class' | 'measured' | 'user';
export type ZoneStatus = 'inside' | 'partial' | 'outside';

/** A plot edge that faces a public road. Edge i runs from plot[i] to plot[i + 1] (the last edge closes the ring). */
export interface RoadEdgeInput {
  edgeIndex: number;
  roadName: string;
  /** Right of way (เขตทาง) in metres. */
  widthM: number;
  widthSource: WidthSource;
}

export interface SiteInput {
  /** Plot ring in lon/lat, open or closed, either winding. Edge indices follow this order. */
  plot: LonLat[];
  roadEdges: RoadEdgeInput[];
  type: BuildingType;
  /** Floor counts the user forces on designs A and B (S4). */
  floorsOverride?: { A?: number; B?: number };
  /** Preview only: these rules are removed from the envelope and marked disabled in the result. */
  disabledRules?: RuleId[];
  /** Distance to the nearest mass-transit platform (plan art. 37), or null if unknown. */
  stationDistanceM: number | null;
  insideZone: ZoneStatus;
}

/** Metric ring, open (first point not repeated). Outer rings run CCW, holes CW (x east, y north). */
export type RingXY = XY[];
/** First ring is the outer ring, the rest are holes. */
export type PolygonXY = RingXY[];
/** A concave plot can split into several pieces. */
export type MultiPolygonXY = PolygonXY[];

/** One height band of an envelope: the polygon holds for every height in (baseM, topM]. */
export interface Band {
  baseM: number;
  topM: number;
  polygon: MultiPolygonXY;
  areaM2: number;
}

export type EnvelopeKind = 'ordinary' | 'highRise';

export interface Envelope {
  kind: EnvelopeKind;
  /** Bands bottom up. Consecutive 1 m bands with the same setbacks are merged into one band. */
  bands: Band[];
  /** Top of the highest non-empty band, 0 if empty. */
  maxHeightM: number;
  /** Why the envelope is empty or stops early, with the clause. */
  reason: string | null;
  /** True when the bands reached the hard height cap instead of closing. */
  capped: boolean;
  /** A polygon boolean failed its check on every try, so some band may be wrong (warning geometry-check-failed). */
  geometryCheckFailed: boolean;
}

export interface RoadInfo {
  name: string;
  widthM: number;
  widthSource: WidthSource;
  groupId: number;
  /** Reg 55 ข้อ 41 setback converted to a distance from this plot edge (AS1). */
  setback41M: number;
}

export interface EdgeInfo {
  index: number;
  a: XY;
  b: XY;
  lengthM: number;
  road: RoadInfo | null;
}

/** Edges on the same road (same name and width). */
export interface RoadGroup {
  id: number;
  name: string;
  widthM: number;
  edgeIndices: number[];
  /** Longest run of consecutive edges on this road: the "side of the land" of Reg 33 ข้อ 2 and plan art. 36. */
  frontageM: number;
  /** False when Reg 55 ข้อ 46 lets the wider road's plane govern instead of this road's. */
  ownPlane: boolean;
}

/**
 * A far road boundary (the plot edge moved out by the road width, AS1). The 2x plane keeps h/2 from its whole
 * line (the road runs past the plot), for the points on the plot side of the edge's own line.
 */
export interface PlaneSegment {
  a: XY;
  b: XY;
  /** Unit normal pointing to the plot. */
  n: XY;
  /** Road width: the distance from this line back to the plot edge. */
  widthM: number;
  groupId: number;
}

export interface SiteGeometry {
  /** Projection origin: turn metric coordinates back with localProjection(origin).toLonLat. */
  origin: LonLat;
  /** The plot in metres, open ring, input order. */
  ringXY: XY[];
  /** +1 if ringXY runs CCW, -1 if CW. */
  winding: 1 | -1;
  edges: EdgeInfo[];
  roadGroups: RoadGroup[];
  planeSegments: PlaneSegment[];
}

export interface HighRiseAccess {
  ok: boolean;
  /** The road group that passes, or the best candidate when none does. */
  groupId: number | null;
  roadName: string | null;
  roadWidthM: number;
  frontageM: number;
  reason: string;
}

export type Applies = 'yes' | 'no' | 'info';

export interface RuleResult {
  id: RuleId;
  nameTh: string;
  nameEn: string;
  /** Value for the chosen type, or a measured value (road setbacks). */
  value: number | string | null;
  unit: string;
  applies: Applies;
  /** Switched off in preview (SiteInput.disabledRules). */
  disabled: boolean;
  doc: string;
  clause: string;
  sourceUrl: string;
  confidence: Confidence;
  kind: RuleKind;
  reason: string;
}

export interface SiteWarning {
  code:
    | 'plot-degenerate'
    | 'no-road-edge'
    | 'road-edge-invalid'
    | 'zone-partial'
    | 'zone-outside'
    | 'corner-over-60m'
    | 'high-rise-capped'
    | 'geometry-check-failed';
  message: string;
}

/** Design A: low-rise in the ordinary envelope. Design B: high-rise in the high-rise envelope. */
export type DesignId = 'A' | 'B';

export interface DesignFloor {
  /** 0 is the ground floor. */
  index: number;
  baseM: number;
  /** The next floor's deck, or the roof deck for the top floor. */
  topM: number;
  polygon: MultiPolygonXY;
  areaM2: number;
  /**
   * Floor set by hand above where the envelope stops (the 2x plane closes it, or above 23 m for design A).
   * It repeats the last floor plate that fits, so the matching checks fail instead of the floor being clipped.
   */
  beyondEnvelope: boolean;
}

export type CheckStatus = 'pass' | 'fail' | 'info';

export type CheckId =
  | 'far'
  | 'osr'
  | 'planting'
  | 'open-space'
  | 'side-setback'
  | 'road-setback'
  | 'height-plane'
  | 'high-rise'
  | 'extra-large'
  | 'access'
  | 'high-rise-setback'
  | 'fire-ring'
  | 'far-cap'
  | 'hotel-rooms'
  | 'office-area'
  | 'parking'
  | 'eia';

export interface CheckItem {
  id: CheckId;
  label: string;
  /** Measured on the design; null when there is nothing to measure. */
  measured: number | null;
  limit: number | null;
  unit: string;
  /** A pass needs measured op limit ('≤' at most, '≥' at least). Class items (info) give the relation that holds. Null: none to give. */
  op: '≤' | '≥' | '<' | null;
  status: CheckStatus;
  /** True when a design over the limit passes because an exception in the clause applies (the note says which). */
  byException?: boolean;
  doc: string;
  clause: string;
  /** The rule this item checks (SiteResult.rules). */
  ruleId: RuleId;
  /** Where it was measured, exceptions and assumptions, in a sentence or two. */
  note: string;
}

export interface Design {
  id: DesignId;
  name: string;
  /** The envelope the floor plates come from. */
  envelope: EnvelopeKind;
  /** Plan AS3 design assumption. */
  floorToFloorM: number;
  floorCount: number;
  /** The count the tool picks; floorCount differs from it only when SiteInput.floorsOverride sets it. */
  defaultFloorCount: number;
  overridden: boolean;
  /** Bottom up. Their areas sum to gfaM2. */
  floors: DesignFloor[];
  gfaM2: number;
  /** gfaM2 / plotAreaM2. */
  far: number;
  /** Ground to the roof-deck floor (Reg 33 ข้อ 1, AS6): floorCount × floorToFloorM. */
  heightM: number;
  /** Ground floor area: the ground the building covers. */
  footprintM2: number;
  /** Plot area minus the footprint (ground with no roof over it). */
  openSpaceM2: number;
  /** Uniform inset of the ground floor plate from its envelope slice, to meet the open-space rules (m). */
  insetM: number;
  /** Condominium units (AS3: GFA × 0.70 / 35 m²), else null. */
  units: number | null;
  /** Hotel rooms (AS3: GFA × 0.60 / 30 m²), else null. */
  rooms: number | null;
  /** Height ≥ 23 m (Reg 33 ข้อ 1). */
  highRise: boolean;
  /** GFA or one floor ≥ 10,000 m² (Reg 33 ข้อ 1). */
  extraLarge: boolean;
  /** Why the floor count stops where it does, the inset, and access notes. */
  reason: string;
  checklist: CheckItem[];
}

export interface SiteResult {
  plotAreaM2: number;
  /** Plot geometry in metres, road groups and the plane segments, for the map and the design core. */
  site: SiteGeometry;
  rules: RuleResult[];
  envelope: { ordinary: Envelope; highRise: Envelope };
  access: HighRiseAccess;
  /** Plot area x FAR 8 (plan art. 17). */
  maxGfaM2: number;
  /** Design A (low-rise) and design B (high-rise), each with its floor table and checklist. */
  designs: [Design, Design];
  warnings: SiteWarning[];
}
