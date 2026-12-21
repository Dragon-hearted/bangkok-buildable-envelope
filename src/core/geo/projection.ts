export type LonLat = [lon: number, lat: number];
export type XY = [x: number, y: number];

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

/** Local equirectangular plane in metres (x east, y north) centred on `origin`. */
export function localProjection([lon0, lat0]: LonLat) {
  const my = EARTH_RADIUS_M * RAD;
  const mx = my * Math.cos(lat0 * RAD);
  return {
    toXY: ([lon, lat]: LonLat): XY => [(lon - lon0) * mx, (lat - lat0) * my],
    toLonLat: ([x, y]: XY): LonLat => [lon0 + x / mx, lat0 + y / my],
  };
}

/** Area in m² of a simple lon/lat ring, open or closed, either winding. */
export function ringAreaM2(ring: LonLat[]): number {
  const closed =
    ring.length > 1 && ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1];
  const points = closed ? ring.slice(0, -1) : ring;
  if (points.length < 3) return 0;

  // Mean of the vertices: close enough to the centroid to set the scale at plot size.
  const centre: LonLat = [
    points.reduce((sum, p) => sum + p[0], 0) / points.length,
    points.reduce((sum, p) => sum + p[1], 0) / points.length,
  ];
  const xy = points.map(localProjection(centre).toXY);
  const twice = xy.reduce((sum, [x1, y1], i) => {
    const [x2, y2] = xy[(i + 1) % xy.length];
    return sum + x1 * y2 - x2 * y1;
  }, 0);
  return Math.abs(twice) / 2;
}
