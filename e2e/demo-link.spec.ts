// Demo links, /app/?demo=<id>: the same result as the demo's button, once, however late the road data arrives.
import { expect, test, type Page } from '@playwright/test';
import { openSection, TOOL } from './helpers';

interface Site {
  undo(): void;
  getPlot(): [number, number][] | null;
}
type Win = { __site: Site };

test.setTimeout(120_000);

const plot = (page: Page) => page.evaluate(() => (window as unknown as Win).__site.getPlot());
const ready = (page: Page) => page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });

/** The Sukhumvit demo's result, with its road named and its width filled in from the map data. */
async function expectSukhumvit(page: Page) {
  await expect(page.getByTestId('results-max-gfa')).toContainText('18,346.6 m²', { timeout: 60_000 });
  await expect(page.getByLabel('Edge 1 road width in metres')).toHaveValue(/^[1-9]/);
}

test('a demo link gives the same result as the demo button, and runs once', async ({ page }) => {
  await page.goto(`${TOOL}?demo=sukhumvit`);
  await expectSukhumvit(page);
  const linked = await plot(page);

  // One undo step takes all of it back, and nothing loads it again.
  await page.evaluate(() => (window as unknown as Win).__site.undo());
  await expect.poll(() => plot(page)).toBeNull();
  await page.waitForTimeout(1000);
  expect(await plot(page)).toBeNull();

  await page.getByRole('button', { name: 'Sukhumvit Road' }).click();
  await expectSukhumvit(page);
  expect(await plot(page)).toEqual(linked);

  await openSection(page, 'more');
  await page.getByRole('button', { name: 'Clear plot' }).click();
  await page.waitForTimeout(1000);
  expect(await plot(page)).toBeNull();
});

test('a demo link waits for slow site data, so the road width is filled in', async ({ page }) => {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/data/**', async (route) => {
    await released;
    await route.continue();
  });
  await page.goto(`${TOOL}?demo=sukhumvit`);
  // The map is ready and the data is about 2 s late: no plot yet.
  await ready(page);
  await page.waitForTimeout(2000);
  expect(await plot(page)).toBeNull();
  release();
  await expectSukhumvit(page);
});

test('an unknown demo id is ignored', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${TOOL}?demo=nowhere`);
  await ready(page);
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(500);
  expect(await plot(page)).toBeNull();
  expect(errors).toEqual([]);
});
