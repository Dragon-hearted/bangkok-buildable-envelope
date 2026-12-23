// UI pieces rendered to static HTML (react-dom/server), so they run in the Node test environment.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { compute } from '../core/compute';
import { rect, siteInput } from '../core/compute.fixtures';
import type { SiteResult, SiteWarning, ZoneStatus } from '../core/types';
import DesignChecklist from './DesignChecklist';
import DesignPanel from './DesignPanel';
import EnvelopePanel from './EnvelopePanel';
import { area, checksFail, far, valueWithUnit } from './format';
import ResultsCard from './ResultsCard';

const base = (): SiteResult => compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]));
const GEOMETRY: SiteWarning = {
  code: 'geometry-check-failed',
  message: 'The ordinary envelope failed the geometry check: some bands may be wrong.',
};

const card = (
  result: SiteResult,
  zone: ZoneStatus | null = 'inside',
  zoneUnchecked = false,
  missingWidths = 0,
  designsStale = false,
) =>
  renderToStaticMarkup(
    createElement(ResultsCard, {
      result,
      type: 'condo',
      zone,
      zoneUnchecked,
      missingWidths,
      designsStale,
      selected: 'A',
      onSelect: () => {},
    }),
  );
const panel = (result: SiteResult) =>
  renderToStaticMarkup(
    createElement(EnvelopePanel, {
      result,
      inputWarnings: [],
    }),
  );

describe('geometry-check-failed is shown plainly', () => {
  it('as one ARIA alert in the result, not among the warnings', () => {
    const r = base();
    const bad = { ...r, warnings: [...r.warnings, GEOMETRY] };
    const html = card(bad);
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain('data-testid="geometry-alert"');
    expect(html).toContain('Geometry check failed.');
    const p = panel(bad);
    expect(p).not.toContain('geometry-alert'); // shown once
    expect(p).not.toContain('role="alert"');
    expect(p).not.toMatch(/<li>The ordinary envelope failed/);
  });

  it('absent when the check passed', () => {
    expect(card(base())).not.toContain('geometry-alert');
    expect(panel(base())).not.toContain('geometry-alert');
  });
});

describe('results card', () => {
  it('shows the key numbers: max floor area, both envelopes, designs A and B', () => {
    const r = base();
    const html = card(r);
    expect(html).toContain(area(r.maxGfaM2));
    expect(html).toContain('data-testid="results-ordinary">up to 23 m');
    expect(html).toMatch(/data-testid="results-highrise">up to \d/);
    for (const d of r.designs) expect(html).toContain(area(d.gfaM2));
    expect(html).not.toContain('results-scope');
  });

  it('marks a plot outside or partly outside the zone as out of scope, and an unchecked zone', () => {
    expect(card(base(), 'outside')).toContain('Out of scope:');
    expect(card(base(), 'partial')).toContain('Partly out of scope:');
    expect(card(base(), null, true)).toContain('Zone not checked:');
  });

  it('says why there is no high-rise envelope', () => {
    const narrow = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 8, name: 'Soi 20' }]));
    expect(card(narrow)).toContain('none: Soi 20 is 8 m, under 10 m');
    const none = compute(siteInput(rect(40, 60), []));
    expect(card(none)).toContain('none: no road edge marked');
    expect(card(none, 'inside', false, 1)).toContain('none: the road width is missing');
  });

  it('says when rules are off in preview, with their names (S8 W1)', () => {
    expect(card(base())).not.toContain('results-preview');
    const one = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }], { disabledRules: ['reg55-height-plane'] }));
    const html = card(one);
    expect(html).toContain('<strong>Preview: 1 rule off.</strong>');
    expect(html).toContain(one.rules.find((r) => r.id === 'reg55-height-plane')!.nameEn);
    const two = compute(
      siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }], { disabledRules: ['reg55-height-plane', 'reg33-setback'] }),
    );
    expect(card(two)).toContain('<strong>Preview: 2 rules off.</strong>');
  });

  it('counts failing checks in plain English (S8 W2), and marks designs that wait for a drag to end', () => {
    expect(checksFail(1)).toBe('1 check fails');
    expect(checksFail(2)).toBe('2 checks fail');
    const narrow = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 8, name: 'Soi 20' }]));
    const n = narrow.designs[1].checklist.filter((c) => c.status === 'fail').length;
    expect(card(narrow)).toContain(checksFail(n));
    expect(card(narrow)).not.toContain('results-designs-stale');
    expect(card(narrow, 'inside', false, 0, true)).toContain('Designs update when you let go');
  });

  it('the sidebar design cards are marked as waiting too (S8 cycle 2 W1)', () => {
    const panel = (stale: boolean) =>
      renderToStaticMarkup(
        createElement(DesignPanel, {
          designs: base().designs,
          type: 'condo',
          selected: 'A',
          floorsOverride: {},
          onSelect: () => {},
          onFloors: () => {},
          stale,
        }),
      );
    expect(panel(false)).not.toContain('designs-stale');
    expect(panel(false)).toContain('aria-busy="false"');
    expect(panel(true)).toContain('Updating after the drag');
    expect(panel(true)).toContain('class="designs stale" aria-busy="true"');
  });
});

describe('number formats (S6 V3): one rule on the card and in the checklist', () => {
  it('areas to one decimal, FAR to two decimals as x.xx : 1', () => {
    expect(area(12240.25)).toBe('12,240.3 m²');
    expect(area(1360)).toBe('1,360.0 m²');
    expect(far(6.8)).toBe('6.80 : 1');
    expect(valueWithUnit(8, ': 1')).toBe('8 : 1');
    expect(valueWithUnit(30, '% of the plot')).toBe('30% of the plot');
    expect(valueWithUnit(6, 'm')).toBe('6 m');
  });

  it('the checklist prints FAR and areas the way the card does', () => {
    const d = base().designs[0];
    const html = renderToStaticMarkup(createElement(DesignChecklist, { id: 'A', items: d.checklist }));
    expect(html).toContain(`${far(d.far)} ≤ ${far(8)}`);
    expect(html).not.toMatch(/\d: 1/);
  });

  it('a pass by an exception says so, and never prints a relation that is false', () => {
    const list = (type: 'hotel' | 'office', widthM: number) => {
      const d = compute(siteInput(rect(60, 80), [{ edge: 0, widthM }], { type })).designs[1];
      const id = type === 'hotel' ? 'hotel-rooms' : 'office-area';
      return {
        item: d.checklist.find((c) => c.id === id)!,
        html: renderToStaticMarkup(createElement(DesignChecklist, { id: 'B', items: d.checklist })),
      };
    };
    const hotel = list('hotel', 20);
    expect(hotel.item.measured).toBeGreaterThan(80);
    expect(hotel.item.status).toBe('pass');
    expect(hotel.html).toContain(`${hotel.item.measured} rooms · over 80 rooms, allowed by an exception`);
    expect(hotel.html).not.toContain('≤ 80 rooms');
    const office = list('office', 20);
    expect(office.item.measured).toBeGreaterThan(10_000);
    expect(office.item.status).toBe('pass');
    expect(office.html).toContain(`${area(office.item.measured!)} · over 10,000.0 m², allowed by an exception`);
    expect(office.html).not.toContain('≤ 10,000.0 m²');
    // On a 10 m road there is no exception: the design stays under the limit, and the relation is printed.
    expect(list('hotel', 10).html).toContain('≤ 80 rooms');
  });
});
