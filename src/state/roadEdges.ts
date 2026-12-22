// Road edges as the user marks them, and how they follow the plot when corners are added or removed.
import type { LonLat } from '../core/geo/projection';
import type { RoadEdgeInput, WidthSource } from '../core/types';
import type { RoadEstimate } from './nearestRoad';

export interface RoadEdgeState {
  /** Edge i runs from plot[i] to plot[i + 1]; the last edge closes the ring. */
  edgeIndex: number;
  roadName: string;
  /** Right of way in metres, or null when it is missing (no road within 30 m and nothing entered). */
  widthM: number | null;
  widthSource: WidthSource;
  /** What the map data says for the edge where it is now, or null if no road is within 30 m. */
  estimate: RoadEstimate | null;
  /** The user typed the width: it is kept when the plot moves. Otherwise the width follows the estimate. */
  userWidth: boolean;
  /** The user typed the name: it is kept when the plot moves. */
  userName: boolean;
}

/**
 * The edge with a new estimate (the edge was marked, or the plot moved). An edge whose width the user typed
 * keeps its width and name: only the estimate shown beside it changes. Otherwise the width and name (unless
 * typed) follow the estimate, and the width becomes missing when no road is within 30 m.
 */
export function withEstimate(edge: RoadEdgeState, estimate: RoadEstimate | null): RoadEdgeState {
  const next: RoadEdgeState = { ...edge, estimate };
  if (!edge.userName && !edge.userWidth) next.roadName = estimate?.name ?? '';
  if (!edge.userWidth) {
    next.widthM = estimate?.widthM ?? null;
    // A missing width has to come from the user.
    next.widthSource = estimate?.source ?? 'user';
  }
  return next;
}

/** A new road edge, pre-filled from the estimate. */
export function roadEdgeFrom(edgeIndex: number, estimate: RoadEstimate | null): RoadEdgeState {
  const blank: RoadEdgeState = {
    edgeIndex,
    roadName: '',
    widthM: null,
    widthSource: 'user',
    estimate: null,
    userWidth: false,
    userName: false,
  };
  return withEstimate(blank, estimate);
}

/** A width the engine can use: finite and above 0. */
export function usableWidth(widthM: number | null): widthM is number {
  return widthM !== null && Number.isFinite(widthM) && widthM > 0;
}

/** The road edges compute() gets: edges with a usable width, by edge index. */
export function toRoadEdgeInputs(edges: readonly RoadEdgeState[]): RoadEdgeInput[] {
  return edges
    .filter((e) => usableWidth(e.widthM))
    .map((e) => ({ edgeIndex: e.edgeIndex, roadName: e.roadName, widthM: e.widthM!, widthSource: e.widthSource }))
    .sort((x, y) => x.edgeIndex - y.edgeIndex);
}

const same = (a: LonLat, b: LonLat) => Math.abs(a[0] - b[0]) < 1e-10 && Math.abs(a[1] - b[1]) < 1e-10;

/**
 * Carry road edges over to a new ring of the same plot. Same corner count (a corner dragged): indices stay.
 * Otherwise an edge follows its two end corners: kept if they are still neighbours, split into two road
 * edges if one corner was added between them, and dropped if an end corner was removed.
 */
export function remapRoadEdges(prev: LonLat[], next: LonLat[], edges: readonly RoadEdgeState[]): RoadEdgeState[] {
  if (!edges.length) return [];
  const m = prev.length;
  const n = next.length;
  if (m === n) return edges.filter((e) => e.edgeIndex < n);

  const out = new Map<number, RoadEdgeState>();
  for (const e of edges) {
    if (e.edgeIndex >= m) continue;
    const a = prev[e.edgeIndex];
    const b = prev[(e.edgeIndex + 1) % m];
    const j = next.findIndex((p) => same(p, a));
    if (j < 0) continue;
    if (same(next[(j + 1) % n], b)) out.set(j, { ...e, edgeIndex: j });
    else if (same(next[(j + 2) % n], b)) {
      out.set(j, { ...e, edgeIndex: j });
      out.set((j + 1) % n, { ...e, edgeIndex: (j + 1) % n });
    }
  }
  return [...out.values()].sort((x, y) => x.edgeIndex - y.edgeIndex);
}
