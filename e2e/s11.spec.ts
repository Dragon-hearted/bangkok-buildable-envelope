// S11 "drawing recovery": a bad click while drawing is refused and the corners stay; undo corner, finish, cancel;
// undo and redo of every input; Clear plot; the keys; touch. Every test fails on a console error or an uncaught page
// error (the fixture of e2e/break.spec.ts). The photoreal toggle while drawing is in e2e/photoreal.spec.ts, which
// runs its own build with a test key.
import { expect, test as base, type Page } from '@playwright/test';
import { clickDemo, openSection, TOOL } from './helpers';

type LonLat = [number, number];
type XY = [number, number];

// The e2e config does not include src, so the hook is typed here.
interface Summary {
  plotAreaM2: number | null;
  type: string;
  roadEdges: { edgeIndex: number; roadName: string; widthM: number | null; widthSource: string; userWidth: boolean }[];
  disabledRules: string[];
  maxGfaM2: number | null;
  designs: Record<'A' | 'B', { floorCount: number; gfaM2: number }> | null;
  roadMode: boolean;
  canUndo: boolean;
  canRedo: boolean;
}
interface Site {
  setPlot(ring: unknown): void;
  loadDemo(id: string): void;
  getPlot(): LonLat[] | null;
  setRoadEdge(edgeIndex: number, opts?: { roadName?: string; widthM?: number }): void;
  getResult(): Summary;
  toScreen(p: LonLat): XY;
  undo(): void;
  getDrawing(): { placed: number; points: LonLat[] | null } | null;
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

const site = (page: Page) => ({
  setPlot: (ring: unknown) => page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), ring),
  getPlot: () => page.evaluate(() => (window as unknown as Win).__site.getPlot()),
  setRoadEdge: (i: number, opts?: { roadName?: string; widthM?: number }) =>
    page.evaluate(([j, o]) => (window as unknown as Win).__site.setRoadEdge(j as number, o as never), [i, opts] as const),
  getResult: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  toScreen: (p: LonLat) => page.evaluate((q) => (window as unknown as Win).__site.toScreen(q), p),
  getDrawing: () => page.evaluate(() => (window as unknown as Win).__site.getDrawing()),
});

/** The 40 x 45 m plot of e2e/s5.spec.ts, edge 0 along the south side of Sukhumvit Road. */
const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];

// Screen corners, on the map and clear of the sidebar (x < 384), the results card (top right) and the legend.
const SQUARE: XY[] = [[560, 300], [780, 300], [780, 480], [560, 480]];
/** Each edge is fine as it is clicked, but the closing edge (the last corner back to the first) crosses edge 4. */
const SPIRAL: XY[] = [[560, 290], [780, 290], [780, 510], [590, 510], [590, 350], [740, 350], [740, 470]];
/** After SQUARE's first three corners: the edge from (780, 480) to here crosses the first edge. */
const CROSSING: XY = [660, 220];

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
  // The first load done (base map tiles, the site data on the map) before a test points at the map: the browser hands
  // a pointer move to the page once per frame, and a frame of the first load can take seconds on a busy machine.
  await page.evaluate(() =>
    Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 20_000))]),
  );
}

/** A click with a pause, so two corners are never read as a double-click (as in e2e/s1.spec.ts). */
async function click(page: Page, [x, y]: XY) {
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
}

async function drag(page: Page, from: XY, to: XY) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 25 });
  await page.mouse.up();
  await page.waitForTimeout(400);
}

const placed = (page: Page) => page.getByTestId('drawing-corners');
/** The drawing's preview point (after the placed corners) is drawn within 2 px of a screen point. */
async function previewAt(page: Page, [x, y]: XY) {
  const drawing = await site(page).getDrawing();
  const point = drawing?.points?.[drawing.placed];
  if (!point) return false;
  const [px, py] = await site(page).toScreen(point);
  return Math.hypot(px - x, py - y) < 2;
}
const placedText = (n: number) => `New plot: ${n} corner${n === 1 ? '' : 's'} placed`;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const alert = (page: Page) => page.getByTestId('plot-error');
const CROSSES = 'The plot crosses itself. Edges must not cross or touch.';
const TOO_FEW = 'A plot needs at least 3 corners.';

/** Draw plot, then a click on each corner; the drawing is left open. */
async function drawCorners(page: Page, corners: XY[]) {
  await button(page, 'Draw plot').click();
  for (const c of corners) await click(page, c);
  await expect(placed(page)).toHaveText(placedText(corners.length));
}

/** The inputs undo brings back, as the hook reports them. */
async function inputs(page: Page) {
  const r = await site(page).getResult();
  return { plot: await site(page).getPlot(), type: r.type, roadEdges: r.roadEdges, disabledRules: r.disabledRules };
}

/** A plot through the hook (the same path as a drawn one), with its result. */
async function setPlot(page: Page, ring: LonLat[]) {
  await site(page).setPlot(ring);
  await expect(page.getByTestId('results-card')).toBeVisible();
}

test.setTimeout(180_000);

test.describe('refused while drawing (criterion 1)', () => {
  test('the candidate case: a click whose edge would cross is refused, the corners stay, undo a corner, finish a good plot', async ({ page }) => {
    await open(page);
    await drawCorners(page, SQUARE.slice(0, 3));
    // Optional criterion: the refusal shows on hover, before the click (cursor and a red outline). Each step waits
    // for its condition, with room for slow frames, not for a fixed time (S12: this test failed once under load).
    await page.mouse.move(CROSSING[0], CROSSING[1], { steps: 5 });
    await expect.poll(() => previewAt(page, CROSSING), { timeout: 20_000, message: 'the preview follows the pointer' }).toBe(true);
    await expect
      .poll(() => page.locator('.maplibregl-canvas').evaluate((c: HTMLElement) => c.style.cursor), { timeout: 20_000 })
      .toBe('not-allowed');

    await click(page, CROSSING);
    await expect(alert(page)).toHaveText(CROSSES);
    await expect(placed(page)).toHaveText(placedText(3));
    const kept = await site(page).getDrawing();
    expect(kept?.placed).toBe(3);
    await expect(page.getByTestId('area-m2')).toHaveCount(0); // nothing accepted, nothing thrown away
    await page.screenshot({ path: 'e2e/screenshots/s11-refused.png' });

    await button(page, 'Undo corner').click();
    await expect(placed(page)).toHaveText(placedText(2));
    await expect(alert(page)).toHaveCount(0);
    for (const [i, c] of SQUARE.slice(2).entries()) {
      await click(page, c);
      await expect(placed(page)).toHaveText(placedText(3 + i), { timeout: 20_000 });
    }
    await button(page, 'Finish plot').click();
    await expect(page.getByTestId('vertex-count')).toHaveText('4', { timeout: 20_000 });
    await expect(page.getByTestId('drawing')).toHaveCount(0);
    await expect(alert(page)).toHaveCount(0);
    expect(await site(page).getPlot()).toHaveLength(4);
  });

  test('a close whose edge would cross is refused by Enter, Finish plot and a click on the first corner; the drawing stays', async ({ page }) => {
    await open(page);
    await drawCorners(page, SPIRAL);
    await page.keyboard.press('Enter');
    await expect(alert(page)).toHaveText(CROSSES);
    await expect(placed(page)).toHaveText(placedText(7));
    await button(page, 'Finish plot').click();
    await expect(alert(page)).toHaveText(CROSSES);
    await click(page, SPIRAL[0]);
    await expect(alert(page)).toHaveText(CROSSES);
    await expect(placed(page)).toHaveText(placedText(7));
    expect(await site(page).getPlot()).toBeNull();
    // Without the last corner the closing edge is clear.
    await page.keyboard.press('Backspace');
    await expect(placed(page)).toHaveText(placedText(6));
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('vertex-count')).toHaveText('6');
    await expect(alert(page)).toHaveCount(0);
  });

  test('under 3 corners: Finish plot is off with the reason, Enter and the first corner are refused; a same-spot click adds nothing', async ({ page }) => {
    await open(page);
    await button(page, 'Draw plot').click();
    await expect(placed(page)).toHaveText(placedText(0));
    await expect(button(page, 'Finish plot')).toBeDisabled();
    await expect(page.getByTestId('finish-why')).toHaveText('Add at least 3 corners');
    await expect(button(page, 'Undo corner')).toBeDisabled();
    await page.keyboard.press('Backspace'); // nothing to undo: harmless
    await expect(placed(page)).toHaveText(placedText(0));

    await click(page, SQUARE[0]);
    await click(page, [SQUARE[0][0] + 2, SQUARE[0][1] + 1]); // the same spot, give or take a pixel
    await expect(placed(page)).toHaveText(placedText(1));
    await click(page, SQUARE[1]);
    await click(page, SQUARE[1]);
    await expect(placed(page)).toHaveText(placedText(2));
    await expect(alert(page)).toHaveCount(0);

    await page.keyboard.press('Enter');
    await expect(alert(page)).toHaveText(TOO_FEW);
    await click(page, [SQUARE[0][0] + 6, SQUARE[0][1] - 5]); // on the first corner
    await expect(alert(page)).toHaveText(TOO_FEW);
    await expect(placed(page)).toHaveText(placedText(2));
    expect(await site(page).getPlot()).toBeNull();

    await click(page, SQUARE[2]);
    await expect(placed(page)).toHaveText(placedText(3));
    await expect(button(page, 'Finish plot')).toBeEnabled();
    await expect(page.getByTestId('finish-why')).toHaveCount(0);
    // With 3 corners, a second click on the last one closes the plot, as a double-click does.
    await click(page, SQUARE[2]);
    await expect(page.getByTestId('vertex-count')).toHaveText('3');
  });

  test('short sides: corners 12 to 18 px apart at the opening zoom stay separate corners, and nothing closes early (S11 W1)', async ({ page }) => {
    await open(page);
    // An 18 px square (about 12 m a side): each corner 18 px from the one before, the last 18 px from the first.
    await drawCorners(page, [[560, 350], [578, 350], [578, 368], [560, 368]]);
    await page.keyboard.press('Escape');
    // The validator's probe: a fourth corner 16 px from the first had closed the plot as a triangle.
    await drawCorners(page, [[560, 350], [640, 350], [640, 366], [560, 366]]);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    // And a corner 12 px from the last one had finished the plot.
    await drawCorners(page, [[560, 300], [780, 300], [780, 480], [780, 492], [560, 492]]);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('vertex-count')).toHaveText('5');
  });

  test('a corner past 40 is refused with the count; the 40 corners stay and make a plot', async ({ page }) => {
    await open(page);
    // Closer in, so a 40-corner circle with corners 25 px apart (over the 22 px close distance) is under 5 ha.
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(800);
    const ring: XY[] = Array.from({ length: 41 }, (_, i) => {
      const t = (i / 41) * 2 * Math.PI;
      return [660 + 165 * Math.cos(t), 400 + 165 * Math.sin(t)];
    });
    await drawCorners(page, ring.slice(0, 40));
    await click(page, ring[40]);
    await expect(alert(page)).toHaveText('A plot can have at most 40 corners; this plot has 41. Draw a simpler plot.');
    await expect(placed(page)).toHaveText(placedText(40));
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('vertex-count')).toHaveText('40');
    await expect(alert(page)).toHaveCount(0);
  });
});

test.describe('while drawing (criteria 2, 3, 9, 10)', () => {
  test('undo corner by button, Backspace, Ctrl+Z and Cmd+Z; redo corner; the hint names the keys', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    const before = await site(page).getPlot();
    await drawCorners(page, SQUARE);
    await expect(page.getByTestId('plot-hint')).toHaveText(
      'Click each corner on the map (tap on a touch screen). To close the plot, press Enter or Finish plot, or click the first corner. Backspace undoes a corner; Escape cancels.',
    );
    await openSection(page, 'more');
    await expect(button(page, 'Undo')).toBeDisabled(); // while drawing, undo means undo corner
    await page.keyboard.press('Control+z');
    await expect(placed(page)).toHaveText(placedText(3));
    await page.keyboard.press('Meta+z');
    await expect(placed(page)).toHaveText(placedText(2));
    await page.keyboard.press('Backspace');
    await expect(placed(page)).toHaveText(placedText(1));
    await button(page, 'Undo corner').click();
    await expect(placed(page)).toHaveText(placedText(0));
    await page.keyboard.press('Control+z');
    await expect(placed(page)).toHaveText(placedText(0));
    expect(await site(page).getPlot(), 'the plot from before is untouched').toEqual(before);

    await page.keyboard.press('Control+Shift+z');
    await expect(placed(page)).toHaveText(placedText(1));
    await page.keyboard.press('Meta+Shift+z');
    await expect(placed(page)).toHaveText(placedText(2));
    await click(page, SQUARE[2]); // a new corner drops the redo
    await page.keyboard.press('Control+Shift+z');
    await expect(placed(page)).toHaveText(placedText(3));
    await click(page, SQUARE[3]);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    expect(await site(page).getPlot()).not.toEqual(before);
  });

  test('after a click on Undo corner, Enter closes the plot; a button reached with the keyboard still takes Enter and Space (S11 W2)', async ({ page }) => {
    await open(page);
    await drawCorners(page, SQUARE);
    await button(page, 'Undo corner').click();
    await expect(placed(page)).toHaveText(placedText(3));
    await expect(page.locator('.maplibregl-canvas')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('vertex-count')).toHaveText('3');

    await drawCorners(page, SQUARE);
    await button(page, 'Undo corner').focus();
    await page.keyboard.press('Enter');
    await expect(placed(page)).toHaveText(placedText(3));
    await expect(button(page, 'Undo corner')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(placed(page)).toHaveText(placedText(2));
    await page.keyboard.press('Tab'); // past Finish plot, which is off under 3 corners, to Cancel
    await expect(button(page, 'Cancel')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('drawing')).toHaveCount(0);
    await expect(page.getByTestId('vertex-count')).toHaveText('3');
  });

  test('redo corner clears a refusal shown before it (S11 W4)', async ({ page }) => {
    await open(page);
    await drawCorners(page, SQUARE);
    await page.keyboard.press('Backspace');
    await click(page, CROSSING);
    await expect(alert(page)).toHaveText(CROSSES);
    await expect(placed(page)).toHaveText(placedText(3));
    await page.keyboard.press('Control+y');
    await expect(placed(page)).toHaveText(placedText(4));
    await expect(alert(page)).toHaveCount(0);
  });

  test('Cancel and Escape bring back the plot from before exactly, editable; Draw plot again starts over', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await site(page).setRoadEdge(0);
    await page.getByRole('radio', { name: 'Hotel' }).check();
    const before = await inputs(page);
    const result = await site(page).getResult();

    await page.keyboard.press('Escape'); // no drawing: nothing happens
    expect(await inputs(page)).toEqual(before);

    await drawCorners(page, SQUARE.slice(0, 2));
    await expect(page.getByTestId('results-card')).toBeVisible(); // the plot stays until a new one is accepted
    await button(page, 'Cancel').click();
    await expect(page.getByTestId('drawing')).toHaveCount(0);
    expect(await inputs(page)).toEqual(before);
    expect((await site(page).getResult()).maxGfaM2).toBe(result.maxGfaM2);
    await expect(page.getByTestId('vertex-count')).toHaveText('4');

    await drawCorners(page, SQUARE.slice(0, 3));
    await openSection(page, 'more');
    await button(page, 'Draw plot').click();
    await expect(placed(page)).toHaveText(placedText(0));
    await click(page, SQUARE[0]);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('drawing')).toHaveCount(0);
    expect(await inputs(page)).toEqual(before);

    // Still editable: a corner drag moves it.
    const corner = await site(page).toScreen(SUKHUMVIT_PLOT[1]);
    await drag(page, corner, [corner[0] + 40, corner[1] + 10]);
    expect(await site(page).getPlot()).not.toEqual(before.plot);
  });

  test('with no plot before, Cancel leaves none', async ({ page }) => {
    await open(page);
    await drawCorners(page, SQUARE.slice(0, 3));
    await button(page, 'Cancel').click();
    expect(await site(page).getPlot()).toBeNull();
    await expect(page.getByTestId('plot-hint')).toContainText('Press Draw plot');
    await expect(page.getByTestId('results-card')).toHaveCount(0);
  });

  test('the preview edge does not stick when the pointer leaves the map; panels take no corners; the close distance', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await drawCorners(page, SQUARE.slice(0, 3));
    const corners = (await site(page).getDrawing())!.points!.slice(0, 3);
    // Every point terra-draw holds is a placed corner: none is left where the pointer went off the map.
    const onCorners = async () => {
      const points = (await site(page).getDrawing())!.points!;
      return points.every((p) => corners.some((c) => c[0] === p[0] && c[1] === p[1]));
    };
    // Over the sidebar, the results card and the legend (in the View menu), wherever they are.
    await openSection(page, 'view');
    const centre = async (testId: string): Promise<XY> => {
      await page.getByTestId(testId).scrollIntoViewIfNeeded();
      const box = (await page.getByTestId(testId).boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    for (const [x, y] of [[200, 400] as XY, await centre('results-card'), await centre('legend')]) {
      await page.mouse.move(700, 420, { steps: 3 });
      expect(await onCorners(), 'the preview follows the pointer on the map').toBe(false);
      await page.mouse.move(x, y, { steps: 8 });
      await expect.poll(onCorners, { message: `the preview went back at ${x}, ${y}` }).toBe(true);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(300);
    }
    await page.getByRole('heading', { name: 'Plot' }).click();
    await expect(placed(page)).toHaveText(placedText(3));
    await page.screenshot({ path: 'e2e/screenshots/s11-off-map.png' });

    // 16 px from the first corner adds a corner; a mouse click within 10 px of it closes the plot (S11 W1).
    await click(page, SQUARE[3]);
    await click(page, [SQUARE[0][0], SQUARE[0][1] + 16]);
    await expect(placed(page)).toHaveText(placedText(5));
    await click(page, [SQUARE[0][0] + 5, SQUARE[0][1] - 5]);
    await expect(page.getByTestId('vertex-count')).toHaveText('5');
  });

  test('Mark roads is off while drawing; the envelope switches keep the drawing; a demo ends it, and undo brings the plot back', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await site(page).setRoadEdge(0);
    await page.getByRole('radio', { name: 'Office' }).check();
    await openSection(page, 'road');
    await page.getByRole('radio', { name: 'Mark roads' }).check();
    const before = await inputs(page);

    await drawCorners(page, SQUARE.slice(0, 2));
    await expect(page.getByRole('radio', { name: 'Mark roads' })).toBeDisabled();
    await expect(page.getByRole('radio', { name: 'Edit corners' })).toBeChecked();
    await openSection(page, 'view');
    for (const name of ['Show the ordinary envelope', 'Show the high-rise envelope']) {
      await page.getByRole('checkbox', { name }).check(); // only the selected design's is on by default
      await page.getByRole('checkbox', { name }).uncheck();
      await page.getByRole('checkbox', { name }).check();
    }
    await expect(placed(page)).toHaveText(placedText(2));
    await click(page, SQUARE[2]);
    await expect(placed(page)).toHaveText(placedText(3));

    await clickDemo(page, 'corner');
    await expect(page.getByTestId('drawing')).toHaveCount(0);
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    await expect(page.getByRole('radio', { name: 'Hotel' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Mark roads' })).toBeEnabled();
    await button(page, 'Undo').click();
    expect(await inputs(page)).toEqual(before);
    await expect(page.getByRole('radio', { name: 'Office' })).toBeChecked();
  });
});

test.describe('undo and redo of the inputs (criteria 4, 5, 6)', () => {
  test('a drawn plot, a corner drag, a midpoint drag, a right-click removal and Clear plot: one step each, exact', async ({ page }) => {
    await open(page);
    await expect(button(page, 'Undo')).toBeDisabled();
    await expect(button(page, 'Redo')).toBeDisabled();
    await drawCorners(page, SQUARE);
    await click(page, SQUARE[0]);
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    const drawn = await site(page).getPlot();
    await page.keyboard.press('Control+z');
    expect(await site(page).getPlot()).toBeNull();
    await expect(page.getByTestId('results-card')).toHaveCount(0);
    await page.keyboard.press('Control+Shift+z');
    expect(await site(page).getPlot()).toEqual(drawn);
    await expect(page.getByTestId('results-card')).toBeVisible();

    const history: (LonLat[] | null)[] = [drawn];
    // A corner drag of many mouse moves.
    await drag(page, SQUARE[2], [SQUARE[2][0] + 60, SQUARE[2][1] + 40]);
    history.push(await site(page).getPlot());
    // A midpoint drag adds a corner (the near edge is level on screen, so its midpoint is halfway).
    const near = (await site(page).getPlot())!;
    const [a, b] = [await site(page).toScreen(near[2]), await site(page).toScreen(near[3])];
    await drag(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 50]);
    await expect(page.getByTestId('vertex-count')).toHaveText('5');
    history.push(await site(page).getPlot());
    // A right-click on a corner removes it.
    const added = await site(page).toScreen((await site(page).getPlot())![3]);
    await page.mouse.click(added[0], added[1], { button: 'right' });
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    history.push(await site(page).getPlot());
    await openSection(page, 'more');
    await button(page, 'Clear plot').click();
    await expect(page.getByTestId('area-m2')).toHaveCount(0);
    history.push(null);

    for (let i = history.length - 2; i >= 0; i--) {
      await button(page, 'Undo').click();
      expect(await site(page).getPlot(), `undo to step ${i}`).toEqual(history[i]);
    }
    for (let i = 1; i < history.length; i++) {
      await button(page, 'Redo').click();
      expect(await site(page).getPlot(), `redo to step ${i}`).toEqual(history[i]);
    }
    await expect(button(page, 'Redo')).toBeDisabled();
    // Undo that brings a plot back leaves it editable on the map.
    await button(page, 'Undo').click();
    const back = (await site(page).getPlot())!;
    const at = await site(page).toScreen(back[0]);
    await drag(page, at, [at[0] - 30, at[1] - 20]);
    expect(await site(page).getPlot()).not.toEqual(back);
    await expect(button(page, 'Redo'), 'a new change drops the redo steps').toBeDisabled();
  });

  test('road edges, names and widths (one step per field), type, a rule switch and the floors; keys skip text fields', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    const start = await inputs(page);
    for (const id of ['road', 'design-A', 'rules'] as const) await openSection(page, id);

    await page.getByRole('button', { name: 'Edge 1 faces a road' }).click();
    const marked = await inputs(page);
    expect(marked.roadEdges).toHaveLength(1);
    const name = page.getByRole('textbox', { name: 'Edge 1 road name' });
    // Keys in a text field are the field's own (nothing typed yet, so its own undo has nothing to do): ours does not
    // act there, so the road edge stays marked.
    await name.focus();
    await name.press('Control+z');
    await name.press('Meta+z');
    await page.waitForTimeout(300);
    expect(await inputs(page)).toEqual(marked);
    await name.fill('');
    await name.pressSequentially('Soi Test');
    const named = await inputs(page);
    const width = page.getByRole('textbox', { name: 'Edge 1 road width in metres' });
    await width.fill('');
    await width.pressSequentially('12.5');
    const sized = await inputs(page);
    expect(sized.roadEdges[0]).toMatchObject({ roadName: 'Soi Test', widthM: 12.5 });

    await page.getByRole('radio', { name: 'Hotel' }).check();
    const typed = await inputs(page);
    const rule = page.getByRole('checkbox', { name: /^Preview without/ }).first();
    await rule.check();
    const ruled = await inputs(page);
    expect(ruled.disabledRules).toHaveLength(1);
    await page.getByRole('button', { name: 'Design A: one floor less' }).click();
    await expect(page.getByRole('button', { name: 'Design A: reset floors' })).toBeVisible();
    const floorsA = (await site(page).getResult()).designs!.A.floorCount;
    await page.getByRole('button', { name: 'Design A: reset floors' }).click();
    await expect(page.getByRole('button', { name: 'Design A: reset floors' })).toHaveCount(0);

    // The rule switch has the focus: the keys still work there (it takes no typing).
    await rule.focus();
    await page.keyboard.press('Control+z'); // the reset
    await expect(page.getByRole('button', { name: 'Design A: reset floors' })).toBeVisible();
    await expect.poll(async () => (await site(page).getResult()).designs!.A.floorCount).toBe(floorsA);
    await page.keyboard.press('Meta+z'); // the floor step
    await expect(page.getByRole('button', { name: 'Design A: reset floors' })).toHaveCount(0);
    for (const [want, what] of [[typed, 'the rule'], [sized, 'the type'], [named, 'the width'], [marked, 'the name'], [start, 'the road edge']] as const) {
      await button(page, 'Undo').click();
      expect(await inputs(page), `undo ${what}`).toEqual(want);
    }
    await expect(page.getByRole('radio', { name: 'Condo' })).toBeChecked();
    for (const want of [marked, named, sized, typed, ruled]) {
      await page.keyboard.press('Control+y');
      expect(await inputs(page)).toEqual(want);
    }
    await expect(rule).toBeChecked();
    await expect(width).toHaveValue('12.5');
    // A new change after an undo drops the redo steps.
    await button(page, 'Undo').click();
    await expect(button(page, 'Redo')).toBeEnabled();
    await page.getByRole('radio', { name: 'Office' }).check();
    await expect(button(page, 'Redo')).toBeDisabled();
  });

  test('leaving a road field ends its undo step: a later edit of the same field is undone on its own (S11 W3)', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await openSection(page, 'road');
    await page.getByRole('button', { name: 'Edge 1 faces a road' }).click();
    const name = page.getByRole('textbox', { name: 'Edge 1 road name' });
    const estimated = await name.inputValue();
    await name.fill('First');
    await name.blur();
    await name.fill('Second');
    await button(page, 'Undo').click();
    await expect(name).toHaveValue('First');
    await button(page, 'Undo').click();
    await expect(name).toHaveValue(estimated);
  });

  test('keys while drawing skip a focused text field: Backspace and Escape there leave the drawing alone', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await site(page).setRoadEdge(0, { roadName: 'Sukhumvit' });
    await openSection(page, 'road');
    await drawCorners(page, SQUARE.slice(0, 3));
    const name = page.getByRole('textbox', { name: 'Edge 1 road name' });
    await name.focus();
    await name.press('End');
    for (const key of ['Backspace', 'Escape', 'Enter']) await name.press(key);
    await expect(name).toHaveValue('Sukhumvi');
    await name.press('Control+z'); // the field's own undo may put the letter back; the drawing is not touched
    await page.waitForTimeout(300);
    await expect(placed(page)).toHaveText(placedText(3));
    await expect(page.getByTestId('drawing')).toBeVisible();
  });
});

test.describe('touch (criterion 11)', () => {
  test.use({ hasTouch: true });

  test('taps place corners; Undo corner, Finish plot and Cancel work by tap; a tap on the first corner closes', async ({ page }) => {
    await open(page);
    const tap = async ([x, y]: XY) => {
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(400);
    };
    await button(page, 'Draw plot').tap();
    for (const c of SQUARE.slice(0, 3)) await tap(c);
    await expect(placed(page)).toHaveText(placedText(3));
    await tap(CROSSING);
    await expect(alert(page)).toHaveText(CROSSES);
    await expect(placed(page)).toHaveText(placedText(3));
    await button(page, 'Undo corner').tap();
    await expect(placed(page)).toHaveText(placedText(2));
    await tap(SQUARE[2]);
    await tap(SQUARE[3]);
    await button(page, 'Finish plot').tap();
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    const plot = await site(page).getPlot();

    await button(page, 'Draw plot').tap();
    await tap([850, 330]);
    await tap([1000, 360]);
    await button(page, 'Cancel').tap();
    await expect(page.getByTestId('drawing')).toHaveCount(0);
    expect(await site(page).getPlot()).toEqual(plot);

    // A finger closes within 22 px of the first corner (a mouse within 10): this tap is 15.6 px from it (S11 W1).
    await button(page, 'Draw plot').tap();
    for (const c of [[600, 320], [760, 330], [700, 470]] as XY[]) await tap(c);
    await tap([612, 330]);
    await expect(page.getByTestId('vertex-count')).toHaveText('3');
    await expect(page.getByTestId('drawing')).toHaveCount(0);
  });

  // A laptop with a touch screen: corners by mouse, then a finger. terra-draw commits its preview point, which the
  // mouse left elsewhere; a far tap closed the plot (S11 cycle 2 N1).
  for (const [name, rest] of [
    ['the mouse left the map', [200, 400]],
    ['the mouse rests on the first corner', [SQUARE[0][0] + 4, SQUARE[0][1] + 3]],
    ['the mouse rests mid-map', [700, 560]],
  ] as [string, XY][]) {
    test(`mouse corners, then a far tap (${name}): one more corner, at the tap, and the drawing stays open (S12 N1)`, async ({ page }) => {
      await open(page);
      await drawCorners(page, SQUARE.slice(0, 3));
      await page.mouse.move(rest[0], rest[1], { steps: 6 });
      await page.waitForTimeout(300);
      const far = SQUARE[3]; // 180 px from the first corner, 220 px from the last
      await page.touchscreen.tap(...far);
      await expect(placed(page)).toHaveText(placedText(4));
      await expect(page.getByTestId('drawing')).toBeVisible();
      expect(await site(page).getPlot()).toBeNull();
      const drawing = (await site(page).getDrawing())!;
      expect(drawing.placed).toBe(4);
      const [x, y] = await site(page).toScreen(drawing.points![3]);
      expect(Math.hypot(x - far[0], y - far[1]), 'the new corner is at the tap').toBeLessThan(2);
      // The first three are untouched.
      for (const [i, c] of SQUARE.slice(0, 3).entries()) {
        const [cx, cy] = await site(page).toScreen(drawing.points![i]);
        expect(Math.hypot(cx - c[0], cy - c[1]), `corner ${i + 1}`).toBeLessThan(2);
      }
      // A tap near the first corner still closes it (within 22 px).
      await page.touchscreen.tap(SQUARE[0][0] + 10, SQUARE[0][1] + 8);
      await expect(page.getByTestId('vertex-count')).toHaveText('4');
    });
  }
});
