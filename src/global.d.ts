import type { RuleId } from './core/rules/data';
import type { BuildingType, DesignId } from './core/types';
import type { Camera } from './map/camera';
import type { MassingFloor } from './map/designLayer';
import type { PhotorealStatus } from './map/photoreal';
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
      /** What the Undo and Redo buttons do (S11): the inputs before or after the last change. */
      undo(): void;
      redo(): void;
      /** The plot being drawn, or null: corners placed, and every point terra-draw holds (null before the first). */
      getDrawing(): { placed: number; points: [number, number][] | null } | null;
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
      /** The camera now (read only, S12): pitch and bearing in degrees, the zoom, the centre, the pitch range. */
      getCamera(): Camera;
      /** Runs any pending recompute, then returns a JSON-safe summary, with the photoreal view's state. */
      getResult(): ResultSummary & { photoreal: PhotorealStatus; photorealAttribution: string };
      /** Turn the photoreal view (Google 3D Tiles) on or off, as the toggle does. Ignored without a key. loadTimeoutMs
       * shortens the 20 s load timeout, for tests. */
      setPhotoreal(on: boolean, options?: { loadTimeoutMs?: number }): void;
      /** Where deck.gl draws a lon/lat point at ground level, in page pixels (compare toScreen); null when off. */
      photorealProject(p: [number, number]): [number, number] | null;
      /** How far each photoreal tile drawn now is lifted to sea level, in metres (31.242 at the site). */
      photorealLift(): number[];
      /** compute() durations in ms since the last call, one per recompute; the list is emptied. */
      takeComputeTimes(): number[];
      /** Page coordinates of a lon/lat point on the map. */
      toScreen(p: [number, number]): [number, number];
      /** Every map layer in drawing order, with its layout visibility (null when unset). */
      getLayers(): { id: string; visibility: string | null }[];
      /** A layer's paint properties, as set (null where the style default applies). */
      getPaint(id: string, properties: string[]): Record<string, unknown>;
      /** Resolves when the map has drawn the latest state and nothing is still loading. */
      whenIdle(): Promise<void>;
    };
  }
}
