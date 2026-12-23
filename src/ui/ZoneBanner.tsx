import { useRef } from 'react';
import type { ZoneStatus } from '../core/types';
import { usePublishHeight } from './layout';
import { ZONE_TEXT } from './SitePanel';

/** Over the map: whether the plot is in the zone the rules are for. */
export default function ZoneBanner({ zone }: { zone: ZoneStatus | null }) {
  if (!zone) return null;
  return <Banner zone={zone} />;
}

function Banner({ zone }: { zone: ZoneStatus }) {
  const banner = useRef<HTMLDivElement>(null);
  // Below 1200 px wide it sits above the results card, which moves down by its height (index.css, S12 W2).
  usePublishHeight(banner, '--banner-h');
  return (
    <div className={`zone-banner ${zone}`} role="status" data-testid="zone-banner" data-status={zone} ref={banner}>
      {ZONE_TEXT[zone]}
    </div>
  );
}
