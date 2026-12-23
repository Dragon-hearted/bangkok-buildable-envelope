// Screenshots and measurements of the tool's states, for the before and after comparison (specs/ui-polish/plan.md).
// Usage: node specs/ui-polish/measure.mjs <out-dir> [tool-url]. Controls exclude attribution links.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const out = (process.argv[2] ?? 'specs/ui-polish/shots/after').replace(/\/?$/, '/');
const url = process.argv[3] ?? 'http://localhost:5183/app/';
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const metrics = {};
function measure() {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const inView = (e) => { const r = e.getBoundingClientRect(); if (!vis(e)) return false; const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false; const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e)); };
  const sel = 'button, a[href], input, select, textarea, summary, [role=button]';
  const all = [...document.querySelectorAll(sel)].filter(vis);
  const attrib = (e) => e.closest('.maplibregl-ctrl-attrib');
  const seen = all.filter(inView);
  const panel = document.querySelector('.panel');
  const sizes = {}; const lowContrast = {};
  const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode; if (!n.textContent.trim()) continue; const e = n.parentElement; if (!e || !vis(e) || e.closest('script,style')) continue;
    const s = getComputedStyle(e); const k = parseFloat(s.fontSize).toFixed(2); sizes[k] = (sizes[k] || 0) + 1;
    let p = e, bg = [255, 255, 255]; while (p) { const c = rgb(getComputedStyle(p).backgroundColor); if (c.length === 3 || (c[3] ?? 0) > 0.8) { bg = c.slice(0, 3); break; } p = p.parentElement; }
    const L1 = lum(rgb(s.color).slice(0, 3)), L2 = lum(bg); const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    if (cr < 4.5) { const key = `${s.color} on ${bg}`; (lowContrast[key] ||= { ratio: +cr.toFixed(2), n: 0, eg: n.textContent.trim().slice(0, 40), cls: e.className }).n++; }
  }
  const boxes = ['.panel', '[data-testid=zone-banner]', '[data-testid=results-card]', '[data-testid=legend]', '.view-controls'].map((q) => { const e = document.querySelector(q); if (!e || !vis(e)) return null; const r = e.getBoundingClientRect(); return { q, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }).filter(Boolean);
  const area = boxes.reduce((a, r) => a + r.w * r.h, 0) / (innerWidth * innerHeight);
  return {
    controlsInView: seen.filter((e) => !attrib(e)).length, controlsTotal: all.filter((e) => !attrib(e)).length,
    names: seen.filter((e) => !attrib(e)).map((e) => (e.getAttribute('aria-label') || e.innerText || e.type || '').replace(/\s+/g, ' ').slice(0, 34)),
    sidebarWords: panel ? panel.innerText.split(/\s+/).filter(Boolean).length : 0, scrollH: panel?.scrollHeight, clientH: panel?.clientHeight,
    pageWords: document.body.innerText.split(/\s+/).filter(Boolean).length,
    sizes, lowContrast, boxes, panelsShareOfScreen: +area.toFixed(2), hScroll: document.documentElement.scrollWidth > innerWidth,
  };
}
async function open(w, h, extra = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, ...extra }); const p = await c.newPage();
  await p.goto(url); await p.waitForFunction(() => window.__site, null, { timeout: 30000 });
  await p.getByTestId('data-loading').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {});
  await p.evaluate(() => Promise.race([window.__site.whenIdle(), new Promise((r) => setTimeout(r, 12000))])); return p;
}
async function snap(p, name) { await p.waitForTimeout(700); await p.evaluate(() => Promise.race([window.__site.whenIdle(), new Promise((r) => setTimeout(r, 9000))])); await p.screenshot({ path: out + name + '.png' }); metrics[name] = await p.evaluate(measure); console.log(name, 'done'); }
const jobs = {
  async desk() {
    const p = await open(1440, 900); await snap(p, 'empty-1440');
    for (const id of ['sukhumvit', 'soi', 'corner']) { await p.evaluate((i) => window.__site.loadDemo(i), id); await p.waitForTimeout(1500); await snap(p, `demo-${id}-1440`); }
    await p.evaluate(() => window.__site.loadDemo('sukhumvit')); await p.waitForTimeout(1500);
    await p.getByTestId('open-road').click(); await p.getByRole('radio', { name: 'Mark roads' }).check({ force: true }); await snap(p, 'mark-roads-1440');
  },
  async draw() {
    const p = await open(1440, 900); await p.getByRole('button', { name: 'Draw plot' }).click();
    const pts = [[620, 420], [800, 400], [840, 560], [640, 600]];
    for (const [x, y] of pts.slice(0, 3)) { await p.mouse.click(x, y); await p.waitForTimeout(300); }
    await p.mouse.move(...pts[3]); await snap(p, 'drawing-1440'); await p.mouse.click(...pts[3]); await p.waitForTimeout(300);
    await p.getByRole('button', { name: 'Finish plot' }).click(); await p.waitForTimeout(800); await snap(p, 'drawn-no-road-1440');
    const e = await p.evaluate(() => { const r = window.__site.getPlot(); return window.__site.toScreen(r[1]); });
    const [ex, ey] = Array.isArray(e) ? e : [e.x, e.y];
    await p.mouse.move(ex, ey); await p.mouse.down(); await p.mouse.move(ex + 40, ey - 30, { steps: 6 }); await snap(p, 'editing-drag-1440'); await p.mouse.up();
  },
  async laptop() { for (const [w, h] of [[1280, 720], [768, 1024]]) { const p = await open(w, h); await p.evaluate(() => window.__site.loadDemo('sukhumvit')); await p.waitForTimeout(1500); await snap(p, `demo-sukhumvit-${w}`); } },
  async phone() { const p = await open(390, 844, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await snap(p, 'empty-390'); await p.evaluate(() => window.__site.loadDemo('sukhumvit')); await p.waitForTimeout(1500); await snap(p, 'demo-sukhumvit-390'); await p.getByTestId('sheet-toggle').click(); await snap(p, 'demo-sukhumvit-390-open'); },
};
const r = await Promise.allSettled(Object.entries(jobs).map(async ([k, f]) => { try { await f(); } catch (e) { console.log(k, 'ERR', e.message.slice(0, 300)); } }));
fs.writeFileSync(out + 'metrics.json', JSON.stringify(metrics, null, 1));
await b.close();
for (const [k, m] of Object.entries(metrics)) console.log(k, JSON.stringify({ c: m.controlsInView, t: m.controlsTotal, words: m.sidebarWords, page: m.pageWords, scroll: `${m.scrollH}/${m.clientH}`, share: m.panelsShareOfScreen, sizes: Object.keys(m.sizes).length, min: Math.min(...Object.keys(m.sizes).map(Number)), low: Object.keys(m.lowContrast).length, hs: m.hScroll }));
