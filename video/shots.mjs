// Capture real prototype screenshots for the submission document: node shots.mjs
import { chromium } from 'playwright';
const R = ['hub','command','ops?trip=TR-09','driver','track','fleet','yard','energy','exchange','safety','city','insights','flow','xray','quality','notary','theatre','warroom','c/voltgrid','c/servicebay','c/shieldsure','c/quickkart','c/pulsechat','c/wardroom','c/eway'];
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
for (const r of R) {
  await p.goto('http://localhost:5173/' + r, { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(r.startsWith('ops') || r === 'city' || r === 'hub' ? 6000 : 3500);
  const f = '../docs/submission/img/live-' + r.split('?')[0].replace('/', '-') + '.jpg';
  await p.screenshot({ path: f, type: 'jpeg', quality: 78 }); console.log(f);
}
await b.close();
