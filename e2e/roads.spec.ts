// Marking a road (specs/ui-polish/plan.md, slice 8): the next step after a drawing, the edge under the pointer, the
// mode that stays on, the road names on the map, and the keyboard. Every test fails on a console or page error.
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { closeSection, openSection, SECTIONS, TOOL } from './helpers';

type LonLat = [number, number];
type XY = [number, number];
interface Label {
  properties: { edgeIndex: number; road: boolean; text: string; anchor: string; offset: XY };
  geometry: { coordinates: LonLat };
}
// The e2e config does not include src, so the hook is typed here.
interface Site {
  setPlot(ring: LonLat[]): void;
  loadDemo(id: string): void;
  undo(): void;
  getPlot(): LonLat[] | null;
  setRoadEdge(edgeIndex: number): void;
  clearRoadEdges(): void;
  getResult(): { roadMode: boolean; roadEdges: { edgeIndex: number; roadName: string; widthM: number | null }[] };
  getLayers(): { id: string; visibility: string | null }[];
  getPaint(id: string, properties: string[]): Record<string, unknown>;
  toScreen(p: LonLat): XY;
  whenIdle(): Promise<void>;
}
/** sent: what the map got to draw, by source, newest last (see beforeEach). */
type Win = { __site: Site; sent: Record<string, { features?: Label[] }[]> };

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

test.setTimeout(120_000);
test.use({ viewport: { width: 1440, height: 900 } });

/** The 40 x 45 m plot of e2e/s5.spec.ts, edge 0 along the south side of Sukhumvit Road. */
const PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];
/** 9 x 12 m at the first corner of PLOT, its sides parallel to PLOT's: about 25 px a side on the screen. */
const SMALL_PLOT: LonLat[] = [[0, 0], [9 / 40, 0], [9 / 40, 12 / 45], [0, 12 / 45]].map(([u, v]) => [
  PLOT[0][0] + u * (PLOT[1][0] - PLOT[0][0]) + v * (PLOT[3][0] - PLOT[0][0]),
  PLOT[0][1] + u * (PLOT[1][1] - PLOT[0][1]) + v * (PLOT[3][1] - PLOT[0][1]),
]);
/** The panel's --primary: the one filled button. */
const FILLED = 'rgb(11, 95, 255)';

// The labels are drawn in WebGL, so the test reads what MapLibre sends its worker for each source.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    const sent: Record<string, unknown[]> = ((window as unknown as { sent: Record<string, unknown[]> }).sent = {});
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const data = (args[0] as { data?: { source?: string; data?: unknown } } | undefined)?.data;
      if (data?.source?.startsWith('site-edge') && data.data) (sent[data.source] ??= []).push(data.data);
      return (post as (...a: unknown[]) => void).apply(this, args);
    } as typeof post;
  }),
);

const site = (page: Page) => ({
  setPlot: (ring: LonLat[]) => page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), ring),
  undo: () => page.evaluate(() => (window as unknown as Win).__site.undo()),
  setRoadEdge: (i: number) => page.evaluate((j) => (window as unknown as Win).__site.setRoadEdge(j), i),
  getResult: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  roads: () => page.evaluate(() => (window as unknown as Win).__site.getResult().roadEdges.map((e) => e.edgeIndex)),
  toScreen: (ring: LonLat[]) => page.evaluate((r) => r.map((p) => (window as unknown as Win).__site.toScreen(p)), ring),
});

const tag = (page: Page) => page.getByTestId('edge-tag');
const mark = (page: Page) => page.getByTestId('mark-roads');

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
}

async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 20_000))]),
  );
}

async function openPlot(page: Page) {
  await open(page);
  await site(page).setPlot(PLOT);
  await expect(mark(page)).toBeVisible();
  await settle(page);
}

/** A point on edge i, 40% along (clear of the corners), and `off` px to its side. */
async function onEdge(page: Page, i: number, off = 0): Promise<XY> {
  const [a, b] = await site(page).toScreen([PLOT[i], PLOT[(i + 1) % PLOT.length]]);
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  return [a[0] + dx * 0.4 - (dy / len) * off, a[1] + dy * 0.4 + (dx / len) * off];
}

/** The filled buttons in the panel, by their text. */
const filled = (page: Page) =>
  page.evaluate(
    (colour) =>
      [...document.querySelectorAll<HTMLElement>('.panel button')]
        .filter((b) => b.offsetWidth > 0 && getComputedStyle(b).backgroundColor === colour)
        .map((b) => b.innerText),
    FILLED,
  );

/** Is the highlight's layer switched on? */
const lit = (page: Page) =>
  page.evaluate(() => (window as unknown as Win).__site.getLayers().find((l) => l.id === 'site-edge-hot')!.visibility === 'visible');

/** How many of the 9 x 9 pixels around a map point have the highlight's colour. */
async function litPixels(page: Page, [x, y]: XY): Promise<number> {
  const png = (await page.screenshot({ clip: { x: x - 4, y: y - 4, width: 9, height: 9 } })).toString('base64');
  return page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas').getContext('2d')!;
    c.drawImage(img, 0, 0);
    const hex = String((window as unknown as Win).__site.getPaint('site-edge-hot', ['line-color'])['line-color']);
    const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const d = c.getImageData(0, 0, 9, 9).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (want.every((v, k) => Math.abs(d[i + k] - v) < 12)) n++;
    return n;
  }, png);
}

const gone = async (page: Page, why: string) => {
  await expect(tag(page), why).toHaveCount(0);
  expect(await lit(page), why).toBe(false);
};

test.describe('the next step after a drawing', () => {
  test('Mark roads is the only filled button after a hand-drawn plot, under the alert, until a road is marked', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Draw plot' }).click();
    for (const [x, y] of [[700, 380], [840, 380], [840, 500], [700, 500]]) await page.mouse.click(x, y);
    await page.getByRole('button', { name: 'Finish plot' }).click();
    await expect(mark(page)).toBeVisible();
    await page.mouse.move(1000, 850);
    expect(await filled(page)).toEqual(['Mark roads']);
    const alert = (await page.getByTestId('road-alert').boundingBox())!;
    const button = (await mark(page).boundingBox())!;
    expect(button.y - (alert.y + alert.height)).toBeLessThan(24);
    expect(button.y).toBeGreaterThan(alert.y);

    await site(page).setRoadEdge(0);
    await expect(page.getByTestId('road-summary')).toBeVisible();
    expect(await filled(page), 'one road marked').toEqual([]);
    await site(page).undo();
    await expect(page.getByTestId('results-no-road')).toBeVisible();
    expect(await filled(page), 'and none again').toEqual(['Mark roads']);
    // Not while a new plot is drawn: Finish plot is the filled one then.
    await page.getByRole('button', { name: 'Draw plot' }).click();
    for (const [x, y] of [[900, 380], [990, 380], [990, 460]]) await page.mouse.click(x, y);
    await page.mouse.move(1000, 850);
    expect(await filled(page)).toEqual(['Finish plot']);
  });

  test('a demo never shows it filled, not for one frame', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const w = window as unknown as { seen: boolean };
      w.seen = false;
      const look = () => {
        w.seen ||= Boolean(document.querySelector('[data-testid="mark-roads"].primary'));
        requestAnimationFrame(look);
      };
      look();
    });
    for (const id of ['sukhumvit', 'soi', 'corner']) {
      await page.evaluate((d) => (window as unknown as Win).__site.loadDemo(d), id);
      await expect(page.getByTestId('road-summary')).toBeVisible();
      await settle(page);
      expect(await filled(page), id).toEqual([]);
    }
    expect(await page.evaluate(() => (window as unknown as { seen: boolean }).seen)).toBe(false);
  });
});

test.describe('the edge under the pointer', () => {
  test('lights up and is named before the click, marked or not; the click then marks or unmarks that edge', async ({ page }) => {
    await openPlot(page);
    const at = await onEdge(page, 0);
    await page.mouse.move(...at);
    await gone(page, 'not in Mark roads mode');

    await mark(page).click();
    expect(await litPixels(page, at)).toBe(0);
    await page.mouse.move(...at);
    await expect(tag(page)).toHaveText(/^Edge 1Click to mark/);
    await expect.poll(() => litPixels(page, at), { message: 'the band is drawn on the edge' }).toBeGreaterThan(40);
    expect(await site(page).roads(), 'hover marks nothing').toEqual([]);

    await page.mouse.click(...at);
    expect(await site(page).roads()).toEqual([0]);
    await expect(tag(page)).toHaveText(/^Edge 1 · Sukhumvit Road · [\d.]+ mClick to unmark/);
    // The band shows on both sides of the road line, which is 7 px wide.
    const beside = await onEdge(page, 0, 5);
    await expect.poll(() => litPixels(page, beside)).toBeGreaterThan(8);

    await page.mouse.move(...(await onEdge(page, 2)));
    await expect(tag(page)).toHaveText(/^Edge 3Click to mark/);
    await page.mouse.move(...at);
    await expect(tag(page)).toHaveText(/^Edge 1 · Sukhumvit Road/);
    await page.mouse.click(...at);
    expect(await site(page).roads(), 'the click unmarked it').toEqual([]);
    await expect(tag(page)).toHaveText(/^Edge 1Click to mark/);
  });

  test('uses the pick rule of the click: what lights up is what a click marks', async ({ page }) => {
    await openPlot(page);
    await mark(page).click();
    const [corner] = await site(page).toScreen([PLOT[1]]);
    const points: [string, XY, boolean][] = [
      ['on the edge', await onEdge(page, 1), true],
      ['8 px beside it', await onEdge(page, 1, 8), true],
      ['14 px beside it', await onEdge(page, 1, 14), false],
      ['on a corner', corner, false],
    ];
    for (const [what, at, hit] of points) {
      await page.mouse.move(...at);
      await expect(tag(page), what).toHaveCount(hit ? 1 : 0);
      const before = (await site(page).roads()).length;
      await page.mouse.click(...at);
      expect((await site(page).roads()).length !== before, what).toBe(hit);
    }
  });

  for (const [name, ring] of [['40 x 45 m', PLOT], ['9 x 12 m', SMALL_PLOT]] as const) {
    test(`at the pick limits, in fractions of a pixel, what lights up is still what a click marks (${name})`, async ({ page }) => {
      await open(page);
      await site(page).setPlot(ring);
      await settle(page);
      await mark(page).click();
      const px = await site(page).toScreen(ring);
      const points: XY[] = [];
      px.forEach(([ax, ay], i) => {
        const [bx, by] = px[(i + 1) % px.length];
        const len = Math.hypot(bx - ax, by - ay);
        // Either side of 10 px from the edge, and of 8 px from the corner.
        for (const t of [0.43, 0.58])
          for (const off of [-10.7, -10.3, -9.9, -9.5, 9.5, 9.9, 10.3, 10.7])
            points.push([ax + (bx - ax) * t - ((by - ay) / len) * off, ay + (by - ay) * t + ((bx - ax) / len) * off]);
        for (let k = 0; k < 8; k++)
          for (const d of [7.4, 7.8, 8.2, 8.6]) points.push([ax + d * Math.cos(k * 0.79 + 0.1), ay + d * Math.sin(k * 0.79 + 0.1)]);
      });
      const wrong: string[] = [];
      let hits = 0;
      for (const [x, y] of points) {
        await page.mouse.move(x, y);
        const text = await page.evaluate(() => document.querySelector('[data-testid="edge-tag"] strong')?.textContent ?? null);
        await page.mouse.down();
        await page.mouse.up();
        const marked = await page.evaluate(() => {
          const { __site } = window as unknown as Win;
          const roads = __site.getResult().roadEdges.map((e) => `Edge ${e.edgeIndex + 1}`);
          __site.clearRoadEdges();
          return roads[0] ?? null;
        });
        if (marked) hits++;
        if (text !== marked) wrong.push(`${x.toFixed(2)}, ${y.toFixed(2)}: lit ${text}, marked ${marked}`);
      }
      expect(wrong, `${points.length} points, ${hits} of them on an edge`).toEqual([]);
      expect(hits).toBeGreaterThan(points.length / 8);
      expect(hits).toBeLessThan((points.length * 7) / 8);
    });
  }

  test('goes away when a demo is loaded', async ({ page }) => {
    await openPlot(page);
    await mark(page).click();
    await page.mouse.move(...(await onEdge(page, 0)));
    await expect(tag(page)).toHaveCount(1);
    await page.evaluate(() => (window as unknown as Win).__site.loadDemo('corner'));
    await gone(page, 'another plot');
    await settle(page);
    await gone(page, 'and the camera has moved');
    expect((await site(page).getResult()).roadMode).toBe(false);
  });

  test('goes away when the pointer leaves, the mode ends, a drawing starts or the plot changes', async ({ page }) => {
    await open(page);
    // Two plots, so that undo changes the plot under a still pointer. The second is 3 m north.
    await site(page).setPlot(PLOT.map(([lon, lat]) => [lon, lat - 0.000027]));
    await site(page).setPlot(PLOT);
    await settle(page);
    const at = await onEdge(page, 1);
    const light = async () => {
      if (await mark(page).isVisible()) await mark(page).click();
      await page.mouse.move(at[0] + 200, at[1] + 100);
      await page.mouse.move(...at);
      await expect(tag(page)).toHaveCount(1);
      expect(await lit(page)).toBe(true);
    };
    await light();
    await page.mouse.move(at[0] + 200, at[1] + 100);
    await gone(page, 'off the edge');
    await light();
    await page.mouse.move(200, 300);
    await gone(page, 'over the panel');
    await light();
    await page.getByTestId('road-done').press('Enter');
    await gone(page, 'the mode ended');
    await light();
    await page.getByRole('button', { name: 'Draw plot' }).press('Enter');
    await gone(page, 'drawing');
    await page.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
    await light();
    await site(page).undo();
    expect((await site(page).getResult()).roadMode).toBe(true);
    await gone(page, 'the plot changed');
  });

  test('moving along one edge sends the map nothing', async ({ page }) => {
    await openPlot(page);
    await mark(page).click();
    const [x, y] = await onEdge(page, 0);
    const [x2, y2] = await onEdge(page, 0, 6);
    await page.mouse.move(x, y);
    await expect(tag(page)).toHaveCount(1);
    await settle(page);
    const sent = () => page.evaluate(() => Object.values((window as unknown as Win).sent).reduce((n, s) => n + s.length, 0));
    const before = await sent();
    expect(before).toBeGreaterThan(0);
    for (let k = 0; k < 20; k++) await page.mouse.move(k % 2 ? x : x2, k % 2 ? y : y2);
    await expect(tag(page)).toHaveCount(1);
    expect(await sent()).toBe(before);
  });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('a tap marks the edge at once and leaves no highlight', async ({ page }) => {
    await openPlot(page);
    await mark(page).tap();
    await page.touchscreen.tap(...(await onEdge(page, 0)));
    await expect.poll(() => site(page).roads()).toEqual([0]);
    await gone(page, 'after a tap');
    await page.waitForTimeout(600); // two quick taps are a zoom
    await page.touchscreen.tap(...(await onEdge(page, 0)));
    await expect.poll(() => site(page).roads()).toEqual([]);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('taps mark two roads, one after the other, with no highlight left, and Done ends the mode', async ({ page }) => {
    await open(page);
    await site(page).setPlot(PLOT);
    await settle(page);
    if (!(await mark(page).isVisible())) await page.getByTestId('sheet-toggle').tap();
    await mark(page).tap();
    await expect(page.getByTestId('road-mode-on')).toBeInViewport();
    await settle(page);
    await page.touchscreen.tap(...(await onEdge(page, 0)));
    await expect.poll(() => site(page).roads()).toEqual([0]);
    await gone(page, 'after the first tap');
    await page.waitForTimeout(600); // two quick taps are a zoom
    await page.touchscreen.tap(...(await onEdge(page, 3)));
    await expect.poll(() => site(page).roads()).toEqual([0, 3]);
    await gone(page, 'after the second tap');
    await page.getByTestId('road-done').tap();
    await expect(page.getByTestId('road-mode-on')).toBeHidden();
    expect((await site(page).getResult()).roadMode).toBe(false);
  });
});

test('Escape ends the mode, after a card or menu that is open, and not from a text field', async ({ page }) => {
  await openPlot(page);
  await mark(page).click();
  const on = async () => (await site(page).getResult()).roadMode;
  await page.mouse.click(...(await onEdge(page, 0)));
  await page.getByLabel('Edge 1 road name').press('Escape');
  expect(await on(), 'typing in a field').toBe(true);
  await openSection(page, 'view');
  await page.getByTestId('open-view').press('Escape');
  await expect(page.getByTestId('open-view')).toHaveAttribute('aria-expanded', 'false');
  expect(await on(), 'the View menu took it').toBe(true);
  await openSection(page, 'view');
  await page.getByTestId('help-button').click();
  await expect(page.getByTestId('help-card')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-card')).toHaveCount(0);
  expect(await on(), 'the help card took it').toBe(true);
  await page.mouse.move(...(await onEdge(page, 0)));
  await page.getByTestId('road-done').press('Escape');
  expect(await on()).toBe(false);
  await gone(page, 'the mode ended');
  await expect(mark(page), 'the focus stays').toBeFocused();
  expect(await site(page).roads(), 'the marked road stays').toEqual([0]);
});

test('the mode stays on for a second road, shows with every section closed, and a quiet Done ends it', async ({ page }) => {
  await openPlot(page);
  await expect(page.getByTestId('road-mode-on')).toBeHidden();
  await mark(page).focus();
  await page.keyboard.press('Enter');
  const done = page.getByTestId('road-done');
  await expect(done, 'the same button, so the focus stays').toBeFocused();
  await page.mouse.click(...(await onEdge(page, 0)));
  await page.mouse.click(...(await onEdge(page, 3)));
  expect(await site(page).roads()).toEqual([0, 3]);
  expect((await site(page).getResult()).roadMode).toBe(true);

  for (const id of SECTIONS) await closeSection(page, id);
  await expect(page.getByTestId('road-mode-on')).toContainText(/Marking roads.*then press Done/);
  await expect(page.getByTestId('road-mode-on')).toBeInViewport();
  await expect(done).toHaveText('Done');
  expect(await filled(page)).toEqual([]);
  await done.click();
  await expect(page.getByTestId('road-mode-on')).toBeHidden();
  expect((await site(page).getResult()).roadMode).toBe(false);
  await openSection(page, 'road');
  await expect(page.getByRole('radio', { name: 'Edit corners' })).toBeChecked();
  // The double-click of a hurried user turns it on, not on and off.
  await mark(page).dblclick();
  expect((await site(page).getResult()).roadMode).toBe(true);
});

/** The edge labels the map draws now. */
const labels = (page: Page) => page.evaluate(() => (window as unknown as Win).sent['site-edge-labels']?.at(-1)?.features ?? []);

/** Where the road names are on screen, from the text's width in a font as wide as the map's (13 px, one line). */
async function roadBoxes(page: Page) {
  const roads = (await labels(page)).filter((l) => l.properties.road);
  const at = await site(page).toScreen(roads.map((l) => l.geometry.coordinates));
  const widths = await page.evaluate((texts) => {
    const c = document.createElement('canvas').getContext('2d')!;
    c.font = '13px Inter';
    return texts.map((t) => c.measureText(t).width);
  }, roads.map((l) => l.properties.text));
  return roads.map(({ properties: { text, anchor, offset } }, i) => {
    const [w, h] = [widths[i], 13];
    const left = at[i][0] + offset[0] * 13 - (anchor.endsWith('left') ? 0 : anchor.endsWith('right') ? w : w / 2);
    const top = at[i][1] + offset[1] * 13 - (anchor.startsWith('top') ? 0 : anchor.startsWith('bottom') ? h : h / 2);
    return { text, left, top, right: left + w, bottom: top + h };
  });
}

/**
 * How well a label reads: in each 10 px slice of its box, the contrast between the text's colour and the pixels 2 px
 * from its strokes (1 px is the smoothed edge of the stroke itself), at the darkest quarter (WCAG ratio).
 * Without a halo the slices over the massing come to 3.9.
 */
async function sliceContrasts(page: Page, box: { left: number; top: number; right: number; bottom: number }): Promise<number[]> {
  const clip = { x: Math.floor(box.left) - 3, y: Math.floor(box.top) - 3, width: Math.ceil(box.right - box.left) + 6, height: Math.ceil(box.bottom - box.top) + 6 };
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const [w, h] = [img.width, img.height];
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!;
    c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, w, h).data;
    const colour = JSON.stringify((window as unknown as Win).__site.getPaint('site-edge-labels', ['text-color']));
    const ink = [1, 3, 5].map((i) => parseInt(/#[0-9a-f]{6}/i.exec(colour)![0].slice(i, i + 2), 16));
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const at = (x: number, y: number) => [0, 1, 2].map((k) => d[(y * w + x) * 4 + k]);
    // A stroke is thin, so few pixels have its full colour: nearer to it than to white.
    const text = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && Math.hypot(...at(x, y).map((v, k) => v - ink[k])) < 90;
    const near = (x: number, y: number, r: number) => {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (text(x + i, y + j)) return true;
      return false;
    };
    const out: number[] = [];
    for (let x0 = 0; x0 + 10 <= w; x0 += 10) {
      const around: number[] = [];
      for (let x = x0; x < x0 + 10; x++) for (let y = 0; y < h; y++) if (!near(x, y, 1) && near(x, y, 2)) around.push((lum(at(x, y)) + 0.05) / (lum(ink) + 0.05));
      around.sort((a, b) => a - b);
      if (around.length > 5) out.push(around[Math.floor(around.length / 4)]);
    }
    return out;
  }, png);
}

test.describe('the road names on the map', () => {
  test('a name reads at 4.5 : 1 or more along its whole length, also where it lies over the massing (narrow soi demo)', async ({ page }) => {
    await open(page);
    await page.evaluate(() => (window as unknown as Win).__site.loadDemo('soi'));
    await settle(page);
    await page.waitForTimeout(500); // the label fades in
    const [box] = await roadBoxes(page);
    expect(box.text).toMatch(/^Soi Sukhumvit 20 · 6 m$/);
    const contrasts = await sliceContrasts(page, box);
    console.log(`soi label, contrast by 10 px slice: ${contrasts.map((v) => v.toFixed(1)).join(' ')}`);
    expect(contrasts.length, 'slices with text').toBeGreaterThan(9);
    expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(4.5);
  });

  test('a marked road has its name label at once', async ({ page }) => {
    await openPlot(page);
    expect(await labels(page)).toEqual([]);
    await mark(page).click();
    await page.mouse.click(...(await onEdge(page, 0)));
    await expect
      .poll(async () => (await labels(page)).find((l) => l.properties.road)?.properties.text, { timeout: 1000 })
      .toMatch(/^1 Sukhumvit Road · [\d.]+ m$/);
  });

  for (const [width, height] of [[390, 844], [768, 1024], [1280, 720], [1440, 900]]) {
    test(`the two names of the corner demo do not cover each other at ${width} px, turned and zoomed out`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      await page.evaluate(() => (window as unknown as Win).__site.loadDemo('corner'));
      await settle(page);
      await openSection(page, 'view');
      /** Press a map button; the labels are placed again when the camera stops. */
      const move = async (button: Locator) => {
        const sent = await page.evaluate(() => (window as unknown as Win).sent['site-edge-labels'].length);
        await button.click();
        await page.waitForFunction((n) => (window as unknown as Win).sent['site-edge-labels'].length > n, sent);
      };
      const places = new Set<string>();
      for (const zoomedOut of [0, 2]) {
        for (let i = 0; i < zoomedOut; i++) await move(page.getByRole('button', { name: 'Zoom out' }));
        for (let turn = 0; turn < 12; turn++) {
          const [a, b, ...more] = await roadBoxes(page);
          expect(more).toEqual([]);
          expect([a.text, b.text].sort().join(), 'both names').toMatch(/^Soi Sukhumvit 22.*Sukhumvit Road/);
          const covered = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          expect(covered, `out ${zoomedOut}, turn ${turn}: ${JSON.stringify([a, b])}`).toBe(false);
          places.add(JSON.stringify([a.left, a.top]));
          await move(page.getByTestId('view-rotate-left'));
        }
      }
      expect(places.size, 'the view did turn').toBeGreaterThan(12);
    });
  }
});

test('the keyboard: the edge of the focused number lights up, Space marks it, and the highlight leaves with the focus', async ({ page }) => {
  await openPlot(page);
  await openSection(page, 'road');
  const chip = (n: number) => page.getByRole('button', { name: `Edge ${n} faces a road` });
  await page.getByRole('radio', { name: 'Edit corners' }).focus();
  await page.keyboard.press('Tab');
  await expect(chip(1)).toBeFocused();
  await expect(tag(page)).toHaveText('Edge 1');
  expect(await lit(page)).toBe(true);
  await page.keyboard.press('Tab');
  await expect(chip(2)).toBeFocused();
  await expect(tag(page)).toHaveText('Edge 2');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Space');
  expect(await site(page).roads()).toEqual([0]);
  await expect(chip(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(tag(page)).toHaveText(/^Edge 1 · Sukhumvit Road · [\d.]+ m$/);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(page.getByLabel('Edge 1 road name')).toBeFocused();
  await gone(page, 'the focus left the numbers');
});

test('the mouse on an edge number: its edge lights up while the pointer is there, also after a click', async ({ page }) => {
  await openPlot(page);
  await openSection(page, 'road');
  const chip = (n: number) => page.getByRole('button', { name: `Edge ${n} faces a road` });
  await chip(1).hover();
  await expect(tag(page)).toHaveText('Edge 1');
  await chip(3).hover();
  await expect(tag(page)).toHaveText('Edge 3');
  await chip(3).click();
  expect(await site(page).roads()).toEqual([2]);
  await chip(3).hover(); // the panel got shorter: the alert is gone
  await expect(tag(page)).toHaveText(/^Edge 3 · /);
  await page.mouse.move(900, 800);
  await expect(chip(3)).toBeFocused();
  await gone(page, 'the pointer left, the focus stays');
});
