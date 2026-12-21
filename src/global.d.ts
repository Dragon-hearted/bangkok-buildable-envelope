export {};

declare global {
  interface Window {
    /** Test hook, present once the map is ready. */
    __site?: {
      setPlot(ring: [number, number][]): void;
      getPlot(): [number, number][] | null;
    };
  }
}
