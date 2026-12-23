// Scroll bars that take room, as with a mouse on macOS or on Windows. Playwright hides them by default, so the other
// specs never see one: here the panel must keep its content's width when a section opens and it starts to scroll.
import { expect, test, type Page } from '@playwright/test';
import { openSection, SECTIONS, TOOL } from './helpers';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

const panel = (page: Page) =>
  page.locator('.panel').evaluate((e) => ({
    bar: (e as HTMLElement).offsetWidth - e.clientWidth,
    sideways: e.scrollWidth - e.clientWidth,
    // Left edge and width of everything in the panel that showed from the start.
    boxes: [...e.querySelectorAll('header, .step, [data-testid="results-design-A"], [data-testid="open-rules"]')].map((x) => {
      const r = x.getBoundingClientRect();
      return `${x.className || x.tagName}: ${r.left.toFixed(1)}, ${r.width.toFixed(1)}`;
    }),
  }));

for (const [width, height] of [[1440, 900], [1280, 720], [768, 1024]] as const)
  test(`${width} x ${height}: the scroll bar that a section brings does not narrow the panel's content`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${TOOL}?demo=sukhumvit`);
    await expect(page.getByTestId('results-card')).toBeVisible({ timeout: 60_000 });
    const closed = await panel(page);
    expect(closed.bar, 'no scroll bar yet').toBe(0);
    for (const id of SECTIONS.filter((s) => s !== 'view')) await openSection(page, id);
    const open = await panel(page);
    expect(open.bar, 'a scroll bar that takes room').toBeGreaterThan(5);
    expect(open.boxes).toEqual(closed.boxes);
    expect(open.sideways).toBe(0);
    // A full-width control and its 4 px focus mark end before the bar.
    const gap = await page.getByTestId('open-rules').evaluate((e) => {
      const p = e.closest('.panel')!;
      return p.getBoundingClientRect().left + p.clientLeft + p.clientWidth - e.getBoundingClientRect().right;
    });
    expect(gap).toBeGreaterThanOrEqual(4);
  });
