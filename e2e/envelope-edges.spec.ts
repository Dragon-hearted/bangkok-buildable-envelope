// The envelopes' edge rims (footprint and the top of each height step) and design A's massing colour, on the standard
// map. The photoreal look's own checks are in photoreal.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { openSection, TOOL } from './helpers';

type Win = {
  __site: {
    loadDemo(id: string): void;
    selectDesign(id: 'A' | 'B'): void;
    setType(type: string): void;
    getLayers(): { id: string; visibility: string | null }[];
    getPaint(id: string, properties: string[]): Record<string, unknown>;
    whenIdle(): Promise<void>;
  };
};
const site = (page: Page) => ({
  loadDemo: (id: string) => page.evaluate((d) => (window as unknown as Win).__site.loadDemo(d), id),
  selectDesign: (id: 'A' | 'B') => page.evaluate((d) => (window as unknown as Win).__site.selectDesign(d), id),
  setType: (type: string) => page.evaluate((t) => (window as unknown as Win).__site.setType(t), type),
  layers: () => page.evaluate(() => (window as unknown as Win).__site.getLayers()),
  paint: (id: string, props: string[]) => page.evaluate(([i, p]) => (window as unknown as Win).__site.getPaint(i, p), [id, props] as const),
});

const ENVELOPE = { ordinary: 'site-envelope-ordinary', highRise: 'site-envelope-highrise' };
const EDGE = { ordinary: 'site-envelope-ordinary-edge', highRise: 'site-envelope-highrise-edge' };
const SWITCH = { ordinary: 'Show the ordinary envelope', highRise: 'Show the high-rise envelope' };
/** The map right of the sidebar, above the attribution (1280 x 720 viewport). */
const MAP_CLIP = { x: 384, y: 0, width: 896, height: 690 };

async function open(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
  return errors;
}

async function settle(page: Page) {
  await page.evaluate(() => Promise.race([(window as unknown as Win).__site.whenIdle(), new Promise((r) => setTimeout(r, 20_000))]));
  await page.waitForTimeout(500);
}

const CONTOURS = 'Show height contours';

/** Set switches of the View menu by name, then close the menu, so it is in no picture of the map. */
async function view(page: Page, switches: Record<string, boolean>) {
  await openSection(page, 'view');
  for (const [name, on] of Object.entries(switches)) await page.getByRole('checkbox', { name }).setChecked(on);
  const button = page.getByTestId('open-view');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
}

/** Both envelopes and every contour ring, whichever design is selected (by default: its envelope only, no contours). */
const EVERYTHING = { [SWITCH.ordinary]: true, [SWITCH.highRise]: true, [CONTOURS]: true };

const visibility = async (page: Page) =>
  Object.fromEntries((await site(page).layers()).map((l) => [l.id, l.visibility]));

/**
 * Pixels within 40 of `near` in every channel, in a PNG; given a reference PNG of the same view: how many of those
 * differ by more than 24 in some channel there (vanished), and the median hue (degrees) of the pixels that are orange
 * massing in the reference (hue 25 to 50, saturation over 0.6), in both.
 */
function pixels(page: Page, png: Uint8Array, opts: { near?: string; reference?: Uint8Array }) {
  const base64 = (b: Uint8Array) => (b as unknown as { toString(encoding: string): string }).toString('base64');
  return page.evaluate(
    async ([shot, ref, near]) => {
      const read = async (b64: string) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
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
      const x = await read(shot);
      const y = ref ? await read(ref) : null;
      let count = 0;
      let vanished = 0;
      if (near) {
        const c = [1, 3, 5].map((i) => parseInt(near.slice(i, i + 2), 16));
        for (let i = 0; i < x.length; i += 4) {
          if (![0, 1, 2].every((k) => Math.abs(x[i + k] - c[k]) <= 40)) continue;
          count++;
          if (y && [0, 1, 2].some((k) => Math.abs(x[i + k] - y[i + k]) > 24)) vanished++;
        }
      }
      if (!y) return { count, vanished, massing: 0, hueRef: 0, hueShot: 0 };
      const hr: number[] = [];
      const hs: number[] = [];
      for (let i = 0; i < y.length; i += 4) {
        const a = hsv(y[i], y[i + 1], y[i + 2]);
        if (a.h < 25 || a.h > 50 || a.s < 0.6 || a.v < 0.3) continue;
        hr.push(a.h);
        hs.push(hsv(x[i], x[i + 1], x[i + 2]).h);
      }
      const median = (v: number[]) => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)] ?? 0;
      return { count, vanished, massing: hr.length, hueRef: median(hr), hueShot: median(hs) };
    },
    [base64(png), opts.reference ? base64(opts.reference) : '', opts.near ?? ''] as const,
  );
}

/** The high-rise rims' pixels in the view. */
async function highRiseRims(page: Page) {
  const shot = await page.screenshot({ clip: MAP_CLIP });
  return (await pixels(page, shot, { near: '#5f3dc4' })).count;
}

test.setTimeout(120_000);

test('by default only the selected design\'s envelope shows, without its contours; the switch brings them and takes them away', async ({ page }) => {
  const errors = await open(page);
  await site(page).loadDemo('sukhumvit');
  await settle(page);
  const shown = async () => {
    const v = await visibility(page);
    return [ENVELOPE.ordinary, EDGE.ordinary, ENVELOPE.highRise, EDGE.highRise].map((id) => v[id]);
  };
  expect(await shown()).toEqual(['visible', 'visible', 'none', 'none']);

  // Design A selected, the high-rise envelope switched on: its footprint is inside the massing and its roof is a
  // point, so without the contours there is next to nothing in the rims' violet.
  await view(page, { [SWITCH.highRise]: true });
  await settle(page);
  const off = await highRiseRims(page);
  await view(page, { [CONTOURS]: true });
  await settle(page);
  const on = await highRiseRims(page);
  await view(page, { [CONTOURS]: false });
  await settle(page);
  expect(await highRiseRims(page)).toBe(off);

  // Design B selected: its own envelope only, with one ring every 40 m so it still reads as a volume.
  await site(page).selectDesign('B');
  await settle(page);
  expect(await shown()).toEqual(['none', 'none', 'visible', 'visible']);
  const mainRings = await highRiseRims(page);
  await page.screenshot({ path: 'e2e/screenshots/envelope-edges-B-default.png' });
  await view(page, { [CONTOURS]: true });
  await settle(page);
  const allRings = await highRiseRims(page);
  console.log(`high-rise rim pixels: A selected, contours off ${off}, on ${on}; B selected, off (40 m rings) ${mainRings}, on ${allRings}`);
  expect(on).toBeGreaterThan(3000);
  expect(off).toBeLessThan(300);
  expect(mainRings).toBeGreaterThan(500);
  expect(allRings).toBeGreaterThan(2 * mainRings);
  expect(errors).toEqual([]);
});

test('each envelope has solid edge rims in its own hue, under the translucent faces; its switch hides them with it', async ({ page }) => {
  const errors = await open(page);
  await site(page).loadDemo('sukhumvit');
  await view(page, EVERYTHING);
  await settle(page);

  // Drawing order: the massing, the rims, then the translucent envelopes over both.
  const order = (await site(page).layers()).map((l) => l.id);
  const at = (id: string) => order.indexOf(id);
  expect(at('site-design')).toBeGreaterThan(-1);
  expect(at('site-design')).toBeLessThan(at(EDGE.ordinary));
  expect(at(EDGE.ordinary)).toBeLessThan(at(EDGE.highRise));
  expect(at(EDGE.highRise)).toBeLessThan(at(ENVELOPE.ordinary));
  const props = ['fill-extrusion-color', 'fill-extrusion-opacity', 'fill-extrusion-vertical-gradient'];
  const paint = (id: string) => site(page).paint(id, props);
  expect(await paint(EDGE.ordinary)).toEqual({ 'fill-extrusion-color': '#087f5b', 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': false });
  expect(await paint(EDGE.highRise)).toEqual({ 'fill-extrusion-color': '#5f3dc4', 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': false });
  // Design A is drawn inside the ordinary envelope: a faint wash on it, the high-rise one stepped back.
  expect((await paint(ENVELOPE.ordinary))['fill-extrusion-opacity']).toBe(0.1);
  expect((await paint(ENVELOPE.highRise))['fill-extrusion-opacity']).toBe(0.08);

  const shown = await page.screenshot({ clip: MAP_CLIP });
  const rims = { ordinary: (await pixels(page, shown, { near: '#087f5b' })).count, highRise: (await pixels(page, shown, { near: '#5f3dc4' })).count };
  console.log(`rim pixels: ${JSON.stringify(rims)}`);
  // The high-rise rims: its footprint is inside design A, so the closed 10 m contour rings on its 2x-plane slope and
  // its roof (about 3800 px; ledge-only contours, the S13 C1 stripes, gave about 1850).
  expect(rims.ordinary).toBeGreaterThan(1000);
  expect(rims.highRise).toBeGreaterThan(3000);
  await page.screenshot({ path: 'e2e/screenshots/envelope-edges-A.png' });

  for (const kind of ['ordinary', 'highRise'] as const) {
    const other = kind === 'ordinary' ? 'highRise' : 'ordinary';
    await view(page, { [SWITCH[kind]]: false });
    const v = await visibility(page);
    expect([v[ENVELOPE[kind]], v[EDGE[kind]]]).toEqual(['none', 'none']);
    expect([v[ENVELOPE[other]], v[EDGE[other]]]).toEqual(['visible', 'visible']);
    await settle(page);
    const hidden = await page.screenshot({ clip: MAP_CLIP });
    // Rim-coloured pixels that change when the switch is off: the rims went with the faces (the faint wash alone
    // moves a rim pixel by under 24).
    const { vanished } = await pixels(page, shown, { near: kind === 'ordinary' ? '#087f5b' : '#5f3dc4', reference: hidden });
    console.log(`${kind} rim pixels gone with the switch off: ${vanished}`);
    expect(vanished, `${kind} rims hidden`).toBeGreaterThan(kind === 'ordinary' ? 1000 : 3000);
    await view(page, { [SWITCH[kind]]: true });
    const back = await visibility(page);
    expect([back[ENVELOPE[kind]], back[EDGE[kind]]]).toEqual(['visible', 'visible']);
  }
  expect(errors).toEqual([]);
});

test('the rims follow the envelopes through a rule preview and a type change, and come back exactly', async ({ page }) => {
  const errors = await open(page);
  await site(page).loadDemo('sukhumvit');
  await view(page, EVERYTHING);
  await openSection(page, 'rules');
  await settle(page);
  const count = () => highRiseRims(page);
  const before = await count();

  // Without the 6 m high-rise setback the high-rise envelope is wider at the ground, and so is its footprint rim.
  const setbackSwitch = page.getByRole('checkbox', { name: 'Preview without: High-rise setback' });
  await setbackSwitch.check();
  await settle(page);
  const off = await count();
  await page.screenshot({ path: 'e2e/screenshots/envelope-edges-rule-off.png' });
  await setbackSwitch.uncheck();
  await settle(page);
  expect(off).not.toBe(before);
  expect(await count()).toBe(before);

  // Office to condo and back (the same envelopes here, a new result each time): the rims come back to the same pixels.
  await site(page).setType('condo');
  await settle(page);
  const condo = await count();
  await site(page).setType('office');
  await settle(page);
  expect(await count()).toBe(before);
  console.log(`high-rise rim pixels: office ${before}, without the setback ${off}, condo ${condo}`);
  expect(errors).toEqual([]);
});

test('design A massing reads true orange through its envelope, and B through the high-rise one', async ({ page }) => {
  const errors = await open(page);
  await site(page).loadDemo('sukhumvit');
  for (const design of ['A', 'B'] as const) {
    await site(page).selectDesign(design);
    await settle(page);
    const byDefault = await page.screenshot({ clip: MAP_CLIP });
    if (design === 'A') await page.screenshot({ path: 'e2e/screenshots/envelope-edges-massing-A.png' });
    // With both envelopes and every contour on, the most there can be in front of the massing.
    await view(page, EVERYTHING);
    await settle(page);
    const everything = await page.screenshot({ clip: MAP_CLIP });
    // The same view with both envelopes (and their rims) hidden: the massing's own colour, lit as the map lights it.
    await view(page, { [SWITCH.ordinary]: false, [SWITCH.highRise]: false, [CONTOURS]: false });
    await settle(page);
    const bare = await page.screenshot({ clip: MAP_CLIP });
    for (const [state, shown] of Object.entries({ byDefault, everything })) {
      const { massing, hueRef, hueShot } = await pixels(page, shown, { reference: bare });
      console.log(`design ${design} ${state} massing: ${massing} px, median hue ${hueRef.toFixed(1)} bare, ${hueShot.toFixed(1)} through the envelope`);
      expect(massing).toBeGreaterThan(5000);
      // Orange is about 39 degrees; the old 0.22 green tint moved it to about 49 (mustard), yellow is 60.
      expect(Math.abs(hueShot - hueRef), `design ${design} ${state}`).toBeLessThan(5);
      expect(hueShot).toBeLessThan(45);
    }
  }
  expect(errors).toEqual([]);
});
