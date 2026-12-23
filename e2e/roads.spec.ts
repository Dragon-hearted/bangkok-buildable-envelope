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

test.describe('the road names on the map', () => {
  test('a marked road has its name label at once', async ({ page }) => {
    await openPlot(page);
    expect(await labels(page)).toEqual([]);
    await mark(page).click();
    await page.mouse.click(...(await onEdge(page, 0)));
    await expect
      .poll(async () => (await labels(page)).find((l) => l.properties.road)?.properties.text, { timeout: 1000 })
      .toMatch(/^1 Sukhumvit Road · [\d.]+ m$/);
    // Dark on a wide halo, to read over the massing (the narrow soi demo).
    const paint = await page.evaluate(() => (window as unknown as Win).__site.getPaint('site-edge-labels', ['text-halo-width']));
    expect(paint['text-halo-width']).toBe(3);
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
  await chip(1).focus();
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
  await page.getByTestId('open-road').focus();
  await gone(page, 'the focus left');
});
