import { expect, test } from '@playwright/test';

test('app loads', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Bangkok buildable envelope');
  await expect(page.locator('#root')).not.toBeEmpty();
});
