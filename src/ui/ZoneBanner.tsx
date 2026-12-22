import type { ZoneStatus } from '../core/types';
import { ZONE_TEXT } from './SitePanel';

/** Over the map: whether the plot is in the zone the rules are for. */
export default function ZoneBanner({ zone }: { zone: ZoneStatus | null }) {
  if (!zone) return null;
  return (
    <div className={`zone-banner ${zone}`} role="status" data-testid="zone-banner" data-status={zone}>
      {ZONE_TEXT[zone]}
    </div>
  );
}
