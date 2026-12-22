// Is the plot inside zone ย.10-7? Feeds SiteInput.insideZone and the zone banner.
import { localProjection, type LonLat } from '../core/geo/projection';
import type { ZoneStatus } from '../core/types';
import { pointInPolygon, ringEdges, segmentsCross } from './planar';

/**
 * inside: every plot corner is in the zone and no plot edge crosses the zone boundary.
 * outside: no plot corner is in the zone, no edge crosses, and the zone does not sit inside the plot.
 * partial: anything else. `zone` is a polygon: outer ring first, then holes.
 */
export function zoneStatus(plot: LonLat[], zone: LonLat[][]): ZoneStatus {
  if (plot.length < 3 || !zone.length) return 'outside';
  const { toXY } = localProjection(plot[0]);
  const plotXY = plot.map(toXY);
  const zoneXY = zone.map((ring) => ring.map(toXY));

  const cornersIn = plotXY.filter((p) => pointInPolygon(p, zoneXY)).length;
  const plotEdges = ringEdges(plotXY);
  const crosses = zoneXY.some((ring) =>
    ringEdges(ring).some(([c, d]) => plotEdges.some(([a, b]) => segmentsCross(a, b, c, d))),
  );

  if (!crosses && cornersIn === plotXY.length) return 'inside';
  if (!crosses && cornersIn === 0) {
    const zoneInPlot = zoneXY.some((ring) => ring.some((p) => pointInPolygon(p, [plotXY])));
    return zoneInPlot ? 'partial' : 'outside';
  }
  return 'partial';
}
