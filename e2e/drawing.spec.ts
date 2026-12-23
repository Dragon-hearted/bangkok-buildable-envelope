// The drawing state of the panel (specs/ui-polish/plan.md, section 2 and slice 6): only the count, one hint, the area
// so far, the reason a click is refused and three buttons, with More. Every test fails on a console error or an uncaught page
// error (the fixture of e2e/break.spec.ts), except the network failure one of them provokes.
import { expect, test as base, type Page } from '@playwright/test';
import { openSection, TOOL } from './helpers';

type LonLat = [number, number];
type XY = [number, number];
interface Site {
  setPlot(ring: LonLat[]): void;
  getPlot(): LonLat[] | null;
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

/** The 40 x 45 m plot of e2e/s5.spec.ts, edge 0 along the south side of Sukhumvit Road. */
const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];
// Screen corners on the map, clear of the panel (as in e2e/s11.spec.ts).
const SQUARE: XY[] = [[560, 300], [780, 300], [780, 480], [560, 480]];
/** Each edge is fine as it is clicked, but the closing edge after the seventh corner crosses edge 4. */
const SPIRAL: XY[] = [[560, 290], [780, 290], [780, 510], [590, 510], [590, 350], [740, 350], [740, 470]];
/** After SQUARE's first three corners: the edge to here crosses the first edge. */
const CROSSING: XY = [660, 220];
const CROSSES = 'The plot crosses itself. Edges must not cross or touch.';
const HINT = 'Click each corner. To close, click the first one.';
const OLD_PLOT = 'Result of the old plot. It changes when you finish the new one.';
const DRAW_BUTTONS =['Finish plot', 'Undo corner', 'Cancel'];
/** The rest (start over, the demos) is in More, which the folded phone sheet leaves out. */
const BUTTONS = [...DRAW_BUTTONS, 'More'];

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
  await page.evaluate(() =>
    Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 20_000))]),
  );
  // The number font loads when the first number shows. On a slow connection that changed a height by 1 px between two
  // measurements, so all fonts are here before the first one.
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())).then(() => undefined));
}

/** A click with a pause, so two corners are never read as a double-click (as in e2e/s11.spec.ts). */
async function click(page: Page, [x, y]: XY) {
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const placedText = (n: number) => `New plot: ${n} corner${n === 1 ? '' : 's'} placed`;

async function place(page: Page, corners: XY[], from = 0) {
  for (const [i, c] of corners.entries()) {
    await click(page, c);
    await expect(page.getByTestId('drawing-corners')).toHaveText(placedText(from + i + 1), { timeout: 20_000 });
  }
}

/** What a sighted user sees of step 1: its lines of text, and its buttons with which of them are filled or off. */
const seen = (page: Page) =>
  page.locator('.plot-panel').evaluate((step) => {
    const shows = (e: Element) => {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      const r = e.getBoundingClientRect();
      return r.width > 2 && r.height > 2;
    };
    // Every button with a box counts, also a see-through one: it would still take a click.
    const buttons = [...step.querySelectorAll('button')].filter((b) => b.getClientRects().length > 0);
    return {
      lines: [...step.querySelectorAll('h2, p, span, dt, dd, summary')]
        .filter((e) => shows(e) && !e.closest('button') && !e.parentElement!.closest('p, h2'))
        .map((e) => e.textContent!.trim()),
      buttons: buttons.map((b) => b.textContent!.trim()),
      off: buttons.filter((b) => b.disabled).map((b) => b.textContent!.trim()),
      filled: buttons.filter((b) => getComputedStyle(b).backgroundColor === 'rgb(11, 95, 255)').map((b) => b.textContent!.trim()),
    };
  });

/** Every word that shows in the whole panel (button names too), in or out of step 1. */
const words = (page: Page, where: 'panel' | 'outside step 1' = 'panel') =>
  page.locator('.panel').evaluate((panel, all) => {
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (walker.nextNode()) {
      const e = walker.currentNode.parentElement!;
      const r = e.getBoundingClientRect();
      const shows = e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 2 && r.height > 2;
      if (shows && (all || !e.closest('.plot-panel'))) found.push(walker.currentNode.textContent!);
    }
    return found.join(' ').replace(/\s+/g, ' ').trim();
  }, where === 'panel');

const getPlot = (page: Page) => page.evaluate(() => (window as unknown as Win).__site.getPlot());

/** A ring's area in m², worked out here and not by the app: triangles from the first corner, metres per degree at its latitude. */
function ownArea(ring: LonLat[]) {
  const perDegree = (6_371_008.8 * Math.PI) / 180;
  const [lon0, lat0] = ring[0];
  const xy = ring.map(([lon, lat]) => [(lon - lon0) * perDegree * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * perDegree]);
  let twice = 0;
  for (let i = 1; i < xy.length - 1; i++) twice += xy[i][0] * xy[i + 1][1] - xy[i + 1][0] * xy[i][1];
  return Math.abs(twice) / 2;
}

/** The area on the panel while drawing. */
const m2 = async (page: Page) => (await page.getByTestId('drawing-m2').textContent())!;
/** Where the buttons are. */
const places = async (page: Page, names = BUTTONS) => JSON.stringify(await Promise.all(names.map((name) => button(page, name).boundingBox())));

test.describe('the panel while drawing', () => {
  for (const over of [false, true]) {
    test(`${over ? 'over an existing plot' : 'the first plot'}: the count, one hint, one line and three buttons with More, then a refusal`, async ({ page }) => {
      await open(page);
      if (over) {
        await page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), SUKHUMVIT_PLOT);
        await expect(page.getByTestId('results-max-gfa')).toBeVisible();
        await openSection(page, 'more'); // open before: it goes too
      }
      const others = await words(page, 'outside step 1');
      await button(page, 'Draw plot').click();
      await page.mouse.move(900, 600);
      await expect
        .poll(() => seen(page))
        .toEqual({ lines: [placedText(0), HINT, 'Add at least 3 corners'], buttons: BUTTONS, off: ['Finish plot', 'Undo corner'], filled: [] });
      await expect(button(page, 'Finish plot')).toHaveAccessibleDescription('Add at least 3 corners');

      await place(page, SQUARE.slice(0, 3));
      const areaLine = `Area inside the corners so far: ${await m2(page)}`;
      await expect
        .poll(() => seen(page))
        .toEqual({ lines: [placedText(3), HINT, areaLine], buttons: BUTTONS, off: [], filled: ['Finish plot'] });
      // The whole panel: nothing but the title and the drawing; over a plot, its steps 2 and 3 too, marked as the old plot's.
      if (over) {
        await expect(page.getByTestId('results-old-plot')).toBeInViewport({ ratio: 1 });
        expect(await words(page, 'outside step 1')).toBe(others.replace('3 Result ', `3 Result ${OLD_PLOT} `));
      } else {
        expect(await words(page)).toBe([others, placedText(3), HINT, areaLine, ...BUTTONS].join(' '));
        expect(others).toBe('Bangkok buildable envelope');
      }

      const at = await places(page, DRAW_BUTTONS);
      await click(page, CROSSING);
      await expect(page.getByTestId('plot-error')).toHaveText(CROSSES);
      expect(await places(page, DRAW_BUTTONS), 'the buttons stay at a refusal').toBe(at);
      expect(await seen(page)).toEqual({
        lines: [placedText(3), HINT, areaLine, CROSSES],
        buttons: BUTTONS,
        off: [],
        filled: ['Finish plot'],
      });
      // One filled button in the whole panel.
      const filled = await page
        .locator('.panel button')
        .evaluateAll((all) => all.filter((b) => getComputedStyle(b).backgroundColor === 'rgb(11, 95, 255)').length);
      expect(filled).toBe(1);
    });
  }

  /** The step's controls in the order Tab reaches them, from the link above the step. */
  async function tabbed(page: Page) {
    await page.locator('.panel h1 a').focus();
    const names: string[] = [];
    for (;;) {
      await page.keyboard.press('Tab');
      const name = await page.evaluate(() => {
        const e = document.activeElement;
        return e?.closest('.plot-panel') ? e.textContent!.trim() : null;
      });
      if (name === null) return names;
      names.push(name);
    }
  }
  /** Controls of the panel that take a click and are under 24 px either way. */
  const small = (page: Page) =>
    page.locator('.panel').evaluate((panel) =>
      [...panel.querySelectorAll('button, a[href], input, select, textarea, summary, [role=button], [tabindex]')]
        .map((e) => ({ e, r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && Math.min(r.width, r.height) < 24)
        .map(({ e, r }) => `${e.textContent || e.getAttribute('aria-label')}: ${r.width} x ${r.height}`),
    );

  for (const over of [false, true]) {
    test(`${over ? 'over an existing plot' : 'the first plot'}: More holds the rest, closed at each start; Tab reaches only what shows, and nothing is tiny`, async ({ page }) => {
      await open(page);
      if (over) await page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), SUKHUMVIT_PLOT);
      await button(page, 'Draw plot').click();
      await expect(page.getByTestId('open-more')).toHaveAttribute('aria-expanded', 'false');
      expect(await tabbed(page)).toEqual(['Cancel', 'More']);
      await place(page, SQUARE.slice(0, 3));
      expect(await tabbed(page)).toEqual(BUTTONS);
      expect(await small(page)).toEqual([]);
      for (const name of ['Draw plot', 'Undo', 'Redo', 'Demo plot: Corner plot']) await expect(button(page, name)).toHaveCount(0);

      await openSection(page, 'more');
      for (const name of ['Draw plot', 'Demo plot: Sukhumvit Road', 'Demo plot: Narrow soi', 'Demo plot: Corner plot'])
        await expect(button(page, name)).toBeEnabled();
      for (const name of ['Undo', 'Redo']) await expect(button(page, name)).toBeDisabled();
      expect(await small(page)).toEqual([]);
      await button(page, 'Draw plot').click(); // start over
      await expect(page.getByTestId('drawing-corners')).toHaveText(placedText(0));
      await expect(page.getByTestId('open-more')).toHaveAttribute('aria-expanded', 'false');
      expect((await seen(page)).buttons).toEqual(BUTTONS);
    });
  }

  test.describe('site data', () => {
    test.use({ allowedConsole: [/^Failed to load resource/] });
    test('a data-load failure stays in sight while drawing', async ({ page }) => {
      await page.route('**/data/roads.geojson', (route) => route.fulfill({ status: 500, body: 'server error' }));
      await open(page);
      await button(page, 'Draw plot').click();
      await expect(page.getByTestId('drawing')).toBeVisible();
      await expect(page.getByTestId('data-error')).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('data-error')).toContainText('roads.geojson');
    });
  });
});

test.describe('the area while drawing', () => {
  test('from the third corner, for the corners placed, with no layout jump, and the same after Finish plot', async ({ page }) => {
    await open(page);
    await button(page, 'Draw plot').click();
    const start = await places(page);
    await place(page, SQUARE.slice(0, 2));
    await expect(page.getByTestId('drawing-m2')).toHaveCount(0);
    expect(await places(page), '2 corners').toBe(start);

    await place(page, [SQUARE[2]], 2);
    const three = await m2(page);
    expect(three).toMatch(/^[\d,]+\.\d m²$/);
    expect(await places(page), '3 corners').toBe(start);
    await expect(page.getByTestId('drawing-m2')).toHaveCSS('font-variant-numeric', 'tabular-nums');
    // The corners placed, not the pointer: a move changes nothing.
    await page.mouse.move(900, 600, { steps: 5 });
    await page.waitForTimeout(300);
    expect(await m2(page)).toBe(three);

    await place(page, [SQUARE[3]], 3);
    const four = await m2(page);
    expect(four).not.toBe(three);
    expect(await places(page), '4 corners').toBe(start);
    await button(page, 'Undo corner').click();
    await expect(page.getByTestId('drawing-m2')).toHaveText(three);
    await page.keyboard.press('Control+Shift+z'); // redo corner
    await expect(page.getByTestId('drawing-corners')).toHaveText(placedText(4));
    await expect(page.getByTestId('drawing-m2')).toHaveText(four);
    await button(page, 'Finish plot').click();
    await expect(page.getByTestId('area-m2')).toHaveText(four);
    // Within 0.1 m² of the area worked out here from the plot's corners.
    const own = ownArea((await getPlot(page))!);
    expect(own).toBeGreaterThan(1000);
    expect(Math.abs(Number(four.replace(/[^\d.]/g, '')) - own)).toBeLessThan(0.1);
  });

  test('no number when the closing side would cross; it is back once that corner goes', async ({ page }) => {
    await open(page);
    await button(page, 'Draw plot').click();
    await place(page, SPIRAL);
    await expect(page.getByTestId('drawing-m2')).toHaveCount(0);
    await expect(page.getByTestId('drawing-area')).toHaveText('No area: the closing side would cross');
    await page.keyboard.press('Backspace');
    const six = await m2(page);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('area-m2')).toHaveText(six);
  });
});

test('over an existing plot, Cancel brings the panel back as it was, More still open', async ({ page }) => {
  await open(page);
  await page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), SUKHUMVIT_PLOT);
  await expect(page.getByTestId('results-max-gfa')).toBeVisible();
  await openSection(page, 'more');
  const panel = () => page.locator('.panel').evaluate((e: HTMLElement) => ({ html: e.outerHTML, height: e.scrollHeight }));
  const before = await panel();
  const plot = await getPlot(page);
  expect(plot).toHaveLength(4);
  await button(page, 'Draw plot').click();
  await place(page, SQUARE.slice(0, 3));
  await click(page, CROSSING); // a refusal goes with the drawing
  await expect(page.getByTestId('plot-error')).toHaveText(CROSSES);
  for (const id of ['area-m2', 'zone-banner', 'area-thai']) await expect(page.getByTestId(id)).toHaveCount(0);
  await button(page, 'Cancel').click();
  await expect(page.getByTestId('drawing')).toHaveCount(0);
  await expect.poll(panel).toEqual(before);
  expect(await getPlot(page)).toEqual(plot);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the folded sheet: the count, the area line and three buttons that stay where they are', async ({ page }) => {
    await open(page);
    await button(page, 'Draw plot').tap();
    await expect.poll(() => seen(page)).toMatchObject({ lines: [placedText(0), 'Add at least 3 corners'], buttons: DRAW_BUTTONS });
    const start = await places(page, DRAW_BUTTONS);
    for (const [i, c] of ([[80, 280], [240, 280], [240, 440], [80, 440]] as XY[]).entries()) {
      await page.touchscreen.tap(...c);
      await expect(page.getByTestId('drawing-corners')).toHaveText(placedText(i + 1));
      await page.waitForTimeout(400);
    }
    const area = await m2(page);
    expect(await seen(page)).toEqual({
      lines: [placedText(4), `Area inside the corners so far: ${area}`],
      buttons: DRAW_BUTTONS,
      off: [],
      filled: ['Finish plot'],
    });
    expect(await places(page, DRAW_BUTTONS)).toBe(start);
    // The sheet unfolded shows the hint too, and More.
    await page.getByTestId('sheet-toggle').tap();
    expect(await seen(page)).toMatchObject({ lines: [placedText(4), HINT, `Area inside the corners so far: ${area}`], buttons: BUTTONS });
    await page.getByTestId('sheet-toggle').tap();
    await button(page, 'Finish plot').tap();
    await expect(page.getByTestId('area-m2')).toHaveText(area);
  });

  for (const over of [false, true]) {
    test(`a refusal shows above the buttons, which stay under the finger (${over ? 'over an existing plot' : 'the first plot'})`, async ({ page }) => {
      await open(page);
      if (over) await page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), SUKHUMVIT_PLOT);
      await button(page, 'Draw plot').tap();
      for (const [i, c] of ([[80, 300], [240, 300], [240, 460]] as XY[]).entries()) {
        await page.touchscreen.tap(...c);
        await expect(page.getByTestId('drawing-corners')).toHaveText(placedText(i + 1));
        await page.waitForTimeout(400);
      }
      const refusal = page.getByTestId('plot-error');
      // Folded, and for the first plot unfolded too (over a plot the open sheet covers most of the map).
      for (const unfold of over ? [false] : [false, true]) {
        if (unfold) {
          await button(page, 'Undo corner').tap(); // clears the message
          await expect(refusal).toHaveCount(0);
          await page.touchscreen.tap(240, 460);
          await expect(page.getByTestId('drawing-corners')).toHaveText(placedText(3));
          await page.getByTestId('sheet-toggle').tap();
          await page.waitForTimeout(400);
        }
        const at = await places(page, DRAW_BUTTONS);
        await page.touchscreen.tap(160, 200);
        await expect(refusal).toHaveText(CROSSES);
        await expect(refusal).toBeInViewport({ ratio: 1 });
        expect(await places(page, DRAW_BUTTONS), unfold ? 'unfolded' : 'folded').toBe(at);
        const [message, finish] = [(await refusal.boundingBox())!, (await button(page, 'Finish plot').boundingBox())!];
        expect(message.y + message.height).toBeLessThanOrEqual(finish.y);
      }
      await page.screenshot({ path: `e2e/screenshots/drawing-phone-refused-${over ? 'over' : 'first'}.png` });
    });
  }
});

for (const [width, height] of [[390, 844], [768, 1024], [1280, 720], [1440, 900]]) {
  test(`captures at ${width} px: a refusal, and no text runs out of the panel`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const at: XY[] = width === 390 ? [[80, 280], [240, 280], [240, 440]] : [[480, 300], [680, 300], [680, 480]];
    await button(page, 'Draw plot').click();
    await page.screenshot({ path: `e2e/screenshots/drawing-${width}-start.png` });
    await place(page, at);
    await click(page, [at[0][0] + 80, at[0][1] - 80]);
    await expect(page.getByTestId('plot-error')).toHaveText(CROSSES);
    await page.screenshot({ path: `e2e/screenshots/drawing-${width}-refused.png` });
    expect(await page.locator('.panel').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  });
}
