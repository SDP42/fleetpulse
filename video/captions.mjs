// Render caption and chapter overlays as transparent 1920x1080 PNGs (local ffmpeg has no drawtext/subtitles).
//   node captions.mjs overlays.json   where overlays.json = [{file, kind: 'cap'|'chip', text, sub?}]
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const items = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const font = pathToFileURL(path.resolve('fonts/b612-mono-latin-400.woff2')).href;
const html = (it) => `<!doctype html><html><head><style>
@font-face{font-family:Mono;src:url('${font}')}
html,body{margin:0;width:1920px;height:1080px;background:transparent;font-family:-apple-system,'SF Pro Display','Helvetica Neue',Arial,sans-serif}
.cap{position:absolute;left:50%;bottom:64px;transform:translateX(-50%);max-width:1500px;padding:16px 30px;border-radius:16px;
 background:rgba(8,12,18,.78);backdrop-filter:blur(8px);color:#f4f7fa;font-size:38px;line-height:1.28;font-weight:600;text-align:center;
 box-shadow:0 10px 40px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.08);letter-spacing:-.005em}
.chip{position:absolute;left:40px;top:84px;display:flex;align-items:center;gap:14px;padding:12px 22px 12px 16px;border-radius:14px;
 background:rgba(8,12,18,.82);border:1px solid rgba(139,123,255,.55);color:#fff;box-shadow:0 8px 30px rgba(0,0,0,.4)}
.dot{width:14px;height:14px;border-radius:50%;background:#ff5468;box-shadow:0 0 0 6px rgba(255,84,104,.22)}
.chip b{font:700 26px Mono,monospace;letter-spacing:.06em;color:#b3a8ff}
.chip span{font-size:26px;font-weight:600}
.act{position:absolute;right:56px;top:150px;display:flex;align-items:center;gap:18px;padding:16px 28px 16px 20px;border-radius:14px;background:rgba(10,13,16,.86);border:1px solid rgba(79,209,139,.55);box-shadow:0 14px 40px rgba(0,0,0,.5)}
.act span{font:700 22px Mono,monospace;letter-spacing:.14em;color:#0a0d10;background:#4fd18b;padding:6px 12px;border-radius:8px}
.act b{font-size:36px;font-weight:700;color:#fff;letter-spacing:-.01em}
.chip small{display:block;font:400 18px Mono,monospace;color:#9fb0c0;margin-top:2px}
</style></head><body>${it.kind === 'chip'
  ? `<div class="chip"><div class="dot"></div><div><b>LIVE · localhost</b> <span>${it.text}</span><small>${it.sub || ''}</small></div></div>`
  : it.kind === 'act'
  ? `<div class="act"><span>${it.sub}</span><b>${it.text}</b></div>`
  : `<div class="cap">${it.text}</div>`}</body></html>`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
for (const it of items) {
  await page.setContent(html(it));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: it.file, omitBackground: true });
}
await browser.close();
console.log('rendered', items.length, 'overlays');
