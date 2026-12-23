import { expect, test as base, type Page } from '@playwright/test';
import { openSection, TOOL } from './helpers';

type LonLat = [number, number];

/**
 * A 40 x 45 m plot just inside the zone's north edge. Edge 0 (the first two corners) runs along the south
 * side of Sukhumvit Road. Same corners as SUKHUMVIT_PLOT in src/state/testkit.ts.
 */
const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];

/** A 20 x 20 m plot in the middle of a block west of Soi 22: about 50 m from any road line. */
const BLOCK_PLOT: LonLat[] = [
  [100.56443, 13.73212],
  [100.56461, 13.73212],
  [100.56461, 13.7323],
  [100.56443, 13.7323],
];

// A local metric plane, written out here so the test does not lean on the app's projection or road search.
const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
function plane(origin: LonLat) {
  const mx = M_PER_DEG * Math.cos((origin[1] * Math.PI) / 180);
  return {
    toXY: ([lon, lat]: LonLat): LonLat => [(lon - origin[0]) * mx, (lat - origin[1]) * M_PER_DEG],
    toLonLat: ([x, y]: LonLat): LonLat => [origin[0] + x / mx, origin[1] + y / M_PER_DEG],
  };
}

function pointSegment(p: LonLat, a: LonLat, b: LonLat): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** SUKHUMVIT_PLOT with edge 0 (corners 0 and 1) moved `m` metres back from the road, into the plot. */
function edgeMovedBack(m: number): LonLat[] {
  const { toXY, toLonLat } = plane(SUKHUMVIT_PLOT[0]);
  const xy = SUKHUMVIT_PLOT.map(toXY);
  const [dx, dy] = [xy[3][0] - xy[0][0], xy[3][1] - xy[0][1]];
  const len = Math.hypot(dx, dy);
  return xy.map((p, i) => toLonLat(i < 2 ? [p[0] + (dx / len) * m, p[1] + (dy / len) * m] : p));
}

// The e2e config does not include src, so the hook and its summary are typed here.
interface EnvelopeSummary {
  maxHeightM: number;
  bandCount: number;
  groundAreaM2: number;
  volumeM3: number;
  reason: string | null;
}
interface Summary {
  plotAreaM2: number | null;
  type: string;
  zone: string | null;
  station: { name: string; network: string; source: string; distanceM: number } | null;
  roadEdges: {
    edgeIndex: number;
    roadName: string;
    widthM: number | null;
    widthSource: string;
    userWidth: boolean;
    estimate: { name: string; widthM: number; source: string; distanceM: number } | null;
  }[];
  roadMode: boolean;
  disabledRules: string[];
  ordinary: EnvelopeSummary;
  highRise: EnvelopeSummary;
  maxGfaM2: number;
  rules: Record<string, { value: number | string | null; applies: string; disabled: boolean }>;
  warnings: { code: string; message: string }[];
  computeError: string | null;
  computeCount: number;
}
interface Site {
  setPlot(ring: LonLat[]): void;
  getPlot(): LonLat[] | null;
  setRoadEdge(edgeIndex: number, opts?: { roadName?: string; widthM?: number | null }): void;
  clearRoadEdges(): void;
  setType(type: string): void;
  setDisabledRules(ids: string[]): void;
  getResult(): Summary;
  toScreen(p: LonLat): [number, number];
}
type Win = { __site: Site; __noReload?: boolean };

/** Every test fails on a console error or an uncaught page error. */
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

const hook = (page: Page) => ({
  setPlot: (ring: LonLat[]) => page.evaluate((r) => (window as unknown as Win).__site.setPlot(r), ring),
  setRoadEdge: (i: number, opts?: { roadName?: string; widthM?: number | null }) =>
    page.evaluate(([j, o]) => (window as unknown as Win).__site.setRoadEdge(j, o), [i, opts] as const),
  clearRoadEdges: () => page.evaluate(() => (window as unknown as Win).__site.clearRoadEdges()),
  setType: (type: string) => page.evaluate((t) => (window as unknown as Win).__site.setType(t), type),
  setDisabledRules: (ids: string[]) =>
    page.evaluate((r) => (window as unknown as Win).__site.setDisabledRules(r), ids),
  getResult: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  toScreen: (p: LonLat) => page.evaluate((q) => (window as unknown as Win).__site.toScreen(q), p),
});

const getResult = (page: Page) => hook(page).getResult();
const toScreen = (page: Page, p: LonLat) => hook(page).toScreen(p);

async function open(page: Page) {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
}

/** Set a plot through the hook and wait for the zone check and the first result. */
async function setPlot(page: Page, ring: LonLat[]) {
  await hook(page).setPlot(ring);
  await expect(page.getByTestId('zone-banner')).toBeVisible();
  await expect(page.getByTestId('ordinary-height')).toBeVisible();
}

/** Drag a plot corner with the mouse, from one map point to another (Edit corners mode). */
async function dragCorner(page: Page, from: LonLat, to: LonLat) {
  const [x0, y0] = await toScreen(page, from);
  const [x1, y1] = await toScreen(page, to);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}

/** Let the map finish loading tiles and building heights before a picture. */
const settle = (page: Page) => page.waitForTimeout(4000);

test.setTimeout(180_000);

test('mark a road edge on the map, then a corner drag, type, width and a rule preview update it live', async ({ page }) => {
  await open(page);
  await page.evaluate(() => ((window as unknown as Win).__noReload = true));
  await setPlot(page, SUKHUMVIT_PLOT);

  await expect(page.getByTestId('zone-banner')).toHaveAttribute('data-status', 'inside');
  await expect(page.getByTestId('station-distance')).toContainText('to the platform');
  const start = await getResult(page);
  expect(start.zone).toBe('inside');
  expect(start.station?.source).toBe('platform');
  expect(start.roadEdges).toEqual([]);
  expect(start.warnings.map((w) => w.code)).toContain('no-road-edge');
  expect(start.highRise.bandCount).toBe(0);

  // Mark roads mode, then a click on the middle of edge 0, where Edit corners mode has its add-a-corner handle.
  await openSection(page, 'road');
  await page.getByRole('radio', { name: 'Mark roads' }).check();
  await expect(page.getByTestId('road-mode-hint')).toContainText('Click anywhere along a plot edge');
  await page.waitForTimeout(300);
  const [a, b] = SUKHUMVIT_PLOT;
  const mid = await toScreen(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  await page.mouse.click(mid[0], mid[1]);

  await expect(page.getByTestId('road-edge-0')).toBeVisible();
  await expect(page.getByTestId('vertex-count')).toHaveText('4');
  await expect(page.getByRole('button', { name: 'Edge 1 faces a road' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Edge 1 road name')).toHaveValue('Sukhumvit Road');
  const source = page.getByTestId('road-source-0');
  await expect(source).toContainText('Estimated');
  await expect(source).toContainText('measured');
  const width = page.getByLabel('Edge 1 road width in metres');
  const prefilled = Number(await width.inputValue());

  // The pre-filled width is that of the Sukhumvit Road segment nearest to edge 0 in roads.geojson.
  const roads = (await (await page.request.get('/data/roads.geojson')).json()) as {
    features: {
      properties: { name: string | null; name_en?: string | null; width_m: number; width_source: string };
      geometry: { coordinates: LonLat[] };
    }[];
  };
  const { toXY } = plane([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  const [ea, eb] = [toXY(a), toXY(b)];
  const nearest = roads.features
    .filter((f) => (f.properties.name_en || f.properties.name) === 'Sukhumvit Road')
    .map((f) => {
      const cs = f.geometry.coordinates.map(toXY);
      const d = Math.min(
        ...cs.slice(1).map((q, i) => Math.min(pointSegment(cs[i], ea, eb), pointSegment(q, ea, eb), pointSegment(ea, cs[i], q), pointSegment(eb, cs[i], q))),
      );
      return { d, props: f.properties };
    })
    .sort((x, y) => x.d - y.d)[0];
  expect(nearest.d).toBeLessThan(10);
  expect(nearest.props.width_source).toBe('measured');
  expect(prefilled).toBe(nearest.props.width_m);

  const marked = await getResult(page);
  expect(marked.roadMode).toBe(true);
  expect(marked.roadEdges).toMatchObject([
    { edgeIndex: 0, roadName: 'Sukhumvit Road', widthM: prefilled, widthSource: 'measured', userWidth: false },
  ]);
  expect(marked.roadEdges[0].estimate!.distanceM).toBeCloseTo(nearest.d, 1);
  expect(marked.warnings.map((w) => w.code)).not.toContain('no-road-edge');
  expect(marked.highRise.bandCount).toBeGreaterThan(0);
  await expect(page.getByTestId('rule-value-reg55-road-setback')).toHaveText('2 m from the plot edge');

  // A second click on the edge unmarks it, a third marks it again.
  await page.mouse.click(mid[0], mid[1]);
  await expect(page.getByTestId('road-edge-0')).toHaveCount(0);
  await page.mouse.click(mid[0], mid[1]);
  await expect(page.getByTestId('road-edge-0')).toBeVisible();
  await expect(page.getByTestId('vertex-count')).toHaveText('4');
  await settle(page);
  await page.screenshot({ path: 'e2e/screenshots/s5-road-edge.png' });
  // A close-up of the plot: the marked road edge, its label and the two envelopes.
  const px = await Promise.all(SUKHUMVIT_PLOT.map((p) => toScreen(page, p)));
  const [x0, x1] = [Math.min(...px.map((p) => p[0])), Math.max(...px.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...px.map((p) => p[1])), Math.max(...px.map((p) => p[1]))];
  const clip = { x: Math.max(380, x0 - 160), y: Math.max(0, y0 - 300), width: x1 - x0 + 320, height: y1 - y0 + 380 };
  await page.screenshot({ path: 'e2e/screenshots/s5-closeup.png', clip });

  // Drag edge 0 (both its corners) 40 m back from Sukhumvit Road: the estimate follows the edge.
  await page.getByRole('radio', { name: 'Edit corners' }).check();
  await page.waitForTimeout(300);
  const away = edgeMovedBack(40);
  await dragCorner(page, SUKHUMVIT_PLOT[0], away[0]);
  await dragCorner(page, SUKHUMVIT_PLOT[1], away[1]);
  await expect(page.getByTestId('vertex-count')).toHaveText('4');
  await expect(page.getByLabel('Edge 1 road name')).toHaveValue('Soi Sukhumvit 20');
  await expect(width).toHaveValue('6');
  await expect(source).toContainText('default width for a residential road');
  const moved = await getResult(page);
  expect(moved.roadEdges[0]).toMatchObject({ roadName: 'Soi Sukhumvit 20', widthM: 6, widthSource: 'class' });
  expect(moved.roadEdges[0].estimate!.distanceM).toBeLessThanOrEqual(30);
  await settle(page);
  await page.screenshot({ path: 'e2e/screenshots/s5-edge-moved.png' });

  // And back: Sukhumvit Road and its width again.
  await dragCorner(page, away[0], SUKHUMVIT_PLOT[0]);
  await dragCorner(page, away[1], SUKHUMVIT_PLOT[1]);
  await expect(page.getByLabel('Edge 1 road name')).toHaveValue('Sukhumvit Road');
  await expect(width).toHaveValue(String(prefilled));
  await expect(source).toContainText('measured');
  const back = await getResult(page);
  expect(back.roadEdges[0]).toMatchObject({ roadName: 'Sukhumvit Road', widthM: prefilled, widthSource: 'measured' });
  expect(back.roadEdges[0].estimate!.distanceM).toBeLessThan(9);

  // Building type: condo -> office changes the open space and the floor height in the panel.
  await expect(page.getByTestId('rule-value-reg55-open-space')).toHaveText('30% of the largest floor');
  await expect(page.getByTestId('rule-value-floor-height')).toHaveText('2.8 m');
  await page.getByRole('radio', { name: 'Office' }).check();
  await expect(page.getByTestId('rule-value-reg55-open-space')).toHaveText('10% of the largest floor');
  await expect(page.getByTestId('rule-value-floor-height')).toHaveText('3.8 m');
  expect((await getResult(page)).type).toBe('office');

  // Road width 21 -> 12 m: the source becomes the user's, the ข้อ 41 setback and the high-rise envelope change.
  const highBefore = await page.getByTestId('highrise-height').innerText();
  await width.fill('12');
  await expect(source).toContainText(`Entered by you (map data: Sukhumvit Road, ${prefilled} m)`);
  await expect(page.getByTestId('rule-value-reg55-road-setback')).toHaveText('1.2 m from the plot edge');
  await expect(page.getByTestId('highrise-height')).not.toHaveText(highBefore);
  const narrow = await getResult(page);
  expect(narrow.roadEdges[0]).toMatchObject({ widthM: 12, widthSource: 'user', userWidth: true, roadName: 'Sukhumvit Road' });
  expect(narrow.highRise.maxHeightM).toBeLessThan(back.highRise.maxHeightM);
  await settle(page);
  await page.screenshot({ path: 'e2e/screenshots/s5-type-width.png' });

  // Preview without the 6 m high-rise setback: the high-rise envelope gets wider at the ground.
  const highNarrow = await page.getByTestId('highrise-height').innerText();
  await openSection(page, 'rules');
  const setbackSwitch = page.getByRole('checkbox', { name: 'Preview without: High-rise setback' });
  await setbackSwitch.check();
  await expect(page.getByTestId('rule-reg33-setback')).toContainText('Off in preview');
  await expect(page.getByTestId('highrise-height')).not.toHaveText(highNarrow);
  const off = await getResult(page);
  expect(off.disabledRules).toEqual(['reg33-setback']);
  expect(off.rules['reg33-setback'].disabled).toBe(true);
  expect(off.highRise.groundAreaM2).toBeGreaterThan(narrow.highRise.groundAreaM2 + 100);
  expect(off.highRise.volumeM3).toBeGreaterThan(narrow.highRise.volumeM3);
  await settle(page);
  await page.screenshot({ path: 'e2e/screenshots/s5-rule-off.png' });
  await setbackSwitch.uncheck();
  await expect.poll(async () => (await getResult(page)).highRise.groundAreaM2).toBe(narrow.highRise.groundAreaM2);

  // An 8 m road fails high-rise access (Reg 33 ข้อ 2): the high-rise envelope empties, with the reason.
  await width.fill('8');
  await expect(page.getByTestId('highrise-height')).toHaveText('Nothing buildable');
  await expect(page.getByTestId('highrise-reason')).toContainText('ข้อ 2');
  expect((await getResult(page)).highRise.bandCount).toBe(0);
  await width.fill('12');
  await expect(page.getByTestId('highrise-height')).toHaveText(highNarrow);

  // Drag the back corner outwards: the area, the envelope and the panel follow, and the user's width stays.
  const before = await getResult(page);
  const areaText = await page.getByTestId('area-m2').innerText();
  const corner = await toScreen(page, SUKHUMVIT_PLOT[2]);
  await page.mouse.move(corner[0], corner[1]);
  await page.mouse.down();
  await page.mouse.move(corner[0] + 40, corner[1] + 30, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId('area-m2')).not.toHaveText(areaText);
  await expect.poll(async () => (await getResult(page)).ordinary.volumeM3).not.toBe(before.ordinary.volumeM3);
  const dragged = await getResult(page);
  expect(dragged.plotAreaM2).not.toBe(before.plotAreaM2);
  expect(dragged.roadEdges[0]).toMatchObject({ edgeIndex: 0, widthM: 12, userWidth: true });

  // From further out: the zone outline, the stations and the envelope among the buildings.
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await settle(page);
  await page.screenshot({ path: 'e2e/screenshots/s5-overview.png' });

  // All of it without a reload.
  expect(await page.evaluate(() => (window as unknown as Win).__noReload)).toBe(true);
  expect(dragged.computeError).toBeNull();
});

test('no road within 30 m: the width is missing until the user enters it', async ({ page }) => {
  await open(page);
  await setPlot(page, BLOCK_PLOT);

  await openSection(page, 'road');
  await page.getByRole('button', { name: 'Edge 1 faces a road' }).click();
  const source = page.getByTestId('road-source-0');
  await expect(source).toContainText('Missing: no road within 30 m');
  const width = page.getByLabel('Edge 1 road width in metres');
  await expect(width).toHaveValue('');
  await expect(page.getByTestId('warnings')).toContainText('Edge 1: the road width is missing');
  const missing = await getResult(page);
  expect(missing.roadEdges).toEqual([
    { edgeIndex: 0, roadName: '', widthM: null, widthSource: 'user', userWidth: false, estimate: null },
  ]);
  expect(missing.warnings.map((w) => w.code)).toContain('no-road-edge');
  await settle(page);
  await page.screenshot({ path: 'e2e/screenshots/s5-missing-width.png' });

  await width.fill('6');
  await expect(source).toContainText('Entered by you (no road within 30 m in the map data)');
  const entered = await getResult(page);
  expect(entered.roadEdges[0]).toMatchObject({ widthM: 6, widthSource: 'user', userWidth: true });
  expect(entered.warnings.map((w) => w.code)).not.toContain('no-road-edge');
});

test('the test hook drives road edges, type and rule previews', async ({ page }) => {
  await open(page);
  await setPlot(page, SUKHUMVIT_PLOT);

  const site = hook(page);
  await site.setRoadEdge(0);
  const est = await getResult(page);
  expect(est.roadEdges[0]).toMatchObject({ edgeIndex: 0, roadName: 'Sukhumvit Road', widthSource: 'measured' });
  await expect(page.getByLabel('Edge 1 road name')).toHaveValue('Sukhumvit Road');

  await site.setRoadEdge(0, { widthM: 15 });
  await expect(page.getByLabel('Edge 1 road width in metres')).toHaveValue('15');
  expect((await getResult(page)).roadEdges[0]).toMatchObject({ widthM: 15, widthSource: 'user' });

  await site.setType('hotel');
  await expect(page.getByRole('radio', { name: 'Hotel' })).toBeChecked();
  expect((await getResult(page)).rules['plan-hotel-rooms'].applies).toBe('yes');

  const withPlane = await getResult(page);
  await openSection(page, 'rules');
  await site.setDisabledRules(['reg55-height-plane']);
  const noPlane = await getResult(page);
  expect(noPlane.rules['reg55-height-plane'].disabled).toBe(true);
  expect(noPlane.highRise.maxHeightM).toBeGreaterThan(withPlane.highRise.maxHeightM);
  await expect(page.getByRole('checkbox', { name: 'Preview without: 2x height plane from the far road boundary' })).toBeChecked();

  await site.clearRoadEdges();
  const cleared = await getResult(page);
  expect(cleared.roadEdges).toEqual([]);
  expect(cleared.highRise.bandCount).toBe(0);
  await expect(page.getByTestId('road-edge-0')).toHaveCount(0);
});

test('in Edit corners mode a map click on an edge marks no road (S5 W9)', async ({ page }) => {
  await open(page);
  await setPlot(page, SUKHUMVIT_PLOT);
  await openSection(page, 'road');
  await expect(page.getByRole('radio', { name: 'Edit corners' })).toBeChecked();
  await page.waitForTimeout(300);

  // A quarter of the way along edge 0 (clear of the corner and the midpoint handles), and inside the plot.
  const [a, b, c] = SUKHUMVIT_PLOT;
  const quarter = await toScreen(page, [a[0] + (b[0] - a[0]) * 0.25, a[1] + (b[1] - a[1]) * 0.25]);
  const inside = await toScreen(page, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]);
  for (const p of [quarter, inside]) {
    await page.mouse.click(p[0], p[1]);
    await page.waitForTimeout(300);
  }
  expect((await getResult(page)).roadEdges).toEqual([]);
  await expect(page.getByTestId('road-edge-0')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edge 1 faces a road' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('vertex-count')).toHaveText('4');

  // The same click in Mark roads mode marks edge 0, so the click was on the edge.
  await page.getByRole('radio', { name: 'Mark roads' }).check();
  await page.waitForTimeout(300);
  await page.mouse.click(quarter[0], quarter[1]);
  await expect(page.getByTestId('road-edge-0')).toBeVisible();
  expect((await getResult(page)).roadEdges.map((e) => e.edgeIndex)).toEqual([0]);
});
