// The static site data in public/data, typed, and the loader. The site fetches only its own /data files.
import type { LonLat } from '../core/geo/projection';
import { ringCentroid } from './planar';

export type RoadWidthSource = 'tag' | 'lanes' | 'class' | 'measured';

export interface RoadProps {
  id: string;
  name: string | null;
  name_th?: string | null;
  name_en?: string | null;
  class: string;
  width_m: number;
  width_source: RoadWidthSource;
  carriageway_width_m?: number;
  oneway?: number;
}

export interface RoadFeature {
  type: 'Feature';
  properties: RoadProps;
  geometry: { type: 'LineString'; coordinates: LonLat[] };
}

export interface StationProps {
  name: string;
  name_th: string;
  network: 'BTS' | 'MRT';
  geometry_source: 'platform' | 'node';
  node: LonLat;
}

export interface StationFeature {
  type: 'Feature';
  properties: StationProps;
  geometry:
    | { type: 'Point'; coordinates: LonLat }
    | { type: 'Polygon'; coordinates: LonLat[][] }
    | { type: 'MultiPolygon'; coordinates: LonLat[][][] };
}

export interface BuildingProps {
  id: string;
  height_m: number;
  height_source: 'height' | 'num_floors' | 'default';
}

export interface BuildingFeature {
  type: 'Feature';
  properties: BuildingProps;
  geometry: { type: 'Polygon'; coordinates: LonLat[][] } | { type: 'MultiPolygon'; coordinates: LonLat[][][] };
}

export interface ZoneFeature {
  type: 'Feature';
  properties: { zone: string; annex_text: string; [key: string]: unknown };
  geometry: { type: 'Polygon'; coordinates: LonLat[][] };
}

export interface FeatureCollection<F> {
  type: 'FeatureCollection';
  features: F[];
}

export interface BuildingCentroid {
  id: string;
  at: LonLat;
}

export interface SiteData {
  buildings: FeatureCollection<BuildingFeature>;
  roads: RoadFeature[];
  stations: StationFeature[];
  zone: ZoneFeature;
  /** One point per building (centroid of its largest outer ring), for hiding the buildings on the plot. */
  buildingCentroids: BuildingCentroid[];
}

/** Display name of a road: English, else the local name, else the Thai name. */
export function roadName(p: RoadProps): string {
  return p.name_en || p.name || p.name_th || '';
}

function outerRings(f: BuildingFeature): LonLat[][] {
  return f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((p) => p[0]);
}

/** Centroid of the building's largest outer ring (by planar area), for a MultiPolygon too. */
export function buildingCentroid(f: BuildingFeature): LonLat {
  const rings = outerRings(f);
  let best = rings[0];
  let bestArea = -1;
  for (const ring of rings) {
    let a2 = 0;
    for (let i = 0; i < ring.length - 1; i++) a2 += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    if (Math.abs(a2) > bestArea) {
      bestArea = Math.abs(a2);
      best = ring;
    }
  }
  return ringCentroid(best) as LonLat;
}

const BASE = import.meta.env?.BASE_URL ?? '/';

async function getJson<T>(file: string): Promise<T> {
  const response = await fetch(`${BASE}data/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

export async function loadSiteData(): Promise<SiteData> {
  const [buildings, roads, stations, zones] = await Promise.all([
    getJson<FeatureCollection<BuildingFeature>>('buildings.geojson'),
    getJson<FeatureCollection<RoadFeature>>('roads.geojson'),
    getJson<FeatureCollection<StationFeature>>('stations.geojson'),
    getJson<FeatureCollection<ZoneFeature>>('zone-y10-7.geojson'),
  ]);
  return {
    buildings,
    roads: roads.features.filter((f) => f.geometry?.type === 'LineString'),
    stations: stations.features,
    zone: zones.features[0],
    buildingCentroids: buildings.features.map((f) => ({ id: f.properties.id, at: buildingCentroid(f) })),
  };
}
