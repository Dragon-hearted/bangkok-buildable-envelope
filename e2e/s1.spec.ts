import { expect, test, type Page } from '@playwright/test';
import { TOOL } from './helpers';

type Ring = [number, number][];

// An L in metres: a 60 x 40 m rectangle less a 30 x 20 m corner = 1800 m².
const L_METRES: Ring = [[0, 0], [60, 0], [60, 20], [30, 20], [30, 40], [0, 40]];
const L_AREA_M2 = 60 * 40 - 30 * 20;

// Written out here on purpose, so the test does not lean on the app's projection.
const ORIGIN = { lon: 100.5648, lat: 13.7318 };
const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
const toLonLat = ([x, y]: [number, number]): [number, number] => [
  ORIGIN.lon + x / (M_PER_DEG * Math.cos((ORIGIN.lat * Math.PI) / 180)),
  ORIGIN.lat + y / M_PER_DEG,
];

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
}

// The e2e config does not include src, so the hook is typed here.
type Site = { setPlot(ring: Ring): void; getPlot(): Ring | null };
const setPlot = (page: Page, ring: Ring) =>
  page.evaluate((r) => (window as unknown as { __site: Site }).__site.setPlot(r), ring);
const getPlot = (page: Page) =>
  page.evaluate(() => (window as unknown as { __site: Site }).__site.getPlot());

async function areaM2(page: Page) {
  const text = await page.getByTestId('area-m2').innerText();
  return Number(text.split(' ')[0].replace(/,/g, ''));
}

/** A click with a pause, so two corners are never read as a double-click. */
async function click(page: Page, [x, y]: [number, number]) {
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
}

async function drawByMouse(page: Page, corners: Ring) {
  await page.getByRole('button', { name: 'Draw plot' }).click();
  for (const corner of [...corners, corners[0]]) await click(page, corner);
}

test.setTimeout(120_000);

test('the map renders in WebGL', async ({ page }) => {
  await open(page);
  const canvas = page.locator('.maplibregl-canvas');
  await expect(canvas).toBeVisible();
  const hasContext = await canvas.evaluate(
    (c: HTMLCanvasElement) => (c.getContext('webgl2') ?? c.getContext('webgl')) !== null,
  );
  expect(hasContext).toBe(true);
});

test('setPlot shows the area of an L-shaped plot', async ({ page }) => {
  await open(page);
  await setPlot(page, L_METRES.map(toLonLat));

  await expect(page.getByTestId('vertex-count')).toHaveText('6');
  expect(Math.abs((await areaM2(page)) - L_AREA_M2)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('area-thai')).toHaveText('1 rai 0 ngan 50 wah²');
  expect(await getPlot(page)).toHaveLength(6);

  // Zoom in on the plot, then let the tiles and buildings arrive before the picture.
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(8000);
  await page.screenshot({ path: 'e2e/screenshots/s1.png' });
});

test('a self-intersecting ring is refused', async ({ page }) => {
  await open(page);
  const bowTie: Ring = [[0, 0], [40, 40], [40, 0], [0, 40]];
  await setPlot(page, bowTie.map(toLonLat));

  await expect(page.getByRole('alert')).toContainText('crosses itself');
  await expect(page.getByTestId('area-m2')).toHaveCount(0);
  expect(await getPlot(page)).toBeNull();
});

test('draw with the mouse, then drag a vertex', async ({ page }) => {
  await open(page);
  const corners: Ring = [[560, 300], [780, 300], [780, 480], [560, 480]];
  await drawByMouse(page, corners);
  await expect(page.getByTestId('vertex-count')).toHaveText('4');
  const before = await areaM2(page);
  expect(before).toBeGreaterThan(0);

  const [x, y] = corners[2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 60, { steps: 20 });
  // Still holding the button.
  await expect.poll(() => areaM2(page)).toBeGreaterThan(before * 1.1);

  // Pulling the corner across the opposite side is refused; the last good shape stays.
  await page.mouse.move(660, 220, { steps: 20 });
  await expect(page.getByRole('alert')).toContainText('crosses itself');
  await page.mouse.up();
  await expect(page.getByRole('alert')).toContainText('crosses itself');
  await expect(page.getByTestId('vertex-count')).toHaveText('4');
  expect(await areaM2(page)).toBeGreaterThan(0);
});

test('a midpoint drag adds a corner, and Draw plot replaces the plot', async ({ page }) => {
  await open(page);
  await drawByMouse(page, [[560, 300], [780, 300], [780, 480], [560, 480]]);
  await expect(page.getByTestId('vertex-count')).toHaveText('4');

  // The near edge is level on screen, so its midpoint is halfway between its ends.
  await page.mouse.move(670, 480);
  await page.mouse.down();
  await page.mouse.move(670, 560, { steps: 20 });
  await page.mouse.up();
  await expect(page.getByTestId('vertex-count')).toHaveText('5');

  // The plot stays (and its results card, top right) until the new one is accepted (S11): these corners are below it.
  await drawByMouse(page, [[850, 340], [1000, 340], [930, 480]]);
  await expect(page.getByTestId('vertex-count')).toHaveText('3');
});

test('a bow-tie drawn with the mouse is refused', async ({ page }) => {
  await open(page);
  // S11: the crossing corner is refused when it is clicked, and the drawing stays open with the corners before it.
  await page.getByRole('button', { name: 'Draw plot' }).click();
  for (const corner of [[560, 300], [780, 480], [780, 300], [560, 480]] as [number, number][]) await click(page, corner);

  await expect(page.getByRole('alert')).toContainText('crosses itself');
  await expect(page.getByTestId('drawing-corners')).toHaveText('New plot: 3 corners placed');
  await expect(page.getByTestId('area-m2')).toHaveCount(0);
  expect(await getPlot(page)).toBeNull();
});
