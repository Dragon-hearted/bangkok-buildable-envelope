// The landing page at /: static, small, and one click from a finished result.
//
// It is tested as built, because the dev server adds a script to the page. With BASE_URL set these tests use that
// site; without it, this file builds the site into its own folder and serves it on its own port.
import { expect, test, type Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { TOOL } from './helpers';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

const LIVE = process.env.BASE_URL;
const CANONICAL = 'https://plot-envelope.pages.dev';
const MAX_BYTES = 500_000;
const WIDTHS = [390, 768, 1280, 1440];

let url = LIVE ?? '';
let server: PreviewServer | undefined;

test.beforeAll(async ({}, workerInfo) => {
  test.setTimeout(180_000);
  if (LIVE) return;
  // 100 above the dev server's port, so parallel checkouts and workers never share a server or a folder.
  const port = Number(process.env.PW_DEV_PORT ?? 5183) + 100 + workerInfo.parallelIndex;
  const outDir = `test-results/landing-build-${port}`;
  await build({ logLevel: 'warn', build: { outDir, emptyOutDir: true } });
  server = await preview({ logLevel: 'warn', build: { outDir }, preview: { port, strictPort: true } });
  url = `http://localhost:${port}`;
});

test.afterAll(async () => {
  await server?.close();
});

const home = () => new URL('/', url).href;

/** Bring every image into view, so the lazy ones load, and wait until all have drawn. */
async function loadImages(page: Page) {
  for (const img of await page.locator('img').all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(() => window.scrollTo(0, 0));
}

test('no script, no other host, no map code, under 500 KB', async ({ page }) => {
  const requests: { url: string; type: string }[] = [];
  page.on('request', (r) => requests.push({ url: r.url(), type: r.resourceType() }));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));

  await page.goto(home());
  await loadImages(page);
  await page.waitForLoadState('networkidle');

  expect(await page.locator('script, link[rel=modulepreload], iframe').count()).toBe(0);
  expect(requests.filter((r) => r.type === 'script' || /\.m?js(\?|$)/.test(r.url))).toEqual([]);
  expect(requests.filter((r) => new URL(r.url).host !== new URL(url).host)).toEqual([]);
  expect(requests.filter((r) => /maplibre|deck|luma|loaders/i.test(r.url))).toEqual([]);
  expect(requests.filter((r) => r.type === 'image')).toHaveLength(4);
  console.log(`landing page: ${bytes} bytes in ${requests.length} requests`);
  expect(bytes).toBeGreaterThan(50_000);
  expect(bytes).toBeLessThan(MAX_BYTES);
});

test('the hero loads first, the cards load lazily, and every image keeps its place', async ({ page }) => {
  await page.goto(home());
  await loadImages(page);
  const images = await page.locator('img').evaluateAll((all) =>
    (all as HTMLImageElement[]).map((e) => ({
      src: e.getAttribute('src'),
      lazy: e.loading === 'lazy',
      priority: e.fetchPriority,
      alt: e.alt.length > 20,
      // The size in the HTML is the file's own size, so nothing shifts when it arrives.
      sized: e.getAttribute('width') === String(e.naturalWidth) && e.getAttribute('height') === String(e.naturalHeight),
    })),
  );
  expect(images).toEqual([
    { src: '/landing/hero.webp', lazy: false, priority: 'high', alt: true, sized: true },
    ...['sukhumvit', 'soi', 'corner'].map((id) => ({
      src: `/landing/demo-${id}.webp`,
      lazy: true,
      priority: 'auto',
      alt: true,
      sized: true,
    })),
  ]);
});

for (const width of WIDTHS) {
  test(`${width} px wide: no sideways scroll, no overlap, nothing cut off`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(home());
    await loadImages(page);
    const layout = await page.evaluate(() => {
      const blocks = 'h1, h2, h3, p, li, figcaption, img, .button, footer a';
      // Only the innermost blocks: a list item that holds a heading contains it, it does not overlap it.
      const leaves = [...document.querySelectorAll<HTMLElement>(blocks)].filter((e) => !e.querySelector(blocks));
      const boxes = leaves.map((e) => ({ name: (e.textContent || e.getAttribute('src') || '').trim().slice(0, 40), r: e.getBoundingClientRect(), e }));
      const overlaps: string[] = [];
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1)) {
          const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (x > 1 && y > 1) overlaps.push(`${a.name} / ${b.name}`);
        }
      });
      return {
        count: boxes.length,
        overlaps,
        cut: boxes.filter((b) => b.r.left < 0 || b.r.right > innerWidth || b.e.scrollWidth > b.e.clientWidth + 1).map((b) => b.name),
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(layout.count).toBeGreaterThan(25);
    expect(layout).toMatchObject({ overlaps: [], cut: [], sideways: 0 });
  });
}

test('every link takes keyboard focus in order, with a visible outline', async ({ page }) => {
  await page.goto(home());
  const links = await page.locator('a[href]').count();
  expect(links).toBe(7);
  for (let i = 0; i < links; i++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const s = getComputedStyle(e);
      return {
        index: [...document.querySelectorAll('a[href]')].indexOf(e),
        style: s.outlineStyle,
        width: parseFloat(s.outlineWidth),
        offset: parseFloat(s.outlineOffset),
        color: s.outlineColor,
      };
    });
    expect(focus).toEqual({ index: i, style: 'solid', width: 2, offset: 2, color: 'rgb(11, 95, 255)' });
  }
});

test('text contrast is at least 4.5:1, also on a hovered link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no transition, so hover colours are final at once
  await page.goto(home());
  const low = () =>
    page.evaluate(() => {
      const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const out: string[] = [];
      let checked = 0;
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const text = walk.currentNode.textContent!.trim();
        if (!text) continue;
        const e = walk.currentNode.parentElement!;
        let bg = [255, 255, 255];
        for (let p: HTMLElement | null = e; p; p = p.parentElement) {
          const c = rgb(getComputedStyle(p).backgroundColor);
          if (c.length === 3 || c[3] === 1) {
            bg = c.slice(0, 3);
            break;
          }
        }
        const [a, b] = [lum(rgb(getComputedStyle(e).color).slice(0, 3)), lum(bg)];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        checked++;
        if (ratio < 4.5) out.push(`${ratio.toFixed(2)} ${text.slice(0, 40)}`);
      }
      return { checked, out };
    });
  const rest = await low();
  expect(rest.checked).toBeGreaterThan(30);
  expect(rest.out).toEqual([]);
  for (const link of await page.locator('a[href]').all()) {
    await link.hover();
    expect((await low()).out).toEqual([]);
  }
});

test('motion is at most 150 ms, and off with reduced motion', async ({ page }) => {
  const motion = () =>
    page.evaluate(() => {
      const styles = [...document.querySelectorAll('*')].map((e) => getComputedStyle(e));
      const seconds = (s: string) => Math.max(...s.split(',').map((v) => parseFloat(v)));
      return {
        longest: Math.max(...styles.map((s) => seconds(s.transitionDuration))),
        animated: styles.filter((s) => s.animationName !== 'none').length,
        smooth: styles.filter((s) => s.scrollBehavior !== 'auto').length,
      };
    });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(home());
  const normal = await motion();
  expect(normal.longest).toBeGreaterThan(0);
  expect(normal.longest).toBeLessThanOrEqual(0.15);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await motion()).toEqual({ longest: 0, animated: 0, smooth: 0 });
});

test('title, description and share tags, with absolute addresses', async ({ page, request }) => {
  await page.goto(home());
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle(/Bangkok/);
  const content = (selector: string) => page.locator(selector).getAttribute('content');
  expect(await content('meta[name=description]')).toContain('ย.10-7');
  expect(await content('meta[property="og:title"]')).toBeTruthy();
  expect(await content('meta[property="og:description"]')).toBeTruthy();
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', `${CANONICAL}/`);
  const image = (await content('meta[property="og:image"]'))!;
  expect(image).toMatch(new RegExp(`^${CANONICAL}/`));
  const res = await request.get(new URL(new URL(image).pathname, url).href);
  expect(res.headers()['content-type']).toBe('image/webp');
});

test('both "Open the tool" links go to the tool', async ({ page }) => {
  await page.goto(home());
  const links = page.getByRole('link', { name: 'Open the tool' });
  await expect(links).toHaveCount(2);
  for (const link of await links.all()) await expect(link).toHaveAttribute('href', TOOL);
  await links.first().click();
  await expect(page.getByRole('button', { name: 'Draw plot' })).toBeVisible({ timeout: 60_000 });
});

for (const [id, name, maxFloorArea] of [
  ['sukhumvit', 'Sukhumvit Road', '18,346.6 m²'],
  ['soi', 'Narrow soi', '9,812.4 m²'],
  ['corner', 'Corner plot', '14,028.2 m²'],
] as const) {
  test(`one click on the ${name} card ends at a finished result`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(home());
    // On the picture, not the title: the whole card is the link.
    await page.getByRole('link').filter({ has: page.getByRole('heading', { name, exact: true }) }).locator('img').click();
    await expect(page).toHaveURL(new URL(`${TOOL}?demo=${id}`, url).href);
    await expect(page.getByTestId('results-max-gfa')).toContainText(maxFloorArea, { timeout: 60_000 });
  });
}
