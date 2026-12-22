import { describe, expect, it } from 'vitest';
import buildingsRaw from '../../public/data/buildings.geojson?raw';
import { localProjection, type LonLat, type XY } from '../core/geo/projection';
import { pointInRing } from '../state/planar';
import type { BuildingFeature, FeatureCollection } from '../state/siteData';
import { buildingCentroid } from '../state/siteData';
import { BLOCK_PLOT, SUKHUMVIT_PLOT } from '../state/testkit';
import { buildingsOnPlot } from './hiddenBuildings';

const O: LonLat = [100.5648, 13.7318];
const { toLonLat } = localProjection(O);
const ring = (pts: XY[]): LonLat[] => pts.map(toLonLat);
const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

function building(id: string, rings: XY[][]): BuildingFeature {
  const closed = rings.map((r) => [...ring(r), toLonLat(r[0])]);
  return { type: 'Feature', properties: { id, height_m: 30, height_source: 'height' }, geometry: { type: 'Polygon', coordinates: closed } };
}
const fc = (features: BuildingFeature[]): FeatureCollection<BuildingFeature> => ({ type: 'FeatureCollection', features });

describe('buildingsOnPlot', () => {
  const plot = ring(rect(0, 0, 40, 40)); // 1,600 m²: covering 50 m² hides a building (5% would be 80 m²)

  it('hides a building that covers 50 m² or more of the plot, even with its centroid outside', () => {
    const big = building('big', [rect(-200, -200, 30, 30)]); // covers 900 m² of the plot, centroid far outside
    const strip = building('strip', [rect(39, -50, 80, 90)]); // a 1 m strip, 40 m² on the plot
    const wide = building('wide', [rect(38, -50, 80, 90)]); // a 2 m strip, 80 m² on the plot
    expect(buildingsOnPlot(fc([big, strip, wide]), plot)).toEqual(['big', 'wide']);
  });

  it('hides a building that stands half or more on the plot, even if small', () => {
    const shed = building('shed', [rect(-2, 10, 4, 14)]); // 24 m², 16 on the plot
    const kiosk = building('kiosk', [rect(-5, 10, 1, 14)]); // 24 m², 4 on the plot
    expect(buildingsOnPlot(fc([shed, kiosk]), plot)).toEqual(['shed']);
  });

  it('a plot inside a building hides it; a hole over the plot does not count', () => {
    const around = building('around', [rect(-50, -50, 90, 90)]);
    const courtyard = building('courtyard', [rect(-50, -50, 90, 90), rect(-5, -5, 45, 45)]);
    expect(buildingsOnPlot(fc([around, courtyard]), plot)).toEqual(['around']);
  });

  it('on a small plot, 5% of the plot is enough', () => {
    const small = ring(rect(0, 0, 12, 12)); // 144 m²: 7.2 m²
    const edge = building('edge', [rect(11.2, -30, 60, 30)]); // 0.8 m strip, 9.6 m² on the plot
    expect(buildingsOnPlot(fc([edge]), small)).toEqual(['edge']);
  });

  it('real data: hides at least every building whose centroid is on the plot, and the one burying BLOCK_PLOT (S5 W3)', () => {
    const data = JSON.parse(buildingsRaw) as FeatureCollection<BuildingFeature>;
    for (const p of [BLOCK_PLOT, SUKHUMVIT_PLOT]) {
      const byCentroid = data.features.filter((f) => pointInRing(buildingCentroid(f), p)).map((f) => f.properties.id);
      const hidden = buildingsOnPlot(data, p);
      expect(hidden).toEqual(expect.arrayContaining(byCentroid));
    }
    const block = buildingsOnPlot(data, BLOCK_PLOT);
    const byCentroid = data.features.filter((f) => pointInRing(buildingCentroid(f), BLOCK_PLOT));
    expect(block.length).toBeGreaterThan(byCentroid.length);
  });

  it('no plot, no hidden buildings', () => {
    expect(buildingsOnPlot(fc([building('b', [rect(0, 0, 10, 10)])]), null)).toEqual([]);
  });
});
