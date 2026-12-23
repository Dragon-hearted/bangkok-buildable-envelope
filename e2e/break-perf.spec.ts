// S8 performance: a scripted 3-second corner drag on each demo plot, and on the slowest plot the tool takes (40
// jagged corners, 4.3 ha). Counts animation frames (frames per second, frame-time p95) and reads compute() times
// from the hook (p50 / p95). PERF_GPU=1 runs Chromium on the machine's GPU instead of the SwiftShader software
// renderer the other specs use, which is closer to a laptop browser.
//
// Frames per second is reported, not asserted: alone it measured 58-60 fps on both SwiftShader and the Metal GPU,
// but in the full suite two software-rendered browsers share the CPU and it fell to 27-41 fps. The 'perf' project
// (playwright.config.ts) runs this file alone, after the other specs (S11). On its own: --no-deps (else the other specs
// run first), and PERF_GPU=1 for the laptop GPU.
import { expect, test, type Page } from '@playwright/test';
import { TOOL } from './helpers';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

type LonLat = [number, number];
interface Summary {
  computeError: string | null;
  plotAreaM2: number | null;
  computeMs: number | null;
  designsStale: boolean;
  designs: Record<'A' | 'B', { floorCount: number }> | null;
}
type Win = {
  __site: {
    setPlot(ring: LonLat[]): void;
    setRoadEdge(edgeIndex: number, opts?: { widthM?: number }): void;
    getPlot(): LonLat[] | null;
    toScreen(p: LonLat): [number, number];
    takeComputeTimes(): number[];
    getResult(): Summary;
  };
  __frames?: number[];
  __counting?: boolean;
  __staleSeen?: boolean;
};

if (process.env.PERF_GPU) {
  test.use({ launchOptions: { args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] } });
}

/** A corner that is not on a road edge, for each demo. */
const DEMOS = [
  { id: 'sukhumvit', corner: 4 },
  { id: 'soi', corner: 3 },
  { id: 'corner', corner: 3 },
] as const;

/** 40 corners alternating 110 m and 125 m from the centre: 4.3 ha, the slowest shape the plot check lets through. */
const M_PER_DEG = (6_371_008.8 * Math.PI) / 180;
const CENTRE: LonLat = [100.5648, 13.7318];
const JAGGED_40: LonLat[] = Array.from({ length: 40 }, (_, i) => {
  const t = (i / 40) * 2 * Math.PI;
  const r = i % 2 ? 125 : 110;
  return [
    CENTRE[0] + (r * Math.cos(t)) / (M_PER_DEG * Math.cos((CENTRE[1] * Math.PI) / 180)),
    CENTRE[1] + (r * Math.sin(t)) / M_PER_DEG,
  ];
});

const DRAG_MS = 3000;
const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const r2 = (x: number) => Math.round(x * 100) / 100;
const site = (page: Page) => ({
  result: () => page.evaluate(() => (window as unknown as Win).__site.getResult()),
  times: () => page.evaluate(() => (window as unknown as Win).__site.takeComputeTimes()),
});

async function renderer(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'no webgl2';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  });
}

async function open(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(TOOL);
  await page.waitForFunction(() => '__site' in window, undefined, { timeout: 60_000 });
  await expect(page.getByTestId('data-loading')).toHaveCount(0, { timeout: 60_000 });
  return errors;
}

/**
 * Holds corner `corner` and circles it, `radius` px out, one turn a second, for 3 s: about 120 pointer moves a second
 * asked for, like a mouse (Playwright delivers fewer). Returns the frame and compute measurements.
 */
async function drag(page: Page, name: string, corner: number, radius: number) {
  const plot = (await page.evaluate(() => (window as unknown as Win).__site.getPlot()))!;
  const [cx, cy] = await page.evaluate((p) => (window as unknown as Win).__site.toScreen(p), plot[corner]);
  await site(page).times();
  await page.evaluate(() => {
    const w = window as unknown as Win;
    w.__frames = [];
    w.__counting = true;
    w.__staleSeen = false;
    const tick = (t: number) => {
      w.__frames!.push(t);
      // The stale notes on the card and the sidebar cards, read from the page: getResult() would run the pending
      // compute itself.
      const marked = (id: string) => document.querySelector(`[data-testid="${id}"]`) !== null;
      if (marked('results-designs-stale') && marked('designs-stale')) w.__staleSeen = true;
      if (w.__counting) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const t0 = Date.now();
  let moves = 0;
  while (Date.now() - t0 < DRAG_MS) {
    const a = ((Date.now() - t0) / 1000) * 2 * Math.PI;
    await page.mouse.move(cx + radius * (Math.cos(a) - 1), cy + radius * Math.sin(a));
    moves++;
    await page.waitForTimeout(8);
  }
  // The frames and compute times of the drag itself, before the release.
  const { frames, staleSeen } = await page.evaluate(() => {
    const w = window as unknown as Win;
    w.__counting = false;
    return { frames: w.__frames!, staleSeen: w.__staleSeen! };
  });
  const times = await site(page).times();
  await page.mouse.up();

  const gaps = frames.slice(1).map((t, i) => t - frames[i]);
  const seconds = (frames.at(-1)! - frames[0]) / 1000;
  return {
    plot: name,
    renderer: await renderer(page),
    pointerMoves: moves,
    frames: frames.length,
    seconds: r2(seconds),
    fps: r2((frames.length - 1) / seconds),
    frameP95Ms: r2(pct(gaps, 0.95)),
    frameMaxMs: r2(Math.max(...gaps)),
    computes: times.length,
    computeP50Ms: r2(pct(times, 0.5)),
    computeP95Ms: r2(pct(times, 0.95)),
    computeMaxMs: r2(Math.max(...times)),
    designsStaleMidDrag: staleSeen,
  };
}

test.setTimeout(180_000);

for (const demo of DEMOS) {
  test(`corner drag for 3 s on the ${demo.id} demo: frames per second and compute time`, async ({ page }, info) => {
    const errors = await open(page);
    await page.getByTestId(`demo-${demo.id}`).click();
    await expect(page.getByTestId('results-card')).toBeVisible();
    await page.waitForTimeout(4000); // tiles and building heights in

    const report = await drag(page, demo.id, demo.corner, 20);
    console.log(`perf ${JSON.stringify(report)}`);
    info.annotations.push({ type: 'perf', description: JSON.stringify(report) });

    expect(errors).toEqual([]);
    expect((await site(page).result()).computeError).toBeNull();
    // The drag really recomputed, about once per frame, designs included (a demo plot computes in about 1 ms).
    expect(report.computes).toBeGreaterThan(30);
    expect(report.computeP95Ms).toBeLessThan(16);
    expect(report.designsStaleMidDrag).toBe(false);
    expect(report.fps).toBeGreaterThan(0); // reported, not asserted (see the top of the file)
  });
}

test('corner drag for 3 s on a 40-corner jagged 4.3 ha plot: designs wait for the release (S8 C1)', async ({ page }, info) => {
  const errors = await open(page);
  await page.evaluate((ring) => (window as unknown as Win).__site.setPlot(ring), JAGGED_40);
  await page.evaluate(() => (window as unknown as Win).__site.setRoadEdge(0, { widthM: 21 }));
  await expect(page.getByTestId('results-card')).toBeVisible();
  const loaded = await site(page).result();
  expect(loaded.plotAreaM2).toBeGreaterThan(40_000);
  const fullMs = loaded.computeMs!; // the last compute: a full one, designs included
  await page.waitForTimeout(4000);

  // An outer corner, circled 6 px out so it never crosses its neighbours 18 m away.
  const report = { ...(await drag(page, 'jagged-40', 1, 6)), fullComputeMs: r2(fullMs) };
  // After the release the designs are computed in full for the final shape.
  await expect.poll(async () => (await site(page).result()).designsStale).toBe(false);
  const released = await site(page).result();
  console.log(`perf ${JSON.stringify({ ...report, releaseComputeMs: r2(released.computeMs!) })}`);
  info.annotations.push({ type: 'perf', description: JSON.stringify(report) });

  expect(errors).toEqual([]);
  expect(released.computeError).toBeNull();
  expect(released.designs!.A.floorCount).toBeGreaterThan(0);
  expect(report.designsStaleMidDrag).toBe(true);
  expect(report.computes).toBeGreaterThan(20);
  // Mid-drag computes skip the designs (about 9 ms in Node); the full compute (about 110 ms) waits for the release.
  expect(report.computeP50Ms).toBeLessThan(16);
  await expect(page.getByTestId('results-designs-stale')).toHaveCount(0);
  await expect(page.getByTestId('designs-stale')).toHaveCount(0);
});
