/** Colours shared by the map layers and the panel legend. */
export const COLOURS = {
  ordinary: '#12b886',
  highRise: '#7048e8',
  massing: '#f59f00',
  beyondEnvelope: '#e03131',
  roadEdge: '#1971c2',
  /** The road names: darker than the line, to read over the massing and the buildings. */
  roadLabel: '#0b4a86',
  /** The plot edge a click would mark or unmark: a lighter --primary, so the road line stands out on it. */
  edgeHot: '#4d8dff',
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

/**
 * The envelopes' edge rims (src/map/envelopeEdges.ts), solid, in each envelope's own hue: darker over the light
 * standard map, lighter over the darker photoreal imagery, so the edge stands out from what is behind it.
 */
export const EDGE_COLOURS = {
  ordinary: '#087f5b',
  highRise: '#5f3dc4',
} as const;

export const PHOTOREAL_EDGE_COLOURS = {
  ordinary: '#63ffd2',
  highRise: '#d9a6ff',
} as const;
