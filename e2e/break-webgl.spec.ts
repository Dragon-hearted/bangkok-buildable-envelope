// S8 "try to break it": a browser with WebGL switched off gets a clear message, not a blank page or a crash.
// (Top-level test.use: launch options need their own browser, so this lives in its own file.)
import { expect, test } from '@playwright/test';
import { TOOL } from './helpers';

test.use({ launchOptions: { args: ['--disable-webgl', '--disable-3d-apis'] } });

/**
 * The one error this test expects: MapLibre's own WebGL message, should a browser log it as well as throw it (Chromium
 * 1.66 only throws, and the app catches it). Any other console error or page error fails the test.
 */
const EXPECTED = /^WebGL2 is required to display this map\. We are sorry, but it seems that your browser does not support WebGL2/;

test('no WebGL: the map says it did not load and why, the sidebar still renders', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !EXPECTED.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  await page.goto(TOOL);
  const failed = page.getByTestId('map-failed');
  await expect(failed).toBeVisible({ timeout: 30_000 });
  // Plain words on screen; MapLibre's raw message only in the tooltip (S8 W6).
  await expect(failed).toContainText(
    'The map did not load. This browser could not start WebGL, which the 3D map needs. Turn on hardware acceleration or try another browser, then reload.',
  );
  await expect(failed).not.toContainText('WebGL2 is required');
  await expect(failed).toHaveAttribute('title', EXPECTED);
  await expect(failed.getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bangkok buildable envelope' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Draw plot' })).toBeDisabled();
  await page.waitForTimeout(1000); // anything logged late still counts
  expect(errors).toEqual([]);
});
