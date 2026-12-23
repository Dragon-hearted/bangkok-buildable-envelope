// S9: the photoreal toggle (Google Photorealistic 3D Tiles under the plot, envelope and massing).
//
// Locally (no BASE_URL) this file builds the app twice and serves each build itself: once with no key (the toggle
// is disabled) and once with VITE_GOOGLE_MAP_TILES_KEY=test-key, set in this process's environment for that build
// only. Every request to tile.googleapis.com is answered by a local fixture (e2e/fixtures/photorealTiles.ts), so no
// request or quota reaches Google. Against BASE_URL, the tests that fit the deployed build run (a build with a key
// runs the fixture tests; one without runs the no-key test). The live test, against Google itself, runs only with
// PHOTOREAL_LIVE=1 and BASE_URL.
import { expect, test as base, type Page, type Route } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { corruptTile, EXPECTED_ATTRIBUTION, fixtureDracoTile, fixtureTile, fixtureTileset, SESSION, TILES } from './fixtures/photorealTiles';
import { closeSection, openSection, TOOL } from './helpers';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

type Status = 'off' | 'loading' | 'on' | 'failed' | 'unconfigured';
interface Site {
  loadDemo(id: string): void;
  setPhotoreal(on: boolean, options?: { loadTimeoutMs?: number }): void;
  getResult(): { photoreal: Status; photorealAttribution: string; ordinary: { maxHeightM: number } | null };
  getMassing(): { index: number }[];
  getLayers(): { id: string; visibility: string | null }[];
  getPaint(id: string, properties: string[]): Record<string, unknown>;
  toScreen(p: [number, number]): [number, number];
  photorealProject(p: [number, number]): [number, number] | null;
  photorealLift(): number[];
  getCamera(): { pitch: number; bearing: number };
  whenIdle(): Promise<void>;
}
type Win = { __site: Site };

/** Every test fails on a console error or an uncaught page error, except those matching allowedConsole (as in break.spec.ts). */
const test = base.extend<{ allowedConsole: RegExp[]; pageErrors: string[] }>({
  allowedConsole: [[], { option: true }],
  pageErrors: [
    async ({ page, allowedConsole }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error' && !allowedConsole.some((r) => r.test(m.text()))) errors.push(`console: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
      await use(errors);
      expect(errors, 'console or page errors').toEqual([]);
    },
    { auto: true },
  ],
});

const LIVE = process.env.BASE_URL && new URL(TOOL, process.env.BASE_URL).href;
const KEY = 'test-key';

interface Served {
  url: string;
  server: PreviewServer;
}

/** Build the app with the given key in this process's environment (for this build only), and serve it. */
async function serve(key: string, port: number): Promise<Served> {
  const outDir = `test-results/photoreal-build-${port}`;
  const before = process.env.VITE_GOOGLE_MAP_TILES_KEY;
  process.env.VITE_GOOGLE_MAP_TILES_KEY = key;
  try {
    await build({ logLevel: 'warn', build: { outDir, emptyOutDir: true } });
  } finally {
    if (before === undefined) delete process.env.VITE_GOOGLE_MAP_TILES_KEY;
    else process.env.VITE_GOOGLE_MAP_TILES_KEY = before;
  }
  const server = await preview({ logLevel: 'warn', build: { outDir }, preview: { port, strictPort: true } });
  return { url: `http://localhost:${port}${TOOL}`, server };
}

let keyed: Served | undefined;
let unkeyed: Served | undefined;

// Each parallel worker builds and serves its own pair, on its own ports (5184 and up; the dev server has 5183).
test.beforeAll(async ({}, workerInfo) => {
  test.setTimeout(180_000);
  if (LIVE) return;
  // PW_PHOTOREAL_PORT moves the range for a parallel checkout.
  const port = Number(process.env.PW_PHOTOREAL_PORT ?? 5184) + 2 * workerInfo.parallelIndex;
  keyed = await serve(KEY, port);
  unkeyed = await serve('', port + 1);
});

test.afterAll(async () => {
  await keyed?.server.close();
  await unkeyed?.server.close();
});

test.setTimeout(180_000);

const site = (page: Page) => ({
  loadDemo: (id: string) => page.evaluate((d) => (window as unknown as Win).__site.loadDemo(d), id),
  setPhotoreal: (on: boolean, options?: { loadTimeoutMs?: number }) =>
    page.evaluate(([o, opts]) => (window as unknown as Win).__site.setPhotoreal(o, opts), [on, options] as const),
  summary: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  massing: () => page.evaluate(() => (window as unknown as Win).__site.getMassing()),
  layers: () => page.evaluate(() => (window as unknown as Win).__site.getLayers()),
  lift: () => page.evaluate(() => (window as unknown as Win).__site.photorealLift()),
  /** For each point: where deck.gl draws it and where MapLibre does, in page pixels. */
  projections: (points: [number, number][]) =>
    page.evaluate(
      (ps) => ps.map((p) => ({ deck: (window as unknown as Win).__site.photorealProject(p), map: (window as unknown as Win).__site.toScreen(p) })),
      points,
    ),
});
const status = async (page: Page) => (await site(page).summary()).photoreal;

async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
}

/** As in break.spec.ts: the map has drawn and loaded everything, then half a second for labels to fade in. */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 20_000))]),
  );
  await page.waitForTimeout(500);
}

/** Our layers and terra-draw's; everything else is the OpenFreeMap base map. */
const OURS = /^(site-|td-)/;
const CONTEXT_BUILDINGS = ['site-buildings-est', 'site-buildings-real'];
const OUR_DRAWING = ['site-envelope-ordinary', 'site-envelope-highrise', 'site-design', 'site-road-edges', 'site-edge-labels'];

/** Requests that reached tile.googleapis.com (all answered by the fixture), by path and query. */
interface Seen {
  path: string;
  params: URLSearchParams;
}

/** The fixture's own answer, a refusal, a network error, or a 200 with other JSON (root) or other bytes (tiles). */
type Answer = 'ok' | { status: number } | 'abort' | { json: unknown } | { body: Uint8Array };

/**
 * Answer every tile.googleapis.com request from the fixture; root and tiles can be made to fail or wait, the tiles'
 * copyrights replaced, and the tiles Draco-compressed. opts is read on each request, so a test can change it.
 */
async function routeGoogle(
  page: Page,
  opts: { root?: Answer; tiles?: Answer; tileDelayMs?: number; copyrights?: { a: string; b: string }; busy?: boolean; draco?: boolean } = {},
) {
  const seen: Seen[] = [];
  await page.route('**/tile.googleapis.com/**', async (route: Route) => {
    const url = new URL(route.request().url());
    seen.push({ path: url.pathname, params: url.searchParams });
    const isRoot = url.pathname.endsWith('/v1/3dtiles/root.json');
    const answer = (isRoot ? opts.root : opts.tiles) ?? 'ok';
    if (!isRoot && opts.tileDelayMs) await new Promise((r) => setTimeout(r, opts.tileDelayMs));
    if (answer === 'abort') return route.abort('failed');
    if (answer !== 'ok' && 'status' in answer) return route.fulfill({ status: answer.status, body: 'refused by the test' });
    if (answer !== 'ok' && 'json' in answer) return route.fulfill({ json: answer.json });
    if (answer !== 'ok' && 'body' in answer) return route.fulfill({ body: answer.body as never, contentType: 'model/gltf-binary' });
    if (isRoot) return route.fulfill({ json: fixtureTileset() });
    const side = url.pathname.endsWith(TILES.a.file) ? 'a' : url.pathname.endsWith(TILES.b.file) ? 'b' : null;
    if (!side) return route.fulfill({ status: 404, body: 'not in the fixture' });
    const [copyright, tile] = [opts.copyrights?.[side], { busy: opts.busy }];
    const body = opts.draco ? await fixtureDracoTile(side, copyright, tile) : fixtureTile(side, copyright, tile);
    return route.fulfill({ body: body as never, contentType: 'model/gltf-binary' });
  });
  return seen;
}

/** The map's canvases: MapLibre's, and deck.gl's while photoreal is on (placed first, so it is drawn underneath). */
function canvases(page: Page) {
  return page.evaluate(() => {
    const map = document.querySelector('.maplibregl-map')!;
    const all = [...map.querySelectorAll('canvas')];
    const deck = all.find((c) => !c.classList.contains('maplibregl-canvas'));
    const holder = deck?.parentElement;
    return {
      count: all.length,
      deckFirst: Boolean(holder && holder.parentElement === map && map.firstElementChild === holder),
      deckPointerEvents: holder ? holder.style.pointerEvents : null,
    };
  });
}

/** "Google Maps" is plain text: no letter-by-letter styling, the line's own font, size and colour. */
function plainText(page: Page) {
  return page.evaluate(() => {
    const maps = document.querySelector('[data-testid="google-maps"]')!;
    const credits = document.querySelector('[data-testid="photoreal-credits"]')!;
    const [m, c, body] = [maps, credits, document.body].map((e) => getComputedStyle(e));
    return {
      children: maps.children.length,
      sameFont: m.fontFamily === body.fontFamily && m.fontWeight === c.fontWeight,
      sameSize: m.fontSize === c.fontSize,
      sameColour: m.color === c.color,
    };
  });
}

/** Whether the whole attribution line is on screen, unclipped, and clear of MapLibre's attribution and the legend. */
function lineFit(page: Page) {
  return page.evaluate(() => {
    const line = document.querySelector<HTMLElement>('[data-testid="photoreal-attribution"]')!;
    const credits = line.querySelector<HTMLElement>('[data-testid="photoreal-credits"]')!;
    const r = line.getBoundingClientRect();
    const above = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().bottom <= r.top + 0.5;
    return {
      unclipped: [line, credits].every((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight),
      ellipsis: [line, credits].some((e) => getComputedStyle(e).textOverflow === 'ellipsis'),
      onScreen: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && Math.abs(r.bottom - innerHeight) < 0.5,
      clearOfMapLibre: above('.maplibregl-ctrl-bottom-right'),
      clearOfLegend: above('[data-testid="legend"]'),
      lines: Math.round(credits.clientHeight / parseFloat(getComputedStyle(credits).lineHeight)),
    };
  });
}

const ENVELOPES = ['site-envelope-ordinary', 'site-envelope-highrise'];
const ENVELOPE_PAINT = ['fill-extrusion-color', 'fill-extrusion-opacity', 'fill-extrusion-vertical-gradient'];

/** The two envelopes' colour, opacity and vertical gradient, as set on the map. */
function envelopePaint(page: Page) {
  return page.evaluate(
    ([ids, props]) => ids.map((id) => (window as unknown as Win).__site.getPaint(id, props)),
    [ENVELOPES, ENVELOPE_PAINT] as const,
  );
}

/** The two envelopes' edge rim colours, as set on the map. */
function edgeColours(page: Page) {
  return page.evaluate(
    (ids) => ids.map((id) => (window as unknown as Win).__site.getPaint(id, ['fill-extrusion-color'])['fill-extrusion-color']),
    ['site-envelope-ordinary-edge', 'site-envelope-highrise-edge'],
  );
}

/**
 * The median hue (degrees) of the pixels that are orange massing in `bare` (hue 25 to 50, saturation over 0.6), there
 * and in `shot`, the same view with the envelopes drawn.
 */
function massingHue(page: Page, shot: Uint8Array, bare: Uint8Array) {
  const base64 = (png: Uint8Array) => (png as unknown as { toString(encoding: string): string }).toString('base64');
  return page.evaluate(async ([ps, pb]) => {
    const read = async (png: string) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const hsv = (r: number, g: number, b: number) => {
      const max = Math.max(r, g, b);
      const d = max - Math.min(r, g, b);
      const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max / 255 };
    };
    const [x, y] = await Promise.all([read(ps), read(pb)]);
    const hb: number[] = [];
    const hs: number[] = [];
    for (let i = 0; i < y.length; i += 4) {
      const a = hsv(y[i], y[i + 1], y[i + 2]);
      if (a.h < 25 || a.h > 50 || a.s < 0.6 || a.v < 0.3) continue;
      hb.push(a.h);
      hs.push(hsv(x[i], x[i + 1], x[i + 2]).h);
    }
    const median = (v: number[]) => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)] ?? 0;
    return { massing: hb.length, hueBare: median(hb), hueShot: median(hs) };
  }, [base64(shot), base64(bare)] as const);
}

/** The legend's two envelope swatch colours, as drawn. */
function swatches(page: Page) {
  return page.evaluate(() =>
    ['ordinary', 'highrise'].map((k) => getComputedStyle(document.querySelector(`[data-testid="legend-${k}"] .swatch`)!).backgroundColor),
  );
}

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

/** The map right of the sidebar, above Google's line (1280 x 720 viewport). */
const MAP_CLIP = { x: 384, y: 0, width: 896, height: 690 };

/** The share of pixels that differ by more than 24 in any channel between two same-size PNG screenshots. */
function pixelsDiffering(page: Page, a: Uint8Array, b: Uint8Array) {
  const base64 = (png: Uint8Array) => (png as unknown as { toString(encoding: string): string }).toString('base64');
  return page.evaluate(async ([pa, pb]) => {
    const pixels = async (png: string) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const [x, y] = await Promise.all([pixels(pa), pixels(pb)]);
    let differ = 0;
    for (let i = 0; i < x.length; i += 4) {
      if (Math.abs(x[i] - y[i]) > 24 || Math.abs(x[i + 1] - y[i + 1]) > 24 || Math.abs(x[i + 2] - y[i + 2]) > 24) differ++;
    }
    return differ / (x.length / 4);
  }, [base64(a), base64(b)] as const);
}

/** The sky behind the tiles while photoreal is on (src/index.css). */
const SKY = [0xdf, 0xe6, 0xee];

/** The share of pixels of a PNG screenshot that differ from the sky by more than 24 in any channel: the tiles drawn. */
function shareDrawn(page: Page, png: Uint8Array) {
  const base64 = (png as unknown as { toString(encoding: string): string }).toString('base64');
  return page.evaluate(
    async ([data, sky]) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const x = ctx.getImageData(0, 0, image.width, image.height).data;
      let drawn = 0;
      for (let i = 0; i < x.length; i += 4) if ([0, 1, 2].some((k) => Math.abs(x[i + k] - sky[k]) > 24)) drawn++;
      return drawn / (x.length / 4);
    },
    [base64, SKY] as const,
  );
}

/** The deployed or local build has a key when its toggle is enabled. */
async function configured(page: Page) {
  return page.getByTestId('photoreal-toggle').isEnabled();
}

test.describe('without a key', () => {
  test('the toggle is disabled with a note, and nothing goes to Google', async ({ page }) => {
    const google: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('googleapis.com')) google.push(r.url());
    });
    await open(page, LIVE ?? unkeyed!.url);
    test.skip(Boolean(LIVE) && (await configured(page)), 'the deployed build has a key');
    const toggle = page.getByTestId('photoreal-toggle');
    await expect(toggle).toBeDisabled();
    await expect(toggle).not.toBeChecked();
    await expect(page.getByTestId('photoreal-note')).toHaveText('Photoreal view not configured');
    expect(await status(page)).toBe('unconfigured');
    // The hook is ignored too, and the default view is untouched.
    await site(page).loadDemo('sukhumvit');
    await site(page).setPhotoreal(true);
    await page.waitForTimeout(1500);
    const summary = await site(page).summary();
    expect(summary.photoreal).toBe('unconfigured');
    expect(summary.ordinary?.maxHeightM).toBeGreaterThan(0);
    await expect(page.getByTestId('photoreal-attribution')).toHaveCount(0);
    await expect(page.getByTestId('legend-photoreal')).toHaveCount(0);
    expect(google).toEqual([]);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s9-unconfigured.png' });
  });
});

test.describe('with a key, Google answered by the fixture', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, LIVE ?? keyed!.url);
    test.skip(!(await configured(page)), 'the deployed build has no key');
  });

  test('on: base map and context buildings hidden, our layers on top, Google attribution; off: all restored', async ({ page }) => {
    const seen = await routeGoogle(page);
    await site(page).loadDemo('sukhumvit');
    await settle(page);
    const before = await site(page).layers();
    expect(await status(page)).toBe('off');

    await openSection(page, 'view');
    await page.getByTestId('photoreal-toggle').check();
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    await expect.poll(async () => (await site(page).summary()).photorealAttribution, { timeout: 30_000 }).toBe(EXPECTED_ATTRIBUTION);
    await expect(page.getByTestId('photoreal-toggle')).toBeChecked();

    // Every base map layer and both context building layers are hidden; our drawing layers keep their visibility.
    const on = await site(page).layers();
    const was = new Map(before.map((l) => [l.id, l.visibility]));
    const base = on.filter((l) => !OURS.test(l.id));
    expect(base.length).toBeGreaterThan(50);
    expect(base.filter((l) => l.visibility !== 'none')).toEqual([]);
    for (const id of CONTEXT_BUILDINGS) expect(on.find((l) => l.id === id)?.visibility).toBe('none');
    for (const id of OUR_DRAWING) expect(on.find((l) => l.id === id)?.visibility).toBe(was.get(id));
    // No deck.gl layer inside MapLibre: deck.gl draws on its own canvas, under MapLibre's, which draws all of ours.
    expect(on.map((l) => l.id)).toEqual(before.map((l) => l.id));
    expect(await canvases(page)).toEqual({ count: 2, deckFirst: true, deckPointerEvents: 'none' });
    expect((await site(page).massing()).length).toBeGreaterThan(0);

    // "Google Maps" in plain text and the attribution line along the foot of the map; the legend names the view.
    const line = page.getByTestId('photoreal-attribution');
    await expect(line).toBeVisible();
    await expect(page.getByTestId('photoreal-credits')).toHaveText(EXPECTED_ATTRIBUTION);
    await expect(page.getByTestId('google-maps')).toHaveText('Google Maps');
    expect(await plainText(page)).toEqual({ children: 0, sameFont: true, sameSize: true, sameColour: true });
    const box = (await line.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0);
    await expect(page.getByTestId('legend-photoreal')).toHaveText('Photorealistic 3D Tiles from Google');
    await expect(page.getByTestId('legend-real')).toHaveCount(0);
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toContainText('OpenFreeMap');

    // One root request; the key on every request, and Google's session on the tiles.
    expect(seen.filter((s) => s.path.endsWith('/root.json'))).toHaveLength(1);
    for (const s of seen) {
      if (LIVE) expect(s.params.get('key')).toBeTruthy();
      else expect(s.params.get('key')).toBe(KEY);
    }
    const tiles = seen.filter((s) => s.path.endsWith('.glb'));
    expect(tiles.length).toBeGreaterThanOrEqual(2);
    for (const s of tiles) expect(s.params.getAll('session')).toContain(SESSION);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s9-on.png' });

    await openSection(page, 'view');
    await page.getByTestId('photoreal-toggle').uncheck();
    expect(await status(page)).toBe('off');
    expect(await canvases(page)).toEqual({ count: 1, deckFirst: false, deckPointerEvents: null });
    await expect(line).toHaveCount(0);
    await expect(page.getByTestId('legend-photoreal')).toHaveCount(0);
    await expect(page.getByTestId('legend-real')).toBeVisible();
    // Exactly as before: same layers, same order, same visibility; the overlay and the depth clear are gone.
    expect(await site(page).layers()).toEqual(before);
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenFreeMap');
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s9-off.png' });
  });

  test('a long attribution shows in full, wrapped, at 1280 and 800 px wide', async ({ page }) => {
    test.skip(Boolean(LIVE), 'fixture copyrights only');
    await routeGoogle(page, {
      copyrights: {
        a: 'Google; Fixture Aerial Survey Office; Fixture Satellite Imagery Ltd',
        b: 'Fixture City Mapping Department; Google; Fixture Elevation Partners',
      },
    });
    const long =
      'Google; Fixture Aerial Survey Office; Fixture City Mapping Department; Fixture Elevation Partners; Fixture Satellite Imagery Ltd';
    await site(page).loadDemo('sukhumvit');
    await site(page).setPhotoreal(true);
    await expect.poll(async () => (await site(page).summary()).photorealAttribution, { timeout: 30_000 }).toBe(long);
    await expect(page.getByTestId('photoreal-credits')).toHaveText(long);
    await openSection(page, 'view'); // the legend shows, so the line can be checked against it
    for (const width of [1280, 800]) {
      await page.setViewportSize({ width, height: 720 });
      await expect
        .poll(() => lineFit(page).then(({ lines, ...fit }) => fit), { message: `${width} px wide` })
        .toEqual({ unclipped: true, ellipsis: false, onScreen: true, clearOfMapLibre: true, clearOfLegend: true });
      const { lines } = await lineFit(page);
      expect(lines, `${width} px wide`).toBeLessThanOrEqual(3);
      console.log(`attribution at ${width} px wide: ${lines} line(s)`);
    }
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s9-attribution-800.png' });
    await site(page).setPhotoreal(false);
  });

  test('no tile drawn in time: the view gives up, the base map is back, and a plain notice says so', async ({ page }) => {
    test.skip(Boolean(LIVE), 'fixture tileset only');
    // A valid root whose tiles have nothing to draw: the view would wait for good without the timeout.
    await routeGoogle(page, { root: { json: fixtureTileset({ content: false }) } });
    const before = await site(page).layers();
    await site(page).setPhotoreal(true, { loadTimeoutMs: 4000 });
    await page.waitForTimeout(2000);
    expect(await status(page)).toBe('loading');
    await expect.poll(() => status(page), { timeout: 10_000 }).toBe('failed');
    const notice = page.getByTestId('photoreal-failed');
    await expect(notice.locator('p')).toHaveText('The photoreal view took too long to load. The standard map is back.');
    await expect(page.getByTestId('photoreal-toggle')).not.toBeChecked();
    expect(await site(page).layers()).toEqual(before);
    expect((await canvases(page)).count).toBe(1);
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    expect(await status(page)).toBe('off');
  });

  test('on and off three times: the tiles are lifted 31.242 m each time and draw the same as the first time', async ({ page }) => {
    await routeGoogle(page);
    await site(page).loadDemo('sukhumvit');
    await settle(page);
    const lifts: number[][] = [];
    const shots: Uint8Array[] = [];
    for (let i = 0; i < 3; i++) {
      await site(page).setPhotoreal(true);
      await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
      await expect.poll(async () => (await site(page).summary()).photorealAttribution, { timeout: 30_000 }).toBe(EXPECTED_ATTRIBUTION);
      await settle(page);
      lifts.push(await site(page).lift());
      shots.push(await page.screenshot({ clip: MAP_CLIP }));
      await site(page).setPhotoreal(false);
    }
    const differing = [await pixelsDiffering(page, shots[0], shots[1]), await pixelsDiffering(page, shots[0], shots[2])];
    console.log(`lift on each switch-on (m): ${JSON.stringify(lifts.map((tiles) => tiles.map((l) => +l.toFixed(3))))}; pixels differing from the first switch-on: ${differing.map((d) => `${(d * 100).toFixed(2)}%`).join(', ')}`);
    for (const tiles of lifts) {
      expect(tiles.length).toBeGreaterThan(0);
      for (const lift of tiles) expect(lift).toBeCloseTo(31.242, 3);
    }
    for (const d of differing) expect(d).toBeLessThan(0.01);
  });

  test('Draco tiles decode with the decoder served from the site, and no request goes anywhere but the site and Google', async ({ page }) => {
    test.skip(Boolean(LIVE), 'fixture tiles only');
    const tiles = { draco: false };
    await routeGoogle(page, tiles);
    await settle(page);
    const on = async () => {
      await site(page).setPhotoreal(true);
      await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
      await expect.poll(async () => (await site(page).summary()).photorealAttribution, { timeout: 30_000 }).toBe(EXPECTED_ATTRIBUTION);
      await settle(page);
      return page.screenshot({ clip: MAP_CLIP });
    };
    // The same tiles uncompressed first, to compare the Draco ones with.
    const plain = await on();
    await site(page).setPhotoreal(false);
    await settle(page);

    // From here on, every request to a host other than the site's own and Google's tile host is refused and recorded
    // (routes see the workers' requests too). Before the fix: loaders.gl's Draco worker from unpkg.com, and the
    // decoder from www.gstatic.com, in each of its three workers.
    const origin = new URL(page.url()).origin;
    const foreign: string[] = [];
    const elsewhere = (url: URL) => url.origin !== origin && url.hostname !== 'tile.googleapis.com';
    await page.route(elsewhere, (route) => {
      foreign.push(route.request().url());
      return route.abort('blockedbyclient');
    });
    const ownDraco: string[] = [];
    const isOwnDraco = (url: URL) => url.origin === origin && /draco/i.test(url.pathname);
    await page.route(isOwnDraco, (route) => {
      ownDraco.push(new URL(route.request().url()).pathname);
      return route.continue();
    });

    tiles.draco = true;
    const draco = await on();
    const drawn = await shareDrawn(page, draco);
    const differing = await pixelsDiffering(page, plain, draco);
    console.log(
      `Draco tiles: ${(drawn * 100).toFixed(1)}% of the map drawn; ${(differing * 100).toFixed(2)}% of pixels differ from the same tiles uncompressed; decoder files from the site: ${JSON.stringify([...new Set(ownDraco)])}`,
    );
    expect(foreign).toEqual([]);
    // The worker, the decoder's wrapper and the decoder itself, all from the site.
    for (const file of [/\/draco-worker-[\w-]+\.js$/, /\/draco_wasm_wrapper-[\w-]+\.js$/, /\/draco_decoder-[\w-]+\.wasm$/]) {
      expect(ownDraco.some((p) => file.test(p)), String(file)).toBe(true);
    }
    expect(drawn).toBeGreaterThan(0.3);
    expect(differing).toBeLessThan(0.01);

    // Still nothing elsewhere with our layers and labels drawn over the tiles, and after the camera moves.
    await site(page).loadDemo('sukhumvit');
    await settle(page);
    const corner: [number, number] = [100.5672, 13.7322];
    const toScreen = () => page.evaluate((p) => (window as unknown as Win).__site.toScreen(p), corner);
    const beforeZoom = await toScreen();
    await page.mouse.move(MAP_CLIP.x + MAP_CLIP.width / 2, MAP_CLIP.y + MAP_CLIP.height / 2);
    await page.mouse.wheel(0, -400);
    await settle(page);
    const afterZoom = await toScreen();
    expect(Math.hypot(afterZoom[0] - beforeZoom[0], afterZoom[1] - beforeZoom[1]), 'the wheel moved the camera').toBeGreaterThan(20);
    expect(await status(page)).toBe('on');
    expect(foreign).toEqual([]);
    await page.unroute(elsewhere);
  });

  test('over a busy city: the envelopes take their photoreal paint and the legend follows; off: the standard paint, exactly', async ({ page }) => {
    await routeGoogle(page, { busy: true });
    await site(page).loadDemo('sukhumvit');
    await settle(page);
    const before = await envelopePaint(page);
    expect(before.map((p) => p['fill-extrusion-color'])).toEqual(['#12b886', '#7048e8']);
    expect(await edgeColours(page)).toEqual(['#087f5b', '#5f3dc4']);
    expect(await swatches(page)).toEqual([rgb('#12b886'), rgb('#7048e8')]);

    await site(page).setPhotoreal(true);
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    await expect.poll(async () => (await site(page).summary()).photorealAttribution, { timeout: 30_000 }).toBe(EXPECTED_ATTRIBUTION);
    const on = await envelopePaint(page);
    expect(on.map((p) => p['fill-extrusion-color'])).toEqual(['#00d9a0', '#a63dff']);
    expect(on.map((p) => p['fill-extrusion-vertical-gradient'])).toEqual([false, false]);
    // The edge rims, lighter, so they stand out from the darker imagery.
    expect(await edgeColours(page)).toEqual(['#63ffd2', '#d9a6ff']);
    // Design A is drawn inside the ordinary envelope: both envelopes are stronger than over the standard map.
    for (const [i, p] of on.entries()) expect(p['fill-extrusion-opacity'] as number).toBeGreaterThan(before[i]['fill-extrusion-opacity'] as number);
    expect(await swatches(page)).toEqual([rgb('#00d9a0'), rgb('#a63dff')]);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s9-envelope-busy.png' });

    await site(page).setPhotoreal(false);
    expect(await envelopePaint(page)).toEqual(before);
    expect(await edgeColours(page)).toEqual(['#087f5b', '#5f3dc4']);
    expect(await swatches(page)).toEqual([rgb('#12b886'), rgb('#7048e8')]);
  });

  test('over a busy city, design A massing reads true orange through its envelope (cycle-3 W1: it looked yellow-green)', async ({ page }) => {
    await routeGoogle(page, { busy: true });
    await site(page).loadDemo('sukhumvit');
    await site(page).setPhotoreal(true);
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    await expect.poll(async () => (await site(page).summary()).photorealAttribution, { timeout: 30_000 }).toBe(EXPECTED_ATTRIBUTION);
    // Both envelopes on (the default shows only the selected design's), and the menu closed in both pictures.
    const switches = ['Show the ordinary envelope', 'Show the high-rise envelope'];
    await openSection(page, 'view');
    for (const name of switches) await page.getByRole('checkbox', { name }).check();
    await closeSection(page, 'view');
    await settle(page);
    const shot = await page.screenshot({ clip: MAP_CLIP });
    await page.screenshot({ path: 'e2e/screenshots/photoreal-massing-A.png' });
    // The same view with both envelopes, and their rims, hidden: the massing's own colour as the map lights it.
    await openSection(page, 'view');
    for (const name of switches) await page.getByRole('checkbox', { name }).uncheck();
    await closeSection(page, 'view');
    const layers = new Map((await site(page).layers()).map((l) => [l.id, l.visibility]));
    for (const id of [...ENVELOPES, 'site-envelope-ordinary-edge', 'site-envelope-highrise-edge']) expect(layers.get(id), id).toBe('none');
    await settle(page);
    const bare = await page.screenshot({ clip: MAP_CLIP });
    await openSection(page, 'view');
    for (const name of switches) await page.getByRole('checkbox', { name }).check();
    const { massing, hueBare, hueShot } = await massingHue(page, shot, bare);
    console.log(`photoreal design A massing: ${massing} px, median hue ${hueBare.toFixed(1)} bare, ${hueShot.toFixed(1)} through the envelope`);
    expect(massing).toBeGreaterThan(5000);
    // Orange is about 39 degrees; at the old 0.3 teal wash it measured about 60 (yellow-green).
    expect(Math.abs(hueShot - hueBare)).toBeLessThan(6);
    expect(hueShot).toBeLessThan(46);
    await site(page).setPhotoreal(false);
  });

  test('camera sync: deck.gl draws every point where MapLibre does, at three cameras', async ({ page }) => {
    await routeGoogle(page);
    await site(page).setPhotoreal(true);
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    // Ground points across the view: the start view's centre, the three demo plots, and points off to the sides.
    const points: [number, number][] = [
      [100.5648, 13.7316],
      [100.5643, 13.7339],
      [100.5655, 13.7298],
      [100.5672, 13.7322],
      [100.5627, 13.7330],
      [100.5661, 13.7341],
    ];
    const cameras: { name: string; go(): Promise<unknown> }[] = [
      { name: 'start view (pitch 60, bearing -15, zoom 17)', go: async () => {} },
      { name: 'Sukhumvit demo (pitch 50, bearing -15)', go: () => site(page).loadDemo('sukhumvit') },
      { name: 'Narrow soi demo (pitch 50, bearing -70)', go: () => site(page).loadDemo('soi') },
    ];
    for (const camera of cameras) {
      await camera.go();
      await settle(page);
      const pairs = await site(page).projections(points);
      for (const { deck, map } of pairs) {
        expect(deck, camera.name).not.toBeNull();
        expect(Math.hypot(deck![0] - map[0], deck![1] - map[1]), `${camera.name}: deck ${deck} vs map ${map}`).toBeLessThan(0.5);
      }
      console.log(`camera sync, ${camera.name}: ${JSON.stringify(pairs.map((p) => [p.deck!.map((v) => +v.toFixed(2)), p.map.map((v) => +v.toFixed(2))]))}`);
    }
    await site(page).setPhotoreal(false);
  });

  test('off while loading, and on again: no error, nothing left behind', async ({ page }) => {
    await routeGoogle(page, { tileDelayMs: 1500 });
    const before = await site(page).layers();
    // Off before the deck.gl code has even loaded.
    await site(page).setPhotoreal(true);
    await site(page).setPhotoreal(false);
    expect(await status(page)).toBe('off');
    expect(await site(page).layers()).toEqual(before);
    // Off while the tiles are still on their way (their answers arrive after the overlay is gone).
    await site(page).setPhotoreal(true);
    await expect.poll(() => canvases(page).then((c) => c.count)).toBe(2);
    expect(await status(page)).toBe('loading');
    await site(page).setPhotoreal(false);
    await page.waitForTimeout(2500);
    expect(await status(page)).toBe('off');
    expect(await site(page).layers()).toEqual(before);
    expect((await canvases(page)).count).toBe(1);
    // And on again, fully.
    await site(page).setPhotoreal(true);
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    await site(page).setPhotoreal(false);
    expect(await site(page).layers()).toEqual(before);
  });

  test('on and off while a plot is drawn: the drawing and its corners stay, and it closes after (S11)', async ({ page }) => {
    await routeGoogle(page);
    const click = async ([x, y]: [number, number]) => {
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(400);
    };
    const placed = page.getByTestId('drawing-corners');
    await page.getByRole('button', { name: 'Draw plot' }).click();
    await click([560, 300]);
    await click([780, 300]);
    await expect(placed).toHaveText('New plot: 2 corners placed');
    await openSection(page, 'view');
    await page.getByTestId('photoreal-toggle').check();
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    await expect(placed).toHaveText('New plot: 2 corners placed');
    await click([780, 480]);
    await expect(placed).toHaveText('New plot: 3 corners placed');
    await openSection(page, 'view');
    await page.getByTestId('photoreal-toggle').uncheck();
    await expect.poll(() => status(page)).toBe('off');
    await expect(placed).toHaveText('New plot: 3 corners placed');
    await click([560, 480]);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('vertex-count')).toHaveText('4');
  });

  test('the view buttons with photoreal on: each moves the camera, and deck.gl draws every point where MapLibre does (S12)', async ({ page }) => {
    await routeGoogle(page);
    await site(page).loadDemo('sukhumvit');
    await site(page).setPhotoreal(true);
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    const points: [number, number][] = [
      [100.5648, 13.7316],
      [100.5643, 13.7339],
      [100.5655, 13.7298],
      [100.5672, 13.7322],
    ];
    const camera = () => page.evaluate(() => (window as unknown as Win).__site.getCamera());
    const turn = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;
    const presses: { id: string; check(c: { pitch: number; bearing: number }, before: { pitch: number; bearing: number }): void }[] = [
      { id: 'view-top', check: (c) => [c.pitch, turn(c.bearing, 0)].forEach((v) => expect(v).toBeCloseTo(0, 3)) },
      { id: 'view-rotate-right', check: (c, b) => expect(turn(c.bearing, b.bearing)).toBeCloseTo(30, 1) },
      { id: 'view-3d', check: (c) => [c.pitch - 60, turn(c.bearing, -15)].forEach((v) => expect(v).toBeCloseTo(0, 3)) },
      { id: 'view-tilt-down', check: (c, b) => expect(c.pitch).toBeCloseTo(b.pitch - 15, 1) },
      { id: 'view-rotate-left', check: (c, b) => expect(turn(c.bearing, b.bearing)).toBeCloseTo(-30, 1) },
      { id: 'view-to-plot', check: (c, b) => [c.pitch - b.pitch, turn(c.bearing, b.bearing)].forEach((v) => expect(v).toBeCloseTo(0, 3)) },
    ];
    for (const { id, check } of presses) {
      const before = await camera();
      await openSection(page, 'view');
      await page.getByTestId(id).click();
      await settle(page);
      check(await camera(), before);
      for (const { deck, map } of await site(page).projections(points)) {
        expect(deck, id).not.toBeNull();
        expect(Math.hypot(deck![0] - map[0], deck![1] - map[1]), `${id}: deck ${deck} vs map ${map}`).toBeLessThan(0.5);
      }
    }
    expect(await status(page)).toBe('on');
    await site(page).setPhotoreal(false);
  });

  test("on a phone (390 x 844) with photoreal on: Google's line and the map attribution sit above the sheet, uncovered (S12)", async ({ page }) => {
    await routeGoogle(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await site(page).loadDemo('corner');
    await site(page).setPhotoreal(true);
    await expect.poll(() => status(page), { timeout: 30_000 }).toBe('on');
    const fit = () =>
      page.evaluate(() => {
        const line = document.querySelector<HTMLElement>('[data-testid="photoreal-attribution"]')!;
        const attribution = document.querySelector<HTMLElement>('.maplibregl-ctrl-attrib')!;
        const sheet = document.querySelector('.panel')!.getBoundingClientRect();
        // Nothing on top at its left end, middle or right end (the map controls are on the right).
        const onTop = (el: HTMLElement) => {
          const r = el.getBoundingClientRect();
          return [r.left + 3, r.left + r.width / 2, r.right - 3].every((x) => {
            const hit = document.elementFromPoint(x, r.top + r.height / 2);
            return hit !== null && el.contains(hit);
          });
        };
        const l = line.getBoundingClientRect();
        const a = attribution.getBoundingClientRect();
        return {
          lineOnTop: onTop(line),
          attributionOnTop: onTop(attribution),
          lineAboveSheet: l.bottom <= sheet.top + 0.5,
          attributionAboveLine: a.bottom <= l.top + 0.5,
          lineInView: l.left >= 0 && l.right <= innerWidth + 0.5 && l.top >= 0,
          unclipped: line.scrollWidth <= line.clientWidth && line.scrollHeight <= line.clientHeight,
          noSidewaysScroll: document.documentElement.scrollWidth <= innerWidth,
        };
      });
    const all = { lineOnTop: true, attributionOnTop: true, lineAboveSheet: true, attributionAboveLine: true, lineInView: true, unclipped: true, noSidewaysScroll: true };
    await expect.poll(fit, { message: 'sheet folded' }).toEqual(all);
    await expect(page.getByTestId('google-maps')).toBeVisible();
    // Opened, the sheet takes the attributions up with it.
    await page.getByTestId('sheet-toggle').click();
    await expect.poll(fit, { message: 'sheet open' }).toEqual(all);
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s12-photoreal-phone.png' });
    await site(page).setPhotoreal(false);
  });

  const cases: { name: string; root?: Answer; tiles?: Answer; reason: string; console?: RegExp }[] = [
    { name: 'the root tileset is refused (403)', root: { status: 403 }, reason: 'Google returned 403', console: /^Failed to load resource: the server responded with a status of 403/ },
    { name: 'the tiles are rate-limited (429)', tiles: { status: 429 }, reason: 'Google returned 429', console: /^Failed to load resource: the server responded with a status of 429/ },
    { name: 'a network error on the tiles', tiles: 'abort', reason: 'network error', console: /^Failed to load resource: net::ERR_FAILED/ },
    // A plausible root that loaders.gl would throw on, uncaught ("boundingVolume must be defined").
    { name: 'the root tileset has a root tile without a bounding volume', root: { json: { asset: { version: '1.0' }, geometricError: 1, root: {} } }, reason: 'the tiles could not be read' },
    // Corrupt tiles: loaders.gl would log the tile URL, key included, as a console error.
    { name: 'the tiles are corrupt glb files (cut short)', tiles: { body: corruptTile('truncated') }, reason: 'the tiles could not be read' },
    { name: 'the tiles are not glb files at all', tiles: { body: corruptTile('garbage') }, reason: 'the tiles could not be read' },
  ];
  for (const { name, root, tiles, reason, console: allowed } of cases) {
    test.describe(name, () => {
      // Chromium logs a provoked failed request, and only that, as a console error; the other cases log none.
      test.use({ allowedConsole: allowed ? [allowed] : [] });

      test('the toggle goes off, the base map is back, and a plain notice says why', async ({ page }) => {
        // No console message of any kind may carry the key (the tile URLs hold it).
        const consoleText: string[] = [];
        page.on('console', (m) => consoleText.push(m.text()));
        await routeGoogle(page, { root, tiles });
        await site(page).loadDemo('corner');
        await settle(page);
        const before = await site(page).layers();
        const paintBefore = await envelopePaint(page);
        await openSection(page, 'view');
        await page.getByTestId('photoreal-toggle').check();
        await expect.poll(() => status(page), { timeout: 30_000 }).toBe('failed');
        expect(await envelopePaint(page)).toEqual(paintBefore);
        expect(await edgeColours(page)).toEqual(['#087f5b', '#5f3dc4']);
        const notice = page.getByTestId('photoreal-failed');
        await expect(notice.locator('p')).toHaveText(`The photoreal view could not load (${reason}). The standard map is back.`);
        await expect(page.getByTestId('photoreal-toggle')).not.toBeChecked();
        await expect(page.getByTestId('photoreal-toggle')).toBeEnabled();
        await expect(page.getByTestId('photoreal-attribution')).toHaveCount(0);
        expect(await site(page).layers()).toEqual(before);
        expect((await site(page).summary()).photorealAttribution).toBe('');
        if (reason === 'Google returned 403') {
          await settle(page);
          await page.screenshot({ path: 'e2e/screenshots/s9-failed.png' });
        }
        expect((await canvases(page)).count).toBe(1);
        await notice.getByRole('button', { name: 'Dismiss' }).click();
        await expect(notice).toHaveCount(0);
        expect(await status(page)).toBe('off');
        expect(consoleText.filter((t) => t.includes('key=') || t.includes(KEY))).toEqual([]);
      });
    });
  }
});

test.describe('live, against Google', () => {
  test('real tiles load and the attribution names Google', async ({ page }) => {
    test.skip(!(process.env.PHOTOREAL_LIVE === '1' && LIVE), 'needs PHOTOREAL_LIVE=1 and BASE_URL (uses one root request of the key)');
    await open(page, LIVE!);
    await site(page).loadDemo('sukhumvit');
    await site(page).setPhotoreal(true);
    await expect.poll(() => status(page), { timeout: 60_000 }).toBe('on');
    await expect.poll(async () => (await site(page).summary()).photorealAttribution, { timeout: 60_000 }).toContain('Google');
    await settle(page);
    await page.screenshot({ path: 'e2e/screenshots/s9-live.png' });
  });
});
