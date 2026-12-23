// S8 "try to break it": every bad input gets a clear message and no crash, each demo plot loads in one click, rapid
// type / rule / floor toggling stays consistent, and loading and failure states are shown. Every test fails on a
// console error or an uncaught page error (the S5 fixture), except the network failures a test provokes on purpose.
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { ringAreaM2 } from '../src/core/geo/projection';
import { clickDemo, closeSection, openSection, TOOL } from './helpers';

type LonLat = [number, number];

// The e2e config does not include src, so the hook is typed here.
interface Summary {
  plotAreaM2: number | null;
  type: string;
  zone: string | null;
  roadEdges: { edgeIndex: number; roadName: string; widthM: number | null; widthSource: string; userWidth: boolean }[];
  disabledRules: string[];
  ordinary: { maxHeightM: number; bandCount: number } | null;
  highRise: { maxHeightM: number; bandCount: number } | null;
  maxGfaM2: number | null;
  designs: Record<'A' | 'B', { floorCount: number; gfaM2: number; floorAreaSumM2: number; failing: string[] }> | null;
  warnings: { code: string; message: string }[];
  computeError: string | null;
  computeCount: number;
  computeMs: number | null;
  designsStale: boolean;
}
interface Site {
  setPlot(ring: unknown): void;
  loadDemo(id: string): void;
  getPlot(): LonLat[] | null;
  setRoadEdge(edgeIndex: number, opts?: { roadName?: unknown; widthM?: unknown }): void;
  getResult(): Summary;
  getMassing(): { index: number }[];
  toScreen(p: LonLat): [number, number];
  takeComputeTimes(): number[];
  setDisabledRules(ids: string[]): void;
  whenIdle(): Promise<void>;
}
type Win = { __site: Site };

/** Every test fails on a console error or an uncaught page error, except those matching allowedConsole. */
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

// A local metric plane, written out here so the test does not lean on the app's projection.
const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
function plane(origin: LonLat) {
  const mx = M_PER_DEG * Math.cos((origin[1] * Math.PI) / 180);
  return {
    toLonLat: ([x, y]: [number, number]): LonLat => [origin[0] + x / mx, origin[1] + y / M_PER_DEG],
  };
}
const ORIGIN: LonLat = [100.5648, 13.7318]; // inside the zone, west of Soi 22
const metres = (pts: [number, number][], origin = ORIGIN) => pts.map(plane(origin).toLonLat);
const square = (side: number, origin = ORIGIN) => metres([[0, 0], [side, 0], [side, side], [0, side]], origin);

/** The 40 x 45 m plot of e2e/s5.spec.ts, edge 0 along the south side of Sukhumvit Road. */
const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];
/** SUKHUMVIT_PLOT moved 30 m north: across the zone's north edge (the south side of Sukhumvit Road). */
const PARTIAL_PLOT: LonLat[] = SUKHUMVIT_PLOT.map(([lon, lat]) => [lon, lat + 30 / M_PER_DEG]);
/** A 40 m square north of Sukhumvit Road, about 300 m outside the zone. */
const OUTSIDE_PLOT = square(40, [100.566, 13.736]);

const DEMOS = [
  { id: 'sukhumvit', corners: 8, type: 'Office', roads: ['Sukhumvit Road'] },
  { id: 'soi', corners: 5, type: 'Condo', roads: ['Soi Sukhumvit 20'] },
  { id: 'corner', corners: 4, type: 'Hotel', roads: ['Sukhumvit Road', 'Soi Sukhumvit 22'] },
] as const;

const site = (page: Page) => ({
  setPlot: (ring: unknown) => page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), ring),
  loadDemo: (id: string) => page.evaluate((d) => (window as unknown as Win).__site.loadDemo(d), id),
  getPlot: () => page.evaluate(() => (window as unknown as Win).__site.getPlot()),
  setRoadEdge: (i: number, opts?: { roadName?: unknown; widthM?: unknown }) =>
    page.evaluate(([j, o]) => (window as unknown as Win).__site.setRoadEdge(j as number, o as never), [i, opts] as const),
  getResult: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  massing: () => page.evaluate(() => (window as unknown as Win).__site.getMassing()),
  toScreen: (p: LonLat) => page.evaluate((q) => (window as unknown as Win).__site.toScreen(q), p),
  takeComputeTimes: () => page.evaluate(() => (window as unknown as Win).__site.takeComputeTimes()),
  setDisabledRules: (ids: string[]) => page.evaluate((r) => (window as unknown as Win).__site.setDisabledRules(r), ids),
});

/** A ring of n corners alternating between two radii (metres) around `centre`: a jagged star. */
function star(n: number, r1: number, r2: number, centre = ORIGIN): LonLat[] {
  return metres(
    Array.from({ length: n }, (_, i): [number, number] => {
      const t = (i / n) * 2 * Math.PI;
      const r = i % 2 ? r2 : r1;
      return [r * Math.cos(t), r * Math.sin(t)];
    }),
    centre,
  );
}

/** A click with a pause, so two corners are never read as a double-click (as in e2e/s1.spec.ts). */
async function click(page: Page, [x, y]: [number, number]) {
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
}

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
}

/** A plot set through the hook (the same path as a drawn one), and the result it gives. */
async function setPlot(page: Page, ring: LonLat[]) {
  await site(page).setPlot(ring);
  await expect(page.getByTestId('results-card')).toBeVisible();
}

const areaOf = async (page: Page) => Number((await page.getByTestId('area-m2').innerText()).split(' ')[0].replace(/,/g, ''));

/** Drag with the mouse from one point to another, in small steps. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 25 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}

/**
 * Before a picture: the map has drawn the latest result and loaded its tiles and building heights (its 'idle'
 * event), then half a second for the last labels to fade in. 20 s at most, so a map that never idles cannot hang a test.
 */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 20_000))]),
  );
  await page.waitForTimeout(500);
}

test.setTimeout(180_000);

test.describe('bad plots', () => {
  test('a crossing ring, under 3 corners, under 100 m², over 5 ha or bad coordinates: refused with a clear message', async ({ page }) => {
    await open(page);
    const error = page.getByTestId('plot-error');
    const cases: [string, unknown, string][] = [
      ['crosses itself', metres([[0, 0], [40, 40], [40, 0], [0, 40]]), 'The plot crosses itself. Edges must not cross or touch.'],
      ['two corners', metres([[0, 0], [40, 0]]), 'A plot needs at least 3 corners.'],
      ['one corner repeated', metres([[0, 0], [0, 0], [0, 0]]), 'A plot needs at least 3 corners.'],
      ['81 m²', square(9), 'This plot would be 81 m², under the 100 m² the tool takes. Draw a larger plot.'],
      ['9 ha', square(300), 'This plot would be 9 ha, over the 5 ha (50,000 m²) the tool takes. Draw a smaller plot.'],
      ['a NaN coordinate', [[100.56, 13.73], [Number.NaN, 13.73], [100.561, 13.731]], 'The plot has a bad coordinate.'],
      ['a missing coordinate', [[100.56, 13.73], [100.561], [100.561, 13.731]], 'The plot has a bad coordinate.'],
      ['not a list', null, 'The plot has a bad coordinate.'],
      ['an empty list', [], 'A plot needs at least 3 corners.'],
    ];
    // With no plot yet: refused, and still no plot.
    for (const [name, ring, message] of cases) {
      await site(page).setPlot(ring);
      await expect(error, name).toHaveText(message);
      expect(await site(page).getPlot(), name).toBeNull();
      await expect(page.getByTestId('area-m2')).toHaveCount(0);
      await expect(page.getByTestId('results-card')).toHaveCount(0);
    }
    // With a plot: refused, and the plot and its results stay.
    await setPlot(page, SUKHUMVIT_PLOT);
    await expect(error).toHaveCount(0);
    const before = await site(page).getResult();
    for (const [name, ring, message] of cases) {
      await site(page).setPlot(ring);
      await expect(error, name).toHaveText(message);
      expect(await site(page).getPlot(), name).toHaveLength(4);
      await expect(page.getByTestId('vertex-count')).toHaveText('4');
    }
    expect((await site(page).getResult()).plotAreaM2).toBe(before.plotAreaM2);
    await expect(page.getByTestId('results-max-gfa')).toBeVisible();
    // A good plot clears the message.
    await setPlot(page, square(30));
    await expect(error).toHaveCount(0);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s8-bad-plot.png' });
  });

  test('a corner dragged so the plot would pass 5 ha or fall under 100 m² stops there, with the message', async ({ page }) => {
    await open(page);
    // 215 x 215 m = 4.6 ha: pulling a corner out pushes it past 5 ha. (Sideways, so the pointer stays on the map.)
    await setPlot(page, square(215));
    const big = await areaOf(page);
    const corner = await site(page).toScreen(square(215)[2]);
    await page.mouse.move(corner[0], corner[1]);
    await page.mouse.down();
    await page.mouse.move(corner[0] + 180, corner[1] + 10, { steps: 25 });
    await expect(page.getByTestId('plot-error')).toContainText('over the 5 ha (50,000 m²) the tool takes');
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await areaOf(page);
    expect(after).toBeGreaterThanOrEqual(big);
    expect(after).toBeLessThanOrEqual(50_000);

    // 12 x 12 m = 144 m²: pushing a corner onto the middle takes it under 100 m².
    const small = square(12);
    await setPlot(page, small);
    const at = await site(page).toScreen(small[2]);
    const mid = await site(page).toScreen(plane(ORIGIN).toLonLat([3, 3]));
    await page.mouse.move(at[0], at[1]);
    await page.mouse.down();
    await page.mouse.move(mid[0], mid[1], { steps: 25 });
    await expect(page.getByTestId('plot-error')).toContainText('under the 100 m² the tool takes');
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await areaOf(page)).toBeGreaterThanOrEqual(100);
    expect((await site(page).getResult()).computeError).toBeNull();
  });

  test('a plot drawn with the mouse over 5 ha is refused', async ({ page }) => {
    await open(page);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Draw plot' }).click();
    for (const [x, y] of [[520, 260], [900, 260], [900, 560], [520, 560], [520, 260]]) {
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(400);
    }
    await expect(page.getByTestId('plot-error')).toContainText('over the 5 ha (50,000 m²) the tool takes');
    expect(await site(page).getPlot()).toBeNull();
    // S11: the close is refused, and the drawing stays open so a corner can be undone.
    await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 4 corners placed');
  });
});

test.describe('many corners (S8 C1)', () => {
  test('a 200-corner or 41-corner plot is refused at once, with the count, and no compute starts', async ({ page }) => {
    await open(page);
    const error = page.getByTestId('plot-error');
    const computes = async () => (await site(page).getResult()).computeCount;

    // No plot yet.
    let count = await computes();
    await site(page).takeComputeTimes();
    const t0 = Date.now();
    await site(page).setPlot(star(200, 110, 125));
    expect(Date.now() - t0, 'the page answers at once').toBeLessThan(1000);
    await expect(error).toHaveText('A plot can have at most 40 corners; this plot has 200. Draw a simpler plot.');
    expect(await site(page).getPlot()).toBeNull();
    await page.waitForTimeout(500);
    expect(await computes()).toBe(count);
    expect(await site(page).takeComputeTimes()).toEqual([]);

    // With a plot: refused the same way, the plot and its result stay, and nothing is recomputed.
    await setPlot(page, SUKHUMVIT_PLOT);
    count = await computes();
    await site(page).takeComputeTimes();
    for (const n of [200, 41]) {
      await site(page).setPlot(star(n, 110, 125));
      await expect(error).toHaveText(`A plot can have at most 40 corners; this plot has ${n}. Draw a simpler plot.`);
      await expect(page.getByTestId('vertex-count')).toHaveText('4');
      await expect(page.getByTestId('results-max-gfa')).toBeVisible();
    }
    await page.waitForTimeout(500);
    expect(await computes()).toBe(count);
    expect(await site(page).takeComputeTimes()).toEqual([]);

    // 40 corners are taken.
    await setPlot(page, star(40, 110, 125));
    await expect(error).toHaveCount(0);
    await expect(page.getByTestId('vertex-count')).toHaveText('40');
  });

  test('at 40 corners the edge midpoints go, so no 41st corner can be added, and the hint says why', async ({ page }) => {
    await open(page);
    // A half disc, 40 m across: 39 corners on the arc and a straight 40 m edge (edge 38) with its midpoint clear.
    const halfDisc = metres(
      Array.from({ length: 39 }, (_, i): [number, number] => {
        const t = (i / 38) * Math.PI;
        return [20 * Math.cos(t), 20 * Math.sin(t)];
      }),
    );
    await setPlot(page, halfDisc);
    await expect(page.getByTestId('vertex-count')).toHaveText('39');
    await page.waitForTimeout(500);
    const midOf = async (a: LonLat, b: LonLat) => site(page).toScreen([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);

    // The midpoint drag on the straight edge adds corner 40 (south, away from the arc).
    const mid = await midOf(halfDisc[38], halfDisc[0]);
    await drag(page, mid, [mid[0], mid[1] + 50]);
    await expect(page.getByTestId('vertex-count')).toHaveText('40');
    await expect(page.getByTestId('plot-hint')).toContainText('The plot has 40 corners, the most the tool takes');
    await page.waitForTimeout(500);

    // Another midpoint drag, on a new edge, adds nothing (no handle there now), and nothing throws.
    const plot = (await site(page).getPlot())!;
    const next = await midOf(plot[39], plot[0]);
    await drag(page, next, [next[0] + 30, next[1] + 40]);
    await expect(page.getByTestId('vertex-count')).toHaveText('40');
    expect(await site(page).getPlot()).toHaveLength(40);
    expect((await site(page).getResult()).computeError).toBeNull();
  });
});

test.describe('the 40-corner cap, then a corner removed (S8 cycle 2 C1)', () => {
  test('40 corners, right-click one off, hover and drag, then a midpoint drag back to 40: no error at any step', async ({
    page,
  }) => {
    await open(page);
    // The half disc again: 39 arc corners and a straight 40 m edge whose midpoint drag adds corner 40.
    const halfDisc = metres(
      Array.from({ length: 39 }, (_, i): [number, number] => {
        const t = (i / 38) * Math.PI;
        return [20 * Math.cos(t), 20 * Math.sin(t)];
      }),
    );
    const corners = page.getByTestId('vertex-count');
    const midOf = async (a: LonLat, b: LonLat) => site(page).toScreen([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    await setPlot(page, halfDisc);
    await expect(corners).toHaveText('39');
    await page.waitForTimeout(500);

    // 39 -> 40 by a midpoint drag on the straight edge; the corner lands 50 px south of the edge.
    const mid = await midOf(halfDisc[38], halfDisc[0]);
    const added: [number, number] = [mid[0], mid[1] + 50];
    await drag(page, mid, added);
    await expect(corners).toHaveText('40');
    await expect(page.getByTestId('plot-hint')).toContainText('The plot has 40 corners');
    await page.waitForTimeout(500);

    // 40 -> 39: right-click the corner just added (the hint says to).
    await page.mouse.click(added[0], added[1], { button: 'right' });
    await expect(corners).toHaveText('39');
    await page.waitForTimeout(300);

    // Hover over the plot and its handles.
    for (const [dx, dy] of [[0, 0], [-30, -20], [30, -20], [0, -40], [-60, 0], [60, 0]]) {
      await page.mouse.move(mid[0] + dx, mid[1] + dy, { steps: 5 });
    }
    await page.waitForTimeout(300);
    await expect(corners).toHaveText('39');

    // Drag corner 1 (the arc end at 20 m east) 30 px further east: still 39 corners.
    const east = await site(page).toScreen((await site(page).getPlot())![0]);
    await drag(page, east, [east[0] + 30, east[1]]);
    await expect(corners).toHaveText('39');

    // 39 -> 40 again: the midpoint handles are back on the straight edge.
    const plot = (await site(page).getPlot())!;
    const back = await midOf(plot[38], plot[0]);
    await drag(page, back, [back[0], back[1] + 50]);
    await expect(corners).toHaveText('40');
    expect(await site(page).getPlot()).toHaveLength(40);
    expect((await site(page).getResult()).computeError).toBeNull();
    // Page and console errors fail the test through the fixture.
  });
});

test.describe('a corner drag let go off the map (S8 cycle 3 C1)', () => {
  /** Where the button comes up: the centre of a panel, or past the edge of the window. */
  const RELEASES = [
    { name: 'over the sidebar', at: (page: Page) => centreOf(page, page.getByRole('complementary', { name: 'Inputs and details' })) },
    { name: 'over the results card', at: (page: Page) => centreOf(page, page.getByTestId('results-card')) },
    { name: 'outside the window', at: async (): Promise<[number, number]> => [640, 760] }, // 40 px below a 720 px viewport
  ];
  async function centreOf(page: Page, panel: Locator): Promise<[number, number]> {
    const box = (await panel.boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2];
  }
  const en1 = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const steady = ({ computeCount: _c, computeMs: _m, ...rest }: Summary) => rest;

  /** Press on a corner, move a little on the map, then on to `to` and let go there. */
  async function dragOff(page: Page, from: [number, number], to: [number, number]) {
    await page.mouse.move(from[0], from[1]);
    await page.mouse.down();
    await page.mouse.move(from[0] + (to[0] - from[0]) * 0.05, from[1] + (to[1] - from[1]) * 0.05, { steps: 5 });
    await page.mouse.move(to[0], to[1], { steps: 25 });
    await page.mouse.up();
    await page.waitForTimeout(500);
  }

  /** Moves over the map with no button held, around the plot and across its corners. */
  async function hover(page: Page, ring: LonLat[]) {
    for (const p of ring) {
      const [x, y] = await site(page).toScreen(p);
      await page.mouse.move(x + 15, y + 10, { steps: 6 });
    }
    await page.waitForTimeout(600);
  }

  /** After the hover: the plot, the result and the card are as they were at the release, with fresh designs. */
  async function expectUnchanged(page: Page, released: LonLat[], result: Summary, card: string) {
    expect(await site(page).getPlot(), 'the plot after the hover').toEqual(released);
    const now = await site(page).getResult();
    expect(steady(now), 'the result after the hover').toEqual(steady(result));
    expect(now.designsStale).toBe(false);
    expect(now.computeError).toBeNull();
    await expect(page.getByTestId('results-designs-stale')).toHaveCount(0);
    await expect(page.getByTestId('designs-stale')).toHaveCount(0);
    expect(await page.getByTestId('results-card').innerText()).toBe(card);
    // The card shows the numbers of getResult(), computed here from the plot: getResult() rounds to 2 decimals, and
    // rounding that again to 1 can end 0.1 off (2,273.349 m² to 2,273.35 to 2,273.4). Max floor area: FAR 8.
    const areaM2 = ringAreaM2(released);
    expect(now.plotAreaM2!).toBe(Math.round(areaM2 * 100) / 100);
    expect(now.maxGfaM2!).toBe(Math.round(areaM2 * 8 * 100) / 100);
    await expect(page.getByTestId('results-max-gfa')).toContainText(`${en1(areaM2 * 8)} m²`);
    await expect(page.getByTestId('area-m2')).toHaveText(`${en1(areaM2)} m²`);
    for (const id of ['A', 'B'] as const) {
      await expect(page.getByTestId(`results-design-${id}`)).toContainText(`${now.designs![id].floorCount} floor`);
    }
  }

  for (const release of RELEASES) {
    test(`the "Corner plot" demo, a corner let go ${release.name}, then a hover over the map: nothing moves`, async ({ page }) => {
      await open(page);
      await site(page).loadDemo('corner');
      await expect(page.getByTestId('results-card')).toBeVisible();
      await page.waitForTimeout(500);
      const start = (await site(page).getPlot())!;
      const before = await site(page).getResult();
      expect(before.highRise!.bandCount).toBeGreaterThan(0);

      const corner = await site(page).toScreen(start[2]);
      await dragOff(page, corner, await release.at(page));
      const released = (await site(page).getPlot())!;
      expect(released).toHaveLength(4);
      const result = await site(page).getResult();
      expect(result.designsStale).toBe(false);
      const card = await page.getByTestId('results-card').innerText();

      await hover(page, start);
      await expectUnchanged(page, released, result, card);

      // The plot still edits: a drag of a corner on the map (between the panels) moves that corner only.
      const onMap = async (p: LonLat) => {
        const [x, y] = await site(page).toScreen(p);
        return x > 400 && x < 880 && y > 40 && y < 680;
      };
      let k = 0;
      while (!(await onMap(released[k]))) k += 1;
      const next = await site(page).toScreen(released[k]);
      await drag(page, next, [next[0] + 20, next[1] + 15]);
      const moved = (await site(page).getPlot())!;
      expect(moved[k]).not.toEqual(released[k]);
      expect(moved.filter((_, i) => i !== k)).toEqual(released.filter((_, i) => i !== k));
      // Page and console errors fail the test through the fixture.
    });
  }

  test('a slow 40-corner plot, a corner let go over the sidebar, then a hover: the designs are fresh and stay so', async ({ page }) => {
    await open(page);
    await setPlot(page, star(40, 110, 125));
    await site(page).setRoadEdge(0, { widthM: 21 });
    await page.waitForTimeout(500);
    const start = (await site(page).getPlot())!;

    const corner = await site(page).toScreen(start[1]);
    await dragOff(page, corner, await RELEASES[0].at(page));
    await expect.poll(async () => (await site(page).getResult()).designsStale).toBe(false);
    const released = (await site(page).getPlot())!;
    expect(released).toHaveLength(40);
    const result = await site(page).getResult();
    const card = await page.getByTestId('results-card').innerText();

    await hover(page, start);
    await expectUnchanged(page, released, result, card);
  });

  test('with the pointer captured, the map still pans, rotates (right-drag, ctrl-drag) and zooms, and the plot stays put', async ({
    page,
  }) => {
    await open(page);
    await site(page).loadDemo('corner');
    await expect(page.getByTestId('results-card')).toBeVisible();
    await page.waitForTimeout(800);
    const plot = (await site(page).getPlot())!;
    const [p, q] = [plot[0], plot[2]];
    const view = async () => {
      const [a, b] = [await site(page).toScreen(p), await site(page).toScreen(q)];
      return { a, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, length: Math.hypot(b[0] - a[0], b[1] - a[1]) };
    };
    /** A spot on empty map between the panels, 60 px clear of the plot where it is now. */
    const empty = async (): Promise<[number, number]> => {
      const screen = await Promise.all(plot.map((c) => site(page).toScreen(c)));
      const [xs, ys] = [screen.map((s) => s[0]), screen.map((s) => s[1])];
      const clear = ([x, y]: [number, number]) =>
        x < Math.min(...xs) - 60 || x > Math.max(...xs) + 60 || y < Math.min(...ys) - 60 || y > Math.max(...ys) + 60;
      const spot = ([[640, 90], [640, 640], [450, 360], [840, 360], [450, 90], [840, 640]] as [number, number][]).find(clear);
      expect(spot, 'an empty spot on the map').toBeDefined();
      return spot!;
    };
    /** Press on empty map, move to `to(start)`, pause (no fling) and let go. */
    const press = async (to: (from: [number, number]) => Promise<[number, number]> | [number, number], button: 'left' | 'right' = 'left') => {
      const from = await empty();
      await page.mouse.move(from[0], from[1]);
      await page.mouse.down({ button });
      const [x, y] = await to(from);
      await page.mouse.move(x, y, { steps: 15 });
      await page.waitForTimeout(150);
      await page.mouse.up({ button });
      await page.waitForTimeout(800);
    };

    // Pan: the map follows the mouse.
    let before = await view();
    await press(([x, y]) => [x + 100, y + 60]);
    let after = await view();
    expect(after.a[0] - before.a[0]).toBeGreaterThan(60);
    expect(after.a[1] - before.a[1]).toBeGreaterThan(30); // (the screen angle shifts a little: the map is tilted)

    // The wheel zooms in, about the middle of the plot.
    before = await view();
    const b = await site(page).toScreen(q);
    await page.mouse.move((before.a[0] + b[0]) / 2, (before.a[1] + b[1]) / 2);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(1200);
    after = await view();
    expect(after.length / before.length).toBeGreaterThan(1.2);

    // Right-drag rotates.
    before = await view();
    await press(([x, y]) => [x + 60, y], 'right');
    after = await view();
    expect(Math.abs(after.angle - before.angle)).toBeGreaterThan(5);

    // Ctrl-drag rotates too.
    before = await view();
    await page.keyboard.down('Control');
    await press(([x, y]) => [x - 60, y]);
    await page.keyboard.up('Control');
    after = await view();
    expect(Math.abs(after.angle - before.angle)).toBeGreaterThan(5);

    // Last, a pan let go over the sidebar ends there: a later hover over the map does not move it.
    await press(() => RELEASES[0].at(page));
    before = await view();
    for (const [x, y] of [[500, 200], [800, 500], [640, 360], [450, 600]]) await page.mouse.move(x, y, { steps: 6 });
    await page.waitForTimeout(600);
    after = await view();
    expect(after.a[0]).toBeCloseTo(before.a[0], 0);
    expect(after.a[1]).toBeCloseTo(before.a[1], 0);

    expect(await site(page).getPlot(), 'no gesture moves a corner').toEqual(plot);
    // Page and console errors fail the test through the fixture.
  });
});

test.describe('bad plots drawn with the mouse', () => {
  test('a bow-tie is refused: it crosses itself', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Draw plot' }).click();
    // S11: the fourth corner would cross the first edge, so its click is refused; the three before it stay.
    for (const p of [[560, 300], [780, 480], [780, 300], [560, 480]] as [number, number][]) await click(page, p);
    await expect(page.getByTestId('plot-error')).toHaveText('The plot crosses itself. Edges must not cross or touch.');
    await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 3 corners placed');
    expect(await site(page).getPlot()).toBeNull();
    await expect(page.getByTestId('results-card')).toHaveCount(0);
  });

  test('two corners, then closing on the first, is refused: under 3 corners', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Draw plot' }).click();
    // With two corners a click back on the first is a close, refused (S11); the drawing stays with its two corners.
    for (const p of [[560, 300], [780, 300], [560, 300], [560, 300]] as [number, number][]) await click(page, p);
    await expect(page.getByTestId('plot-error')).toHaveText('A plot needs at least 3 corners.');
    await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 2 corners placed');
    expect(await site(page).getPlot()).toBeNull();
    await expect(page.getByTestId('results-card')).toHaveCount(0);
    // A good plot drawn next clears the message.
    await openSection(page, 'more'); // while drawing, starting over is under More
    await page.getByRole('button', { name: 'Draw plot' }).click();
    for (const p of [[560, 300], [780, 300], [780, 480], [560, 480], [560, 300]] as [number, number][]) await click(page, p);
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    await expect(page.getByTestId('plot-error')).toHaveCount(0);
  });
});

test.describe('zone', () => {
  for (const [status, ring, scope, banner] of [
    ['outside', OUTSIDE_PLOT, 'Out of scope:', 'Outside zone ย.10-7'],
    ['partial', PARTIAL_PLOT, 'Partly out of scope:', 'Partly outside zone ย.10-7'],
  ] as const) {
    test(`a plot ${status === 'outside' ? 'fully' : 'partly'} outside zone ย.10-7: results stay visible, marked out of scope`, async ({ page }) => {
      await open(page);
      await setPlot(page, ring);
      await expect(page.getByTestId('zone-banner')).toHaveAttribute('data-status', status);
      await expect(page.getByTestId('zone-banner')).toContainText(banner);
      await expect(page.getByTestId('results-scope')).toHaveAttribute('data-status', status);
      await expect(page.getByTestId('results-scope')).toContainText(scope);
      // The numbers are still there.
      await expect(page.getByTestId('results-max-gfa')).toContainText('m²');
      await expect(page.getByTestId('results-ordinary')).toContainText('up to');
      await expect(page.getByTestId('results-design-A')).toBeVisible();
      await expect(page.getByTestId('warnings')).toContainText(status === 'outside' ? 'outside zone ย.10-7' : 'partly outside zone ย.10-7');
      const r = await site(page).getResult();
      expect(r.zone).toBe(status);
      expect(r.warnings.map((w) => w.code)).toContain(status === 'outside' ? 'zone-outside' : 'zone-partial');
      expect(r.ordinary!.bandCount).toBeGreaterThan(0);
      if (status === 'outside') {
        await settle(page);
        await page.screenshot({ path: 'e2e/screenshots/s8-outside-zone.png' });
      }
    });
  }
});

test.describe('roads', () => {
  test('a comma is a decimal point in the road width: "1,5" is 1.5 m, "12,5" is 12.5 m (S8 W5)', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await openSection(page, 'road');
    await page.getByRole('button', { name: 'Edge 1 faces a road' }).click();
    const width = page.getByLabel('Edge 1 road width in metres');
    const source = page.getByTestId('road-source-0');
    for (const [typed, metres] of [['1,5', 1.5], ['12,5', 12.5], ['12.5', 12.5], [' 20 ', 20], ['6,0', 6]] as const) {
      await width.fill(typed);
      await expect(width).toHaveValue(typed); // the field keeps what was typed
      await expect(source).toContainText('Entered by you');
      expect((await site(page).getResult()).roadEdges[0].widthM, typed).toBe(metres);
    }
    // Anything else that is not a plain number is refused with the same message.
    for (const typed of ['1,5,0', '12 m', '+5', '1e2', 'abc']) {
      await width.fill(typed);
      await expect(source, typed).toHaveText('Not usable: enter the road width in metres, above 0 and up to 100.');
      expect((await site(page).getResult()).roadEdges[0].widthM, typed).toBeNull();
    }
    await width.fill('12,5');
    await expect(page.getByTestId('results-highrise')).toContainText('up to');
  });

  test('no road edge: road rules off, said plainly in the results card and the panels', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await expect(page.getByTestId('results-highrise')).toHaveText('none: no road edge marked');
    await expect(page.getByTestId('results-no-road')).toContainText('No road edge yet');
    await expect(page.getByTestId('warnings')).toContainText('No plot edge is marked as a road');
    const r = await site(page).getResult();
    expect(r.roadEdges).toEqual([]);
    expect(r.highRise!.bandCount).toBe(0);
    expect(r.warnings.map((w) => w.code)).toContain('no-road-edge');
    expect(r.computeError).toBeNull();
  });

  test('a road width that is zero, negative, not a number or absurdly large is not used, with a clear message', async ({ page }) => {
    await open(page);
    await setPlot(page, SUKHUMVIT_PLOT);
    await openSection(page, 'road');
    await page.getByRole('button', { name: 'Edge 1 faces a road' }).click();
    const width = page.getByLabel('Edge 1 road width in metres');
    const source = page.getByTestId('road-source-0');
    await expect(width).not.toHaveValue('');
    await expect(page.getByTestId('results-highrise')).toContainText('up to');

    const refused = async (what: string) => {
      await expect(source, what).toHaveText('Not usable: enter the road width in metres, above 0 and up to 100.');
      await expect(page.getByTestId('results-highrise'), what).toHaveText('none: the road width is missing');
      await expect(page.getByTestId('warnings'), what).toContainText('Edge 1: the road width is missing or not usable');
      const r = await site(page).getResult();
      expect(r.roadEdges[0], what).toMatchObject({ edgeIndex: 0, widthM: null, userWidth: true });
      expect(r.highRise!.bandCount, what).toBe(0);
      expect(r.computeError, what).toBeNull();
    };
    // Typed in the field.
    for (const typed of ['0', '-5', '100000', '1e9']) {
      await width.fill(typed);
      await refused(typed);
      await expect(width).toHaveValue(typed); // what was typed stays in the field
    }
    await width.fill('');
    await width.pressSequentially('--');
    await refused('--');
    // Through the hook: values a number field cannot hold.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -Number.MAX_VALUE, 'abc', null]) {
      await site(page).setRoadEdge(0, { widthM: bad });
      await refused(String(bad));
    }
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s8-bad-width.png' });
    // A good width brings the road back.
    await width.fill('12');
    await expect(source).toContainText('Entered by you');
    await expect(page.getByTestId('results-highrise')).toContainText('up to');
    expect((await site(page).getResult()).roadEdges[0]).toMatchObject({ widthM: 12, widthSource: 'user' });
    // A name that is not text is ignored; an edge that does not exist is ignored.
    await site(page).setRoadEdge(0, { roadName: 42 });
    await site(page).setRoadEdge(99, { widthM: 12 });
    await site(page).setRoadEdge(-1, { widthM: 12 });
    await site(page).setRoadEdge(1.5, { widthM: 12 });
    const r = await site(page).getResult();
    expect(r.roadEdges.map((e) => [e.edgeIndex, typeof e.roadName])).toEqual([[0, 'string']]);
  });
});

test.describe('demo plots', () => {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    test.describe(`${viewport.width} x ${viewport.height}`, () => {
      test.use({ viewport });
      for (const demo of DEMOS) {
        test(`${demo.id}: one click loads the plot, its road edges and type; the key numbers are in view`, async ({ page }) => {
          await open(page);
          await page.getByTestId(`demo-${demo.id}`).click(); // the one click
          await expect(page.getByTestId('vertex-count')).toHaveText(String(demo.corners));
          await expect(page.getByRole('radio', { name: demo.type })).toBeChecked();
          for (const [i, name] of demo.roads.entries()) {
            const edge = (await site(page).getResult()).roadEdges[i];
            await expect(page.getByLabel(`Edge ${edge.edgeIndex + 1} road name`)).toHaveValue(name);
          }
          await expect(page.getByTestId('zone-banner')).toHaveAttribute('data-status', 'inside');
          const r = await site(page).getResult();
          expect(r.roadEdges.map((e) => e.roadName)).toEqual(demo.roads);
          expect(r.roadEdges.every((e) => e.widthM !== null && e.widthSource !== 'user')).toBe(true);
          expect(r.type).toBe(demo.type.toLowerCase());
          expect(r.warnings).toEqual([]);
          expect(r.designs!.A.failing).toEqual([]);
          await expect.poll(async () => (await site(page).massing()).length).toBe(r.designs!.A.floorCount);

          // Key numbers: in the results card, all inside the viewport without scrolling, with every section closed.
          await expect(page.locator('[data-testid^="open-"][aria-expanded="true"]')).toHaveCount(0);
          for (const id of ['results-max-gfa', 'results-design-A', 'results-design-B']) {
            const box = (await page.getByTestId(id).boundingBox())!;
            expect(box.y + box.height, id).toBeLessThanOrEqual(viewport.height);
            expect(box.x + box.width, id).toBeLessThanOrEqual(viewport.width);
            await expect(page.getByTestId(id)).toBeInViewport();
          }
          // Both envelopes are in Rules and allowed space: a scroll of the panel away, not clipped, with a height or a reason.
          await openSection(page, 'rules');
          const panel = (await page.locator('.panel').boundingBox())!;
          for (const id of ['results-ordinary', 'results-highrise']) {
            const line = page.getByTestId(id);
            await line.scrollIntoViewIfNeeded();
            await expect(line).toBeInViewport({ ratio: 1 });
            await expect(line).toHaveText(/^(up to \d[\d,.]* m|none: .+)/);
            const box = (await line.boundingBox())!;
            expect(box.x, id).toBeGreaterThanOrEqual(panel.x);
            expect(box.x + box.width, id).toBeLessThanOrEqual(panel.x + panel.width);
            expect(await line.evaluate((e) => e.scrollWidth - e.clientWidth), `${id} is not clipped`).toBeLessThanOrEqual(0);
          }
          await closeSection(page, 'rules');
          // The results card and the legend do not overlap, and all of the legend can be brought into view.
          await openSection(page, 'view');
          const card = (await page.getByTestId('results-card').boundingBox())!;
          const legend = (await page.getByTestId('legend').boundingBox())!;
          const apart =
            card.x + card.width <= legend.x || legend.x + legend.width <= card.x || card.y + card.height <= legend.y || legend.y + legend.height <= card.y;
          expect(apart, `results card ${JSON.stringify(card)}, legend ${JSON.stringify(legend)}`).toBe(true);
          for (const entry of await page.getByTestId('legend').locator('li').all()) {
            await entry.scrollIntoViewIfNeeded();
            await expect(entry).toBeInViewport({ ratio: 1 });
          }
          await closeSection(page, 'view');

          await settle(page);
          const suffix = viewport.width === 1280 ? '' : `-${viewport.width}`;
          await page.screenshot({ path: `e2e/screenshots/s8-demo-${demo.id}${suffix}.png` });
        });
      }
    });
  }

  test('a demo shows the real rules: previews switched off before are reset; any rule off is said in the card (S8 W1)', async ({ page }) => {
    await open(page);
    await page.getByTestId('demo-sukhumvit').click();
    const preview = page.getByTestId('results-preview');
    await expect(preview).toHaveCount(0);

    // Every rule off, then a demo: all back on, and the narrow soi gets no high-rise.
    await expect(page.getByTestId('results-card')).toBeVisible();
    await openSection(page, 'rules');
    const switches = page.getByRole('checkbox', { name: /^Preview without:/ });
    await expect(switches.first()).toBeVisible();
    const n = await switches.count();
    expect(n).toBeGreaterThan(3);
    for (let i = 0; i < n; i++) await switches.nth(i).click();
    await expect(preview).toHaveText(new RegExp(`^Preview: ${n} rules off\\.`));
    await expect(preview).toBeInViewport();
    await clickDemo(page, 'soi');
    expect((await site(page).getResult()).disabledRules).toEqual([]);
    await expect(preview).toHaveCount(0);
    for (let i = 0; i < n; i++) await expect(switches.nth(i)).not.toBeChecked();
    await expect(page.getByTestId('results-highrise')).toHaveText('none: Soi Sukhumvit 20 is 6 m, under 10 m');

    // One rule off: said, with its name; two: plural.
    await switches.nth(0).click();
    await expect(preview).toHaveText(/^Preview: 1 rule off\. These numbers leave out /);
    await switches.nth(1).click();
    await expect(preview).toHaveText(/^Preview: 2 rules off\./);
    await site(page).setDisabledRules([]);
    await expect(preview).toHaveCount(0);
  });

  test('check counts read right: "1 check fails", "2 checks fail" (S8 W2)', async ({ page }) => {
    await open(page);
    await page.getByTestId('demo-soi').click(); // B fails access on the 6 m soi
    await expect(page.getByTestId('results-design-B')).toContainText('1 check fails');
    await expect(page.getByTestId('results-design-A')).toContainText('all checks pass');
    // 20 floors more on A takes it far past its 23 m envelope: several checks fail, and the card counts them.
    await openSection(page, 'design-A');
    const more = page.getByRole('button', { name: 'Design A: one floor more' });
    for (let i = 0; i < 20; i++) await more.click();
    const failing = (await site(page).getResult()).designs!.A.failing.length;
    expect(failing).toBeGreaterThan(1);
    await expect(page.getByTestId('results-design-A')).toContainText(`${failing} checks fail`);
    await expect(page.getByTestId('results-card')).not.toContainText(/\b1 check fail\b|\b[2-9] checks fails\b/);
  });

  test('loading one demo after another, and drawing after a demo, leaves no stale road edge or floor count', async ({ page }) => {
    await open(page);
    for (const demo of [...DEMOS, ...DEMOS]) {
      await clickDemo(page, demo.id);
      await expect(page.getByTestId('vertex-count')).toHaveText(String(demo.corners));
      const r = await site(page).getResult();
      expect(r.roadEdges.map((e) => e.roadName)).toEqual(demo.roads);
    }
    await openSection(page, 'design-A');
    await page.getByRole('button', { name: 'Design A: one floor more' }).click();
    await clickDemo(page, 'soi');
    await expect(page.getByRole('button', { name: 'Design A: reset floors' })).toHaveCount(0);
    // S11: Draw plot keeps the demo until a new plot is accepted; the new plot then starts clean.
    await page.getByRole('button', { name: 'Draw plot' }).click();
    await expect(page.getByTestId('results-card')).toBeVisible();
    await expect(page.getByTestId('plot-hint')).toContainText('Escape cancels');
    for (const p of [[560, 330], [780, 330], [780, 500], [560, 500], [560, 330]] as [number, number][]) await click(page, p);
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
    expect((await site(page).getResult()).roadEdges).toEqual([]);
    await expect(page.getByRole('button', { name: 'Design A: reset floors' })).toHaveCount(0);
  });
});

test('rapid type, rule, mode and floor toggling stays consistent', async ({ page }) => {
  await open(page);
  await page.getByTestId('demo-corner').click();
  await expect(page.getByTestId('results-card')).toBeVisible();
  const start = await site(page).getResult();
  for (const id of ['road', 'design-A', 'rules'] as const) await openSection(page, id);

  // Type: 30 clicks as fast as Playwright can.
  const types = ['Condo', 'Office', 'Hotel'] as const;
  for (let i = 0; i < 30; i++) await page.getByRole('radio', { name: types[i % 3] }).click();
  await expect(page.getByRole('radio', { name: 'Hotel' })).toBeChecked();

  // Every rule preview switch, on and off again at once.
  const switches = page.getByRole('checkbox', { name: /^Preview without:/ });
  const n = await switches.count();
  expect(n).toBeGreaterThan(3);
  for (let i = 0; i < n; i++) {
    await switches.nth(i).click();
    await switches.nth(i).click();
  }
  // All of them off together, then all back.
  for (let i = 0; i < n; i++) await switches.nth(i).click();
  expect((await site(page).getResult()).disabledRules).toHaveLength(n);
  for (let i = 0; i < n; i++) await switches.nth(i).click();

  // Map click mode back and forth.
  for (let i = 0; i < 10; i++) await page.getByRole('radio', { name: i % 2 ? 'Edit corners' : 'Mark roads' }).click();

  // Floors: 12 up, 12 down.
  const more = page.getByRole('button', { name: 'Design A: one floor more' });
  const less = page.getByRole('button', { name: 'Design A: one floor less' });
  for (let i = 0; i < 12; i++) await more.click();
  for (let i = 0; i < 12; i++) await less.click();

  const end = await site(page).getResult();
  expect(end.type).toBe('hotel');
  expect(end.disabledRules).toEqual([]);
  expect(end.computeError).toBeNull();
  expect(end.roadEdges).toEqual(start.roadEdges);
  expect(end.ordinary).toEqual(start.ordinary);
  expect(end.highRise).toEqual(start.highRise);
  expect(end.designs).toEqual(start.designs);
  for (const d of Object.values(end.designs!)) expect(d.floorAreaSumM2).toBeCloseTo(d.gfaM2, 1);
});

test('legend and attribution are on screen', async ({ page }) => {
  await open(page);
  await openSection(page, 'view'); // one click (approval A4): the legend is in the View menu
  const legend = page.getByTestId('legend');
  await expect(legend).toBeVisible();
  for (const key of ['ordinary', 'highrise', 'massing', 'beyond', 'real', 'estimated', 'plot', 'road', 'zone', 'stations']) {
    await expect(page.getByTestId(`legend-${key}`)).toBeVisible();
  }
  const attribution = page.locator('.maplibregl-ctrl-attrib');
  await expect(attribution).toBeVisible();
  await expect(attribution).not.toHaveClass(/maplibregl-compact/);
  for (const text of ['© OpenStreetMap contributors', '© Overture Maps Foundation', 'OpenFreeMap']) {
    await expect(attribution).toContainText(text);
  }
  await expect(page.getByTestId('map-loading')).toHaveCount(0);
  await settle(page);
  await page.screenshot({ path: 'e2e/screenshots/s8-start.png' });
});

test.describe('loading and failure states', () => {
  // These tests make a request fail on purpose, and Chromium logs each failed request as a console error.
  test.use({ allowedConsole: [/^Failed to load resource/] });

  test('slow site data: a loading line until it arrives', async ({ page }) => {
    await page.route('**/data/*.geojson', async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue();
    });
    await page.goto(TOOL);
    await expect(page.getByTestId('data-loading')).toBeVisible();
    await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByTestId('data-error')).toHaveCount(0);
  });

  test('site data fails: an error with what it turns off, and the tool still works with typed widths', async ({ page }) => {
    await page.route('**/data/buildings.geojson', (route) => route.fulfill({ status: 500, body: 'server error' }));
    await page.goto(TOOL);
    await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
    const error = page.getByTestId('data-error');
    await expect(error).toBeVisible();
    await expect(error).toContainText('buildings.geojson: HTTP 500');
    await expect(error).toContainText('no context buildings, road estimates, zone or station checks');
    await expect(error.getByRole('button', { name: 'Reload' })).toBeVisible();

    await page.getByTestId('demo-sukhumvit').click();
    await expect(page.getByTestId('results-scope')).toHaveAttribute('data-status', 'unchecked');
    await expect(page.getByTestId('road-source-0')).toContainText('Missing');
    await openSection(page, 'road');
    await page.getByLabel('Edge 1 road width in metres').fill('20');
    await expect(page.getByTestId('results-highrise')).toContainText('up to');
    expect((await site(page).getResult()).computeError).toBeNull();
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s8-data-error.png' });
  });

  test('site data that is not GeoJSON: the same error, naming the file', async ({ page }) => {
    await page.route('**/data/zone-y10-7.geojson', (route) => route.fulfill({ status: 200, body: '{"not": "geojson"}' }));
    await page.goto(TOOL);
    await expect(page.getByTestId('data-error')).toContainText('zone-y10-7.geojson is not a GeoJSON FeatureCollection');
  });

  test('base map tiles fail: a notice says the results are not affected', async ({ page }) => {
    await page.route('**/*.pbf', (route) => route.abort('failed'));
    await page.goto(TOOL);
    await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
    const notice = page.getByTestId('map-tiles');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('The site data and the results are not affected');
    await page.getByTestId('demo-corner').click();
    await expect(page.getByTestId('results-highrise')).toContainText('up to');
    // The notice and its button sit clear of the sidebar and the legend, the button inside the notice.
    await openSection(page, 'view');
    const box = (await notice.boundingBox())!;
    const button = (await notice.getByRole('button', { name: 'Dismiss' }).boundingBox())!;
    const legend = (await page.getByTestId('legend').boundingBox())!;
    const panel = (await page.locator('.panel').boundingBox())!;
    expect(box.x + box.width).toBeLessThan(legend.x);
    expect(button.x + button.width).toBeLessThanOrEqual(box.x + box.width);
    expect(box.x).toBeGreaterThan(panel.x + panel.width);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s8-tiles-failed.png' });
    await notice.getByRole('button', { name: 'Dismiss' }).click({ timeout: 10_000 });
    await expect(notice).toHaveCount(0);
    // More tiles fail as the camera moves; the dismissed notice stays away.
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.waitForTimeout(1500);
    await expect(notice).toHaveCount(0);
  });

  test('the map style fails: an error with a Reload button, no crash', async ({ page }) => {
    await page.route('**/styles/liberty*', (route) => route.fulfill({ status: 503, body: 'unavailable' }));
    await page.goto(TOOL);
    const failed = page.getByTestId('map-failed');
    await expect(failed).toBeVisible({ timeout: 30_000 });
    // Plain words on screen; the raw error only in the tooltip (S8 W6).
    await expect(failed).toContainText('The map did not load. The map tiles could not load. Check the connection and reload.');
    await expect(failed).not.toContainText('AJAXError');
    await expect(failed).not.toContainText('https://');
    await expect(failed).toHaveAttribute('title', /503/);
    await expect(failed.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Draw plot' })).toBeDisabled();
    await page.screenshot({ path: 'e2e/screenshots/s8-map-failed.png' });
  });
});
