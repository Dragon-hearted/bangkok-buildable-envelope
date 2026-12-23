import type { ZoneStatus } from '../core/types';
import { ZONE_TEXT } from './SitePanel';

/** Whether the plot is in the zone the rules are for: a line in step 1, or on a phone a label over the map. */
export default function ZoneBanner({ zone }: { zone: ZoneStatus | null }) {
  if (!zone) return null;
  return (
    <div className={`zone-banner ${zone}`} role="status" data-testid="zone-banner" data-status={zone}>
      {ZONE_TEXT[zone]}
    </div>
  );
}
