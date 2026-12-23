// Map layers for the site: context buildings, zone, stations, road edges and the stepped envelope.
import {
  LngLatBounds,
  Marker,
  type AddLayerObject,
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type PositionAnchor,
} from 'maplibre-gl';
import { toLonLatMultiPolygon } from '../core/envelope';
import { localProjection, type LonLat } from '../core/geo/projection';
import type { EnvelopeKind, SiteResult } from '../core/types';
import type { RoadEdgeState } from '../state/roadEdges';
import type { SiteData } from '../state/siteData';
import type { SiteState } from '../state/store';
import { COLOURS, EDGE_COLOURS, PHOTOREAL_COLOURS, PHOTOREAL_EDGE_COLOURS } from './colours';
import { createDesignLayer, type MassingFloor } from './designLayer';
import { envelopeEdges, MAIN_CONTOUR_M } from './envelopeEdges';
import { buildingsOnPlot } from './hiddenBuildings';
import { COMPACT_QUERY, SIDE_QUERY } from '../ui/layout';

type FC = GeoJSON.FeatureCollection;
const EMPTY: FC = { type: 'FeatureCollection', features: [] };

const ENVELOPE_LAYER: Record<EnvelopeKind, string> = {
  ordinary: 'site-envelope-ordinary',
  highRise: 'site-envelope-highrise',
};

/** Each envelope's edge rims: its footprint and the top edge of each height step (envelopeEdges.ts). */
const EDGE_LAYER: Record<EnvelopeKind, string> = {
  ordinary: 'site-envelope-ordinary-edge',
  highRise: 'site-envelope-highrise-edge',
};

/** An envelope's edge pieces: the real edges (contour 0), with all, the main (every 40 m) or none of the contour rings. */
const edgeFilter = (kind: EnvelopeKind, contours: 'all' | 'main' | 'none'): ExpressionSpecification => {
  const ofKind: ExpressionSpecification = ['==', ['get', 'kind'], kind];
  if (contours === 'all') return ofKind;
  return ['all', ofKind, ['==', contours === 'main' ? ['%', ['get', 'contour'], MAIN_CONTOUR_M] : ['get', 'contour'], 0]];
};

/** The base style's places of interest: shops, restaurants, offices. Its stations (poi_transit) are not among them. */
const PLACE_LAYERS = ['poi_r1', 'poi_r7', 'poi_r20'] as const;

/** The Overture context buildings, estimated and real heights (hidden in the photoreal view). */
export const CONTEXT_BUILDING_LAYERS = ['site-buildings-est', 'site-buildings-real'] as const;
const [BUILDINGS_EST, BUILDINGS_REAL] = CONTEXT_BUILDING_LAYERS;

interface EnvelopeLook {
  colour: Record<EnvelopeKind, string>;
  /** The solid edge rims. */
  edge: Record<EnvelopeKind, string>;
  /** With no design drawn. */
  opacity: Record<EnvelopeKind, number>;
  /**
   * With a design drawn inside: a faint wash on the envelope it comes from, so the massing seen through its faces
   * stays true orange (a stronger tint turned it mustard or yellow-green); the edge rims keep the envelope's shape
   * readable. The other envelope steps back.
   */
  around: number;
  other: number;
  /** fill-extrusion-vertical-gradient; undefined leaves MapLibre's default (on). */
  verticalGradient?: boolean;
}

/** Over the standard light map. */
const STANDARD: EnvelopeLook = {
  colour: { ordinary: COLOURS.ordinary, highRise: COLOURS.highRise },
  edge: { ...EDGE_COLOURS },
  opacity: { ordinary: 0.45, highRise: 0.35 },
  around: 0.1,
  other: 0.08,
};

/**
 * Over Google's photoreal tiles: busy imagery swallows light, faint faces, so deeper colours, more opacity (the
 * envelope a design is not in included), flat walls (no darkening toward the ground, where the imagery is busiest)
 * and light edge rims. With a design drawn, the washes drop so the massing reads true orange: the rims carry the shape.
 */
const PHOTOREAL: EnvelopeLook = {
  colour: { ...PHOTOREAL_COLOURS },
  edge: { ...PHOTOREAL_EDGE_COLOURS },
  opacity: { ordinary: 0.55, highRise: 0.5 },
  around: 0.12,
  other: 0.2,
  verticalGradient: false,
};

export interface SiteLayers {
  /** The design floors drawn in the current view. */
  massing(): MassingFloor[];
  update(state: SiteState): void;
  setEnvelopeVisible(kind: EnvelopeKind, visible: boolean): void;
  /** The envelopes' contour rings (off by default: only the selected design's envelope then has one every 40 m). */
  setContours(on: boolean): void;
  /** The number on every plot edge (off by default). A road edge always keeps its name label. */
  setEdgeNumbers(on: boolean): void;
  /** The base map's places of interest (off by default). Stations stay. */
  setPlaces(on: boolean): void;
  /** The envelopes' paint for the photoreal view (on), or the standard paint back, exactly (off). */
  setPhotoreal(on: boolean): void;
  /** Move the camera onto the plot, pitched, with room for the side panel and the results card. */
  focus(ring: LonLat[], bearing?: number): void;
  /** Fit the plot in view as focus does, keeping the tilt and bearing, animated (Back to plot, S12). */
  fitPlot(ring: LonLat[]): void;
  /** On a phone: when the strip, the sheet or the attribution covers a corner, move the plot clear of them, at once. */
  uncoverPlot(ring: LonLat[]): void;
  /**
   * Highlight and name one plot edge, or none (null): the one under the pointer in Mark roads mode (action: its tag
   * says what a click does), or the one whose number in Edit road is pointed at or focused. Does nothing when neither changed.
   */
  setHotEdge(edgeIndex: number | null, action?: boolean): void;
  /** Place the edge labels again for the current camera (after a zoom, rotation or pitch). */
  placeLabels(): void;
}

/** The envelopes' bands, or their edge rims (edges), one feature each, with kind, base and top. */
function envelopeFeatures(result: SiteResult | null, edges = false): FC {
  if (!result) return EMPTY;
  const features: GeoJSON.Feature[] = [];
  for (const env of [result.envelope.ordinary, result.envelope.highRise]) {
    for (const piece of edges ? envelopeEdges(env.bands) : env.bands) {
      if (!piece.polygon.length) continue;
      features.push({
        type: 'Feature',
        properties: { kind: env.kind, base: piece.baseM, top: piece.topM, contour: 'contourM' in piece ? piece.contourM : 0 },
        geometry: { type: 'MultiPolygon', coordinates: toLonLatMultiPolygon(piece.polygon, result.site.origin) },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

/** Signed planar area of a lon/lat ring: > 0 when it runs counter-clockwise. */
function signedArea(ring: LonLat[]): number {
  let a2 = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    a2 += x1 * y2 - x2 * y1;
  }
  return a2 / 2;
}

type Px = [number, number];

/**
 * Where an edge label goes: at the edge midpoint, pushed out of the plot along the edge's outward normal as it looks
 * on screen, anchored on the side facing the plot. Measured in pixels, so the label clears the midpoint and corner
 * handles at every zoom (S5 W4).
 */
export function labelPlacement([dx, dy]: Px, ems = 1.3): { anchor: PositionAnchor; offset: Px } {
  const len = Math.hypot(dx, dy);
  const [ux, uy] = len > 1e-9 ? [dx / len, dy / len] : [0, -1];
  const ax = Math.abs(ux) > 0.38 ? (ux > 0 ? 'left' : 'right') : '';
  const ay = Math.abs(uy) > 0.38 ? (uy > 0 ? 'top' : 'bottom') : '';
  const anchor = (ay && ax ? `${ay}-${ax}` : ay || ax || 'center') as PositionAnchor;
  return { anchor, offset: [Number((ux * ems).toFixed(2)), Number((uy * ems).toFixed(2))] };
}

const ROAD_LABEL_PX = 13;
const NUMBER_LABEL_PX = 12;
/** text-max-width of the edge labels, in ems: a longer one wraps. */
const LABEL_MAX_EMS = 24;

type Box = [left: number, top: number, right: number, bottom: number];
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** About where a label is on screen: 0.6 em a character, a little over the map font's average. */
function labelBox([x, y]: Px, text: string, size: number, { anchor, offset }: ReturnType<typeof labelPlacement>): Box {
  const ems = text.length * 0.6;
  const w = Math.min(ems, LABEL_MAX_EMS) * size;
  const h = Math.ceil(ems / LABEL_MAX_EMS) * 1.2 * size;
  const left = x + offset[0] * size - (anchor.endsWith('left') ? 0 : anchor.endsWith('right') ? w : w / 2);
  const top = y + offset[1] * size - (anchor.startsWith('top') ? 0 : anchor.startsWith('bottom') ? h : h / 2);
  return [left, top, left + w, top + h];
}

/**
 * The placement of each label, in the order given: the first keeps its place, a later one that would cover an earlier
 * one goes further out from its edge (two roads at a corner). With no free place it stays by its edge.
 */
export function placeEdgeLabels(labels: { at: Px; out: Px; text: string; size: number }[]) {
  const taken: Box[] = [];
  return labels.map(({ at, out, text, size }) => {
    const tries = [1.3, 2.7, 4.1, 5.5, 6.9].map((ems) => {
      const placement = labelPlacement(out, ems);
      return { placement, box: labelBox(at, text, size, placement) };
    });
    const { placement, box } = tries.find((t) => !taken.some((b) => overlaps(b, t.box))) ?? tries[0];
    taken.push(box);
    return placement;
  });
}

const roadLabel = (road: RoadEdgeState) =>
  `${road.roadName || 'road'} · ${road.widthM === null ? 'width missing' : `${road.widthM} m`}`;

function edgeFeatures(
  plot: LonLat[] | null,
  roadEdges: readonly RoadEdgeState[],
  project: (p: LonLat) => Px,
  numbers: boolean,
): { lines: FC; labels: GeoJSON.FeatureCollection<GeoJSON.Point> } {
  if (!plot || plot.length < 3) return { lines: EMPTY, labels: { type: 'FeatureCollection', features: [] } };
  const ccw = signedArea(plot) > 0;
  const roads = new Map(roadEdges.map((e) => [e.edgeIndex, e]));
  const lines: GeoJSON.Feature[] = [];
  const labels: { edgeIndex: number; road: boolean; mid: LonLat; at: Px; out: Px; text: string; size: number }[] = [];
  plot.forEach((a, i) => {
    const b = plot[(i + 1) % plot.length];
    const road = roads.get(i);
    if (road) {
      lines.push({
        type: 'Feature',
        properties: { edgeIndex: i },
        geometry: { type: 'LineString', coordinates: [a, b] },
      });
    }
    if (!road && !numbers) return;
    const mid: LonLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const { toXY, toLonLat } = localProjection(mid);
    const [dx, dy] = toXY(b);
    const len = Math.hypot(dx, dy) || 1;
    const out: [number, number] = ccw ? [dy / len, -dx / len] : [-dy / len, dx / len];
    const [mx, my] = project(mid);
    const [ox, oy] = project(toLonLat(out));
    labels.push({
      edgeIndex: i,
      road: Boolean(road),
      mid,
      at: [mx, my],
      out: [ox - mx, oy - my],
      text: [numbers ? `${i + 1}` : '', road ? roadLabel(road) : ''].filter(Boolean).join(' '),
      size: road ? ROAD_LABEL_PX : NUMBER_LABEL_PX,
    });
  });
  // The road names choose their place first, the bare numbers go around them.
  labels.sort((a, b) => Number(b.road) - Number(a.road));
  const placements = placeEdgeLabels(labels);
  return {
    lines: { type: 'FeatureCollection', features: lines },
    labels: {
      type: 'FeatureCollection',
      features: labels.map(({ edgeIndex, road, text, mid }, k) => ({
        type: 'Feature',
        properties: { edgeIndex, road, text, ...placements[k] },
        geometry: { type: 'Point', coordinates: mid },
      })),
    },
  };
}

function stationPoints(data: SiteData): FC {
  return {
    type: 'FeatureCollection',
    features: data.stations.map((s) => ({
      type: 'Feature',
      properties: { label: `${s.properties.network} ${s.properties.name}`, network: s.properties.network },
      geometry: { type: 'Point', coordinates: s.properties.node },
    })),
  };
}

function stationPlatforms(data: SiteData): FC {
  return {
    type: 'FeatureCollection',
    features: data.stations.filter((s) => s.geometry.type !== 'Point') as GeoJSON.Feature[],
  };
}

/** Room around a plot corner that a finger must reach (CSS px). */
const CORNER_PX = 12;

/**
 * Room around the plot in the phone layout (S12), from where the panels are on screen: the sheet at the foot (or
 * at the side, on a phone held sideways), the map controls on the right, the zone banner and results at the top.
 */
function compactPadding(w: number, h: number) {
  const panel = document.querySelector('.panel')?.getBoundingClientRect();
  const topStack = document.querySelector('.map-top')?.getBoundingClientRect().bottom ?? 0;
  const side = window.matchMedia(SIDE_QUERY).matches;
  const pad = side
    ? { top: Math.max(topStack + 12, Math.round(h * 0.3)), bottom: 40, left: (panel?.right ?? 0) + 16, right: 160 }
    : { top: Math.max(topStack + 12, Math.round(h * 0.35)), bottom: h - (panel?.top ?? h) + 16, left: 16, right: 104 };
  // MapLibre refuses a padding that leaves no room; the plot then gets at least 80 px each way.
  pad.top = Math.max(8, Math.min(pad.top, h - 80 - pad.bottom));
  pad.left = Math.max(8, Math.min(pad.left, w - 80 - pad.right));
  return pad;
}

/** Adds the site layers. Call after the style has loaded and terra-draw has started. */
export function createSiteLayers(map: MapLibreMap): SiteLayers {
  // The base style's own 3D buildings would draw the city twice: hide them.
  const styleLayers = map.getStyle().layers;
  for (const layer of styleLayers) {
    if (layer.type === 'fill-extrusion') map.setLayoutProperty(layer.id, 'visibility', 'none');
  }
  // Use a plain font the style already loads, so the glyphs come from the same tile server.
  const fonts = styleLayers
    .map((l) => (l.layout as Record<string, unknown> | undefined)?.['text-font'])
    .filter((f): f is string[] => Array.isArray(f) && f.every((x) => typeof x === 'string'));
  const font = fonts.find((f) => f.some((x) => /regular/i.test(x))) ?? fonts[0] ?? ['Noto Sans Regular'];
  // terra-draw's layers (prefix td-): the plot fill stays under the extrusions, its outline above them, and
  // its corner handles on top of everything.
  const td = styleLayers.filter((l) => l.id.startsWith('td-'));
  const groundBefore = td.find((l) => l.type !== 'fill')?.id;
  const topBefore = td.find((l) => l.type === 'circle')?.id;

  for (const id of ['site-buildings', 'site-zone', 'site-platforms', 'site-stations', 'site-envelope', 'site-envelope-edges', 'site-edges', 'site-edge-hot', 'site-edge-labels']) {
    map.addSource(id, { type: 'geojson', data: EMPTY });
  }

  const add = (layer: AddLayerObject) =>
    map.addLayer(layer, layer.type === 'fill-extrusion' || layer.type === 'fill' || layer.id === 'site-zone-line' ? groundBefore : topBefore);
  const notHidden = (ids: string[]): ExpressionSpecification => ['!', ['in', ['get', 'id'], ['literal', ids]]];
  const real: ExpressionSpecification = ['==', ['get', 'height_source'], 'height'];
  const estimated: ExpressionSpecification = ['!=', ['get', 'height_source'], 'height'];
  const buildingPaint = (colour: string, opacity: number) => ({
    'fill-extrusion-color': colour,
    'fill-extrusion-height': ['get', 'height_m'] as ExpressionSpecification,
    'fill-extrusion-base': 0,
    'fill-extrusion-opacity': opacity,
  });

  // Estimated heights (floors x 3 m, or the 9 m default) are drawn lighter than real ones.
  add({ id: BUILDINGS_EST, type: 'fill-extrusion', source: 'site-buildings', filter: estimated, paint: buildingPaint(COLOURS.buildingEstimated, 0.75) });
  add({ id: BUILDINGS_REAL, type: 'fill-extrusion', source: 'site-buildings', filter: real, paint: buildingPaint(COLOURS.building, 0.95) });
  add({
    id: 'site-zone-line',
    type: 'line',
    source: 'site-zone',
    paint: { 'line-color': COLOURS.zone, 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
  });
  add({ id: 'site-platforms', type: 'fill', source: 'site-platforms', paint: { 'fill-color': '#495057', 'fill-opacity': 0.8 } });
  add({
    id: 'site-station-points',
    type: 'circle',
    source: 'site-stations',
    paint: {
      'circle-radius': 6,
      'circle-color': ['match', ['get', 'network'], 'BTS', COLOURS.bts, COLOURS.mrt],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  });
  add({
    id: 'site-station-labels',
    type: 'symbol',
    source: 'site-stations',
    layout: { 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 13, 'text-offset': [0, 1.3], 'text-anchor': 'top' },
    paint: { 'text-color': '#1c2430', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  });
  // Under the envelopes, so their translucent faces are drawn over the solid floors inside them.
  const designs = createDesignLayer(map, add);
  // The edge rims are solid and under the envelopes too: a far edge shows through the near faces, and a near edge,
  // 0.1 m proud of the faces, is in front of them.
  for (const kind of ['ordinary', 'highRise'] as const) {
    add({
      id: EDGE_LAYER[kind],
      type: 'fill-extrusion',
      source: 'site-envelope-edges',
      filter: edgeFilter(kind, 'none'),
      paint: {
        'fill-extrusion-color': STANDARD.edge[kind],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-opacity': 1,
        'fill-extrusion-vertical-gradient': false,
      },
    });
  }
  for (const kind of ['ordinary', 'highRise'] as const) {
    add({
      id: ENVELOPE_LAYER[kind],
      type: 'fill-extrusion',
      source: 'site-envelope',
      filter: ['==', ['get', 'kind'], kind],
      paint: {
        'fill-extrusion-color': STANDARD.colour[kind],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-opacity': STANDARD.opacity[kind],
      },
    });
  }
  // A band under the road line, so a marked edge under the pointer still shows that it is one.
  add({
    id: 'site-edge-hot',
    type: 'line',
    source: 'site-edge-hot',
    layout: { 'line-cap': 'round', visibility: 'none' },
    paint: { 'line-color': COLOURS.edgeHot, 'line-width': 14 },
  });
  add({
    id: 'site-road-edges',
    type: 'line',
    source: 'site-edges',
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': COLOURS.roadEdge, 'line-width': 7 },
  });
  add({
    id: 'site-edge-labels',
    type: 'symbol',
    source: 'site-edge-labels',
    layout: {
      'text-field': ['get', 'text'],
      'text-font': font,
      'text-size': ['case', ['get', 'road'], ROAD_LABEL_PX, NUMBER_LABEL_PX],
      'text-anchor': ['get', 'anchor'],
      'text-offset': ['get', 'offset'],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'text-max-width': LABEL_MAX_EMS,
    },
    paint: {
      'text-color': ['case', ['get', 'road'], COLOURS.roadLabel, '#495057'],
      'text-halo-color': '#ffffff',
      // As wide as MapLibre draws at these sizes: a label at a rear edge can lie over the massing (narrow soi demo).
      'text-halo-width': 3,
    },
  });

  const source = (id: string) => map.getSource(id) as GeoJSONSource;
  let last: Pick<SiteState, 'data' | 'plot' | 'roadEdges' | 'result' | 'selectedDesign' | 'designsStale'> = {
    data: null,
    plot: null,
    roadEdges: [],
    result: null,
    selectedDesign: 'A',
    designsStale: false,
  };
  let hiddenKey = '';
  let look = STANDARD;
  let edgeNumbers = false;
  let places = false;
  const showPlaces = () => {
    // The photoreal view hides the whole base map, places included (photoreal.ts).
    const visibility = places && look !== PHOTOREAL ? 'visible' : 'none';
    // A layer can be missing: the base map comes from another server.
    for (const id of PLACE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
  };
  showPlaces();
  /** The envelope the drawn design comes from, or null with no design drawn. */
  let around: EnvelopeKind | null = null;
  let contours = false;
  /** The selected design's envelope: the one that keeps its main contour rings. */
  let selected: EnvelopeKind | null = null;
  const filterEdges = () => {
    for (const kind of ['ordinary', 'highRise'] as const)
      map.setFilter(EDGE_LAYER[kind], edgeFilter(kind, contours ? 'all' : kind === selected ? 'main' : 'none'));
  };
  const paintEnvelopes = () => {
    for (const kind of ['ordinary', 'highRise'] as const) {
      const id = ENVELOPE_LAYER[kind];
      map.setPaintProperty(id, 'fill-extrusion-color', look.colour[kind]);
      map.setPaintProperty(id, 'fill-extrusion-opacity', around === null ? look.opacity[kind] : around === kind ? look.around : look.other);
      map.setPaintProperty(id, 'fill-extrusion-vertical-gradient', look.verticalGradient);
      map.setPaintProperty(EDGE_LAYER[kind], 'fill-extrusion-color', look.edge[kind]);
    }
  };
  const project = (p: LonLat): Px => {
    const { x, y } = map.project(p);
    return [x, y];
  };
  /** The edge highlighted now, and whether its tag says what a click does. */
  let hot: { edge: number; action: boolean } | null = null;
  let tag: Marker | null = null;
  const setEdges = (plot: LonLat[] | null, roadEdges: readonly RoadEdgeState[]) => {
    // The tag of the highlighted edge lies over its label, so every edge needs a place then.
    const { lines, labels } = edgeFeatures(plot, roadEdges, project, edgeNumbers || hot !== null);
    source('site-edges').setData(lines);
    source('site-edge-labels').setData(labels);
    tag?.remove();
    tag = null;
    const label = hot && labels.features.find((f) => f.properties!.edgeIndex === hot!.edge);
    if (!hot || !label || !plot) return;
    const { edge, action } = hot;
    source('site-edge-hot').setData({ type: 'LineString', coordinates: [plot[edge], plot[(edge + 1) % plot.length]] });
    const road = roadEdges.find((e) => e.edgeIndex === edge);
    const element = document.createElement('div');
    element.className = 'edge-tag';
    element.dataset.testid = 'edge-tag';
    element.setAttribute('aria-hidden', 'true'); // the edge's button and fields in Edit road say the same
    const name = document.createElement('strong');
    name.textContent = `Edge ${edge + 1}${road ? ` · ${roadLabel(road)}` : ''}`;
    element.append(name);
    if (action) element.append(road ? 'Click to unmark this road' : 'Click to mark as a road');
    const { anchor, offset } = label.properties as { anchor: PositionAnchor; offset: Px };
    const size = road ? ROAD_LABEL_PX : NUMBER_LABEL_PX;
    tag = new Marker({ element, anchor, offset: [offset[0] * size, offset[1] * size] })
      .setLngLat(label.geometry.coordinates as LonLat)
      .addTo(map);
  };

  /** The camera that fits the plot, with room above it for a tall envelope and clear of the panels. */
  function plotCamera(ring: LonLat[], bearing: number) {
    if (ring.length < 3) return undefined;
    const bounds = ring.reduce((b, p) => b.extend(p), new LngLatBounds(ring[0], ring[0]));
    // The big top padding puts the plot low in the view, leaving room above it for a tall envelope; the side
    // paddings keep it clear of the panel (left) and the View menu (right). They also put the plot left of the centre
    // of the open map: moved to the centre, the narrow soi demo's plot is half hidden by a tall neighbour.
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const padding = window.matchMedia(COMPACT_QUERY).matches
      ? compactPadding(w, h)
      : { top: Math.round(h * 0.53), bottom: 60, left: 420, right: Math.min(360, Math.max(120, w - 420 - 400)) };
    return map.cameraForBounds(bounds, { padding, bearing, maxZoom: 17.7 });
  }

  return {
    update(state) {
      if (state.data && state.data !== last.data) {
        source('site-buildings').setData(state.data.buildings as unknown as FC);
        source('site-zone').setData(state.data.zone as unknown as GeoJSON.Feature);
        source('site-platforms').setData(stationPlatforms(state.data));
        source('site-stations').setData(stationPoints(state.data));
      }
      if (state.plot !== last.plot || state.roadEdges !== last.roadEdges) setEdges(state.plot, state.roadEdges);
      if (state.data && (state.plot !== last.plot || state.data !== last.data)) {
        const hidden = buildingsOnPlot(state.data.buildings, state.plot);
        const key = hidden.join(',');
        // A filter change re-lays the buildings out, so only do it when the set changes.
        if (key !== hiddenKey) {
          hiddenKey = key;
          map.setFilter(BUILDINGS_EST, ['all', estimated, notHidden(hidden)]);
          map.setFilter(BUILDINGS_REAL, ['all', real, notHidden(hidden)]);
        }
      }
      if (state.result !== last.result) {
        source('site-envelope').setData(envelopeFeatures(state.result));
        source('site-envelope-edges').setData(envelopeFeatures(state.result, true));
      }
      if (
        state.result !== last.result ||
        state.selectedDesign !== last.selectedDesign ||
        state.designsStale !== last.designsStale
      ) {
        // Stale designs (mid-drag on a slow plot) are not drawn: they would stand on the plot's old shape.
        around = designs.update(state.designsStale ? null : state.result, state.selectedDesign);
        // Not on stale designs (null): a slow drag would filter the rings out and in again.
        if (around !== null && around !== selected) {
          selected = around;
          filterEdges();
        }
        paintEnvelopes();
      }
      last = state;
    },

    setPhotoreal(on) {
      look = on ? PHOTOREAL : STANDARD;
      paintEnvelopes();
      showPlaces();
    },

    setEnvelopeVisible(kind, visible) {
      for (const id of [ENVELOPE_LAYER[kind], EDGE_LAYER[kind]]) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    },

    setContours(on) {
      contours = on;
      filterEdges();
    },

    setEdgeNumbers(on) {
      if (on === edgeNumbers) return;
      edgeNumbers = on;
      setEdges(last.plot, last.roadEdges);
    },

    setPlaces(on) {
      places = on;
      showPlaces();
    },

    setHotEdge(edge, action = false) {
      if (edge === (hot?.edge ?? null) && (edge === null || action === hot!.action)) return;
      if ((edge === null) !== (hot === null)) map.setLayoutProperty('site-edge-hot', 'visibility', edge === null ? 'none' : 'visible');
      hot = edge === null ? null : { edge, action };
      setEdges(last.plot, last.roadEdges);
    },

    massing: designs.drawn,

    placeLabels() {
      setEdges(last.plot, last.roadEdges);
    },

    focus(ring, bearing = map.getBearing()) {
      const camera = plotCamera(ring, bearing);
      if (camera) map.jumpTo({ ...camera, pitch: 50 });
    },

    uncoverPlot(ring) {
      const canvas = map.getContainer().getBoundingClientRect();
      const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
      const side = window.matchMedia(SIDE_QUERY).matches;
      const sheet = box('.panel');
      const free = {
        top: (box('.map-top')?.bottom ?? canvas.top) + CORNER_PX,
        // The attribution sits on the sheet, or at the foot of the map beside it. It gets there a frame after the sheet
        // changes, so only its height is read.
        bottom: (side ? canvas.bottom : (sheet?.top ?? canvas.bottom)) - (box('.maplibregl-ctrl-attrib')?.height ?? 0) - CORNER_PX,
        left: (side ? (sheet?.right ?? canvas.left) : canvas.left) + CORNER_PX,
        right: canvas.right - CORNER_PX,
      };
      const spread = () => {
        const px = ring.map(project);
        const xs = px.map(([x]) => x + canvas.left);
        const ys = px.map(([, y]) => y + canvas.top);
        return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
      };
      const shift = (lo: number, hi: number, min: number, max: number) => (lo < min ? lo - min : hi > max ? hi - max : 0);
      // The least move that clears it. A tilted plot changes shape a little as it moves, so look again after each.
      for (let i = 0; i < 4; i++) {
        let now = spread();
        // Too big for the free part: zoom out first. Tilt and bearing stay.
        const fit = Math.min((free.right - free.left) / (now.right - now.left), (free.bottom - free.top) / (now.bottom - now.top));
        if (fit > 0 && fit < 1) {
          map.jumpTo({ zoom: map.getZoom() + Math.log2(fit * 0.95) });
          now = spread();
        }
        const by: Px = [shift(now.left, now.right, free.left, free.right), shift(now.top, now.bottom, free.top, free.bottom)];
        if (Math.hypot(...by) < 0.5) return;
        map.panBy(by, { duration: 0 });
      }
    },

    fitPlot(ring) {
      const camera = plotCamera(ring, map.getBearing());
      if (camera) map.easeTo({ ...camera, pitch: map.getPitch(), duration: 500 });
    },
  };
}
