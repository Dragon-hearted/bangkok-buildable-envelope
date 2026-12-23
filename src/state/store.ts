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
import { createHistory } from './history';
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
  /** A new plot is being drawn on the map, or null. The plot above stays until the new one is accepted (S11). */
  drawing: DrawingState | null;
  /** There is an input change to undo, or an undone one to redo (S11). */
  canUndo: boolean;
  canRedo: boolean;
}

/** A plot being drawn: how many corners are placed, and whether an undone corner can come back. */
export interface DrawingState {
  corners: number;
  canRedo: boolean;
  /**
   * Area inside the corners placed, m², as Finish plot would close them. Left out while there is none: under 3
   * corners, or when the closing side would cross the plot.
   */
  areaM2?: number;
}

const sameDrawing = (a: DrawingState | null, b: DrawingState | null) =>
  a === b || (a !== null && b !== null && a.corners === b.corners && a.canRedo === b.canRedo && a.areaM2 === b.areaM2);

/**
 * What undo and redo bring back: the user's inputs. Not the view (the selected design, Mark roads, the camera,
 * the envelope switches) and not the site data.
 */
interface Inputs {
  plot: LonLat[] | null;
  roadEdges: RoadEdgeState[];
  type: BuildingType;
  disabledRules: RuleId[];
  floorsOverride: { A?: number; B?: number };
}

const inputsOf = ({ plot, roadEdges, type, disabledRules, floorsOverride }: SiteState): Inputs => ({
  plot,
  roadEdges,
  type,
  disabledRules,
  floorsOverride,
});

/** By value: a setter can make a new array with the same content, which is no change to undo. */
const sameInputs = (a: Inputs, b: Inputs) => JSON.stringify(a) === JSON.stringify(b);

export interface RoadEdgeOptions {
  roadName?: string;
  /** A width given here is the user's: widthSource becomes 'user' and the width stays when the plot moves. */
  widthM?: number | null;
}

export interface SiteStore {
  getState(): SiteState;
  subscribe(listener: () => void): () => void;
  /**
   * The plot's corners. An edit (a corner dragged, added or removed) keeps the road edges, following the corners.
   * A new plot (fresh, or after none) starts with no road edges and the tool's floor counts.
   */
  setPlot(ring: LonLat[] | null, opts?: { fresh?: boolean }): void;
  /** Remove the plot and its road edges, in one undoable step. */
  clearPlot(): void;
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
  /** A plot drawing starts, changes (a corner placed or undone) or ends (null). View state: no step, no compute. */
  setDrawing(drawing: DrawingState | null): void;
  /**
   * Undo the last input change: the plot, road edges, type, rules and floors come back exactly as they were. Not
   * while a plot is drawn (undo then means undo corner) or a drag or group is open.
   */
  undo(): void;
  redo(): void;
  /** Every input change inside fn makes one undo step (a demo: the plot, its road edges, type and rules). */
  group<T>(fn: () => T): T;
  /**
   * A pointer is pressed on the map (true) or let go (false). The input changes in between make one undo step:
   * one per corner drag, midpoint drag or right-click removal, however many mouse moves it took.
   */
  setGesture(on: boolean): void;
  /** The user left a text field: its next edit is a new undo step, not part of the last one (S11 W3). */
  endEdit(): void;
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
  drawing: null,
  canUndo: false,
  canRedo: false,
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
  const history = createHistory<Inputs>();
  // An open group (a demo load, a pointer gesture) and the inputs from before it.
  let groupDepth = 0;
  let groupBefore: Inputs | null = null;
  let gesture = false;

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

  const historyFlags = () => ({ canUndo: history.canUndo(), canRedo: history.canRedo() });

  /**
   * An input change: applied at once, like set, and one undo step unless a group is open (the group makes the
   * step when it closes). A change that leaves the inputs as they were makes no step. Consecutive changes with
   * the same key (typing in one field) make one step.
   */
  function input(changes: Partial<SiteState>, key?: string) {
    const before = inputsOf(state);
    const next = { ...state, ...changes };
    if (groupDepth === 0 && !sameInputs(before, inputsOf(next))) {
      history.push(before, key);
      Object.assign(next, historyFlags());
    }
    state = next;
    set({});
  }

  function openGroup() {
    if (groupDepth++ === 0) groupBefore = inputsOf(state);
  }

  function closeGroup() {
    if (groupDepth === 0 || --groupDepth > 0) return;
    const before = groupBefore!;
    groupBefore = null;
    if (sameInputs(before, inputsOf(state))) return;
    history.push(before);
    state = { ...state, ...historyFlags() };
    notify();
  }

  /** Undo or redo: the inputs as they were, exactly (no road edge remap), and a recompute. */
  function restore(inputs: Inputs) {
    set({ ...inputs, roadMode: inputs.plot ? state.roadMode : false, plotError: null, ...historyFlags() });
  }

  /** Undo and redo wait for a drag or a group to end, and do not act on inputs while a plot is drawn. */
  const busy = () => groupDepth > 0 || state.dragging || state.drawing !== null;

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

    setPlot(ring, { fresh = false } = {}) {
      const prev = state.plot;
      const edit = Boolean(ring && prev && !fresh);
      // A new plot starts with no road edges; an edited one keeps them, following its corners.
      const roadEdges = edit ? remapRoadEdges(prev!, ring!, state.roadEdges) : [];
      // A new plot also starts from the tool's floor counts, and with corner editing on.
      const floorsOverride = edit ? state.floorsOverride : {};
      input({ plot: ring, roadEdges, floorsOverride, roadMode: edit ? state.roadMode : false });
    },

    clearPlot: () => input({ plot: null, roadEdges: [], floorsOverride: {}, roadMode: false, plotError: null }),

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
      // Typing in a road's name or width field is one undo step per field, not one per key.
      const field = typeof opts.roadName === 'string' ? 'name' : opts.widthM !== undefined ? 'width' : null;
      input({ roadEdges: withEdge(state.roadEdges, edge) }, field ? `road-${field}-${edgeIndex}` : undefined);
    },

    removeRoadEdge(edgeIndex) {
      input({ roadEdges: state.roadEdges.filter((e) => e.edgeIndex !== edgeIndex) });
    },

    clearRoadEdges: () => input({ roadEdges: [] }),

    // Floor heights differ by type, so a floor count set for one type does not carry over to another.
    setType: (type) => {
      if (type !== state.type) input({ type, floorsOverride: {} });
    },

    setFloors(design, floors) {
      const n = floors === null || !Number.isFinite(floors) ? undefined : Math.max(1, Math.round(floors));
      if (n !== state.floorsOverride[design]) input({ floorsOverride: { ...state.floorsOverride, [design]: n } });
    },

    selectDesign(selectedDesign) {
      if (selectedDesign !== state.selectedDesign) set({ selectedDesign });
    },

    setDisabledRules: (ids) => input({ disabledRules: [...new Set(ids)] }),

    toggleRule(id) {
      const off = state.disabledRules.includes(id);
      input({ disabledRules: off ? state.disabledRules.filter((r) => r !== id) : [...state.disabledRules, id] });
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

    setDrawing(drawing) {
      if (sameDrawing(state.drawing, drawing)) return;
      state = { ...state, drawing };
      notify();
    },

    undo() {
      if (busy()) return;
      const prev = history.undo(inputsOf(state));
      if (prev) restore(prev);
    },

    redo() {
      if (busy()) return;
      const next = history.redo(inputsOf(state));
      if (next) restore(next);
    },

    group(fn) {
      openGroup();
      try {
        return fn();
      } finally {
        closeGroup();
      }
    },

    setGesture(on) {
      if (on === gesture) return;
      gesture = on;
      if (on) openGroup();
      else closeGroup();
    },

    endEdit: () => history.seal(),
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
  /** A plot being drawn, and the undo and redo buttons (S11). */
  drawing: DrawingState | null;
  canUndo: boolean;
  canRedo: boolean;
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
    drawing: s.drawing,
    canUndo: s.canUndo,
    canRedo: s.canRedo,
  };
}
