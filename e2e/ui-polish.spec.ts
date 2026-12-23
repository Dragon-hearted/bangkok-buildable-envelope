// The acceptance lists of the UI polish plan (specs/ui-polish/plan.md: slices 1 and 2, and section 10), as tests. The
// counting code is that of specs/ui-polish/measure.mjs. Every test fails on a console error or an uncaught page error
// (the fixture of e2e/break.spec.ts), except the network failure one of them provokes.
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { closeSection, openSection, SECTIONS, TOOL } from './helpers';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

type LonLat = [number, number];
type XY = [number, number];

// The e2e config does not include src, so the hook is typed here.
interface Site {
  setPlot(ring: LonLat[]): void;
  loadDemo(id: string): void;
  getPlot(): LonLat[] | null;
  setRoadEdge(edgeIndex: number, opts?: { roadName?: string; widthM?: number | null }): void;
  setDisabledRules(ids: string[]): void;
  setFloors(design: 'A' | 'B', n: number | null): void;
  getResult(): { disabledRules: string[]; selectedDesign: string; roadMode: boolean };
  getLayers(): { id: string; visibility: string | null }[];
  getCamera(): { pitch: number };
  toScreen(p: LonLat): XY;
  whenIdle(): Promise<void>;
}
type Win = { __site: Site };
/** The focus test's own function, kept on the page between two evaluate calls. */
type Marked = { __marks(e: Element): string[] };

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

const DEMOS = ['sukhumvit', 'soi', 'corner'] as const;
const DESKTOP = { width: 1440, height: 900 };
const LAPTOP = { width: 1280, height: 720 };

const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
/** The 40 x 45 m plot of e2e/s5.spec.ts, edge 0 along the south side of Sukhumvit Road. */
const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];
/** Across the zone's north edge, as in e2e/break.spec.ts. */
const PARTIAL_PLOT: LonLat[] = SUKHUMVIT_PLOT.map(([lon, lat]) => [lon, lat + 30 / M_PER_DEG]);
/** About 40 m a side, 300 m outside the zone. */
const OUTSIDE_PLOT: LonLat[] = [[100.566, 13.736], [100.56637, 13.736], [100.56637, 13.73636], [100.566, 13.73636]];
/** The middle of a block, no road within 30 m (e2e/s5.spec.ts). */
const BLOCK_PLOT: LonLat[] = [[100.56443, 13.73212], [100.56461, 13.73212], [100.56461, 13.7323], [100.56443, 13.7323]];

const site = (page: Page) => ({
  setPlot: (ring: LonLat[]) => page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), ring),
  loadDemo: (id: string) => page.evaluate((d) => (window as unknown as Win).__site.loadDemo(d), id),
  getPlot: () => page.evaluate(() => (window as unknown as Win).__site.getPlot()),
  setRoadEdge: (i: number) => page.evaluate((j) => (window as unknown as Win).__site.setRoadEdge(j), i),
  setDisabledRules: (ids: string[]) => page.evaluate((r) => (window as unknown as Win).__site.setDisabledRules(r), ids),
  setFloors: (n: number | null) => page.evaluate((k) => (window as unknown as Win).__site.setFloors('A', k), n),
  getResult: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  toScreen: (ring: LonLat[]) => page.evaluate((r) => r.map((p) => (window as unknown as Win).__site.toScreen(p)), ring),
  layers: async () =>
    new Map((await page.evaluate(() => (window as unknown as Win).__site.getLayers())).map((l) => [l.id, l.visibility !== 'none'])),
});

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
}

/** The map has drawn and loaded everything, then half a second for labels to fade in (as in break.spec.ts). */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 20_000))]),
  );
  await page.waitForTimeout(500);
}

async function openDemo(page: Page, id: string) {
  await open(page);
  await site(page).loadDemo(id);
  await expect(page.getByTestId('results-max-gfa')).toBeVisible();
}

const openCount = (page: Page) => page.locator('[data-testid^="open-"][aria-expanded="true"]').count();

/** Every section open, with every fold inside it (the floor tables). */
async function openAll(page: Page) {
  for (const id of SECTIONS) await openSection(page, id);
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
}

/** measure() of specs/ui-polish/measure.mjs: controls and words in view, font sizes, contrast. Attribution links are not counted. */
function measure() {
  const vis = (e: Element) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const inView = (e: Element) => {
    const r = e.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
    const t = document.elementFromPoint(x, y);
    return !!t && (e.contains(t) || t.contains(e));
  };
  const sel = 'button, a[href], input, select, textarea, summary, [role=button]';
  const seen = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => vis(e) && inView(e) && !e.closest('.maplibregl-ctrl-attrib'));
  const panel = document.querySelector<HTMLElement>('.panel')!;
  const sizes: Record<string, string> = {};
  const lowContrast: Record<string, string> = {};
  const lum = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const rgb = (s: string) => (s.match(/[\d.]+/g) || []).map(Number);
  const add = (e: Element, text: string) => {
    const s = getComputedStyle(e);
    sizes[parseFloat(s.fontSize).toFixed(2)] ??= `${e.className || e.tagName}: ${text.slice(0, 40)}`;
    let bg = [255, 255, 255];
    for (let p: Element | null = e; p; p = p.parentElement) {
      const c = rgb(getComputedStyle(p).backgroundColor);
      if (c.length === 3 || (c[3] ?? 0) > 0.8) {
        bg = c.slice(0, 3);
        break;
      }
    }
    const [l1, l2] = [lum(rgb(s.color).slice(0, 3)), lum(bg)];
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (ratio < 4.5) lowContrast[`${s.color} on ${bg}`] ??= `${ratio.toFixed(2)} ${e.className || e.tagName}: ${text.slice(0, 40)}`;
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const text = w.currentNode.textContent!.trim();
    const e = w.currentNode.parentElement;
    if (text && e && vis(e) && !e.closest('script,style')) add(e, text);
  }
  // Text typed in a field is no text node.
  for (const e of document.querySelectorAll<HTMLInputElement>('input:not([type=radio]):not([type=checkbox]), textarea')) {
    if (!vis(e) || !e.value) continue;
    add(e, e.value);
  }
  return {
    controls: seen.map((e) => (e.getAttribute('aria-label') || e.innerText || (e as HTMLInputElement).type || '').replace(/\s+/g, ' ').slice(0, 34)),
    words: panel.innerText.split(/\s+/).filter(Boolean).length,
    scrollHeight: panel.scrollHeight,
    clientHeight: panel.clientHeight,
    sizes,
    lowContrast,
  };
}

test.describe('the default result is short (slice 1)', () => {
  for (const id of DEMOS) {
    test(`${id} at 1440 x 900, nothing opened: at most 20 controls in view and 120 panel words`, async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await openDemo(page, id);
      await settle(page);
      expect(await openCount(page)).toBe(0);
      const m = await page.evaluate(measure);
      console.log(`${id}: ${m.controls.length} controls, ${m.words} words: ${m.controls.join(' | ')}`);
      expect(m.controls.length, m.controls.join(' | ')).toBeLessThanOrEqual(20);
      expect(m.words).toBeLessThanOrEqual(120);
      expect(m.words).toBeGreaterThan(30); // the panel is there and says something
    });

    test(`${id} at 1280 x 720, nothing opened: the panel does not scroll`, async ({ page }) => {
      await page.setViewportSize(LAPTOP);
      await openDemo(page, id);
      expect(await openCount(page)).toBe(0);
      const m = await page.evaluate(measure);
      console.log(`${id}: panel ${m.scrollHeight} of ${m.clientHeight} px`);
      expect(m.scrollHeight).toBeLessThanOrEqual(m.clientHeight);
      const box = (await page.locator('.panel').boundingBox())!;
      expect(box.y, 'the panel starts on screen').toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, 'the panel ends on screen').toBeLessThanOrEqual(LAPTOP.height);
    });
  }

  test('one click opens each of: the rules, the checklist of design A, the checklist of design B', async ({ page }) => {
    await page.setViewportSize(LAPTOP);
    await openDemo(page, 'sukhumvit');
    for (const [button, content] of [
      ['open-rules', page.getByTestId('rule-reg55-open-space')],
      ['open-design-A', page.getByTestId('check-A-far')],
      ['open-design-B', page.getByTestId('check-B-far')],
    ] as const) {
      await expect(content, `${button} starts closed`).toBeHidden();
      await page.getByTestId(button).click();
      await expect(content, `one click on ${button}`).toBeVisible();
    }
    // They open independently, and opening a design's details selects nothing.
    expect(await openCount(page)).toBe(3);
    expect((await site(page).getResult()).selectedDesign).toBe('A');
  });

  test('each section button names the region it opens; no test id is in the page twice', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openDemo(page, 'sukhumvit');
    const check = () =>
      page.evaluate(() => {
        const ids = [...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')!);
        return {
          twice: [...new Set(ids.filter((id, i) => id !== 'floor-area' && ids.indexOf(id) !== i))],
          wrong: [...document.querySelectorAll('[data-testid^="open-"]')]
            .filter((b) => {
              const region = document.getElementById(b.getAttribute('aria-controls') ?? '');
              return !region || region.hidden === (b.getAttribute('aria-expanded') === 'true');
            })
            .map((b) => b.getAttribute('data-testid')),
        };
      });
    expect(await check(), 'closed').toEqual({ twice: [], wrong: [] });
    await openAll(page);
    expect(await openCount(page)).toBe(SECTIONS.length);
    expect(await check(), 'open').toEqual({ twice: [], wrong: [] });
  });
});

test.describe('alerts show with every section closed (slice 1)', () => {
  test.use({ viewport: DESKTOP });

  async function shows(page: Page, alert: Locator, text: RegExp) {
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(text);
    await expect(alert).toBeInViewport();
    expect(await openCount(page), 'open sections').toBe(0);
  }

  for (const [status, ring, text] of [
    ['outside', OUTSIDE_PLOT, /outside zone/i],
    ['partial', PARTIAL_PLOT, /partly out/i],
  ] as const) {
    test(`a plot ${status === 'outside' ? 'outside' : 'partly outside'} the zone`, async ({ page }) => {
      await open(page);
      await site(page).setPlot(ring);
      await shows(page, page.getByTestId('zone-banner'), /outside zone/i);
      await expect(page.getByTestId('zone-banner')).toHaveAttribute('data-status', status);
      await shows(page, page.getByTestId('results-scope'), text);
    });
  }

  test('no road marked: the message, and its Mark roads button turns the mode on and opens the road section', async ({ page }) => {
    await open(page);
    await site(page).setPlot(SUKHUMVIT_PLOT);
    await shows(page, page.getByTestId('road-alert'), /road/i);
    await expect(page.getByTestId('results-no-road')).toBeVisible();
    await page.getByTestId('mark-roads').click();
    await expect(page.getByTestId('open-road')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('radio', { name: 'Mark roads' })).toBeChecked();
    expect((await site(page).getResult()).roadMode).toBe(true);
  });

  test('a road with no width', async ({ page }) => {
    await open(page);
    await site(page).setPlot(BLOCK_PLOT);
    await site(page).setRoadEdge(0);
    await shows(page, page.getByTestId('road-alert'), /width/i);
  });

  test('rules off in preview, and the button that turns them back on', async ({ page }) => {
    await openDemo(page, 'sukhumvit');
    await site(page).setDisabledRules(['reg33-setback', 'reg55-open-space']);
    await shows(page, page.getByTestId('results-preview'), /2 rules off/);
    await page.getByTestId('rules-back-on').click();
    await expect(page.getByTestId('results-preview')).toHaveCount(0);
    expect((await site(page).getResult()).disabledRules).toEqual([]);
  });

  test('a failed geometry check', async ({ page }) => {
    test.skip(Boolean(process.env.BASE_URL), 'changes the module the dev server sends; a built site has one bundle');
    // No plot is known to fail the check, so the served compute module reports one failure of its own.
    let changed = false;
    await page.route('**/src/core/compute.ts*', async (route) => {
      const response = await route.fetch();
      const code = await response.text();
      const body = code.replace(/if \(failed\.length\)/, 'failed.push("ordinary envelope"); if (failed.length)');
      changed = body !== code;
      await route.fulfill({ response, body });
    });
    await openDemo(page, 'sukhumvit');
    expect(changed, 'the module was changed').toBe(true);
    await shows(page, page.getByTestId('geometry-alert'), /Geometry check failed/);
  });

  test.describe('site data', () => {
    test.use({ allowedConsole: [/^Failed to load resource/] });
    test('site data that did not load', async ({ page }) => {
      await page.route('**/data/roads.geojson', (route) => route.fulfill({ status: 500, body: 'server error' }));
      await page.goto(TOOL);
      await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
      await shows(page, page.getByTestId('data-error'), /roads\.geojson/);
      await expect(page.getByTestId('data-error')).toHaveAttribute('role', 'alert');
      // With a plot too: the zone was not checked, and the road has no width.
      await site(page).loadDemo('sukhumvit');
      await shows(page, page.getByTestId('data-error'), /roads\.geojson/);
      await shows(page, page.getByTestId('results-scope'), /not checked/i);
      await shows(page, page.getByTestId('road-alert'), /width/i);
    });
  });
});

test.describe('type and colour (slice 1)', () => {
  // MapLibre's own button hover is see-through: it left blue text straight on the map (slice 1 validation, C1).
  test('the View button keeps a solid background at rest, on hover, pressed and open', async ({ page }) => {
    await open(page);
    const view = page.getByTestId('open-view');
    const solid = (state: string) =>
      expect.poll(() => view.evaluate((e) => getComputedStyle(e).backgroundColor), { message: state }).toMatch(/^rgb\(/);
    await solid('at rest');
    await view.hover();
    await solid('on hover');
    await page.mouse.down();
    await solid('pressed');
    await page.mouse.up();
    await expect(view).toHaveAttribute('aria-expanded', 'true');
    await solid('open, with the pointer on it');
    await page.mouse.move(700, 450);
    await solid('open');
  });

  for (const [name, use] of [
    ['1440 x 900', { viewport: DESKTOP }],
    ['a phone, 390 x 844', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ] as const) {
    test.describe(name, () => {
      test.use(use);

      test('at most 5 font sizes, none under 12 px, and every text pair at least 4.5 : 1, in every state', async ({ page }) => {
        const compact = use.viewport.width === 390;
        await open(page);
        const sizes: Record<string, string> = {};
        const low: Record<string, string> = {};
        const add = async (state: string) => {
          await page.waitForTimeout(400); // colours fade for up to 150 ms
          const m = await page.evaluate(measure);
          for (const [size, eg] of Object.entries(m.sizes)) sizes[size] ??= `${state}, ${eg}`;
          for (const [pair, eg] of Object.entries(m.lowContrast)) low[pair] ??= `${state}, ${eg}`;
        };
        /** The panel's sections with their folds open, then the View menu: on a phone that folds the sheet again. */
        const addOpen = async (state: string) => {
          for (const id of SECTIONS) if (id !== 'view') await openSection(page, id);
          await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
          await expect(page.getByLabel('Edge 1 road width in metres')).toBeVisible();
          await add(`${state}, every section open`);
          await openSection(page, 'view');
          await add(`${state}, View open`);
        };
        await add('empty');
        await page.getByRole('button', { name: 'Draw plot' }).click();
        await add('drawing');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await site(page).loadDemo('sukhumvit');
        await expect(page.getByTestId('results-card')).toBeVisible();
        await add('result');
        if (compact) {
          await page.getByTestId('results-toggle').tap();
          await expect(page.getByTestId('results-max-gfa')).toBeVisible();
          await add('result, the strip open');
        }
        await addOpen('result');
        await site(page).setPlot(OUTSIDE_PLOT);
        await site(page).setRoadEdge(0);
        await site(page).setDisabledRules(['reg33-setback']);
        await site(page).setFloors(30);
        await expect(page.getByTestId('results-preview')).toBeVisible();
        await openSection(page, 'road');
        await page.getByLabel('Edge 1 road width in metres').fill('12.5');
        await addOpen('alerts');
        await page.getByTestId('help-button').click();
        await add('help card');
        console.log(`${name}, font sizes: ${JSON.stringify(sizes)}`);
        expect(low, 'text pairs under 4.5 : 1').toEqual({});
        expect(Math.min(...Object.keys(sizes).map(Number)), JSON.stringify(sizes)).toBeGreaterThanOrEqual(12);
        expect(Object.keys(sizes).length, JSON.stringify(sizes)).toBeLessThanOrEqual(5);
      });
    });
  }
});

const ORDINARY = ['site-envelope-ordinary', 'site-envelope-ordinary-edge'];
const HIGH_RISE = ['site-envelope-highrise', 'site-envelope-highrise-edge'];

test.describe('a quiet map (slice 2)', () => {
  test.use({ viewport: LAPTOP });

  /** Which envelopes are on the map, their rims with them. */
  const envelopes = async (page: Page) => {
    const layers = await site(page).layers();
    const on = (ids: string[]) => {
      const shown = ids.map((id) => layers.get(id));
      return shown.every((v) => v === true) ? 'on' : shown.every((v) => v === false) ? 'off' : `mixed ${shown}`;
    };
    return { ordinary: on(ORDINARY), highRise: on(HIGH_RISE) };
  };
  const select = (page: Page, id: 'A' | 'B') => page.getByTestId(`results-design-${id}`).locator('button[aria-pressed]').click();

  test("only the selected design's envelope is on the map; the View switches show the state and can change it", async ({ page }) => {
    await openDemo(page, 'sukhumvit');
    const A = { ordinary: 'on', highRise: 'off' };
    const B = { ordinary: 'off', highRise: 'on' };
    await expect.poll(() => envelopes(page), { message: 'design A' }).toEqual(A);
    await select(page, 'B');
    expect((await site(page).getResult()).selectedDesign).toBe('B');
    await expect.poll(() => envelopes(page), { message: 'design B' }).toEqual(B);

    await openSection(page, 'view');
    const ordinary = page.getByRole('checkbox', { name: 'Show the ordinary envelope' });
    const highRise = page.getByRole('checkbox', { name: 'Show the high-rise envelope' });
    await expect(ordinary).not.toBeChecked();
    await expect(highRise).toBeChecked();
    await ordinary.check();
    await expect.poll(() => envelopes(page), { message: 'both switched on' }).toEqual({ ordinary: 'on', highRise: 'on' });
    await select(page, 'A'); // another design: back to the default for it
    await expect.poll(() => envelopes(page), { message: 'design A again' }).toEqual(A);
    await expect(ordinary).toBeChecked();
    await expect(highRise).not.toBeChecked();
    // Seven office floors are 26.6 m: design A is a high-rise now, and its envelope follows.
    await site(page).setFloors(7);
    await expect.poll(() => envelopes(page), { message: 'design A as a high-rise' }).toEqual(B);
    await site(page).setFloors(null);
    await expect.poll(() => envelopes(page), { message: 'design A low-rise again' }).toEqual(A);
  });

  test('shops and places are off by default, stations stay; the View switch brings the places back', async ({ page }) => {
    await openDemo(page, 'sukhumvit');
    const places = async () => {
      const layers = await site(page).layers();
      return ['poi_r1', 'poi_r7', 'poi_r20', 'poi_transit'].map((id) => layers.get(id));
    };
    expect(await places()).toEqual([false, false, false, true]);
    await openSection(page, 'view');
    const box = page.getByRole('checkbox', { name: 'Show shops and places' });
    await expect(box).not.toBeChecked();
    await box.check();
    await expect.poll(places).toEqual([true, true, true, true]);
    await box.uncheck();
    await expect.poll(places).toEqual([false, false, false, true]);
  });

  test('height contours and edge numbers are off by default: each switch adds them to the map, and takes them away', async ({ page }) => {
    await openDemo(page, 'sukhumvit');
    await select(page, 'B');
    // The same clip each time, right of the panel and clear of the View menu's button, with the menu closed.
    const shot = async () => {
      await closeSection(page, 'view');
      await settle(page);
      return page.screenshot({ clip: { x: 400, y: 0, width: 700, height: 680 } });
    };
    const start = await shot();
    for (const name of ['Show height contours', 'Show edge numbers']) {
      await openSection(page, 'view');
      const box = page.getByRole('checkbox', { name });
      await expect(box).not.toBeChecked();
      await box.check();
      const on = await pixelsDiffering(page, start, await shot());
      await openSection(page, 'view');
      await box.uncheck();
      const off = await pixelsDiffering(page, start, await shot());
      console.log(`${name}: ${(on * 100).toFixed(3)}% of the clip changes on, ${(off * 100).toFixed(3)}% after off`);
      expect(on, name).toBeGreaterThan(0.0005);
      expect(off, name).toBeLessThan(0.0002);
    }
  });

  const handles = async (page: Page) => {
    const layers = await site(page).layers();
    const shown = ['td-point', 'td-point-marker'].map((id) => layers.get(id));
    return shown.every((v) => v === true) ? 'shown' : shown.every((v) => v === false) ? 'hidden' : `mixed ${shown}`;
  };
  /** A screen point `px` away from the plot (its nearest point), straight out from the corner furthest from the middle. */
  async function awayFromPlot(page: Page, px: number): Promise<XY> {
    const ring = await site(page).toScreen((await site(page).getPlot())!);
    const mid = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
    const far = [...ring].sort((a, b) => Math.hypot(b[0] - mid[0], b[1] - mid[1]) - Math.hypot(a[0] - mid[0], a[1] - mid[1]))[0];
    const length = Math.hypot(far[0] - mid[0], far[1] - mid[1]);
    const at = (d: number): XY => [far[0] + ((far[0] - mid[0]) / length) * d, far[1] + ((far[1] - mid[1]) / length) * d];
    const distance = ([x, y]: XY) =>
      Math.min(
        ...ring.map(([ax, ay], i) => {
          const [bx, by] = ring[(i + 1) % ring.length];
          const [dx, dy] = [bx - ax, by - ay];
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
          return Math.hypot(x - ax - t * dx, y - ay - t * dy);
        }),
      );
    let d = 0;
    while (distance(at(d)) < px) d += 0.5;
    return at(d);
  }

  /** Hidden once the pointer move has been handled (two frames), and for 300 ms after. */
  async function staysHidden(page: Page, what: string) {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    for (let i = 0; i < 6; i++) {
      expect(await handles(page), what).toBe('hidden');
      await page.waitForTimeout(50);
    }
  }

  test('the corner handles are hidden with the pointer away from the plot, and show within 24 px of it', async ({ page }) => {
    await openDemo(page, 'corner');
    await settle(page);
    const far = await awayFromPlot(page, 60);
    await page.mouse.move(...far);
    await expect.poll(() => handles(page), { message: '60 px away' }).toBe('hidden');
    await page.mouse.move(...(await awayFromPlot(page, 45)));
    await staysHidden(page, '45 px away');
    await page.mouse.move(...(await awayFromPlot(page, 22)));
    await expect.poll(() => handles(page), { message: '22 px away' }).toBe('shown');
    // Once shown they stay to 32 px, so that a pointer on the line does not make them flicker, and no further.
    await page.mouse.move(...(await awayFromPlot(page, 34)));
    await expect.poll(() => handles(page), { message: '34 px away' }).toBe('hidden');
    await staysHidden(page, '34 px away');
    await page.mouse.move(...far);
    await expect.poll(() => handles(page), { message: 'away again' }).toBe('hidden');
    // While drawing they show, wherever the pointer is.
    await page.getByRole('button', { name: 'Draw plot' }).click();
    await expect.poll(() => handles(page), { message: 'while drawing' }).toBe('shown');
    await page.keyboard.press('Escape');
    await page.mouse.move(...far);
    await expect.poll(() => handles(page), { message: 'after the drawing' }).toBe('hidden');
  });

  test('a corner drags with its handle hidden until the press: that corner moves with the mouse, the rest stay', async ({ page }) => {
    await openDemo(page, 'corner');
    await settle(page);
    const before = (await site(page).getPlot())!;
    await page.mouse.move(...(await awayFromPlot(page, 60)));
    await expect.poll(() => handles(page)).toBe('hidden');
    const [x, y] = (await site(page).toScreen(before))[2];
    await page.mouse.move(x, y); // one jump, then the press at once
    await page.mouse.down();
    await page.mouse.move(x + 30, y + 20, { steps: 10 });
    await expect.poll(() => handles(page), { message: 'while dragging' }).toBe('shown');
    await page.mouse.up();
    await expect.poll(async () => JSON.stringify(await site(page).getPlot())).not.toBe(JSON.stringify(before));
    const after = (await site(page).getPlot())!;
    expect(after.filter((_, i) => i !== 2)).toEqual(before.filter((_, i) => i !== 2));
    const [nx, ny] = (await site(page).toScreen(after))[2];
    expect(Math.hypot(nx - x - 30, ny - y - 20), 'the corner is where the mouse let go').toBeLessThan(2);
  });

  test.describe('touch', () => {
    test.use({ hasTouch: true });
    test('a tap on the plot shows the handles, and a tap away hides them', async ({ page }) => {
      await openDemo(page, 'corner');
      await settle(page);
      await expect.poll(() => handles(page)).toBe('hidden');
      const ring = await site(page).toScreen((await site(page).getPlot())!);
      const mid = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
      await page.touchscreen.tap(mid[0], mid[1]);
      await expect.poll(() => handles(page), { message: 'after a tap on the plot' }).toBe('shown');
      await page.touchscreen.tap(...(await awayFromPlot(page, 60)));
      await expect.poll(() => handles(page), { message: 'after a tap away' }).toBe('hidden');
    });
  });
});

test.describe('keyboard and motion (section 10)', () => {
  for (const everything of [false, true]) {
    test(`Tab reaches every control ${everything ? 'with every section open' : 'in view'}, each with a visible focus mark`, async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await openDemo(page, 'sukhumvit');
      if (everything) await openAll(page);
      // Number the controls that should take the focus; a radio group is one stop.
      const wanted = await page.evaluate((all) => {
        (document.activeElement as HTMLElement | null)?.blur();
        // The mark: an outline on the control, on its label, or on what is drawn beside a hidden input; MapLibre's own
        // buttons may use a ring (box-shadow). One text for each, empty where there is none.
        const marks = (e: Element) => [
          ...[e, e.closest('label'), e.nextElementSibling].map((x) => {
            const s = x && getComputedStyle(x);
            return s && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1.5 ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` : '';
          }),
          e.closest('.maplibregl-ctrl') ? getComputedStyle(e).boxShadow.replace('none', '') : '',
        ];
        (window as unknown as Marked).__marks = marks;
        const sel = 'button, a[href], input, select, textarea, summary, [role=button]';
        const names: Record<string, string> = {};
        [...document.querySelectorAll<HTMLElement>(sel)].forEach((e, i) => {
          const r = e.getBoundingClientRect();
          if (!r.width || !r.height || e.closest('.maplibregl-ctrl-attrib') || (e as HTMLButtonElement).disabled) return;
          if (!all && (r.bottom < 0 || r.top > innerHeight)) return;
          const radio = e as HTMLInputElement;
          const id = radio.type === 'radio' ? `radio-${radio.name}` : `control-${i}`;
          e.dataset.tabId = id;
          e.dataset.unfocused = JSON.stringify(marks(e));
          names[id] ??= (e.getAttribute('aria-label') || e.innerText || radio.type || '').replace(/\s+/g, ' ').slice(0, 40);
        });
        return names;
      }, everything);
      expect(Object.keys(wanted).length).toBeGreaterThan(10);
      const unmarked: string[] = [];
      const reached = new Set<string>();
      for (let i = 0; i < Object.keys(wanted).length + 40 && reached.size < Object.keys(wanted).length; i++) {
        await page.keyboard.press('Tab');
        const at = await page.evaluate(() => {
          const e = document.activeElement as HTMLElement | null;
          if (!e?.dataset.tabId) return null;
          // A mark that is there without the focus too says nothing.
          const unfocused = JSON.parse(e.dataset.unfocused!) as string[];
          return { id: e.dataset.tabId, marked: (window as unknown as Marked).__marks(e).some((m, i) => m !== '' && m !== unfocused[i]) };
        });
        if (!at) continue;
        if (!reached.has(at.id) && !at.marked) unmarked.push(wanted[at.id]);
        reached.add(at.id);
      }
      expect(Object.entries(wanted).filter(([id]) => !reached.has(id)).map(([, name]) => name), 'not reached').toEqual([]);
      expect(unmarked, 'no visible focus mark').toEqual([]);
    });
  }

  /** The longest transition or animation in the page, in seconds, and what has it. */
  const longestMotion = (page: Page) =>
    page.evaluate(() => {
      const seconds = (s: string) => Math.max(0, ...s.split(',').map((v) => parseFloat(v) * (v.trim().endsWith('ms') ? 0.001 : 1) || 0));
      let longest = { s: 0, what: '' };
      for (const e of document.querySelectorAll('body *')) {
        const c = getComputedStyle(e);
        const s = Math.max(seconds(c.transitionDuration), c.animationName === 'none' ? 0 : seconds(c.animationDuration));
        if (s > longest.s) longest = { s, what: `${e.tagName} ${e.className}` };
      }
      return longest;
    });

  test('motion is at most 150 ms, and off with reduced motion, the camera too', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openDemo(page, 'sukhumvit');
    await openAll(page);
    const usual = await longestMotion(page);
    expect(usual.s, usual.what).toBeLessThanOrEqual(0.15);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await longestMotion(page);
    expect(reduced.s, reduced.what).toBeLessThanOrEqual(0.001);
    await page.reload();
    await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
    await openSection(page, 'view');
    await page.getByTestId('view-top').click();
    expect(await page.evaluate(() => (window as unknown as Win).__site.getCamera().pitch), 'the camera jumps').toBeCloseTo(0, 5);
  });
});

test.describe('no overlap and no sideways scroll (section 10)', () => {
  /** What lies over the map (panel, results strip, zone line, map controls, attribution) and which of it meets, plus controls that meet. */
  const layout = (page: Page) =>
    // The width asked for, not innerWidth: a phone's innerWidth grows with a page that is too wide.
    page.evaluate((width) => {
      const box = (e: Element) => e.getBoundingClientRect();
      const shows = (e: Element) => box(e).width > 0 && box(e).height > 0;
      const meets = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const panel = document.querySelector('.panel')!;
      const name = (e: Element) => e.getAttribute('data-testid') || e.getAttribute('aria-label') || String(e.className);
      const parts = [
        panel,
        ...document.querySelectorAll('[data-testid="zone-banner"], [data-testid="results-card"], .maplibregl-ctrl-attrib, .maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out, .maplibregl-ctrl-compass, [data-testid="open-view"]'),
      ].filter((e) => shows(e) && (e === panel || !panel.contains(e)));
      const controls = [...document.querySelectorAll('button, input, summary')].filter((e) => {
        if (!shows(e)) return false;
        const r = box(e);
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit !== null && (e.contains(hit) || hit.contains(e));
      });
      const overlaps: string[] = [];
      for (const list of [parts, controls])
        list.forEach((a, i) => {
          for (const b of list.slice(i + 1)) if (!a.contains(b) && !b.contains(a) && meets(box(a), box(b))) overlaps.push(`${name(a)} meets ${name(b)}`);
        });
      const off = parts.filter((e) => box(e).left < -0.5 || box(e).right > width + 0.5 || box(e).top < -0.5 || box(e).bottom > innerHeight + 0.5).map(name);
      return {
        overlaps,
        off,
        sideways: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - width,
        panelSideways: panel.scrollWidth - panel.clientWidth,
      };
    }, page.viewportSize()!.width);
  const CLEAR = { overlaps: [], off: [], sideways: 0, panelSideways: 0 };

  for (const [width, height] of [[390, 844], [768, 1024], [1280, 720], [1440, 900]]) {
    test.describe(`${width} x ${height}`, () => {
      test.use(width === 390 ? { viewport: { width, height }, hasTouch: true, isMobile: true } : { viewport: { width, height } });

      test('empty, drawing, a result, every section open, and the View menu', async ({ page }) => {
        await open(page);
        await expect.poll(() => layout(page), { message: 'empty' }).toEqual(CLEAR);
        await page.getByRole('button', { name: 'Draw plot' }).click();
        await expect.poll(() => layout(page), { message: 'drawing' }).toEqual(CLEAR);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await site(page).loadDemo('sukhumvit');
        await expect(page.getByTestId('results-card')).toBeVisible();
        await expect.poll(() => layout(page), { message: 'result' }).toEqual(CLEAR);

        // The open View menu is on screen, and covers no zoom or compass button.
        await openSection(page, 'view');
        const menu = await page.getByTestId('open-view').getAttribute('aria-controls');
        await expect
          .poll(
            () =>
              page.evaluate(([id, across]) => {
                const r = document.getElementById(id)!.getBoundingClientRect();
                const covered = [...document.querySelectorAll('.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out, .maplibregl-ctrl-compass, .maplibregl-ctrl-attrib, .panel')].filter((e) => {
                  const b = e.getBoundingClientRect();
                  return b.width > 0 && r.left < b.right - 1 && b.left < r.right - 1 && r.top < b.bottom - 1 && b.top < r.bottom - 1;
                });
                return {
                  covered: covered.map((e) => e.className),
                  onScreen: r.left >= 0 && r.top >= 0 && r.right <= across + 0.5 && r.bottom <= innerHeight + 0.5,
                  sideways: document.documentElement.scrollWidth - across,
                };
              }, [menu!, width] as const),
            { message: 'the View menu' },
          )
          .toEqual({ covered: [], onScreen: true, sideways: 0 });
        await closeSection(page, 'view');

        // Every section of the panel open: it scrolls inside itself, down only.
        for (const id of SECTIONS) if (id !== 'view') await openSection(page, id);
        await expect.poll(() => layout(page), { message: 'every section open' }).toEqual(CLEAR);
      });
    });
  }
});

/** The share of pixels that differ by more than 24 in any channel between two same-size PNG screenshots (e2e/photoreal.spec.ts). */
function pixelsDiffering(page: Page, a: Uint8Array, b: Uint8Array) {
  const base64 = (png: Uint8Array) => (png as unknown as { toString(encoding: string): string }).toString('base64');
  return page.evaluate(async ([pa, pb]) => {
    const pixels = async (png: string) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const [x, y] = await Promise.all([pixels(pa), pixels(pb)]);
    let differ = 0;
    for (let i = 0; i < x.length; i += 4) {
      if ([0, 1, 2].some((k) => Math.abs(x[i + k] - y[i + k]) > 24)) differ++;
    }
    return differ / (x.length / 4);
  }, [base64(a), base64(b)] as const);
}
