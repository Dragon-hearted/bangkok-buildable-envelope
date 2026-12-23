// The logo and the browser tab icons, on the landing page and in the tool.
import { expect, test } from '@playwright/test';
import { TOOL } from './helpers';

for (const path of ['/', TOOL])
  test(`${path}: the tab icons and the phone icon are images of the size they state`, async ({ page }) => {
    await page.goto(path);
    const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((all) =>
      (all as HTMLLinkElement[]).map((e) => ({ rel: e.rel, href: e.href })),
    );
    expect(icons.map((i) => `${i.rel} ${new URL(i.href).pathname}`)).toEqual(['icon /favicon-32.png', 'icon /logo.svg', 'apple-touch-icon /apple-touch-icon.png']);
    const sizes = await page.evaluate(
      (all) =>
        Promise.all(
          all.map(async ({ href }) => {
            const img = new Image();
            img.src = href;
            await img.decode();
            return img.naturalWidth;
          }),
        ),
      icons,
    );
    expect(sizes[0]).toBe(32);
    expect(sizes[1]).toBeGreaterThan(0); // an SVG has no size of its own
    expect(sizes[2]).toBe(180);
  });

test('the tool shows the logo in its title link, and the link keeps its name', async ({ page }) => {
  await page.goto(TOOL);
  const link = page.getByRole('link', { name: 'Bangkok buildable envelope', exact: true });
  await expect(link).toHaveAttribute('href', '/');
  const logo = link.locator('img');
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
});

test('the landing page shows the logo beside its name', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('header svg')).toBeVisible();
  await expect(page.locator('header')).toHaveText('Bangkok buildable envelope');
});
