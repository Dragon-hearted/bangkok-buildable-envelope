import type { RuleId } from './core/rules/data';
import type { BuildingType, DesignId } from './core/types';
import type { MassingFloor } from './map/designLayer';
import type { DemoId } from './state/demoPlots';
import type { ResultSummary, RoadEdgeOptions } from './state/store';

export {};

declare global {
  interface Window {
    /** Test hook, present once the map is ready. */
    __site?: {
      /** Set the plot as if drawn (refused with the plot error shown, like a drawn one), and focus the camera on it. */
      setPlot(ring: [number, number][]): void;
      /** What the demo plot button does: the plot, its road edges (from the map data) and its building type. */
      loadDemo(id: DemoId): void;
      getPlot(): [number, number][] | null;
      /** Mark edge i (0-based) as a road, pre-filled from the map data; opts override the name or width. */
      setRoadEdge(edgeIndex: number, opts?: RoadEdgeOptions): void;
      clearRoadEdges(): void;
      setType(type: BuildingType): void;
      setDisabledRules(ids: RuleId[]): void;
      /** Force a design's floor count, or null for the tool's count. */
      setFloors(design: DesignId, n: number | null): void;
      selectDesign(id: DesignId): void;
      /** The design floors rendered on the map now. */
      getMassing(): MassingFloor[];
      /** Runs any pending recompute, then returns a JSON-safe summary. */
      getResult(): ResultSummary;
      /** compute() durations in ms since the last call, one per recompute; the list is emptied. */
      takeComputeTimes(): number[];
      /** Page coordinates of a lon/lat point on the map. */
      toScreen(p: [number, number]): [number, number];
      /** Resolves when the map has drawn the latest state and nothing is still loading. */
      whenIdle(): Promise<void>;
    };
  }
}
