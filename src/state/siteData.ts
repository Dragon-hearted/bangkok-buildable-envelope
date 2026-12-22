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

export interface SiteData {
  buildings: FeatureCollection<BuildingFeature>;
  roads: RoadFeature[];
  stations: StationFeature[];
  zone: ZoneFeature;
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

/** One of the site files as a FeatureCollection, or an error that names the file. */
async function getCollection<F>(file: string): Promise<FeatureCollection<F>> {
  let response: Response;
  try {
    response = await fetch(`${BASE}data/${file}`);
  } catch {
    throw new Error(`${file} could not be fetched`);
  }
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new Error(`${file} is not valid JSON`);
  }
  const fc = json as FeatureCollection<F> | null;
  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    throw new Error(`${file} is not a GeoJSON FeatureCollection`);
  }
  return fc;
}

export async function loadSiteData(): Promise<SiteData> {
  const [buildings, roads, stations, zones] = await Promise.all([
    getCollection<BuildingFeature>('buildings.geojson'),
    getCollection<RoadFeature>('roads.geojson'),
    getCollection<StationFeature>('stations.geojson'),
    getCollection<ZoneFeature>('zone-y10-7.geojson'),
  ]);
  const zone = zones.features.find((f) => f?.geometry?.type === 'Polygon');
  if (!zone) throw new Error('zone-y10-7.geojson has no zone polygon');
  return {
    buildings,
    roads: roads.features.filter((f) => f?.geometry?.type === 'LineString'),
    stations: stations.features.filter((f) => f?.geometry && Array.isArray(f.properties?.node)),
    zone,
  };
}
