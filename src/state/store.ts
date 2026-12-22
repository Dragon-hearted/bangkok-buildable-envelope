// App state outside React: the inputs, and the result recomputed at most once per animation frame.
// Listeners hear every input change at once, and once more per frame when the new result is in.
import type { LonLat } from '../core/geo/projection';
import type { RuleId } from '../core/rules/data';
import type { BuildingType, Envelope, SiteInput, SiteResult, ZoneStatus } from '../core/types';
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
  setDisabledRules(ids: RuleId[]): void;
  toggleRule(id: RuleId): void;
  /** Switch map clicks between marking road edges and editing corners. Off when there is no plot. */
  setRoadMode(on: boolean): void;
  /** Run a pending recompute now (the test hook reads results through this). */
  flush(): void;
}

export interface StoreDeps {
  compute(input: SiteInput): SiteResult;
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
  roadMode: false,
  data: null,
  dataError: null,
  zone: null,
  station: null,
  result: null,
  computeError: null,
  computeMs: null,
  computeCount: 0,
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
        stationDistanceM: next.station?.distanceM ?? null,
        insideZone: next.zone ?? 'inside',
      };
      const t0 = now();
      try {
        next = { ...next, result: deps.compute(input), computeError: null };
      } catch (err) {
        next = { ...next, result: null, computeError: err instanceof Error ? err.message : String(err) };
      }
      next = { ...next, computeMs: now() - t0, computeCount: next.computeCount + 1 };
    } else {
      next = { ...next, result: null, computeError: null, computeMs: null };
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
      set({ plot: ring, roadEdges, roadMode: ring ? state.roadMode : false });
    },

    setPlotError: (plotError) => {
      if (plotError !== state.plotError) set({ plotError });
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
      if (opts.roadName !== undefined) edge = { ...edge, roadName: opts.roadName, userName: true };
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

    setType: (type) => set({ type }),

    setDisabledRules: (ids) => set({ disabledRules: [...new Set(ids)] }),

    toggleRule(id) {
      const off = state.disabledRules.includes(id);
      set({ disabledRules: off ? state.disabledRules.filter((r) => r !== id) : [...state.disabledRules, id] });
    },

    setRoadMode(on) {
      const roadMode = on && state.plot !== null;
      if (roadMode !== state.roadMode) set({ roadMode });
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
  rules: Record<string, { value: number | string | null; applies: string; disabled: boolean }>;
  warnings: { code: string; message: string }[];
  computeError: string | null;
  computeCount: number;
  computeMs: number | null;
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
    rules: Object.fromEntries(
      (r?.rules ?? []).map((rule) => [rule.id, { value: rule.value, applies: rule.applies, disabled: rule.disabled }]),
    ),
    warnings: (r?.warnings ?? []).map(({ code, message }) => ({ code, message })),
    computeError: s.computeError,
    computeCount: s.computeCount,
    computeMs: s.computeMs,
  };
}
