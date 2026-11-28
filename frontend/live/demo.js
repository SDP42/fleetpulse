// Judge demo overlay: start the narrated live walkthrough and steer the UI to each beat.
import { live } from './live.js';

const API = location.origin.includes(':5173') ? 'http://127.0.0.1:8000' : '';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bar = document.createElement('div');
bar.className = 'fp-demo';
bar.innerHTML = `<button class="fp-dbtn" data-start>▶ Judge demo</button><button class="fp-dbtn ghost" data-pipe>⟿ Live pipeline</button>`;
const card = document.createElement('section');
card.className = 'fp-caption';
card.setAttribute('role', 'status');
card.setAttribute('aria-live', 'polite');
document.body.append(bar, card);

const ensureDock = (open) => { if (!!document.querySelector('.fp-dock.open') !== open) dispatchEvent(new KeyboardEvent('keydown', { key: 'L', shiftKey: true })); };
const ensureAuto = (open, tab) => {
  const root = document.querySelector('.fp-auto');
  if (!root) return;
  if (root.classList.contains('open') !== open) root.querySelector('.fp-abtn').click();
  if (open && tab) setTimeout(() => root.querySelector(`[data-tab="${tab}"]`)?.click(), 250);
};
function steer(focus) {
  live.selTrip = 'TR-09';
  const map = { dock: [true, false], stream: [true, false], why: [true, false], options: [true, false],
    automation: [false, 'runs'], health: [false, 'health'], apps: [false, 'apps'], whatif: [true, false] };
  const [dock, tab] = map[focus] || [true, false];
  ensureDock(dock);
  ensureAuto(!!tab, tab);
  if (focus === 'whatif') setTimeout(() => document.querySelector('[data-packet="counterfactual"]')?.click(), 400);
  else document.querySelector('.fp-modal[open]')?.close();
  const target = { why: '.fp-why', options: '.fp-cands', stream: '.fp-feed' }[focus];
  if (target) setTimeout(() => { const el = document.querySelector(target); el?.classList.add('fp-spot'); setTimeout(() => el?.classList.remove('fp-spot'), 4000); }, 400);
}
document.addEventListener('fp:msg', (e) => {
  const m = e.detail;
  if (m.type !== 'narration') return;
  const d = m.data;
  if (d.done) { card.classList.remove('on'); bar.classList.remove('running'); return; }
  bar.classList.add('running');
  card.innerHTML = `<div class="fp-cstep">${d.step} / ${d.total} · ${esc(d.clock_ist)} IST</div><h3>${esc(d.title)}</h3>
    <p>${esc(d.caption).replace(/\n/g, '<br><em>')}</p>
    <div class="fp-cmet">${Object.entries(d.metrics || {}).map(([k, v]) => `<span><small>${esc(k)}</small><b>${esc(v)}</b></span>`).join('')}</div>
    <div class="fp-cprog"><i style="width:${(d.step / d.total) * 100}%"></i></div><button data-stop>■ Stop</button>`;
  card.classList.add('on');
  steer(d.focus);
});
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-start]')) { await fetch(API + '/api/ops/demo/start', { method: 'POST' }); }
  if (e.target.closest('[data-stop]')) { await fetch(API + '/api/ops/demo/stop', { method: 'POST' }); card.classList.remove('on'); bar.classList.remove('running'); }
  if (e.target.closest('[data-pipe]')) document.dispatchEvent(new Event('fp:pipeline'));
});
