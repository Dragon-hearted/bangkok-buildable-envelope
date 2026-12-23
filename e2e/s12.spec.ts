// S12 "navigation help and mobile": the view buttons (tilt, rotate, top and 3D view, back to the plot), the How to
// move the map card, the keyboard and mouse gestures it lists, and the phone layout (a bottom sheet; the results and
// legend fold). Phones run in Chromium with touch set by hand (devices['iPhone 13'] would ask for WebKit). Every test
// fails on a console error or an uncaught page error (the fixture of e2e/break.spec.ts). The view buttons with the
// photoreal view on are in e2e/photoreal.spec.ts, which runs its own build with a test key.
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { closeSection, openSection, TOOL } from './helpers';

type LonLat = [number, number];
type XY = [number, number];

// The e2e config does not include src, so the hook is typed here.
interface Camera {
  pitch: number;
  bearing: number;
  zoom: number;
  center: LonLat;
  minPitch: number;
  maxPitch: number;
}
interface Site {
  loadDemo(id: string): void;
  getPlot(): LonLat[] | null;
  getCamera(): Camera;
  getResult(): { plotAreaM2: number | null; maxGfaM2: number | null };
  getDrawing(): { placed: number; points: LonLat[] | null } | null;
  toScreen(p: LonLat): XY;
  whenIdle(): Promise<void>;
}
type Win = { __site: Site };

const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
      await use(errors);
      expect(errors, 'console or page errors').toEqual([]);
    },
    { auto: true },
  ],
});

test.setTimeout(180_000);

const site = (page: Page) => ({
  camera: () => page.evaluate(() => (window as unknown as Win).__site.getCamera()),
  getPlot: () => page.evaluate(() => (window as unknown as Win).__site.getPlot()),
  getResult: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  getDrawing: () => page.evaluate(() => (window as unknown as Win).__site.getDrawing()),
  toScreen: (p: LonLat) => page.evaluate((q) => (window as unknown as Win).__site.toScreen(q), p),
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

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sheetToggle = (page: Page) => page.getByTestId('sheet-toggle');

/** A phone in Chromium: the viewport, touch, and the mobile viewport meta. */
const phone = (width: number, height: number) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });


/** No sideways scroll: the page is no wider than the viewport. */
async function noSidewaysScroll(page: Page, width: number) {
  const sizes = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(sizes.scroll, `page ${JSON.stringify(sizes)}`).toBeLessThanOrEqual(width);
  expect(sizes.body, `body ${JSON.stringify(sizes)}`).toBeLessThanOrEqual(width);
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.inner);
}

/** The share of the viewport where a tap reaches the map canvas, on a 10 px grid (UI on top counts as covered). */
function mapShare(page: Page) {
  return page.evaluate(() => {
    let map = 0;
    let all = 0;
    for (let y = 5; y < innerHeight; y += 10)
      for (let x = 5; x < innerWidth; x += 10) {
        all++;
        if (document.elementFromPoint(x, y)?.classList.contains('maplibregl-canvas')) map++;
      }
    return map / all;
  });
}

/** Each attribution is on screen and on top at its centre: nothing covers it. */
async function attributionsShow(page: Page) {
  const attribution = page.locator('.maplibregl-ctrl-attrib');
  await expect(attribution).toBeVisible();
  for (const text of ['© OpenStreetMap contributors', '© Overture Maps Foundation', 'OpenFreeMap']) await expect(attribution).toContainText(text);
  const shown = await attribution.evaluate((el) => {
    const r = el.getBoundingClientRect();
    // At its centre, and at both ends of its middle line.
    const onTop = [r.left + 3, r.left + r.width / 2, r.right - 3].every((x) => {
      const hit = document.elementFromPoint(x, r.top + r.height / 2);
      return hit !== null && el.contains(hit);
    });
    const panel = document.querySelector('.panel')!.getBoundingClientRect();
    return {
      onTop,
      inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      clearOfSheet: r.bottom <= panel.top + 0.5 || r.left >= panel.right - 0.5,
    };
  });
  expect(shown).toEqual({ onTop: true, inView: true, clearOfSheet: true });
}

/** At least 44 x 44 CSS px: a finger-sized target. */
async function fingerSized(target: Locator, name: string) {
  const box = await target.boundingBox();
  expect(box, `${name} is laid out`).not.toBeNull();
  expect(box!.width, `${name} width`).toBeGreaterThanOrEqual(44 - 0.5);
  expect(box!.height, `${name} height`).toBeGreaterThanOrEqual(44 - 0.5);
}

const VIEW_BUTTONS = ['view-tilt-up', 'view-tilt-down', 'view-rotate-left', 'view-rotate-right', 'view-top', 'view-3d', 'view-to-plot', 'help-button'];

/** Corners on the map above the collapsed sheet and below the results, clear of the controls on the right. */
const PHONE_CORNERS = (height: number): XY[] => {
  const top = Math.round(height * 0.33);
  const bottom = Math.round(height * 0.6);
  return [[60, top], [220, top], [220, bottom], [60, bottom]];
};

const angle = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

for (const [width, height] of [[390, 844], [360, 740]]) {
  test.describe(`phone ${width} x ${height}`, () => {
    test.use(phone(width, height));

    test('collapsed sheet: title and main actions, the map at least 40%, attributions clear, finger-sized targets, no sideways scroll', async ({ page }) => {
      await open(page);
      await noSidewaysScroll(page, width);
      const toggle = sheetToggle(page);
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByRole('heading', { name: 'Bangkok buildable envelope' })).toBeVisible();
      await expect(button(page, 'Draw plot')).toBeVisible();
      await expect(page.getByTestId('demo-sukhumvit')).toBeVisible();
      // The legend is folded behind its button; the results card is not there yet.
      await expect(page.getByTestId('legend')).not.toHaveAttribute('open', '');
      await expect(page.getByTestId('legend-ordinary')).toBeHidden();
      expect(await mapShare(page), 'map share, no plot').toBeGreaterThanOrEqual(0.4);
      await attributionsShow(page);

      for (const name of ['Draw plot', 'Undo', 'Redo', 'Zoom in', 'Zoom out']) await fingerSized(button(page, name), name);
      await openSection(page, 'view');
      for (const id of ['demo-sukhumvit', 'demo-soi', 'demo-corner', 'sheet-toggle', ...VIEW_BUTTONS]) await fingerSized(page.getByTestId(id), id);
      await closeSection(page, 'view');
      await fingerSized(page.locator('.maplibregl-ctrl-compass'), 'compass');
      await fingerSized(page.getByTestId('open-view'), 'legend button'); // the legend is in the View menu

      // A demo by tap: the plot, the result as a one-line strip, the legend still folded.
      await page.getByTestId('demo-sukhumvit').tap();
      await expect(page.getByTestId('results-card')).toBeVisible();
      await expect(page.getByTestId('results-summary')).toContainText('max floor area');
      await expect(page.getByTestId('results-max-gfa')).toBeHidden();
      await expect(page.getByTestId('zone-banner')).toBeVisible();
      await noSidewaysScroll(page, width);
      expect(await mapShare(page), 'map share, demo').toBeGreaterThanOrEqual(0.4);
      await attributionsShow(page);
      await fingerSized(button(page, 'Clear plot'), 'Clear plot');
      await fingerSized(page.getByTestId('results-toggle'), 'results toggle');
      const strip = (await page.getByTestId('results-card').boundingBox())!;
      expect(strip.height, 'the folded results are a strip').toBeLessThanOrEqual(80);
      // The plot is on screen, above the sheet.
      const sheetTop = (await page.locator('.panel').boundingBox())!.y;
      for (const corner of (await site(page).getPlot())!) {
        const [x, y] = await site(page).toScreen(corner);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(sheetTop);
      }

      // The results open in place, then fold again.
      await page.getByTestId('results-toggle').tap();
      await expect(page.getByTestId('results-toggle')).toHaveAttribute('aria-expanded', 'true');
      for (const id of ['results-max-gfa', 'results-ordinary', 'results-highrise', 'results-design-A', 'results-design-B']) {
        await page.getByTestId(id).scrollIntoViewIfNeeded();
        await expect(page.getByTestId(id)).toBeInViewport();
      }
      await noSidewaysScroll(page, width);
      await page.getByTestId('results-toggle').tap();
      await expect(page.getByTestId('results-max-gfa')).toBeHidden();

      // The legend opens and folds, and the photoreal switch beside it is finger-sized.
      await page.getByTestId('open-view').tap();
      await expect(page.getByTestId('legend-ordinary')).toBeVisible();
      await fingerSized(page.locator('.photoreal-toggle label'), 'photoreal toggle');
      await page.getByTestId('open-view').tap();
      await expect(page.getByTestId('legend-ordinary')).toBeHidden();

      // Expanded: at most 70% of the height, scrolling inside; every input reachable; finger-sized steppers.
      await toggle.tap();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(toggle).toHaveText('Hide details');
      const panel = page.locator('.panel');
      const box = (await panel.boundingBox())!;
      expect(box.height).toBeLessThanOrEqual(height * 0.7 + 1);
      expect(box.y + box.height).toBeCloseTo(height, 0);
      const scroll = await panel.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, overflowY: getComputedStyle(el).overflowY }));
      expect(scroll.overflowY).toBe('auto');
      expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
      await openSection(page, 'design-A');
      for (const name of ['Design A: one floor less', 'Design A: one floor more']) {
        await page.getByRole('button', { name }).scrollIntoViewIfNeeded();
        await expect(page.getByRole('button', { name })).toBeInViewport();
        await fingerSized(page.getByRole('button', { name }), name);
      }
      await page.getByRole('radio', { name: 'Hotel' }).scrollIntoViewIfNeeded();
      await page.getByRole('radio', { name: 'Hotel' }).tap();
      await expect(page.getByRole('radio', { name: 'Hotel' })).toBeChecked();
      await noSidewaysScroll(page, width);
      // The attribution moved up with the sheet: still on top.
      await attributionsShow(page);
      await toggle.tap();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByRole('radio', { name: 'Hotel' })).toBeHidden();
    });

    test('a plot drawn by taps: the sheet folds to the drawing buttons, and Finish plot gives a result', async ({ page }) => {
      await open(page);
      const toggle = sheetToggle(page);
      await toggle.tap();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await button(page, 'Draw plot').tap();
      // Folded on its own: the count, Undo corner, Finish plot and Cancel; the Draw plot row and the demos go.
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 0 corners placed');
      await expect(page.getByTestId('finish-why')).toBeVisible();
      await expect(button(page, 'Draw plot')).toBeHidden();
      await expect(page.getByTestId('demo-sukhumvit')).toBeHidden();
      for (const name of ['Undo corner', 'Finish plot', 'Cancel']) await fingerSized(button(page, name), name);
      expect(await mapShare(page), 'map share while drawing').toBeGreaterThanOrEqual(0.4);
      await noSidewaysScroll(page, width);

      const corners = PHONE_CORNERS(height);
      for (const [i, [x, y]] of corners.entries()) {
        await page.touchscreen.tap(x, y);
        await expect(page.getByTestId('drawing-corners')).toHaveText(`New plot: ${i + 1} corner${i ? 's' : ''} placed`);
      }
      // Each corner is where it was tapped.
      const points = (await site(page).getDrawing())!.points!.slice(0, 4);
      for (const [i, p] of points.entries()) {
        const [x, y] = await site(page).toScreen(p);
        expect(Math.hypot(x - corners[i][0], y - corners[i][1]), `corner ${i + 1}`).toBeLessThan(2);
      }
      await button(page, 'Undo corner').tap();
      await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 3 corners placed');
      await page.touchscreen.tap(...corners[3]);
      await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 4 corners placed');
      await button(page, 'Finish plot').tap();
      await expect(page.getByTestId('drawing')).toHaveCount(0);
      expect(await site(page).getPlot()).toHaveLength(4);
      await expect(page.getByTestId('results-card')).toBeVisible();
      expect((await site(page).getResult()).maxGfaM2).toBeGreaterThan(0);
      // Back to the main actions, still folded.
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(button(page, 'Draw plot')).toBeVisible();
      await expect(button(page, 'Clear plot')).toBeVisible();
      await noSidewaysScroll(page, width);
    });

    test('the view buttons and the help card work by tap', async ({ page }) => {
      await open(page);
      const before = await site(page).camera();
      await page.getByTestId('open-view').tap();
      await page.getByTestId('view-rotate-right').tap();
      await expect.poll(async () => angle((await site(page).camera()).bearing, before.bearing)).toBeCloseTo(30, 1);
      await page.getByTestId('view-tilt-down').tap();
      await expect.poll(async () => (await site(page).camera()).pitch).toBeCloseTo(before.pitch - 15, 1);
      await page.getByTestId('view-top').tap();
      await expect.poll(async () => (await site(page).camera()).pitch).toBeCloseTo(0, 1);

      await page.getByTestId('help-button').tap();
      const card = page.getByTestId('help-card');
      await expect(card).toBeVisible();
      await expect(page.getByTestId('help-button')).toHaveAttribute('aria-expanded', 'true');
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await noSidewaysScroll(page, width);
      await fingerSized(card.getByRole('button', { name: 'Close' }), 'help close');
      await card.getByRole('button', { name: 'Close' }).tap();
      await expect(card).toHaveCount(0);
      // A tap outside closes it too.
      await openSection(page, 'view');
      await page.getByTestId('help-button').tap();
      await expect(card).toBeVisible();
      await page.touchscreen.tap(Math.round(width / 2), Math.round(height * 0.8));
      await expect(card).toHaveCount(0);
    });
  });
}

test.describe('phone 844 x 390 (landscape) and tablet 768 x 1024', () => {
  test.describe('844 x 390', () => {
    test.use(phone(844, 390));

    test('landscape: the sheet is a side panel, usable; nothing scrolls sideways; the controls fit above the attribution', async ({ page }) => {
      await open(page);
      await noSidewaysScroll(page, 844);
      const panel = (await page.locator('.panel').boundingBox())!;
      expect(panel.x).toBe(0);
      expect(panel.width).toBeLessThanOrEqual(844 * 0.46 + 1);
      await fingerSized(button(page, 'Draw plot'), 'Draw plot');
      await openSection(page, 'view');
      await page.getByTestId('help-button').scrollIntoViewIfNeeded();
      const help = (await page.getByTestId('help-button').boundingBox())!;
      const attribution = (await page.locator('.maplibregl-ctrl-attrib').boundingBox())!;
      expect(help.y + help.height, 'the view buttons end above the attribution').toBeLessThanOrEqual(attribution.y);
      expect(help.x).toBeGreaterThan(panel.x + panel.width);
      await closeSection(page, 'view');
      await attributionsShow(page);
      expect(await mapShare(page)).toBeGreaterThanOrEqual(0.4);
      await page.getByTestId('demo-corner').tap();
      await expect(page.getByTestId('results-card')).toBeVisible();
      await sheetToggle(page).tap();
      // The open side panel takes no height from the result strip beside it.
      expect((await page.getByTestId('results-card').boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'true');
      const expanded = (await page.locator('.panel').boundingBox())!;
      expect(expanded.height).toBeLessThanOrEqual(390 + 0.5);
      await page.getByRole('radio', { name: 'Office' }).scrollIntoViewIfNeeded();
      await page.getByRole('radio', { name: 'Office' }).tap();
      await expect(page.getByRole('radio', { name: 'Office' })).toBeChecked();
      await noSidewaysScroll(page, 844);
      await attributionsShow(page);
      await settle(page);
      await page.screenshot({ path: 'e2e/screenshots/s12-landscape.png' });
    });
  });

  test.describe('768 x 1024', () => {
    test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

    test('a tablet in portrait keeps the desktop layout, with nothing overlapping and no sideways scroll', async ({ page }) => {
      await open(page);
      await expect(sheetToggle(page)).toBeHidden();
      await page.getByTestId('demo-sukhumvit').tap();
      await expect(page.getByTestId('results-max-gfa')).toBeVisible();
      await noSidewaysScroll(page, 768);
      // Approval A4: the panel holds the result, and overlaps no map control.
      await expect(page.locator('.panel').getByTestId('results-card')).toBeVisible();
      const { shown, bad } = await controlsClear(page);
      expect(shown, 'the map controls that show').toEqual(expect.arrayContaining(['maplibregl-ctrl-zoom-in', 'maplibregl-ctrl-compass']));
      expect(bad).toEqual([]);
    });
  });
});

test.describe('desktop 1280 x 720', () => {
  test('the view buttons sit under the zoom buttons, clear of the results card, the legend and the attribution', async ({ page }) => {
    await open(page);
    await page.getByTestId('demo-sukhumvit').click();
    await expect(page.getByTestId('results-max-gfa')).toBeVisible();
    await expect(sheetToggle(page)).toBeHidden();
    await expect(page.getByTestId('results-toggle')).toBeHidden();
    // Approval A4: one click on View shows all 10 legend entries.
    await page.getByTestId('open-view').click();
    for (const key of ['ordinary', 'highrise', 'massing', 'beyond', 'real', 'estimated', 'plot', 'road', 'zone', 'stations']) {
      await expect(page.getByTestId(`legend-${key}`)).toBeVisible();
    }
    const view = (await page.locator('.view-controls').boundingBox())!;
    const zoom = (await button(page, 'Zoom in').boundingBox())!;
    expect(Math.abs(view.x + view.width - (zoom.x + zoom.width))).toBeLessThan(1);
    expect(view.y).toBeGreaterThan(zoom.y);
    // The View button, the view buttons themselves, and the whole menu they are in (the legend is in it too).
    const region = page.locator(`#${await page.getByTestId('open-view').getAttribute('aria-controls')}`);
    await expect(region).toBeVisible();
    const boxes = {
      'the View button': view,
      'the view buttons': (await page.getByRole('group', { name: 'View', exact: true }).boundingBox())!,
      'the View menu': (await region.boundingBox())!,
    };
    for (const [what, box] of Object.entries(boxes))
      for (const sel of ['[data-testid="results-card"]', '[data-testid="legend"]', '.maplibregl-ctrl-attrib', '.panel']) {
        if (what === 'the View menu' && sel.includes('legend')) continue;
        const other = (await page.locator(sel).boundingBox())!;
        const overlap =
          box.x < other.x + other.width && other.x < box.x + box.width && box.y < other.y + other.height && other.y < box.y + box.height;
        expect(overlap, `${what} overlap ${sel}`).toBe(false);
      }
    for (const id of VIEW_BUTTONS) {
      const b = page.getByTestId(id);
      await expect(b).toBeVisible();
      await expect(b).toHaveAttribute('title', /.+/);
      await expect(b).toHaveAttribute('aria-label', /.+/);
    }
    await noSidewaysScroll(page, 1280);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s12-desktop.png' });
  });

  test('each view button moves the camera as named; Back to plot fits the plot', async ({ page }) => {
    await open(page);
    const camera = () => site(page).camera();
    const start = await camera();
    expect(start).toMatchObject({ pitch: 60, bearing: -15, maxPitch: 60, minPitch: 0 });
    const press = async (id: string) => {
      await openSection(page, 'view');
      await page.getByTestId(id).click();
    };
    await openSection(page, 'view');
    const pitchIs = (p: number) => expect.poll(async () => (await camera()).pitch, { message: `pitch ${p}` }).toBeCloseTo(p, 1);
    const bearingIs = (b: number) => expect.poll(async () => angle((await camera()).bearing, b), { message: `bearing ${b}` }).toBeCloseTo(0, 1);

    // At the most tilt already: Tilt up is dimmed and does nothing.
    await expect(page.getByTestId('view-tilt-up')).toHaveAttribute('aria-disabled', 'true');
    await page.getByTestId('view-tilt-up').click({ force: true }); // aria-disabled: Playwright would wait for it
    await pitchIs(60);
    await press('view-tilt-down');
    await pitchIs(45);
    await expect(page.getByTestId('view-tilt-up')).not.toHaveAttribute('aria-disabled', 'true');
    // Two quick presses step from where the first is going: exactly 30 degrees.
    await press('view-tilt-down');
    await press('view-tilt-down');
    await pitchIs(15);
    await press('view-tilt-up');
    await pitchIs(30);
    expect(angle((await camera()).bearing, -15)).toBeCloseTo(0, 1);
    await press('view-rotate-right');
    await bearingIs(15);
    await press('view-rotate-left');
    await press('view-rotate-left');
    await bearingIs(-45);
    expect((await camera()).pitch).toBeCloseTo(30, 1);
    await press('view-top');
    await pitchIs(0);
    await bearingIs(0);
    await expect(page.getByTestId('view-tilt-down')).toHaveAttribute('aria-disabled', 'true');
    await press('view-3d');
    await pitchIs(60);
    await bearingIs(-15);

    // Back to plot with no plot: the site centre. Pan away first with the keyboard.
    await page.locator('.maplibregl-canvas').focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(async () => Math.abs((await camera()).center[0] - start.center[0])).toBeGreaterThan(0.0005);
    await press('view-to-plot');
    await expect.poll(async () => Math.hypot(...(await camera()).center.map((v, i) => v - start.center[i]))).toBeLessThan(1e-6);

    // With a plot: pan off it, then Back to plot puts every corner in view, keeping the tilt and bearing.
    await page.getByTestId('demo-corner').click();
    await expect(page.getByTestId('results-card')).toBeVisible();
    await press('view-rotate-right');
    await press('view-tilt-down');
    await expect.poll(async () => (await camera()).pitch).toBeCloseTo(35, 1);
    const turned = await camera();
    await page.locator('.maplibregl-canvas').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
    await expect.poll(async () => Math.hypot(...(await camera()).center.map((v, i) => v - turned.center[i]))).toBeGreaterThan(0.0003);
    await press('view-to-plot');
    await expect.poll(async () => {
      const c = await camera();
      return Math.abs(c.pitch - turned.pitch) + Math.abs(angle(c.bearing, turned.bearing)) + Math.hypot(c.center[0] - turned.center[0], c.center[1] - turned.center[1]) * 1e3;
    }).toBeLessThan(0.5);
    for (const corner of (await site(page).getPlot())!) {
      const [x, y] = await site(page).toScreen(corner);
      expect(x).toBeGreaterThan(384);
      expect(x).toBeLessThan(1280);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(720);
    }
  });

  test('with reduced motion the camera jumps: no animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await openSection(page, 'view');
    await page.getByTestId('view-tilt-down').click();
    // Read in the same task as nothing else: the jump is done when the click returns.
    expect(await page.evaluate(() => (window as unknown as Win).__site.getCamera().pitch)).toBeCloseTo(45, 5);
    await page.getByTestId('view-rotate-right').click();
    expect(await page.evaluate(() => (window as unknown as Win).__site.getCamera().bearing)).toBeCloseTo(15, 5);
  });

  test('keyboard with the map focused: Shift+arrows tilt and rotate, arrows pan, + and - zoom', async ({ page }) => {
    await open(page);
    const camera = () => site(page).camera();
    // A click on the map focuses it (and does nothing else with no plot and no drawing).
    await page.mouse.click(700, 420);
    await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('maplibregl-canvas'))).toBe(true);
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => (await camera()).pitch).toBeCloseTo(50, 1);
    await page.keyboard.press('Shift+ArrowUp');
    await expect.poll(async () => (await camera()).pitch).toBeCloseTo(60, 1);
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => angle((await camera()).bearing, 0)).toBeCloseTo(0, 1);
    // One press at a time: MapLibre steps from where the camera is, so a press during the last one's 300 ms ease
    // adds less than a full step.
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(async () => angle((await camera()).bearing, -15)).toBeCloseTo(0, 1);
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(async () => angle((await camera()).bearing, -30)).toBeCloseTo(0, 1);
    const zoom = (await camera()).zoom;
    await page.keyboard.press('+');
    await expect.poll(async () => (await camera()).zoom).toBeCloseTo(zoom + 1, 1);
    await page.keyboard.press('-');
    await expect.poll(async () => (await camera()).zoom).toBeCloseTo(zoom, 1);
    const centre = (await camera()).center;
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => Math.hypot(...(await camera()).center.map((v, i) => v - centre[i]))).toBeGreaterThan(0.0001);
    // The S11 keys still belong to the drawing: Shift+arrows tilt while drawing, and Escape still cancels it.
    await button(page, 'Draw plot').click();
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => (await camera()).pitch).toBeCloseTo(50, 1);
    await expect(page.getByTestId('drawing')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('drawing')).toHaveCount(0);
  });

  test('mouse: right-drag and Ctrl+drag rotate and tilt; the compass faces north and looks straight down', async ({ page }) => {
    await open(page);
    const camera = () => site(page).camera();
    const start = await camera();
    await page.mouse.move(700, 420);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(800, 480, { steps: 12 });
    await page.mouse.up({ button: 'right' });
    await expect.poll(async () => (await camera()).pitch).toBeLessThan(start.pitch - 10);
    const afterRight = await camera();
    expect(Math.abs(angle(afterRight.bearing, start.bearing))).toBeGreaterThan(5);
    await page.keyboard.down('Control');
    await page.mouse.move(700, 420);
    await page.mouse.down();
    await page.mouse.move(600, 400, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    await expect.poll(async () => Math.abs(angle((await camera()).bearing, afterRight.bearing))).toBeGreaterThan(5);
    await page.locator('.maplibregl-ctrl-compass').click();
    await expect.poll(async () => {
      const c = await camera();
      return Math.abs(c.pitch) + Math.abs(c.bearing);
    }).toBeLessThan(0.01);
  });

  test('double-click zooms in, but not while drawing, where on the last corner it finishes the plot', async ({ page }) => {
    await open(page);
    const camera = () => site(page).camera();
    // Not drawing: a double-click zooms in (terra-draw turned it off for good; the app owns it now).
    const opening = (await camera()).zoom;
    await page.mouse.dblclick(650, 620);
    await expect.poll(async () => (await camera()).zoom).toBeCloseTo(opening + 1, 1);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect.poll(async () => (await camera()).zoom).toBeCloseTo(opening, 1);
    const zoom = (await camera()).zoom;
    await button(page, 'Draw plot').click();
    // A double-click adds one corner (the second click is the same spot) and does not zoom.
    await page.mouse.dblclick(560, 300);
    await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 1 corner placed');
    for (const [x, y] of [[780, 300], [780, 480]] as XY[]) {
      await page.mouse.move(x, y, { steps: 4 });
      await page.mouse.down();
      await page.mouse.up();
      await expect(page.getByTestId('drawing-corners')).not.toHaveText('New plot: 1 corner placed');
    }
    await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 3 corners placed');
    // On the last corner, at a person's pace (150 ms between the clicks): the first click finishes the plot, and the
    // double-click's dblclick comes with the second, after the drawing has ended.
    await page.mouse.move(780, 480, { steps: 4 });
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(150);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await expect(page.getByTestId('drawing')).toHaveCount(0);
    expect(await site(page).getPlot()).toHaveLength(3);
    await page.waitForTimeout(1000); // the zoom animation would take 500 ms (none should start)
    expect((await camera()).zoom).toBeCloseTo(zoom, 6);
    // Not drawing (after the double-click time): a double-click zooms in again.
    await page.mouse.dblclick(650, 620); // on the map, clear of the plot, the results card and the legend
    await expect.poll(async () => (await camera()).zoom).toBeGreaterThan(zoom + 0.5);
  });

  test('the help card: opened by its labelled button, closed by Close, a click outside and Escape; Escape leaves a drawing open', async ({ page }) => {
    await open(page);
    await openSection(page, 'view');
    const help = page.getByTestId('help-button');
    await expect(help).toHaveText('Help');
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    const card = page.getByTestId('help-card');
    await expect(card).toHaveCount(0); // not open on load
    await help.click();
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('role', 'dialog');
    await expect(card.getByRole('heading', { name: 'How to move the map' })).toBeVisible();
    for (const group of ['The buttons on the right', 'Mouse', 'Trackpad', 'Keyboard (click the map first)', 'Touch'])
      await expect(card.getByRole('heading', { name: group, exact: true })).toBeVisible();
    for (const text of ['Right-drag, or Ctrl+drag', 'Shift+↑ and Shift+↓ tilt', 'Pinch, or scroll with two fingers', 'Twist two fingers to rotate', 'Drag two fingers up or down to tilt', 'Compass'])
      await expect(card).toContainText(text);
    // Clear of the sidebar, inside the window.
    const box = (await card.boundingBox())!;
    const panel = (await page.locator('.panel').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(panel.x + panel.width);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
    await card.getByRole('button', { name: 'Close' }).click();
    await expect(card).toHaveCount(0);
    await expect(help).toBeFocused();
    await openSection(page, 'view');
    await help.click();
    await expect(card).toBeVisible();
    await help.click(); // the button toggles
    await expect(card).toHaveCount(0);
    await help.click();
    await page.mouse.click(1000, 600); // outside
    await expect(card).toHaveCount(0);
    await openSection(page, 'view');
    await help.click();
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);

    // While drawing: Escape closes the card only; the next Escape cancels the drawing.
    await button(page, 'Draw plot').click();
    for (const [x, y] of [[560, 300], [780, 300]] as XY[]) {
      await page.mouse.move(x, y, { steps: 4 });
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(300);
    }
    await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 2 corners placed');
    await openSection(page, 'view');
    await help.click();
    await expect(card).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 2 corners placed');
    expect((await site(page).getDrawing())?.placed).toBe(2);
    await page.locator('.maplibregl-canvas').focus();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('drawing')).toHaveCount(0);
  });
});

/** Boxes that meet by more than half a pixel. */
const MEETS = `(a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5`;

/** Every map control that shows (MapLibre's buttons, the view buttons, Help): on screen, and its box meets neither
 *  the attribution nor the sheet. */
function controlsClear(page: Page) {
  return page.evaluate((meetsSource) => {
    const meets = eval(meetsSource) as (a: DOMRect, b: DOMRect) => boolean;
    const attribution = document.querySelector('.maplibregl-ctrl-attrib')!.getBoundingClientRect();
    const sheet = document.querySelector('.panel')!.getBoundingClientRect();
    const bad: string[] = [];
    const shown: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.maplibregl-ctrl-top-right button')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const name = el.dataset.testid ?? [...el.classList].find((c) => c.startsWith('maplibregl-ctrl-')) ?? el.title;
      // The View menu scrolls inside itself on a small phone: what counts is the part of the button that shows.
      const menu = el.closest('[id^="section-"]')?.getBoundingClientRect();
      if (menu && (r.top >= menu.bottom - 0.5 || r.bottom <= menu.top + 0.5)) continue; // scrolled out of the menu
      if (menu) [r.y, r.height] = [Math.max(r.top, menu.top), Math.min(r.bottom, menu.bottom) - Math.max(r.top, menu.top)];
      shown.push(name);
      if (meets(r, attribution)) bad.push(`${name} meets the attribution`);
      if (meets(r, sheet)) bad.push(`${name} meets the sheet`);
      if (r.top < -0.5 || r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) bad.push(`${name} is off screen`);
    }
    // The open View menu as a whole, not only its buttons.
    const view = document.getElementById(document.querySelector('[data-testid="open-view"]')!.getAttribute('aria-controls')!)!.getBoundingClientRect();
    if (view.height > 0) {
      if (meets(view, attribution)) bad.push('the View menu meets the attribution');
      if (meets(view, sheet)) bad.push('the View menu meets the sheet');
      if (view.top < -0.5 || view.left < -0.5 || view.right > innerWidth + 0.5 || view.bottom > innerHeight + 0.5) bad.push('the View menu is off screen');
    }
    return { shown, bad };
  }, MEETS);
}

for (const [width, height] of [[390, 844], [360, 740], [375, 667], [320, 568]]) {
  test.describe(`phone ${width} x ${height}: the map controls`, () => {
    test.use(phone(width, height));

    test('every control that shows is clear of the attribution and the sheet, folded and open, with and without a plot, and while drawing (S12 C1)', async ({ page }) => {
      await open(page);
      const short = height <= 700;
      const check = async (state: string, viewButtons: boolean) => {
        // The state the label names, before openSection, which folds an open sheet by itself.
        await expect(sheetToggle(page), state).toHaveAttribute('aria-expanded', String(!viewButtons));
        await expect(page.getByTestId('open-view'), state).toBeVisible({ visible: viewButtons });
        // The view buttons are in the View menu: open with the sheet folded, closed with the sheet open.
        if (viewButtons) await openSection(page, 'view');
        await expect.poll(async () => (await controlsClear(page)).bad, { message: state }).toEqual([]);
        const { shown } = await controlsClear(page);
        // The compass always; + and - where the phone is taller than 700 px; the view buttons with the sheet folded.
        expect(shown.includes('maplibregl-ctrl-compass'), `${state}: ${shown}`).toBe(true);
        expect(shown.includes('maplibregl-ctrl-zoom-in'), `${state}: ${shown}`).toBe(!short);
        expect(shown.includes('help-button'), `${state}: ${shown}`).toBe(viewButtons);
        expect(shown.includes('view-tilt-down'), `${state}: ${shown}`).toBe(viewButtons);
        if (viewButtons) await closeSection(page, 'view');
      };
      await check('folded, no plot', true);
      await sheetToggle(page).tap();
      await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'true');
      await check('open, no plot', false);
      await sheetToggle(page).tap();
      await page.getByTestId('demo-sukhumvit').tap();
      await expect(page.getByTestId('results-card')).toBeVisible();
      await check('folded, a plot', true);
      await sheetToggle(page).tap();
      await check('open, a plot', false);
      await openSection(page, 'road');
      // The road name and width fields are finger-sized too.
      const fields = page.locator('.road-edge-fields input');
      expect(await fields.count()).toBeGreaterThan(0);
      for (const field of await fields.all()) expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44 - 0.5);
      await button(page, 'Clear plot').tap();
      await button(page, 'Draw plot').tap();
      await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'false');
      await check('folded, drawing', true);
      await button(page, 'Cancel').tap();
      // The help card on a phone opens on the touch gestures.
      await openSection(page, 'view');
      await page.getByTestId('help-button').tap();
      await expect(page.getByTestId('help-card').locator('h3').first()).toHaveText('Touch');
      await expect(page.getByTestId('help-card').getByText('Twist two fingers to rotate')).toBeInViewport();
    });
  });
}

test.describe('568 x 320, a small phone on its side', () => {
  test.use(phone(568, 320));

  test('the open results card reads in one column, unclipped; the open legend stays above the attribution (S12 W1)', async ({ page }) => {
    await open(page);
    await page.getByTestId('demo-sukhumvit').tap();
    await expect(page.getByTestId('results-card')).toBeVisible();
    await page.getByTestId('results-toggle').tap();
    await page.getByTestId('open-view').tap();
    await expect(page.locator('.map-legend')).toBeVisible();
    const fit = await page.evaluate((meetsSource) => {
      const meets = eval(meetsSource) as (a: DOMRect, b: DOMRect) => boolean;
      const card = document.querySelector<HTMLElement>('[data-testid="results-card"]')!;
      const legend = document.querySelector('.map-legend')!.getBoundingClientRect();
      const attribution = document.querySelector('.maplibregl-ctrl-attrib')!.getBoundingClientRect();
      const columns = getComputedStyle(card.querySelector('dl')!).gridTemplateColumns.split(' ').length;
      return { sideways: card.scrollWidth - card.clientWidth, columns, legendOnAttribution: meets(legend, attribution) };
    }, MEETS);
    expect(fit).toEqual({ sideways: 0, columns: 1, legendOnAttribution: false });
    await attributionsShow(page);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s12-landscape-small.png' });
  });
});

for (const [width, height] of [[768, 1024], [1024, 768]]) {
  test.describe(`tablet ${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    // Approval A4: was "clear of the sidebar and the results card"; the zone line is in the panel now.
    test('the zone line shows in full, in the panel, with every section closed (S12 W2)', async ({ page }) => {
      await open(page);
      await page.getByTestId('demo-sukhumvit').click();
      const banner = page.getByTestId('zone-banner');
      await expect(banner).toBeVisible();
      await expect.poll(() =>
        banner.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + 4, r.top + r.height / 2);
          const hitRight = document.elementFromPoint(r.right - 4, r.top + r.height / 2);
          const panel = document.querySelector('.panel')!.getBoundingClientRect();
          return {
            onTop: Boolean(hit && el.contains(hit) && hitRight && el.contains(hitRight)),
            inPanel: r.left >= panel.left && r.right <= panel.right && r.top >= panel.top && r.bottom <= Math.min(panel.bottom, innerHeight),
            openSections: document.querySelectorAll('[data-testid^="open-"][aria-expanded="true"]').length,
          };
        }),
      ).toEqual({ onTop: true, inPanel: true, openSections: 0 });
    });
  });
}

test.describe('desktop, short window and corner drags', () => {
  // Approval A4: was "the open legend covers no map control"; the legend is in the View menu now.
  test('1280 x 501: the open View menu covers no zoom or compass button (S12 W4)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 501 });
    await open(page);
    await page.getByTestId('demo-sukhumvit').click();
    const openView = page.getByTestId('open-view');
    await openView.click();
    await expect(openView).toHaveAttribute('aria-expanded', 'true');
    const menu = await openView.getAttribute('aria-controls');
    await expect(page.locator(`#${menu}`)).toBeVisible(); // and so not of zero size
    await expect(page.getByTestId('view-tilt-up')).toBeInViewport({ ratio: 1 });
    const { buttons, hits } = await page.evaluate(([id, meetsSource]) => {
      const meets = eval(meetsSource) as (a: DOMRect, b: DOMRect) => boolean;
      const view = document.getElementById(id)!.getBoundingClientRect();
      const all = [...document.querySelectorAll<HTMLElement>('.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out, .maplibregl-ctrl-compass')];
      return {
        buttons: all.filter((b) => b.getBoundingClientRect().height > 0).length,
        hits: all.filter((b) => meets(b.getBoundingClientRect(), view)).map((b) => b.getAttribute('aria-label')),
      };
    }, [menu!, MEETS] as const);
    expect(buttons).toBe(3);
    expect(hits).toEqual([]);
  });

  test('a right-drag or Ctrl+drag from a plot corner rotates the map and leaves the corner (S12 W5)', async ({ page }) => {
    await open(page);
    await page.getByTestId('demo-sukhumvit').click();
    await settle(page);
    const plot = (await site(page).getPlot())!;
    const camera = () => site(page).camera();
    const start = await camera();
    const [x, y] = await site(page).toScreen(plot[0]);
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + 100, y + 40, { steps: 12 });
    await page.mouse.up({ button: 'right' });
    await expect.poll(async () => Math.abs(angle((await camera()).bearing, start.bearing))).toBeGreaterThan(5);
    expect(await site(page).getPlot()).toEqual(plot);
    const turned = await camera();
    const [cx, cy] = await site(page).toScreen(plot[1]);
    await page.keyboard.down('Control');
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 100, cy - 20, { steps: 12 });
    await page.mouse.up();
    await page.keyboard.up('Control');
    await expect.poll(async () => Math.abs(angle((await camera()).bearing, turned.bearing))).toBeGreaterThan(5);
    expect(await site(page).getPlot()).toEqual(plot);
    // A plain drag from a corner still moves it.
    const [dx, dy] = await site(page).toScreen(plot[2]);
    await page.mouse.move(dx, dy);
    await page.mouse.down();
    await page.mouse.move(dx + 15, dy + 10, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => JSON.stringify(await site(page).getPlot())).not.toBe(JSON.stringify(plot));
  });
});

test.describe('phone 390 x 844: screenshots', () => {
  test.use(phone(390, 844));

  test('collapsed, expanded, drawing and a demo', async ({ page }) => {
    await open(page);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s12-collapsed.png' });
    await sheetToggle(page).tap();
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s12-expanded.png' });
    await button(page, 'Draw plot').tap();
    for (const [i, [x, y]] of PHONE_CORNERS(844).slice(0, 3).entries()) {
      await page.touchscreen.tap(x, y);
      await expect(page.getByTestId('drawing-corners')).toHaveText(`New plot: ${i + 1} corner${i ? 's' : ''} placed`);
    }
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s12-drawing.png' });
    await button(page, 'Cancel').tap();
    await sheetToggle(page).tap();
    await page.getByTestId('demo-sukhumvit').tap();
    await expect(page.getByTestId('results-card')).toBeVisible();
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s12-demo.png' });
  });
});
