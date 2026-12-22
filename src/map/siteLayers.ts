// Map layers for the site: context buildings, zone, stations, road edges and the stepped envelope.
import {
  LngLatBounds,
  type AddLayerObject,
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import { toLonLatMultiPolygon } from '../core/envelope';
import { localProjection, type LonLat } from '../core/geo/projection';
import type { EnvelopeKind, SiteResult } from '../core/types';
import { pointInRing } from '../state/planar';
import type { RoadEdgeState } from '../state/roadEdges';
import type { SiteData } from '../state/siteData';
import type { SiteState } from '../state/store';
import { COLOURS } from './colours';
import { createDesignLayer, type MassingFloor } from './designLayer';

type FC = GeoJSON.FeatureCollection;
const EMPTY: FC = { type: 'FeatureCollection', features: [] };

const ENVELOPE_LAYER: Record<EnvelopeKind, string> = {
  ordinary: 'site-envelope-ordinary',
  highRise: 'site-envelope-highrise',
};

const ENVELOPE_OPACITY: Record<EnvelopeKind, number> = { ordinary: 0.45, highRise: 0.35 };
/** With a design drawn inside: the envelope it comes from stays readable, the other one steps back. */
const OPACITY_AROUND = 0.22;
const OPACITY_OTHER = 0.08;

export interface SiteLayers {
  /** The design floors drawn in the current view. */
  massing(): MassingFloor[];
  update(state: SiteState): void;
  setEnvelopeVisible(kind: EnvelopeKind, visible: boolean): void;
  /** Move the camera onto the plot, pitched, with room for the side panel. */
  focus(ring: LonLat[]): void;
}

function envelopeFeatures(result: SiteResult | null): FC {
  if (!result) return EMPTY;
  const features: GeoJSON.Feature[] = [];
  for (const env of [result.envelope.ordinary, result.envelope.highRise]) {
    for (const band of env.bands) {
      if (!band.polygon.length) continue;
      features.push({
        type: 'Feature',
        properties: { kind: env.kind, base: band.baseM, top: band.topM },
        geometry: { type: 'MultiPolygon', coordinates: toLonLatMultiPolygon(band.polygon, result.site.origin) },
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

function edgeFeatures(plot: LonLat[] | null, roadEdges: readonly RoadEdgeState[]): { lines: FC; labels: FC } {
  if (!plot || plot.length < 3) return { lines: EMPTY, labels: EMPTY };
  const ccw = signedArea(plot) > 0;
  const roads = new Map(roadEdges.map((e) => [e.edgeIndex, e]));
  const lines: GeoJSON.Feature[] = [];
  const labels: GeoJSON.Feature[] = [];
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
    // The label sits 9 m outside the edge's midpoint, clear of the envelope.
    const mid: LonLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const { toXY, toLonLat } = localProjection(mid);
    const [dx, dy] = toXY(b);
    const len = Math.hypot(dx, dy) || 1;
    const out: [number, number] = ccw ? [dy / len, -dx / len] : [-dy / len, dx / len];
    const width = road?.widthM ? ` · ${road.widthM} m` : '';
    labels.push({
      type: 'Feature',
      properties: {
        road: Boolean(road),
        text: road ? `${i + 1} ${road.roadName || 'road'}${width}` : `${i + 1}`,
      },
      geometry: { type: 'Point', coordinates: toLonLat([out[0] * 9, out[1] * 9]) },
    });
  });
  return { lines: { type: 'FeatureCollection', features: lines }, labels: { type: 'FeatureCollection', features: labels } };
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

/** Ids of the buildings whose centroid lies inside the plot: they are hidden so the envelope shows. */
function buildingsOnPlot(data: SiteData, plot: LonLat[] | null): string[] {
  if (!plot || plot.length < 3) return [];
  const lons = plot.map((p) => p[0]);
  const lats = plot.map((p) => p[1]);
  const [w, e, s, n] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  return data.buildingCentroids
    .filter(({ at }) => at[0] >= w && at[0] <= e && at[1] >= s && at[1] <= n && pointInRing(at, plot))
    .map((b) => b.id)
    .sort();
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

  for (const id of ['site-buildings', 'site-zone', 'site-platforms', 'site-stations', 'site-envelope', 'site-edges', 'site-edge-labels']) {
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
  add({ id: 'site-buildings-est', type: 'fill-extrusion', source: 'site-buildings', filter: estimated, paint: buildingPaint(COLOURS.buildingEstimated, 0.75) });
  add({ id: 'site-buildings-real', type: 'fill-extrusion', source: 'site-buildings', filter: real, paint: buildingPaint(COLOURS.building, 0.95) });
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
  for (const kind of ['ordinary', 'highRise'] as const) {
    add({
      id: ENVELOPE_LAYER[kind],
      type: 'fill-extrusion',
      source: 'site-envelope',
      filter: ['==', ['get', 'kind'], kind],
      paint: {
        'fill-extrusion-color': COLOURS[kind],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-opacity': ENVELOPE_OPACITY[kind],
      },
    });
  }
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
      'text-size': ['case', ['get', 'road'], 13, 12],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'text-max-width': 24,
    },
    paint: {
      'text-color': ['case', ['get', 'road'], COLOURS.roadEdge, '#495057'],
      'text-halo-color': '#ffffff',
      'text-halo-width': 2,
    },
  });

  const source = (id: string) => map.getSource(id) as GeoJSONSource;
  let last: Pick<SiteState, 'data' | 'plot' | 'roadEdges' | 'result' | 'selectedDesign'> = {
    data: null,
    plot: null,
    roadEdges: [],
    result: null,
    selectedDesign: 'A',
  };
  let hiddenKey = '';

  return {
    update(state) {
      if (state.data && state.data !== last.data) {
        source('site-buildings').setData(state.data.buildings as unknown as FC);
        source('site-zone').setData(state.data.zone as unknown as GeoJSON.Feature);
        source('site-platforms').setData(stationPlatforms(state.data));
        source('site-stations').setData(stationPoints(state.data));
      }
      if (state.plot !== last.plot || state.roadEdges !== last.roadEdges) {
        const { lines, labels } = edgeFeatures(state.plot, state.roadEdges);
        source('site-edges').setData(lines);
        source('site-edge-labels').setData(labels);
      }
      if (state.data && (state.plot !== last.plot || state.data !== last.data)) {
        const hidden = buildingsOnPlot(state.data, state.plot);
        const key = hidden.join(',');
        // A filter change re-lays the buildings out, so only do it when the set changes.
        if (key !== hiddenKey) {
          hiddenKey = key;
          map.setFilter('site-buildings-est', ['all', estimated, notHidden(hidden)]);
          map.setFilter('site-buildings-real', ['all', real, notHidden(hidden)]);
        }
      }
      if (state.result !== last.result) source('site-envelope').setData(envelopeFeatures(state.result));
      if (state.result !== last.result || state.selectedDesign !== last.selectedDesign) {
        const around = designs.update(state.result, state.selectedDesign);
        for (const kind of ['ordinary', 'highRise'] as const) {
          const opacity = around === null ? ENVELOPE_OPACITY[kind] : around === kind ? OPACITY_AROUND : OPACITY_OTHER;
          map.setPaintProperty(ENVELOPE_LAYER[kind], 'fill-extrusion-opacity', opacity);
        }
      }
      last = state;
    },

    setEnvelopeVisible(kind, visible) {
      map.setLayoutProperty(ENVELOPE_LAYER[kind], 'visibility', visible ? 'visible' : 'none');
    },

    massing: designs.drawn,

    focus(ring) {
      if (ring.length < 3) return;
      const bounds = ring.reduce((b, p) => b.extend(p), new LngLatBounds(ring[0], ring[0]));
      // The big top padding puts the plot low in the view, leaving room above it for a tall envelope.
      const camera = map.cameraForBounds(bounds, {
        padding: { top: 400, bottom: 40, left: 520, right: 200 },
        bearing: map.getBearing(),
        maxZoom: 17.7,
      });
      if (camera) map.jumpTo({ ...camera, pitch: 50 });
    },
  };
}
