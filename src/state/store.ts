// App state outside React: the inputs, and the result recomputed at most once per animation frame.
// Listeners hear every input change at once, and once more per frame when the new result is in.
import type { ComputeOptions } from '../core/compute';
import type { LonLat } from '../core/geo/projection';
import type { RuleId } from '../core/rules/data';
import type {
  BuildingType,
  CheckId,
  Design,
  DesignId,
  Envelope,
  SiteInput,
  SiteResult,
  ZoneStatus,
} from '../core/types';
import { nearestRoad } from './nearestRoad';
import {
  remapRoadEdges,
  roadEdgeFrom,
  toRoadEdgeInputs,
  usableWidth,
  withEstimate,
  type RoadEdgeState,
} from './roadEdges';
import type { SiteData } from './siteData';
import { nearestStation, type StationDistance } from './stationDistance';
import { zoneStatus } from './zoneStatus';

export interface SiteState {
  plot: LonLat[] | null;
  /** Why the last drawn or set plot was refused, or null. */
  plotError: string | null;
  roadEdges: RoadEdgeState[];
  type: BuildingType;
  disabledRules: RuleId[];
  /** Floor counts the user set on designs A and B; a design left out keeps the tool's count. */
  floorsOverride: { A?: number; B?: number };
  /** The design whose massing is on the map. */
  selectedDesign: DesignId;
  /** Map clicks mark road edges (corner editing paused), instead of editing corners. */
  roadMode: boolean;
  data: SiteData | null;
  dataError: string | null;
  // Worked out once per frame from the above (and the road edge estimates, when the plot moved):
  zone: ZoneStatus | null;
  station: StationDistance | null;
  result: SiteResult | null;
  computeError: string | null;
  computeMs: number | null;
  /** How many times compute() has run: one per frame at most, however many edits came in. */
  computeCount: number;
  /** A plot corner (or the plot) is being dragged. */
  dragging: boolean;
  /**
   * The designs in `result` are from before the drag: on a slow plot a drag frame skips them, and the drag end
   * computes them (S8 C1).
   */
  designsStale: boolean;
}

export interface RoadEdgeOptions {
  roadName?: string;
  /** A width given here is the user's: widthSource becomes 'user' and the width stays when the plot moves. */
  widthM?: number | null;
}

export interface SiteStore {
  getState(): SiteState;
  subscribe(listener: () => void): () => void;
  setPlot(ring: LonLat[] | null): void;
  setPlotError(message: string | null): void;
  setData(data: SiteData): void;
  setDataError(message: string): void;
  /** Mark edge i as a road (pre-filled from the nearest road within 30 m), or unmark it. */
  toggleRoadEdge(edgeIndex: number): void;
  /** Mark edge i as a road, or change it. The estimate fills whatever opts leaves out. */
  setRoadEdge(edgeIndex: number, opts?: RoadEdgeOptions): void;
  removeRoadEdge(edgeIndex: number): void;
  clearRoadEdges(): void;
  setType(type: BuildingType): void;
  /** Force a design's floor count (the core clamps it to its height cap), or null for the tool's count. */
  setFloors(design: DesignId, floors: number | null): void;
  selectDesign(design: DesignId): void;
  setDisabledRules(ids: RuleId[]): void;
  toggleRule(id: RuleId): void;
  /** Switch map clicks between marking road edges and editing corners. Off when there is no plot. */
  setRoadMode(on: boolean): void;
  /** A drag of the plot or a corner starts or ends. The end brings the designs up to date. */
  setDragging(on: boolean): void;
  /** Run a pending recompute now (the test hook reads results through this). */
  flush(): void;
}

/**
 * A drag frame skips the designs when the last full compute took longer than this: the envelopes (about a tenth
 * of the time) stay live, and the frame keeps room for the map to draw.
 */
export const SLOW_COMPUTE_MS = 12;

export interface StoreDeps {
  compute(input: SiteInput, opts?: ComputeOptions): SiteResult;
  /** Runs cb before the next frame; requestAnimationFrame in the browser. */
  schedule?(cb: () => void): void;
  now?(): number;
}

const initial: SiteState = {
  plot: null,
  plotError: null,
  roadEdges: [],
  type: 'condo',
  disabledRules: [],
  floorsOverride: {},
  selectedDesign: 'A',
  roadMode: false,
  data: null,
  dataError: null,
  zone: null,
  station: null,
  result: null,
  computeError: null,
  computeMs: null,
  computeCount: 0,
  dragging: false,
  designsStale: false,
};

export function createSiteStore(deps: StoreDeps): SiteStore {
  const schedule = deps.schedule ?? ((cb: () => void) => requestAnimationFrame(cb));
  const now = deps.now ?? (() => performance.now());
  const listeners = new Set<() => void>();
  let state = initial;
  let pending = false;
  // The plot and data the zone, the station and the road estimates were last worked out for.
  let siteFor: { plot: LonLat[] | null; data: SiteData | null } = { plot: null, data: null };
  let estimatesFor: { plot: LonLat[] | null; data: SiteData | null } = { plot: null, data: null };
  /** How long the last compute with designs took. */
  let fullMs = 0;

  function notify() {
    for (const listener of [...listeners]) listener();
  }

  /** Inputs change at once (so controlled fields do not snap back); the result follows in the next frame. */
  function set(changes: Partial<SiteState>) {
    state = { ...state, ...changes };
    if (!pending) {
      pending = true;
      schedule(flush);
    }
    notify();
  }

  function flush() {
    if (!pending) return;
    pending = false;
    let next = state;

    if (siteFor.plot !== next.plot || siteFor.data !== next.data) {
      siteFor = { plot: next.plot, data: next.data };
      const zone = next.plot && next.data ? zoneStatus(next.plot, next.data.zone.geometry.coordinates) : null;
      const station = next.plot && next.data ? nearestStation(next.plot, next.data.stations) : null;
      next = { ...next, zone, station };
    }

    // The plot moved (or the data arrived): each road edge takes the road now nearest to it, or goes
    // missing; widths and names the user typed stay.
    if (next.plot && next.data && (estimatesFor.plot !== next.plot || estimatesFor.data !== next.data)) {
      estimatesFor = { plot: next.plot, data: next.data };
      const { plot, data } = next;
      if (next.roadEdges.length) {
        next = { ...next, roadEdges: next.roadEdges.map((e) => withEstimate(e, estimate(plot, data, e.edgeIndex))) };
      }
    }

    if (next.plot) {
      const input: SiteInput = {
        plot: next.plot,
        roadEdges: toRoadEdgeInputs(next.roadEdges),
        type: next.type,
        disabledRules: next.disabledRules,
        floorsOverride: next.floorsOverride,
        stationDistanceM: next.station?.distanceM ?? null,
        insideZone: next.zone ?? 'inside',
      };
      // Mid-drag on a slow plot: the last designs stand in, marked stale, until the drag ends.
      const keep = next.dragging && fullMs > SLOW_COMPUTE_MS && next.result ? next.result.designs : undefined;
      const t0 = now();
      try {
        next = { ...next, result: deps.compute(input, keep ? { designs: keep } : {}), computeError: null };
      } catch (err) {
        next = { ...next, result: null, computeError: err instanceof Error ? err.message : String(err) };
      }
      const computeMs = now() - t0;
      if (!keep) fullMs = computeMs;
      next = { ...next, computeMs, computeCount: next.computeCount + 1, designsStale: Boolean(keep) && next.result !== null };
    } else {
      next = { ...next, result: null, computeError: null, computeMs: null, designsStale: false };
    }

    state = next;
    notify();
  }

  function estimate(plot: LonLat[], data: SiteData, edgeIndex: number) {
    if (edgeIndex < 0 || edgeIndex >= plot.length) return null;
    return nearestRoad(plot[edgeIndex], plot[(edgeIndex + 1) % plot.length], data.roads, { plot });
  }

  function estimateFor(edgeIndex: number) {
    const { plot, data } = state;
    return plot && data ? estimate(plot, data, edgeIndex) : null;
  }

  function withEdge(edges: RoadEdgeState[], edge: RoadEdgeState) {
    return [...edges.filter((e) => e.edgeIndex !== edge.edgeIndex), edge].sort((x, y) => x.edgeIndex - y.edgeIndex);
  }

  const store: SiteStore = {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    setPlot(ring) {
      const prev = state.plot;
      // A new plot starts with no road edges; an edited one keeps them, following its corners.
      const roadEdges = ring && prev ? remapRoadEdges(prev, ring, state.roadEdges) : [];
      // A new plot also starts from the tool's floor counts.
      const floorsOverride = ring && prev ? state.floorsOverride : {};
      set({ plot: ring, roadEdges, floorsOverride, roadMode: ring ? state.roadMode : false });
    },

    // A message only: no recompute, so a refused plot starts no compute at all (S8 C1).
    setPlotError: (plotError) => {
      if (plotError === state.plotError) return;
      state = { ...state, plotError };
      notify();
    },

    setData: (data) => set({ data, dataError: null }),

    setDataError: (dataError) => set({ dataError }),

    toggleRoadEdge(edgeIndex) {
      if (state.roadEdges.some((e) => e.edgeIndex === edgeIndex)) store.removeRoadEdge(edgeIndex);
      else store.setRoadEdge(edgeIndex);
    },

    setRoadEdge(edgeIndex, opts = {}) {
      if (!state.plot || !Number.isInteger(edgeIndex) || edgeIndex < 0 || edgeIndex >= state.plot.length) return;
      const existing = state.roadEdges.find((e) => e.edgeIndex === edgeIndex);
      let edge = existing ?? roadEdgeFrom(edgeIndex, estimateFor(edgeIndex));
      if (typeof opts.roadName === 'string') edge = { ...edge, roadName: opts.roadName, userName: true };
      if (opts.widthM !== undefined) {
        const widthM = usableWidth(opts.widthM) ? opts.widthM : null;
        edge = { ...edge, widthM, widthSource: 'user', userWidth: true };
      }
      set({ roadEdges: withEdge(state.roadEdges, edge) });
    },

    removeRoadEdge(edgeIndex) {
      set({ roadEdges: state.roadEdges.filter((e) => e.edgeIndex !== edgeIndex) });
    },

    clearRoadEdges: () => set({ roadEdges: [] }),

    // Floor heights differ by type, so a floor count set for one type does not carry over to another.
    setType: (type) => {
      if (type !== state.type) set({ type, floorsOverride: {} });
    },

    setFloors(design, floors) {
      const n = floors === null || !Number.isFinite(floors) ? undefined : Math.max(1, Math.round(floors));
      if (n !== state.floorsOverride[design]) set({ floorsOverride: { ...state.floorsOverride, [design]: n } });
    },

    selectDesign(selectedDesign) {
      if (selectedDesign !== state.selectedDesign) set({ selectedDesign });
    },

    setDisabledRules: (ids) => set({ disabledRules: [...new Set(ids)] }),

    toggleRule(id) {
      const off = state.disabledRules.includes(id);
      set({ disabledRules: off ? state.disabledRules.filter((r) => r !== id) : [...state.disabledRules, id] });
    },

    setRoadMode(on) {
      const roadMode = on && state.plot !== null;
      if (roadMode !== state.roadMode) set({ roadMode });
    },

    setDragging(on) {
      if (on === state.dragging) return;
      if (!on && state.designsStale) {
        set({ dragging: false }); // recompute with the designs
        return;
      }
      state = { ...state, dragging: on };
      notify();
    },

    flush,
  };
  return store;
}

export interface EnvelopeSummary {
  maxHeightM: number;
  bandCount: number;
  /** Area of the lowest band, m². */
  groundAreaM2: number;
  /** Sum of band area × band height, m³. */
  volumeM3: number;
  reason: string | null;
}

export interface DesignSummary {
  floorCount: number;
  gfaM2: number;
  far: number;
  heightM: number;
  floorAreaSumM2: number;
  failing: CheckId[];
}

export interface ResultSummary {
  plotAreaM2: number | null;
  type: BuildingType;
  zone: ZoneStatus | null;
  station: StationDistance | null;
  roadEdges: {
    edgeIndex: number;
    roadName: string;
    widthM: number | null;
    widthSource: string;
    userWidth: boolean;
    /** What the map data says for the edge where it is now. */
    estimate: { name: string; widthM: number; source: string; distanceM: number } | null;
  }[];
  roadMode: boolean;
  disabledRules: RuleId[];
  ordinary: EnvelopeSummary | null;
  highRise: EnvelopeSummary | null;
  maxGfaM2: number | null;
  selectedDesign: DesignId;
  designs: Record<DesignId, DesignSummary> | null;
  rules: Record<string, { value: number | string | null; applies: string; disabled: boolean }>;
  warnings: { code: string; message: string }[];
  computeError: string | null;
  computeCount: number;
  computeMs: number | null;
  /** The designs are from before a drag of a slow plot (S8 C1). */
  designsStale: boolean;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

function summarizeEnvelope(env: Envelope): EnvelopeSummary {
  return {
    maxHeightM: env.maxHeightM,
    bandCount: env.bands.length,
    groundAreaM2: round2(env.bands[0]?.areaM2 ?? 0),
    volumeM3: round2(env.bands.reduce((sum, b) => sum + b.areaM2 * (b.topM - b.baseM), 0)),
    reason: env.reason,
  };
}

function summarizeDesign(d: Design): DesignSummary {
  return {
    floorCount: d.floorCount,
    gfaM2: round2(d.gfaM2),
    far: d.far,
    heightM: d.heightM,
    floorAreaSumM2: round2(d.floors.reduce((sum, f) => sum + f.areaM2, 0)),
    failing: d.checklist.filter((c) => c.status === 'fail').map((c) => c.id),
  };
}

/** A small, JSON-safe view of the state for the test hook. */
export function summarize(s: SiteState): ResultSummary {
  const r = s.result;
  return {
    plotAreaM2: r ? round2(r.plotAreaM2) : null,
    type: s.type,
    zone: s.zone,
    station: s.station,
    roadEdges: s.roadEdges.map(({ edgeIndex, roadName, widthM, widthSource, userWidth, estimate }) => ({
      edgeIndex,
      roadName,
      widthM,
      widthSource,
      userWidth,
      estimate: estimate
        ? { name: estimate.name, widthM: estimate.widthM, source: estimate.source, distanceM: round2(estimate.distanceM) }
        : null,
    })),
    roadMode: s.roadMode,
    disabledRules: s.disabledRules,
    ordinary: r ? summarizeEnvelope(r.envelope.ordinary) : null,
    highRise: r ? summarizeEnvelope(r.envelope.highRise) : null,
    maxGfaM2: r ? round2(r.maxGfaM2) : null,
    selectedDesign: s.selectedDesign,
    designs: r?.designs ? { A: summarizeDesign(r.designs[0]), B: summarizeDesign(r.designs[1]) } : null,
    rules: Object.fromEntries(
      (r?.rules ?? []).map((rule) => [rule.id, { value: rule.value, applies: rule.applies, disabled: rule.disabled }]),
    ),
    warnings: (r?.warnings ?? []).map(({ code, message }) => ({ code, message })),
    computeError: s.computeError,
    computeCount: s.computeCount,
    computeMs: s.computeMs,
    designsStale: s.designsStale,
  };
}
