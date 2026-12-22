/** Colours shared by the map layers and the panel legend. */
export const COLOURS = {
  ordinary: '#12b886',
  highRise: '#7048e8',
  massing: '#f59f00',
  beyondEnvelope: '#e03131',
  roadEdge: '#1971c2',
  zone: '#c2255c',
  bts: '#2f9e44',
  mrt: '#1864ab',
  building: '#ced4da',
  buildingEstimated: '#f8f9fa',
  plot: '#d9480f',
} as const;

/**
 * The envelopes over Google's photoreal tiles (S9): the same hues, deeper and more saturated, so they stand out
 * from busy aerial imagery. The map and the legend both use these while the view is on.
 */
export const PHOTOREAL_COLOURS = {
  ordinary: '#00d9a0',
  highRise: '#a63dff',
} as const;
