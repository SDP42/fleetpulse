// Live localhost clips for the demo video: real clicks on the running app (backend in FP_MODE=kafka, Condense live).
//   node record.mjs [sceneId ...]     → clips/<id>.webm + clips/<id>.json ({ready: seconds from clip start})
// Each clip lasts the scene's voiceover + 1.1 s. A drawn cursor follows the real mouse so viewers see every click.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, writeFileSync, readFileSync } from 'node:fs';

const BASE = 'http://localhost:5173';
const W = 1920, H = 1080;
mkdirSync('clips', { recursive: true });
const voDur = (id) => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `vo2/${id}.mp3`]).toString());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CURSOR = `(() => {
  const c = document.createElement('div'); c.id = '__cur';
  c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;margin:-3px 0 0 -3px;z-index:2147483647;pointer-events:none;transition:transform .05s linear';
  c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l17 9-7 2-3 7z" fill="#fff" stroke="#0b1118" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const r = document.createElement('div'); r.id = '__ring';
  r.style.cssText = 'position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #8b7bff;z-index:2147483646;pointer-events:none;opacity:0;transform:scale(.4);transition:opacity .35s, transform .35s';
  const add = () => { document.body.appendChild(c); document.body.appendChild(r); };
  document.body ? add() : addEventListener('DOMContentLoaded', add);
  addEventListener('mousemove', e => { c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; }, true);
  addEventListener('mousedown', e => { r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; r.style.opacity = '1'; r.style.transform = 'scale(1)'; setTimeout(() => { r.style.opacity = '0'; r.style.transform = 'scale(.4)'; }, 380); }, true);
  document.documentElement.style.cursor = 'none';
})()`;

let mouse = { x: W / 2, y: H / 2 };
async function moveTo(page, x, y, ms = 700) {
  const steps = Math.max(8, Math.round(ms / 16));
  const sx = mouse.x, sy = mouse.y;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e);
    await sleep(ms / steps);
  }
  mouse = { x, y };
}
async function point(page, locator, ms = 700) {
  const el = locator.first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const b = await el.boundingBox();
  if (!b) return false;
  await moveTo(page, b.x + b.width / 2, b.y + b.height / 2, ms);
  return true;
}
async function click(page, locator, ms = 700) {
  if (await point(page, locator, ms)) { await sleep(180); await page.mouse.down(); await sleep(90); await page.mouse.up(); return true; }
  return false;
}
async function smoothScroll(page, selector, dy, ms = 1400) {
  await page.evaluate(async ([sel, dy, ms]) => {
    const el = sel ? document.querySelector(sel) : document.scrollingElement;
    if (!el) return;
    const s = el.scrollTop, t0 = performance.now();
    await new Promise((res) => { const f = (t) => { const k = Math.min(1, (t - t0) / ms), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; el.scrollTop = s + dy * e; k < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
  }, [selector, dy, ms]);
}
const byText = (page, re) => page.getByText(re);
const btn = (page, name) => page.getByRole('button', { name });

// ---------------------------------------------------------------- scenes (actions are paced to the voiceover)
const SCENES = {
  s08: { url: '/flow', run: async (p, D) => {
    await sleep(1500); await moveTo(p, 900, 520, 900);
    await click(p, btn(p, /Van reading/));            // "Follow a record": trace one record through the topology
    await sleep(D * 1000 * 0.35); await moveTo(p, 1250, 480, 1200);
    await click(p, btn(p, /Zoom in/)); await sleep(1500); await click(p, btn(p, /Fit to view/));
  } },
  s09: { url: '/xray', run: async (p, D) => {
    await sleep(1200); await moveTo(p, 760, 560, 900); await sleep(1500); await moveTo(p, 1120, 560, 1400);
    await sleep(1500); await moveTo(p, 1500, 420, 1000);
  } },
  s10: { url: '/ops?trip=TR-09', run: async (p, D) => {
    await sleep(2500);                                // camera flies to DL-17
    await point(p, p.locator('.ops-rail .trip').first(), 900); await sleep(1200);
    await point(p, p.locator('.factors, .bars').first(), 900); await sleep(2600);
    await smoothScroll(p, '.ops-drawer', 520, 1600); await sleep(800);
    await point(p, p.locator('.opt.best, .opt').first(), 800); await sleep(2200);
    await click(p, p.getByRole('button', { name: 'Approve' }), 700); // real action → raw.ops → Condense
    await sleep(2500); await smoothScroll(p, '.ops-drawer', -520, 1400);
  } },
  s11: { url: '/theatre', run: async (p) => {
    await sleep(1400); await click(p, btn(p, /Trigger/), 900); // incident cascade through Condense to partners
    await sleep(3500); await moveTo(p, 420, 300, 1200); await sleep(1800); await moveTo(p, 1500, 320, 1600);
  } },
  s12: { url: '/city', run: async (p) => {
    await sleep(1200); await click(p, btn(p, /command palette/), 600);
    await sleep(400); await p.keyboard.type('flood', { delay: 90 }); await sleep(500); await p.keyboard.press('Enter');
    await sleep(1200); await moveTo(p, 1650, 560, 900);
    await smoothScroll(p, '.ct-side', 700, 1800);
  } },
  s13: { url: '/energy', run: async (p, D) => {
    await sleep(1500); await moveTo(p, 1500, 420, 900);
    await smoothScroll(p, null, 400, 1200); await sleep(D * 1000 * 0.3);
    await p.goto(BASE + '/exchange'); await p.evaluate(CURSOR); await sleep(1200); await moveTo(p, 960, 500, 900);
  } },
  s14: { url: '/quality', run: async (p) => {
    await sleep(1300); await click(p, btn(p, /Inject malformed batch/), 900); // bad records → dead letter → drift alert
    await sleep(2200); await click(p, p.getByRole('tab', { name: /Drift alerts/ }), 700); await sleep(1500);
    await moveTo(p, 900, 600, 900);
  } },
  s15: { url: '/notary', run: async (p) => {
    await sleep(1800);
    const rec = p.locator('[aria-label="Sealed checkpoints, newest first"] li, .nt-rec, [data-record]');
    if (!(await click(p, rec.nth(1), 900))) await moveTo(p, 960, 700, 900); // tamper drill: change one digit
    await sleep(2000); await moveTo(p, 1200, 360, 900);
  } },
  s16: { url: '/insights', run: async (p) => {
    await sleep(1400); await moveTo(p, 700, 300, 900); await sleep(1200); await smoothScroll(p, null, 500, 2200);
    await sleep(800); await moveTo(p, 1300, 520, 900);
  } },
  s17: { url: '/warroom', run: async (p) => {
    await sleep(1000); await click(p, btn(p, /^DL-17/), 800); await sleep(2500); await moveTo(p, 1100, 560, 900);
  } },
};

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const browser = await chromium.launch({ channel: 'chrome' });
for (const id of ids) {
  const sc = SCENES[id]; if (!sc) { console.warn('skip', id); continue; }
  const D = voDur(id) + 1.1;
  // warm the route first so the recorded clip starts on a loaded page
  const warm = await browser.newPage({ viewport: { width: W, height: H } }); await warm.goto(BASE + sc.url.split('?')[0]); await sleep(2500); await warm.close();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: 'clips/tmp', size: { width: W, height: H } } });
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage(); const t0 = Date.now(); mouse = { x: W / 2, y: H / 2 };
  await page.goto(BASE + sc.url, { waitUntil: 'networkidle' }).catch(() => {});
  await page.mouse.move(mouse.x, mouse.y);
  await sleep(900);
  const ready = (Date.now() - t0) / 1000;
  const runner = sc.run(page, D).catch((e) => console.warn(id, 'action failed:', e.message));
  await Promise.race([runner, sleep(D * 1000)]); const left = D * 1000 - ((Date.now() - t0) / 1000 - ready) * 1000; if (left > 0) await sleep(left);
  const vid = page.video(); await ctx.close(); const src = await vid.path();
  renameSync(src, `clips/${id}.webm`);
  writeFileSync(`clips/${id}.json`, JSON.stringify({ id, ready, dur: D }));
  console.log(id, 'ready at', ready.toFixed(2), 's, length', D.toFixed(2), 's');
}
await browser.close();
