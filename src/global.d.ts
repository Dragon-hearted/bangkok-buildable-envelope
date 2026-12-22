import type { RuleId } from './core/rules/data';
import type { BuildingType } from './core/types';
import type { ResultSummary, RoadEdgeOptions } from './state/store';

export {};

declare global {
  interface Window {
    /** Test hook, present once the map is ready. */
    __site?: {
      setPlot(ring: [number, number][]): void;
      getPlot(): [number, number][] | null;
      /** Mark edge i (0-based) as a road, pre-filled from the map data; opts override the name or width. */
      setRoadEdge(edgeIndex: number, opts?: RoadEdgeOptions): void;
      clearRoadEdges(): void;
      setType(type: BuildingType): void;
      setDisabledRules(ids: RuleId[]): void;
      /** Runs any pending recompute, then returns a JSON-safe summary. */
      getResult(): ResultSummary;
      /** Page coordinates of a lon/lat point on the map. */
      toScreen(p: [number, number]): [number, number];
    };
  }
}
