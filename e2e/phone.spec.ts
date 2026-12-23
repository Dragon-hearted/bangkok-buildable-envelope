// Slice 7 of the UI polish plan (specs/ui-polish/plan.md): the phone and tablet layouts. The folded strip says the
// result and its alerts, every target takes a finger, nothing overlaps, and the map keeps its height. The phone layout
// itself is in e2e/s12.spec.ts. Every test fails on a console error or an uncaught page error.
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { closeSection, openSection, SECTIONS, TOOL } from './helpers';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

type LonLat = [number, number];

// The e2e config does not include src, so the hook is typed here.
interface Site {
  setPlot(ring: LonLat[]): void;
  loadDemo(id: string): void;
  setRoadEdge(edgeIndex: number, opts?: { roadName?: string; widthM?: number | null }): void;
  setDisabledRules(ids: string[]): void;
  whenIdle(): Promise<void>;
}
type Win = { __site: Site };

const test = base.extend<{ allowedConsole: RegExp[]; pageErrors: string[] }>({
  allowedConsole: [[], { option: true }],
  pageErrors: [
    async ({ page, allowedConsole }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error' && !allowedConsole.some((r) => r.test(m.text()))) errors.push(`console: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
      await use(errors);
      expect(errors, 'console or page errors').toEqual([]);
    },
    { auto: true },
  ],
});

test.setTimeout(180_000);

const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
/** The plots of e2e/ui-polish.spec.ts: in the zone, across its edge, outside it, and in a block with no road near. */
const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];
const PARTIAL_PLOT: LonLat[] = SUKHUMVIT_PLOT.map(([lon, lat]) => [lon, lat + 30 / M_PER_DEG]);
const OUTSIDE_PLOT: LonLat[] = [[100.566, 13.736], [100.56637, 13.736], [100.56637, 13.73636], [100.566, 13.73636]];
const BLOCK_PLOT: LonLat[] = [[100.56443, 13.73212], [100.56461, 13.73212], [100.56461, 13.7323], [100.56443, 13.7323]];

const site = (page: Page) => ({
  setPlot: (ring: LonLat[]) => page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), ring),
  loadDemo: (id: string) => page.evaluate((d) => (window as unknown as Win).__site.loadDemo(d), id),
  /** A road with no width where none is near, or the one given. */
  setRoadEdge: (i: number, widthM?: number) =>
    page.evaluate(([j, w]) => (window as unknown as Win).__site.setRoadEdge(j!, w === null ? undefined : { widthM: w }), [i, widthM ?? null] as const),
  setDisabledRules: (ids: string[]) => page.evaluate((r) => (window as unknown as Win).__site.setDisabledRules(r), ids),
});

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
}

async function openDemo(page: Page, id: string) {
  await open(page);
  await site(page).loadDemo(id);
  await expect(page.getByTestId('results-card')).toBeVisible();
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 10_000))]));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `e2e/screenshots/phone-${name}.png` });
}

const phone = (width: number, height: number) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });
const strip = (page: Page) => page.getByTestId('results-card');
const stripToggle = (page: Page) => page.getByTestId('results-toggle');
const sheetToggle = (page: Page) => page.getByTestId('sheet-toggle');

/** Open or fold the sheet or the strip. */
async function set(toggle: Locator, on: boolean) {
  if ((await toggle.getAttribute('aria-expanded')) !== String(on)) await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-expanded', String(on));
}

/**
 * Everything over the map (the panel, the zone line, the strip, the View menu, the map controls and the attribution):
 * what meets, what is off screen, what the attribution is under, and any sideways scroll.
 */
const layout = (page: Page) =>
  page.evaluate((width) => {
    const name = (e: Element) => e.getAttribute('data-testid') ?? e.getAttribute('aria-label') ?? String(e.className);
    const panel = document.querySelector('.panel')!;
    const parts = [
      panel,
      ...[
        ...document.querySelectorAll(
          '[data-testid="zone-banner"], [data-testid="results-card"], .view-menu, [data-testid="open-view"], .maplibregl-ctrl-attrib, .maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out, .maplibregl-ctrl-compass',
        ),
      ].filter((e) => !panel.contains(e)),
    ]
      .map((e) => ({ name: name(e), r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0);
    const wrong: string[] = [];
    parts.forEach(({ name: a, r }, i) => {
      if (r.left < -0.5 || r.top < -0.5 || r.right > width + 0.5 || r.bottom > innerHeight + 0.5) wrong.push(`${a} is off screen`);
      for (const { name: b, r: q } of parts.slice(i + 1))
        if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) wrong.push(`${a} meets ${b}`);
    });
    const attribution = document.querySelector('.maplibregl-ctrl-attrib')!;
    const box = attribution.getBoundingClientRect();
    for (const x of [box.left + 3, box.left + box.width / 2, box.right - 3])
      for (const y of [box.top + 3, box.bottom - 3]) if (!attribution.contains(document.elementFromPoint(x, y))) wrong.push('the attribution is covered');
    if (Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > width) wrong.push('sideways scroll');
    const card = document.querySelector('.map-top .results');
    if (card && card.scrollWidth > card.clientWidth) wrong.push('the strip scrolls sideways');
    // The words of each short alert stay inside its own box, so they never run under the button beside it.
    for (const alert of document.querySelectorAll('.results-alerts li')) {
      const words = document.createRange();
      words.selectNodeContents(alert);
      if (words.getBoundingClientRect().right > alert.getBoundingClientRect().right + 0.5) wrong.push(`"${alert.textContent}" runs out of its box`);
      const button = document.querySelector('.strip-action')?.getBoundingClientRect();
      if (button?.width && alert.getBoundingClientRect().right > button.left + 0.5) wrong.push(`"${alert.textContent}" meets the button`);
    }
    return wrong;
  }, page.viewportSize()!.width);

/** Every target that shows, in sight or scrolled away, under 44 x 44 CSS px. */
const smallTargets = (page: Page) =>
  page.evaluate(() => {
    const small: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [role="button"]')) {
      // The attribution's links are words in a line of text, in the wording that the data licences ask for.
      if (e.closest('.maplibregl-ctrl-attrib')) continue;
      // A tap anywhere on its label works a checkbox. A segment (Condo, Mark roads) is a radio button over its whole
      // label: both count.
      const label = e instanceof HTMLInputElement && ['checkbox', 'radio'].includes(e.type) ? e.closest('label') : null;
      const targets = !label ? [e] : (e as HTMLInputElement).type === 'radio' ? [label, e] : [label];
      for (const target of targets) {
        const r = target.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 44 || r.height < 44)
          small.push(`${e.dataset.testid ?? ((label ?? e).textContent!.trim() || e.tagName)} (${target.tagName}): ${r.width.toFixed(2)} x ${r.height.toFixed(2)}`);
      }
    }
    return small;
  });

/** Lines of text that the element draws. */
const lines = (target: Locator) =>
  target.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    // Boxes of one line share a middle, whatever their font size.
    const middles = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => (r.top + r.bottom) / 2).sort((a, b) => a - b);
    return middles.filter((y, i) => i === 0 || y - middles[i - 1] > 6).length;
  });

/** Not cut off by the strip's own scroll or by the screen, and on top at both ends. */
async function inSight(target: Locator, what: string) {
  await expect(target, what).toBeVisible();
  await expect
    .poll(
      () =>
        target.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [r.left + 5, r.right - 5].every((x) => [r.top + 2, r.bottom - 2].every((y) => el.contains(document.elementFromPoint(x, y))));
        }),
      { message: `${what} is in sight` },
    )
    .toBe(true);
}

test.describe('the folded strip', () => {
  test.use(phone(390, 844));

  test('says the max floor area and the selected design: floors, height and pass or fail, in at most two lines', async ({ page }) => {
    await openDemo(page, 'sukhumvit');
    const selected = page.getByTestId('results-selected');
    const check = async (state: string, id: 'A' | 'B') => {
      // The numbers are those of the design's row in the open strip.
      const row = (await page.getByTestId(`results-design-${id}`).textContent())!;
      const numbers = row.match(/\d+ floors? · [\d.,]+ m(?!²)/)![0];
      const verdict = row.match(/all checks pass|\d+ checks? fails?/)![0];
      await expect(selected, state).toHaveText(`${id} · ${numbers} · ${verdict}`);
      await expect(page.getByTestId('results-summary')).toContainText(/^[\d,]+\.\d m² max floor area/);
      await inSight(selected, state);
      expect(await lines(page.getByTestId('results-summary')), state).toBe(2);
      expect((await strip(page).boundingBox())!.height, state).toBeLessThanOrEqual(52);
      return verdict;
    };
    const choose = async (id: 'A' | 'B') => {
      await set(stripToggle(page), true);
      await page.getByTestId(`results-design-${id}`).getByRole('button').tap();
      await set(stripToggle(page), false);
    };
    for (const demo of ['sukhumvit', 'soi', 'corner']) {
      await site(page).loadDemo(demo);
      for (const id of ['B', 'A'] as const) {
        await choose(id);
        await check(`${demo}, ${id}`, id);
      }
    }
    // A design that fails a check says so: B on a plot with no road.
    await site(page).setPlot(SUKHUMVIT_PLOT);
    await choose('B');
    await expect(selected).toContainText(/\d checks? fails?$/);
    await expect(selected.locator('.fail')).toBeVisible();
    expect(await lines(page.getByTestId('results-summary'))).toBe(2);
  });

  test('while a new plot is drawn, the strip says that its numbers are those of the old plot, folded and open', async ({ page }) => {
    await openDemo(page, 'sukhumvit');
    const old = page.getByTestId('results-alerts').getByText('Result of the old plot');
    const inFull = page.getByTestId('strip-old-plot');
    for (const size of [[390, 844], [320, 568], [844, 390]] as const) {
      await page.setViewportSize({ width: size[0], height: size[1] });
      await expect(old).toHaveCount(0);
      await page.getByRole('button', { name: 'Draw plot' }).tap();
      await inSight(old, `${size}: the old plot, folded`);
      await expect.poll(() => layout(page)).toEqual([]);
      await set(stripToggle(page), true);
      await inSight(inFull, `${size}: the old plot, open`);
      await expect(inFull).toHaveText('Result of the old plot. It changes when you finish the new one.');
      await expect.poll(() => layout(page)).toEqual([]);
      await set(stripToggle(page), false);
      await page.getByRole('button', { name: 'Cancel' }).tap();
      await expect(old).toHaveCount(0);
      await expect(inFull).toHaveCount(0);
    }
  });

  test('the folded sheet is at most 12 px taller than before, and the attribution sits on it', async ({ page }) => {
    await open(page);
    const height = async () => (await page.locator('.panel').boundingBox())!.height;
    expect(await height(), 'no plot').toBeLessThanOrEqual(214.8 + 12); // before this slice: 214.8 and 127.2 px
    await site(page).loadDemo('sukhumvit');
    await expect(strip(page)).toBeVisible();
    expect(await height(), 'a plot').toBeLessThanOrEqual(127.2 + 12);
    await expect.poll(() => layout(page)).toEqual([]);
  });
});

for (const [width, height] of [[390, 844], [844, 390], [320, 568], [568, 320]]) {
  test.describe(`phone ${width} x ${height}`, () => {
    test.use(phone(width, height));

    test('nothing overlaps: the sheet, the strip and the View menu, each folded and open, with and without an alert', async ({ page }) => {
      await openDemo(page, 'sukhumvit');
      const side = height < 500;
      for (const alert of [false, true]) {
        if (alert) await site(page).setDisabledRules(['reg33-setback', 'reg55-open-space']);
        for (const sheet of [false, true]) {
          await set(sheetToggle(page), sheet);
          for (const result of [false, true]) {
            await set(stripToggle(page), result);
            const state = `${alert ? 'alert, ' : ''}sheet ${sheet ? 'open' : 'folded'}, strip ${result ? 'open' : 'folded'}`;
            await expect.poll(() => layout(page), { message: state }).toEqual([]);
            if (!alert) await capture(page, `${width}-sheet-${sheet ? 'open' : 'folded'}-strip-${result ? 'open' : 'folded'}`);
            // Upright, the View button goes while the sheet is open.
            if (sheet && !side) {
              await expect(page.getByTestId('open-view')).toBeHidden();
              continue;
            }
            await openSection(page, 'view');
            await expect.poll(() => layout(page), { message: `${state}, View open` }).toEqual([]);
            // The max floor area stays in sight beside the menu, also when the open strip is scrolled to its end; the
            // menu has room for a row of buttons, and it is usable.
            for (const end of result ? [false, true] : [false]) {
              await strip(page).evaluate((el, down) => el.scrollTo(0, down ? el.scrollHeight : 0), end);
              await inSight(page.locator('.results-gfa'), `${state}, View open${end ? ', scrolled' : ''}`);
              await inSight(stripToggle(page), `${state}, View open${end ? ', scrolled' : ''}: its button`);
            }
            await strip(page).evaluate((el) => el.scrollTo(0, 0));
            await expect.poll(async () => (await page.locator('.view-menu').boundingBox())!.height, { message: state }).toBeGreaterThanOrEqual(80);
            await inSight(page.getByTestId('view-tilt-up'), `${state}: tilt up`);
            if (!sheet) await capture(page, `${width}-${alert ? 'alert-' : ''}view-strip-${result ? 'open' : 'folded'}`);
            await closeSection(page, 'view');
          }
        }
      }
      // Marking roads: the sheet folds to the mode line and Done.
      await set(stripToggle(page), false);
      await set(sheetToggle(page), true);
      await page.getByTestId('mark-roads').tap();
      await inSight(page.getByTestId('road-done'), 'Done');
      for (const result of [false, true]) {
        await set(stripToggle(page), result);
        const state = `marking roads, strip ${result ? 'open' : 'folded'}`;
        await expect.poll(() => layout(page), { message: state }).toEqual([]);
        await openSection(page, 'view');
        await expect.poll(() => layout(page), { message: `${state}, View open` }).toEqual([]);
        await inSight(page.locator('.results-gfa'), `${state}, View open`);
        await closeSection(page, 'view');
      }
    });

    test('every target is at least 44 x 44 px: empty, drawing, a result with every section open, an alert, the help card', async ({ page }) => {
      await open(page);
      expect(await smallTargets(page), 'empty').toEqual([]);
      const link = page.locator('.panel h1 a');
      await expect(link).toHaveAttribute('href', '/');
      await inSight(link, 'the title link');
      await page.getByRole('button', { name: 'Draw plot' }).tap();
      expect(await smallTargets(page), 'drawing').toEqual([]);
      await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await site(page).loadDemo('sukhumvit');
      await expect(strip(page)).toBeVisible();
      await site(page).setDisabledRules(['reg33-setback']);
      expect(await smallTargets(page), 'a result').toEqual([]);
      await set(stripToggle(page), true);
      await expect(page.getByTestId('rules-back-on')).toBeVisible();
      await openSection(page, 'view');
      expect(await smallTargets(page), 'the strip and View open').toEqual([]);
      await page.getByTestId('help-button').tap();
      await expect(page.getByTestId('help-card')).toBeVisible();
      expect(await smallTargets(page), 'help').toEqual([]);
      await page.getByTestId('help-card').getByRole('button', { name: 'Close' }).tap();
      await closeSection(page, 'view');
      await set(stripToggle(page), false);
      await set(sheetToggle(page), true);
      for (const id of SECTIONS) if (id !== 'view') await openSection(page, id);
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      expect(await smallTargets(page), 'every section open').toEqual([]);
      for (const name of ['Edit corners', 'Mark roads', 'Condo', 'Hotel', 'Office'])
        expect((await page.getByRole('radio', { name, exact: true }).boundingBox())!.height, name).toBeGreaterThanOrEqual(44);
    });

    test('alerts show with the strip and the sheet folded, and in full when the strip opens', async ({ page }) => {
      await open(page);
      const alerts = page.getByTestId('results-alerts');
      const check = async (short: RegExp, full: Locator, text: RegExp) => {
        await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'false');
        await set(stripToggle(page), false);
        await inSight(alerts.locator('li').filter({ hasText: short }), String(short));
        await expect(full).toBeHidden();
        await expect.poll(() => layout(page), { message: String(short) }).toEqual([]);
        await set(stripToggle(page), true);
        await full.scrollIntoViewIfNeeded();
        await expect(full).toBeInViewport();
        await expect(full).toContainText(text);
        await expect(alerts, 'said once').toHaveCount(0);
        await set(stripToggle(page), false);
      };

      // Nothing wrong: no alert line.
      await site(page).loadDemo('sukhumvit');
      await expect(strip(page)).toBeVisible();
      await expect(alerts).toHaveCount(0);

      await site(page).setDisabledRules(['reg33-setback', 'reg55-open-space']);
      await check(/^Preview: 2 rules off$/, page.getByTestId('results-preview'), /leave out .+ not a legal option/);
      // In sight with the sheet or the View menu open too.
      await set(sheetToggle(page), true);
      await inSight(alerts.locator('li'), 'rules off, sheet open');
      await inSight(page.locator('.results-gfa'), 'max floor area, sheet open');
      await set(sheetToggle(page), false);
      await openSection(page, 'view');
      await inSight(alerts.locator('li'), 'rules off, View open');
      await closeSection(page, 'view');
      await set(stripToggle(page), true);
      await page.getByTestId('rules-back-on').tap();
      await set(stripToggle(page), false);
      await expect(alerts).toHaveCount(0);

      await site(page).setPlot(SUKHUMVIT_PLOT);
      await check(/^No road marked$/, page.getByTestId('results-no-road'), /No road edge yet/);
      // One usable road and one with no width.
      await site(page).setPlot(BLOCK_PLOT);
      await site(page).setRoadEdge(0);
      await check(/^Road width missing$/, page.getByTestId('results-no-road'), /no usable width/);
      await site(page).setRoadEdge(1, 12);
      await check(/^Road width missing$/, page.getByTestId('results-missing-width'), /no usable width/);

      for (const [status, ring, short, full] of [
        ['partial', PARTIAL_PLOT, /^Partly outside zone/, /Partly out of scope/],
        ['outside', OUTSIDE_PLOT, /^Outside zone/, /Out of scope/],
      ] as const) {
        await site(page).setPlot(ring);
        const banner = page.getByTestId('zone-banner');
        await expect(banner).toHaveAttribute('data-status', status);
        await expect(banner).toHaveText(short);
        await inSight(banner, status);
        await expect.poll(() => layout(page), { message: status }).toEqual([]);
        await set(stripToggle(page), true);
        await expect(page.getByTestId('results-scope')).toContainText(full);
        await set(stripToggle(page), false);
      }
      await capture(page, `${width}-outside`);
    });
  });
}

for (const [width, height] of [[390, 844], [320, 568], [844, 390]] as const)
  test.describe(`marking a road at ${width} x ${height}`, () => {
    test.use(phone(width, height));

    test('Mark roads folds the sheet; the mode and Done stay in sight; a tap on an edge marks it; Done ends the mode', async ({ page }) => {
      await open(page);
      await site(page).setPlot(SUKHUMVIT_PLOT);
      await expect(page.getByTestId('results-card')).toBeVisible();
      await set(sheetToggle(page), true);
      await page.getByTestId('mark-roads').tap();
      await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'false');
      const done = page.getByTestId('road-done');
      await inSight(page.getByTestId('road-mode-on'), 'the mode line');
      await inSight(done, 'Done');
      await expect(page.getByTestId('open-road')).toHaveAttribute('aria-expanded', 'false');
      expect(await smallTargets(page)).toEqual([]);
      await expect.poll(() => layout(page)).toEqual([]);

      // The edge on Sukhumvit Road. The plot is fitted above the sheet, so its middle is on the open map.
      const [x, y] = await page.evaluate((mid) => {
        const hook = (window as unknown as { __site: { toScreen(p: LonLat): [number, number] } }).__site;
        return hook.toScreen(mid);
      }, [(SUKHUMVIT_PLOT[0][0] + SUKHUMVIT_PLOT[1][0]) / 2, (SUKHUMVIT_PLOT[0][1] + SUKHUMVIT_PLOT[1][1]) / 2] as LonLat);
      expect(await page.evaluate(([a, b]) => document.elementFromPoint(a, b)?.className, [x, y] as const), 'the edge is on the open map').toContain('maplibregl-canvas');
      await page.touchscreen.tap(x, y);
      await expect(page.getByTestId('road-edge-0')).toBeAttached();
      await inSight(done, 'Done after the first road');
      await done.tap();
      await expect(done).toHaveCount(0);
      await expect(page.getByTestId('road-mode-on')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Draw plot' })).toBeVisible();
      await expect.poll(() => layout(page)).toEqual([]);
    });
  });

/**
 * The plot's corners and edge middles that are not on the open map: off screen, or under a panel or the attribution.
 * Read once, after everything has stood still for 300 ms: the attribution moves after the sheet, so a poll could pass
 * in between.
 */
const coveredPoints = async (page: Page) => {
  const places = () =>
    page.evaluate(() =>
      ['.panel', '.map-top', '.maplibregl-ctrl-attrib'].map((q) => JSON.stringify(document.querySelector(q)?.getBoundingClientRect())).join() +
      JSON.stringify((window as unknown as { __site: { getCamera(): unknown } }).__site.getCamera()),
    );
  for (let last = '', now = await places(); now !== last; now = await places()) {
    last = now;
    await page.waitForTimeout(300);
  }
  return page.evaluate(() => {
    const hook = (window as unknown as { __site: { getPlot(): LonLat[]; toScreen(p: LonLat): [number, number] } }).__site;
    const corners = hook.getPlot().map((p) => hook.toScreen(p));
    const middles = corners.map(([x, y], i) => {
      const [u, v] = corners[(i + 1) % corners.length];
      return [(x + u) / 2, (y + v) / 2];
    });
    return [...corners, ...middles]
      .map(([x, y], i) => ({ name: i < corners.length ? `corner ${i + 1}` : `edge ${i + 1 - corners.length}`, x, y }))
      .filter(({ x, y }) => !document.elementFromPoint(x, y)?.classList.contains('maplibregl-canvas'))
      .map(({ name, x, y }) => `${name} at ${Math.round(x)}, ${Math.round(y)}`);
  });
};

for (const [width, height] of [[390, 844], [320, 568], [844, 390], [568, 320]] as const)
  test.describe(`the plot while roads are marked, at ${width} x ${height}`, () => {
    test.use(phone(width, height));

    test('no corner or edge ends up under the sheet, the strip or the attribution; the user can still move the map', async ({ page }) => {
      await open(page);
      const camera = () => page.evaluate(() => JSON.stringify((window as unknown as { __site: { getCamera(): unknown } }).__site.getCamera()));
      const done = page.getByTestId('road-done');
      const plots: [string, () => Promise<unknown>][] = [
        ['a set plot', () => site(page).setPlot(SUKHUMVIT_PLOT)],
        ...['sukhumvit', 'soi', 'corner'].map((id): [string, () => Promise<unknown>] => [id, () => site(page).loadDemo(id)]),
      ];
      for (const [name, place] of plots) {
        await place();
        await expect(page.getByTestId('results-card')).toBeVisible();
        await set(sheetToggle(page), true);
        await page.getByTestId('mark-roads').tap();
        await inSight(done, `${name}: Done`);
        expect(await coveredPoints(page), name).toEqual([]);
        await done.tap();
        await expect(done).toHaveCount(0);
      }

      // The plot is in its last place from the first frame of the mode, so an edge never moves away under a finger.
      await site(page).setPlot(SUKHUMVIT_PLOT);
      await expect(page.getByTestId('strip-mark-roads')).toBeVisible();
      const [first, last] = await page.evaluate(async () => {
        const hook = (window as unknown as { __site: { getPlot(): LonLat[]; toScreen(p: LonLat): [number, number] } }).__site;
        const corners = () => JSON.stringify(hook.getPlot().map((p) => hook.toScreen(p).map(Math.round)));
        document.querySelector<HTMLElement>('[data-testid="strip-mark-roads"]')!.click();
        await new Promise(requestAnimationFrame);
        const before = corners();
        await new Promise((r) => setTimeout(r, 600));
        return [before, corners()];
      });
      expect(first, 'the first frame of the mode').toBe(last);
      await done.tap();

      // The other way in: the switch under Edit road, with the sheet open; the plot is cleared when the sheet folds.
      await site(page).setPlot(SUKHUMVIT_PLOT);
      await openSection(page, 'road');
      await page.getByRole('radio', { name: 'Mark roads' }).check({ force: true });
      await set(sheetToggle(page), false);
      await inSight(done, 'Done, from Edit road');
      expect(await coveredPoints(page), 'from Edit road').toEqual([]);

      // A map that the user moves stays there, also when a road is marked.
      await page.evaluate(() => (document.querySelector('.maplibregl-canvas') as HTMLElement).focus());
      const before = await camera();
      await page.keyboard.press('ArrowLeft');
      await expect.poll(camera).not.toBe(before);
      await page.waitForTimeout(600); // the key's own movement is over
      const moved = await camera();
      await site(page).setRoadEdge(1, 12);
      await page.waitForTimeout(300);
      expect(await camera(), 'marking a road moves nothing').toBe(moved);
    });
  });

test.describe('an out-of-zone plot at 568 x 320', () => {
  test.use(phone(568, 320));

  test('with the strip and the View menu open the max floor area shows and no line is cut; the rest is back after', async ({ page }) => {
    await open(page);
    for (const [ring, status] of [[OUTSIDE_PLOT, 'outside'], [PARTIAL_PLOT, 'partial']] as const) {
      await site(page).setPlot(ring);
      await site(page).setDisabledRules(['reg33-setback', 'reg55-open-space']);
      await expect(page.getByTestId('zone-banner')).toHaveAttribute('data-status', status);
      await set(stripToggle(page), true);
      await expect(page.getByTestId('results-preview')).toBeVisible();
      await openSection(page, 'view');
      await inSight(page.locator('.results-gfa'), `${status}: max floor area`);
      await expect(page.locator('.results-body')).toBeHidden();
      expect(await strip(page).evaluate((e) => e.scrollHeight - e.clientHeight), `${status}: nothing cut`).toBeLessThanOrEqual(0);
      await expect.poll(() => layout(page)).toEqual([]);
      await closeSection(page, 'view');
      await expect(page.getByTestId('results-preview'), `${status}: the alert is back`).toBeVisible();
      await set(stripToggle(page), false);
    }
  });
});

for (const [width, height] of [[390, 844], [320, 568], [844, 390], [568, 320]] as const)
  test.describe(`the next step after a plot, at ${width} x ${height}`, () => {
    test.use(phone(width, height));

    test('Mark roads in the folded strip: the one filled button; tap it, tap an edge, tap Done', async ({ page }) => {
      await open(page);
      await site(page).setPlot(SUKHUMVIT_PLOT);
      const mark = page.getByTestId('strip-mark-roads');
      const done = page.getByTestId('road-done');
      /** Buttons that show, filled with the main colour. */
      const filled = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('button')]
            .filter((b) => b.getBoundingClientRect().height > 0 && getComputedStyle(b).backgroundColor === 'rgb(11, 95, 255)')
            .map((b) => b.dataset.testid ?? b.textContent),
        );
      await inSight(page.getByTestId('results-alerts').locator('li').filter({ hasText: 'No road marked' }), 'the alert');
      await inSight(mark, 'Mark roads');
      expect((await mark.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await filled()).toEqual(['strip-mark-roads']);
      expect(await smallTargets(page)).toEqual([]);
      await expect.poll(() => layout(page)).toEqual([]);
      await capture(page, `${width}-next-step`);
      await openSection(page, 'view');
      await expect.poll(() => layout(page), { message: 'View open' }).toEqual([]);
      await inSight(mark, 'Mark roads, View open');
      await inSight(page.getByTestId('view-tilt-up'), 'the View menu');
      await closeSection(page, 'view');

      // With the sheet open its own Mark roads is the filled one; where the strip still has its button, that folds it.
      await set(sheetToggle(page), true);
      expect(await filled()).toEqual(['mark-roads']);
      await expect.poll(() => layout(page), { message: 'sheet open' }).toEqual([]);
      await inSight(page.locator('.results-gfa'), 'max floor area, sheet open');
      if (width === 320) {
        await expect(mark).toBeHidden();
        await set(sheetToggle(page), false);
      }
      await mark.tap();
      await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(mark).toHaveCount(0);
      await inSight(page.getByTestId('road-mode-on'), 'the mode line');
      await inSight(done, 'Done');
      await expect(done, 'the pressed button is gone, so the focus moves here').toBeFocused();
      await expect.poll(() => layout(page), { message: 'marking' }).toEqual([]);

      const [x, y] = await page.evaluate((mid) => {
        const hook = (window as unknown as { __site: { toScreen(p: LonLat): [number, number] } }).__site;
        return hook.toScreen(mid);
      }, [(SUKHUMVIT_PLOT[0][0] + SUKHUMVIT_PLOT[1][0]) / 2, (SUKHUMVIT_PLOT[0][1] + SUKHUMVIT_PLOT[1][1]) / 2] as LonLat);
      expect(await page.evaluate(([a, b]) => document.elementFromPoint(a, b)?.className, [x, y] as const), 'the edge is on the open map').toContain('maplibregl-canvas');
      await page.touchscreen.tap(x, y);
      await expect(page.getByTestId('road-edge-0')).toBeAttached();
      await done.tap();
      await expect(done).toHaveCount(0);
      // The road counts, so there is no alert and no next step.
      await expect(page.getByTestId('results-alerts')).toHaveCount(0);
      await expect(mark).toHaveCount(0);
      await expect.poll(() => layout(page), { message: 'done' }).toEqual([]);

      // No road again, and a new plot under way: the drawing has its own next step.
      await site(page).setPlot(SUKHUMVIT_PLOT);
      await expect(mark).toBeVisible();
      await page.getByRole('button', { name: 'Draw plot' }).tap();
      await expect(page.getByTestId('drawing')).toBeVisible();
      await expect(mark).toHaveCount(0);
    });
  });

test.describe('alerts from a failure', () => {
  test.use(phone(390, 844));
  test.skip(Boolean(process.env.BASE_URL), 'changes the module the dev server sends; a built site has one bundle');

  /** Serve the compute module with `from` replaced by `to`. */
  async function changeCompute(page: Page, from: RegExp, to: string) {
    let changed = false;
    await page.route('**/src/core/compute.ts*', async (route) => {
      const response = await route.fetch();
      const code = await response.text();
      const body = code.replace(from, to);
      changed = body !== code;
      await route.fulfill({ response, body });
    });
    return () => changed;
  }

  test('a failed geometry check, with rules off and no road as well: all three in the folded strip', async ({ page }) => {
    const changed = await changeCompute(page, /if \(failed\.length\)/, 'failed.push("ordinary envelope"); if (failed.length)');
    await open(page);
    await site(page).setPlot(SUKHUMVIT_PLOT);
    await site(page).setDisabledRules(['reg33-setback']);
    expect(changed(), 'the module was changed').toBe(true);
    const items = page.getByTestId('results-alerts').locator('li');
    await expect(items).toHaveText(['Geometry check failed', 'Preview: 1 rule off', 'No road marked']);
    for (const item of await items.all()) await inSight(item, (await item.textContent())!);
    await expect.poll(() => layout(page)).toEqual([]);
    await capture(page, '390-three-alerts');
    await openSection(page, 'view');
    for (const item of await items.all()) await inSight(item, `${await item.textContent()}, View open`);
    await expect.poll(() => layout(page), { message: 'View open' }).toEqual([]);
    await closeSection(page, 'view');
    await set(stripToggle(page), true);
    await inSight(page.getByTestId('geometry-alert'), 'the geometry alert in full');
    await expect(page.getByTestId('geometry-alert')).toHaveAttribute('role', 'alert');
  });

  test('a result that could not be computed: said in the folded sheet', async ({ page }) => {
    const changed = await changeCompute(page, /export function compute\(([^)]*)\) \{/, 'export function compute($1) { throw new Error("boom");');
    await open(page);
    await site(page).setPlot(SUKHUMVIT_PLOT);
    expect(changed(), 'the module was changed').toBe(true);
    await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'false');
    await inSight(page.getByRole('alert').filter({ hasText: 'could not be computed' }), 'the compute error');
    await expect(page.getByTestId('mark-roads')).toBeHidden(); // the rest stays folded
    await expect.poll(() => layout(page)).toEqual([]);
  });

  test.describe('site data', () => {
    test.use({ allowedConsole: [/^Failed to load resource/] });
    test('site data that did not load: the zone was not checked', async ({ page }) => {
      await page.route('**/data/roads.geojson', (route) => route.fulfill({ status: 500, body: 'server error' }));
      await open(page);
      await site(page).loadDemo('sukhumvit');
      await inSight(page.getByTestId('results-alerts').locator('li').filter({ hasText: 'Zone not checked' }), 'zone not checked');
      await inSight(page.getByTestId('data-error').locator('p'), 'the site data error');
      await expect.poll(() => layout(page)).toEqual([]);
      await set(stripToggle(page), true);
      await expect(page.getByTestId('results-scope')).toContainText('Zone not checked:');
    });
  });
});

for (const [width, height] of [[768, 1024], [1024, 768]]) {
  test.describe(`tablet ${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test('the desktop layout: nothing overlaps and every target is at least 44 x 44 px, in each state', async ({ page }) => {
      await open(page);
      const check = async (state: string) => {
        await expect.poll(() => layout(page), { message: state }).toEqual([]);
        expect(await smallTargets(page), state).toEqual([]);
      };
      // The View menu ends above the attribution, and scrolls inside itself to the last line of the legend.
      const withView = async (state: string) => {
        await openSection(page, 'view');
        await check(`${state}, View open`);
        const last = page.locator('.map-legend > :last-child');
        await last.scrollIntoViewIfNeeded();
        await inSight(last, `${state}: the end of the View menu`);
        await capture(page, `${width}-${state.replaceAll(' ', '-')}-view`);
        await closeSection(page, 'view');
      };
      await expect(sheetToggle(page)).toBeHidden();
      await check('empty');
      await page.getByRole('button', { name: 'Draw plot' }).tap();
      await check('drawing');
      await withView('drawing');
      await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await site(page).loadDemo('sukhumvit');
      await expect(strip(page)).toBeVisible();
      await check('result');
      await capture(page, `${width}`);
      await withView('result');
      await openSection(page, 'view');
      await page.getByTestId('help-button').tap();
      await expect(page.getByTestId('help-card')).toBeVisible();
      expect(await smallTargets(page), 'help').toEqual([]);
      await page.getByTestId('help-card').getByRole('button', { name: 'Close' }).tap();
      await closeSection(page, 'view');
      await page.getByTestId('mark-roads').tap();
      await expect(page.getByTestId('road-done')).toBeVisible();
      await check('marking roads');
      await capture(page, `${width}-marking`);
      await withView('marking roads');
      await page.getByTestId('road-done').tap();
      await site(page).setDisabledRules(['reg33-setback']);
      for (const id of SECTIONS) await openSection(page, id);
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      await check('every section open, a rule off');
    });
  });
}

test('with a mouse the desktop layout keeps its own sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openDemo(page, 'sukhumvit');
  const size = async (target: Locator) => (await target.boundingBox())!.height;
  expect(await size(page.getByRole('button', { name: 'Draw plot' }))).toBe(32);
  expect(await size(page.getByTestId('open-view'))).toBe(32);
  expect(await size(page.locator('.maplibregl-ctrl-compass'))).toBe(29);
  expect(await size(page.locator('.panel h1 a'))).toBeLessThan(30);
});
