import type { ZoneStatus } from '../core/types';
import type { StationDistance } from '../state/stationDistance';
import { whole } from './format';

export const ZONE_TEXT: Record<ZoneStatus, string> = {
  inside: 'Inside zone ย.10-7',
  partial: 'Partly outside zone ย.10-7: the rules shown are for ย.10 only',
  outside: 'Outside zone ย.10-7: the zone rules shown do not apply there',
};

/** Art. 37: hotels over 80 rooms and offices over 10,000 m² are allowed within 500 m of a platform. */
const STATION_LIMIT_M = 500;

interface Props {
  zone: ZoneStatus | null;
  station: StationDistance | null;
  dataLoaded: boolean;
}

export function stationText(s: StationDistance): string {
  const to = s.source === 'platform' ? 'to the platform' : 'to the station point (no platform in the map data, AS7)';
  return `${s.network} ${s.name}: ${whole(s.distanceM)} m ${to}`;
}

export default function SitePanel({ zone, station, dataLoaded }: Props) {
  return (
    <section>
      <h2>Site</h2>
      <dl>
        <dt>Zone</dt>
        <dd data-testid="zone-status" data-status={zone ?? 'unknown'} className={`zone-${zone ?? 'unknown'}`}>
          {zone ? ZONE_TEXT[zone] : dataLoaded ? 'Not checked' : 'Loading the zone…'}
        </dd>
        <dt>Station</dt>
        <dd data-testid="station-distance">
          {station ? stationText(station) : dataLoaded ? 'No station data' : 'Loading the stations…'}
          {station && (
            <span className="muted">
              {' '}
              ({station.distanceM <= STATION_LIMIT_M ? 'within' : 'beyond'} the {STATION_LIMIT_M} m of plan art. 37)
            </span>
          )}
        </dd>
      </dl>
    </section>
  );
}
