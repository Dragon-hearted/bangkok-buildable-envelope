// The landing page's captures (specs/ui-polish/plan.md, slice 5): the three demos in the finished tool, on the standard
// map, cropped to the map with its attribution in the frame. Each output keeps the pixel size of the file it replaces,
// so index.html needs no change. Usage: node specs/ui-polish/capture.mjs [tool-url]. Needs cwebp and sips.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5183/app/';
const dir = 'public/landing/';
const VIEW = { width: 1440, height: 900 };
const SHOTS = [
  { file: 'hero.webp', demo: 'sukhumvit', design: 'B', maxKB: 160 },
  { file: 'demo-sukhumvit.webp', demo: 'sukhumvit', design: 'A', maxKB: 45 },
  { file: 'demo-soi.webp', demo: 'soi', design: 'A', maxKB: 45 },
  { file: 'demo-corner.webp', demo: 'corner', design: 'A', maxKB: 45 },
];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'landing-'));
const size = (file) => {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  return [/pixelWidth: (\d+)/, /pixelHeight: (\d+)/].map((re) => Number(out.match(re)[1]));
};

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all(
  SHOTS.map(async ({ file, demo, design, maxKB }) => {
    const [w, h] = size(dir + file);
    const page = await (await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 })).newPage();
    await page.goto(`${url}?demo=${demo}`);
    await page.waitForFunction(() => window.__site?.getResult()?.maxGfaM2 > 0, null, { timeout: 45000 });
    await page.evaluate((id) => window.__site.selectDesign(id), design);
    await page.waitForTimeout(1500);
    await page.evaluate(() => Promise.race([window.__site.whenIdle(), new Promise((r) => setTimeout(r, 20000))]));
    // The bottom right of the map: the attribution is there, and the map controls are above the crop.
    const left = await page.evaluate(() => Math.ceil(document.querySelector('.panel').getBoundingClientRect().right) + 8);
    const width = Math.min(VIEW.width - left, (VIEW.height * w) / h);
    const height = (width * h) / w;
    const png = path.join(tmp, file.replace('.webp', '.png'));
    await page.screenshot({ path: png, clip: { x: VIEW.width - width, y: VIEW.height - height, width, height } });
    for (let q = 86; q >= 40; q -= 6) {
      execFileSync('cwebp', ['-quiet', '-q', String(q), '-m', '6', '-resize', String(w), String(h), png, '-o', dir + file]);
      const kb = fs.statSync(dir + file).size / 1024;
      if (kb <= maxKB || q < 46) {
        console.log(`${file}: ${w}x${h}, quality ${q}, ${kb.toFixed(0)} KB (limit ${maxKB})`);
        break;
      }
    }
  }),
);
await browser.close();
