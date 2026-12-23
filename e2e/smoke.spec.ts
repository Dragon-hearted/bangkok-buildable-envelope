import { expect, test } from '@playwright/test';
import { TOOL } from './helpers';

test('app loads', async ({ page }) => {
  await page.goto(TOOL);
  await expect(page).toHaveTitle('Bangkok buildable envelope');
  await expect(page.locator('#root')).not.toBeEmpty();
});
