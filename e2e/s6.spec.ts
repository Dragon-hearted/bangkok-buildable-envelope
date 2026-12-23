import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { openSection, TOOL } from './helpers';

type LonLat = [number, number];
type Id = 'A' | 'B';

/** The plot of e2e/s5.spec.ts: 40 x 45 m, edge 0 along the south side of Sukhumvit Road. */
const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];

interface DesignSummary {
  floorCount: number;
  gfaM2: number;
  far: number;
  heightM: number;
  floorAreaSumM2: number;
  failing: string[];
}
interface Site {
  setPlot(ring: LonLat[]): void;
  setRoadEdge(edgeIndex: number): void;
  setFloors(design: Id, n: number | null): void;
  getResult(): { selectedDesign: Id; designs: Record<Id, DesignSummary> };
  getMassing(): { design: Id; index: number; baseM: number; topM: number; beyondEnvelope: boolean }[];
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

const result = (page: Page) => page.evaluate(() => (window as unknown as Win).__site.getResult());
const massing = (page: Page) => page.evaluate(() => (window as unknown as Win).__site.getMassing());
/** "9,226.5 m²" -> 9226.5 */
const parseArea = (text: string) => Number(text.replace(' m²', '').replaceAll(',', ''));
const areaOf = async (l: Locator) => parseArea(await l.innerText());

/** Let the map finish loading tiles and building heights before a picture. */
const settle = (page: Page) => page.waitForTimeout(4000);

/** The floor table's printed rows add up to its printed total, which is the card's GFA. */
async function expectTableMatchesCard(page: Page, id: Id) {
  const gfa = await areaOf(page.getByTestId(`design-${id}-gfa`));
  expect(gfa).toBeGreaterThan(0);
  expect(await areaOf(page.getByTestId(`design-${id}-floor-total`))).toBe(gfa);
  const rows = await page.getByTestId(`design-${id}-floor-table`).getByTestId('floor-area').allTextContents();
  expect(rows).toHaveLength(Number(await page.getByTestId(`design-${id}-floors`).innerText()));
  expect(rows.reduce((s, t) => s + parseArea(t), 0)).toBeCloseTo(gfa, 6);
}

test.setTimeout(180_000);

test('design cards, floor stepper, live checklist, floor table and massing', async ({ page }) => {
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await page.evaluate((ring) => {
    const w = window as unknown as Win;
    w.__noReload = true;
    w.__site.setPlot(ring);
  }, SUKHUMVIT_PLOT);
  await expect(page.getByTestId('station-distance')).toContainText('to the platform');
  await page.evaluate(() => (window as unknown as Win).__site.setRoadEdge(0));

  const cardA = page.getByTestId('design-A');
  const cardB = page.getByTestId('design-B');
  await openSection(page, 'design-A');
  await openSection(page, 'design-B');
  await expect(cardA).toBeVisible();
  await expect(cardB).toBeVisible();
  await expect(cardA).toContainText('A · Low-rise');
  await expect(cardB).toContainText('B · High-rise');
  await expect(cardA.getByRole('button', { name: /A · Low-rise/ })).toHaveAttribute('aria-pressed', 'true');

  const start = (await result(page)).designs.A;
  expect(start.heightM).toBeLessThan(23);
  expect(start.failing).toEqual([]);
  // Under 23 m the Reg 33 items are information only, and the open space check passes.
  const highRiseChecks = ['high-rise-setback', 'fire-ring'].map((c) => page.getByTestId(`check-A-${c}`));
  for (const c of highRiseChecks) await expect(c).toHaveAttribute('data-status', 'info');
  await expect(page.getByTestId('check-A-open-space')).toHaveAttribute('data-status', 'pass');
  await cardA.getByText(/^Floor table/).click();
  await expectTableMatchesCard(page, 'A');

  await expect.poll(async () => (await massing(page)).length).toBe(start.floorCount);
  await settle(page);
  await cardA.evaluate((el) => el.scrollIntoView());
  await page.screenshot({ path: 'e2e/screenshots/s6-default-a.png' });

  // Step up with the + button until the roof deck passes 23 m: 9 floors of 2.8 m.
  const more = page.getByRole('button', { name: 'Design A: one floor more' });
  for (let n = start.floorCount + 1; n <= 9; n++) {
    await more.click();
    await expect(page.getByTestId('design-A-floors')).toHaveText(String(n));
  }
  await expect(page.getByTestId('design-A-height')).toHaveText('25.2 m');
  await expect(cardA).toContainText('A · High-rise');
  for (const c of highRiseChecks) await expect(c).toHaveAttribute('data-status', 'fail');
  await expect(page.getByTestId('check-A-open-space')).toHaveAttribute('data-status', 'fail');
  await expect(page.getByTestId('design-A-verdict')).toContainText('High-rise setback');
  const up = (await result(page)).designs.A;
  expect(up.failing).toEqual(expect.arrayContaining(['high-rise-setback', 'fire-ring', 'open-space']));
  expect(up.floorAreaSumM2).toBeCloseTo(up.gfaM2, 1);
  expect(up.gfaM2).toBeGreaterThan(start.gfaM2);
  await expectTableMatchesCard(page, 'A');
  await expect(page.getByTestId('design-A-floor-table')).toContainText('beyond envelope');
  await expect.poll(async () => (await massing(page)).length).toBe(9);
  expect((await massing(page)).some((f) => f.design === 'A' && f.beyondEnvelope)).toBe(true);
  await settle(page);
  await page.getByTestId('check-A-high-rise-setback').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: 'e2e/screenshots/s6-a-nine-floors.png' });
  await page.getByTestId('design-A-floor-table').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await page.screenshot({ path: 'e2e/screenshots/s6-a-floor-table.png' });

  // Back down with the - button: the checks stop failing and the override is gone.
  const less = page.getByRole('button', { name: 'Design A: one floor less' });
  for (let n = 8; n >= start.floorCount; n--) {
    await less.click();
    await expect(page.getByTestId('design-A-floors')).toHaveText(String(n));
  }
  for (const c of highRiseChecks) await expect(c).toHaveAttribute('data-status', 'info');
  await expect(page.getByTestId('check-A-open-space')).toHaveAttribute('data-status', 'pass');
  await expect(page.getByTestId('design-A-verdict')).toHaveText('No check fails');
  await expect(page.getByRole('button', { name: 'Design A: reset floors' })).toHaveCount(0);
  expect((await result(page)).designs.A).toEqual(start);
  await expectTableMatchesCard(page, 'A');

  // The hook sets a count too, and Reset returns to the tool's.
  await page.evaluate(() => (window as unknown as Win).__site.setFloors('A', 12));
  await expect(page.getByTestId('design-A-floors')).toHaveText('12');
  await expect(page.getByTestId('check-A-far')).toHaveAttribute('data-status', 'fail');
  await page.getByRole('button', { name: 'Design A: reset floors' }).click();
  await expect(page.getByTestId('design-A-floors')).toHaveText(String(start.floorCount));

  // Select B: its massing, and only its massing, is on the map.
  await cardB.getByRole('button', { name: /B · High-rise/ }).click();
  await expect(cardB.getByRole('button', { name: /B · High-rise/ })).toHaveAttribute('aria-pressed', 'true');
  const after = await result(page);
  expect(after.selectedDesign).toBe('B');
  await expect.poll(async () => (await massing(page)).length).toBe(after.designs.B.floorCount);
  expect((await massing(page)).every((f) => f.design === 'B' && !f.beyondEnvelope)).toBe(true);
  await cardB.getByText(/^Floor table/).click();
  await expectTableMatchesCard(page, 'B');
  await settle(page);
  await cardB.evaluate((el) => el.scrollIntoView());
  await page.screenshot({ path: 'e2e/screenshots/s6-selected-b.png' });

  // S6 V2: B's massing floors stack at the condo's 2.8 m floor-to-floor, the top floor's roof at the card's height.
  const expectMassingStack = async (floors: number) => {
    await expect.poll(async () => (await massing(page)).length).toBe(floors);
    const drawn = await massing(page);
    drawn.forEach((f, i) => {
      expect(f.index).toBe(i);
      expect(f.baseM).toBeCloseTo(i * 2.8, 6);
      expect(f.topM).toBeCloseTo((i + 1) * 2.8, 6);
    });
    const height = Number((await page.getByTestId('design-B-height').innerText()).replace(' m', ''));
    expect(drawn.at(-1)!.topM).toBeCloseTo(height, 1);
  };
  const b0 = after.designs.B;
  await expectMassingStack(b0.floorCount);
  await expect(page.getByTestId('check-B-far')).toHaveAttribute('data-status', 'pass');

  // Step B up with the + button past FAR 8: the FAR check turns red, the massing grows by two floors.
  const moreB = page.getByRole('button', { name: 'Design B: one floor more' });
  for (let n = b0.floorCount + 1; n <= b0.floorCount + 2; n++) {
    await moreB.click();
    await expect(page.getByTestId('design-B-floors')).toHaveText(String(n));
  }
  await expect(page.getByTestId('check-B-far')).toHaveAttribute('data-status', 'fail');
  expect((await result(page)).designs.B.failing).toContain('far');
  await expectMassingStack(b0.floorCount + 2);
  await expectTableMatchesCard(page, 'B');

  // And back down with the - button: FAR passes again and the massing is the default stack.
  const lessB = page.getByRole('button', { name: 'Design B: one floor less' });
  for (let n = b0.floorCount + 1; n >= b0.floorCount; n--) {
    await lessB.click();
    await expect(page.getByTestId('design-B-floors')).toHaveText(String(n));
  }
  await expect(page.getByTestId('check-B-far')).toHaveAttribute('data-status', 'pass');
  expect((await result(page)).designs.B).toEqual(b0);
  await expectMassingStack(b0.floorCount);

  // S6 V1: at the tool's 300 m cap (107 floors of 2.8 m) + is refused, and - then steps down visibly.
  await page.evaluate(() => (window as unknown as Win).__site.setFloors('B', 107));
  await expect(page.getByTestId('design-B-floors')).toHaveText('107');
  await expect(moreB).toBeDisabled();
  await expect(page.getByTestId('design-B-cap')).toHaveText('300 m cap');
  await lessB.click();
  await expect(page.getByTestId('design-B-floors')).toHaveText('106');
  await expect(moreB).toBeEnabled();
  await moreB.click();
  await expect(page.getByTestId('design-B-floors')).toHaveText('107');
  await expect(moreB).toBeDisabled();

  expect(await page.evaluate(() => (window as unknown as Win).__noReload)).toBe(true);
});
