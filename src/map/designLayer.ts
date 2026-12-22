// The selected design's massing: one solid extrusion per floor, inside the translucent envelope (plan N3).
import type { AddLayerObject, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { toLonLatMultiPolygon } from '../core/envelope';
import type { DesignId, EnvelopeKind, MultiPolygonXY, SiteResult } from '../core/types';
import { COLOURS } from './colours';
import { insetForDisplay } from './massingInset';

const ID = 'site-design';

export interface MassingFloor {
  design: DesignId;
  /** 0 is the ground floor. */
  index: number;
  baseM: number;
  topM: number;
  beyondEnvelope: boolean;
}

/** Floors that share a plate share its drawn shape. */
const drawnPlates = new WeakMap<MultiPolygonXY, MultiPolygonXY>();
function drawnPlate(polygon: MultiPolygonXY): MultiPolygonXY {
  let out = drawnPlates.get(polygon);
  if (!out) {
    out = insetForDisplay(polygon);
    drawnPlates.set(polygon, out);
  }
  return out;
}

/**
 * Floors are drawn as the core measures them, 0.1 m inside (so their walls do not tie with the envelope's, S8 W4):
 * each plate is cut at its own top, while an envelope band is cut at the top of its 1 m step, so a floor can show
 * up to about 0.8 m outside a band (S4 W3).
 */
function floorFeatures(result: SiteResult, selected: DesignId): GeoJSON.Feature[] {
  const design = result.designs.find((d) => d.id === selected)!;
  return design.floors
    .map((f) => ({ f, plate: drawnPlate(f.polygon) }))
    .filter(({ plate }) => plate.length)
    .map(({ f, plate }) => ({
      type: 'Feature',
      properties: {
        design: design.id,
        index: f.index,
        baseM: f.baseM,
        topM: f.topM,
        beyondEnvelope: f.beyondEnvelope,
      } satisfies MassingFloor,
      geometry: { type: 'MultiPolygon', coordinates: toLonLatMultiPolygon(plate, result.site.origin) },
    }));
}

export function createDesignLayer(map: MapLibreMap, add: (layer: AddLayerObject) => unknown) {
  map.addSource(ID, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  add({
    id: ID,
    type: 'fill-extrusion',
    source: ID,
    paint: {
      'fill-extrusion-color': ['case', ['get', 'beyondEnvelope'], COLOURS.beyondEnvelope, COLOURS.massing],
      'fill-extrusion-base': ['get', 'baseM'],
      'fill-extrusion-height': ['get', 'topM'],
      'fill-extrusion-opacity': 1,
    },
  });
  return {
    /** Draws the selected design. Returns the envelope it sits in, or null when there is nothing to draw. */
    update(result: SiteResult | null, selected: DesignId): EnvelopeKind | null {
      const features = result ? floorFeatures(result, selected) : [];
      (map.getSource(ID) as GeoJSONSource).setData({ type: 'FeatureCollection', features });
      return features.length ? result!.designs.find((d) => d.id === selected)!.envelope : null;
    },

    /** The floors rendered in the current view, bottom up (a floor split over tiles is listed once). */
    drawn(): MassingFloor[] {
      const floors = map.queryRenderedFeatures({ layers: [ID] }).map((f) => f.properties as MassingFloor);
      return [...new Map(floors.map((f) => [`${f.design}${f.index}`, f])).values()].sort((a, b) => a.index - b.index);
    },
  };
}
