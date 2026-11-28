// FleetPulse Copilot + ecosystem packets UI. Talks to /api/ai/copilot and the partner endpoints.
import { live } from './live.js';

const API = location.origin.includes(':5173') ? 'http://127.0.0.1:8000' : '';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const md = (t) => esc(t)
  .replace(/^&gt; (.*)$/gm, '<blockquote>$1</blockquote>')
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/_(.+?)_/g, '<em>$1</em>')
  .replace(/^- (.*)$/gm, '<li>$1</li>')
  .replace(/\n/g, '<br>');

const SUGGEST = [
  'Why is DL-17 at risk and what should I do?',
  'What if we had decided at 2 min?',
  'Who pays the penalty for TR-09?',
  'Is V-03 healthy enough to be a backup?',
  'How many events per topic?',
];

const box = document.createElement('section');
box.className = 'fp-copilot';
box.setAttribute('aria-label', 'FleetPulse copilot');
const history = [];
let open = false, busy = false;
const msgs = [];

function render() {
  box.classList.toggle('open', open);
  box.innerHTML = `
    <button class="fp-cbtn" data-c="toggle" aria-expanded="${open}"><span>✦</span> Ask FleetPulse</button>
    <div class="fp-cpanel">
      <header><b>Ops Copilot</b><small>agentic RAG · SQL · what-if · evidence</small></header>
      <div class="fp-cmsgs">${msgs.length ? msgs.map((m) => `<div class="fp-m ${m.role}">${m.role === 'user' ? esc(m.text) : md(m.text)}
        ${m.trace ? `<details><summary>${m.trace.length} tool call${m.trace.length === 1 ? '' : 's'} · ${esc(m.engine)}</summary>${m.trace.map((t) => `<code>${esc(t.tool)}(${esc(JSON.stringify(t.input))})</code>`).join('')}</details>` : ''}</div>`).join('')
        : `<p class="fp-hint">Ask about any live delivery. Answers cite trip IDs, event IDs and playbook sections.</p>${SUGGEST.map((s) => `<button class="fp-sug" data-q="${esc(s)}">${esc(s)}</button>`).join('')}`}
        ${busy ? '<div class="fp-m assistant fp-typing"><i></i><i></i><i></i></div>' : ''}</div>
      <form data-c="form"><input name="q" placeholder="e.g. Which trips are late and why?" autocomplete="off" ${busy ? 'disabled' : ''}><button ${busy ? 'disabled' : ''}>Ask</button></form>
    </div>`;
  const list = box.querySelector('.fp-cmsgs');
  if (list) list.scrollTop = list.scrollHeight;
  if (open && !busy) box.querySelector('input')?.focus();
}

async function ask(q) {
  msgs.push({ role: 'user', text: q });
  busy = true; render();
  try {
    const r = await fetch(API + '/api/ai/copilot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, history }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.detail || r.status);
    msgs.push({ role: 'assistant', text: d.answer, trace: d.trace, engine: d.engine });
    history.push({ role: 'user', content: q }, { role: 'assistant', content: d.answer });
  } catch (e) {
    msgs.push({ role: 'assistant', text: 'Copilot unavailable: ' + e.message });
  } finally {
    busy = false; render();
  }
}

box.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.c === 'toggle') { open = !open; render(); }
  if (b.dataset.q) ask(b.dataset.q);
});
box.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = new FormData(e.target).get('q')?.toString().trim();
  if (q) ask(q);
});

// ------------------------------------------------------------------ ecosystem packets (modal)
const PACKETS = [
  ['evidence-pack', 'SLA evidence pack', 'Shipper ↔ carrier', (t) => `/trips/${t.trip_id}/evidence-pack`],
  ['counterfactual', 'What-if replay', 'Dispatcher', (t) => `/trips/${t.trip_id}/counterfactual?decision_at_s=300`],
  ['carbon', 'Carbon ledger (GLEC)', 'Shipper ESG', (t) => `/trips/${t.trip_id}/carbon`],
  ['ewaybill', 'E-way bill Part-B', 'GST / transporter', (t) => `/trips/${t.trip_id}/ewaybill`],
  ['customer', 'Customer ETA message', 'End customer', (t) => `/trips/${t.trip_id}/customer-message?lang=hi`],
  ['cpo', 'Charger slot request', 'Charge-point operator', (t) => `/trips/${t.trip_id}/cpo-request`],
  ['fnol', 'Insurer FNOL packet', 'Insurer', (t) => `/vehicles/${t.vehicle_id === 'EV-02' ? 'EV-07' : t.vehicle_id}/fnol`],
  ['warranty', 'Warranty pre-assessment', 'OEM / dealer', () => `/vehicles/V-03/warranty`],
];

const modal = document.createElement('dialog');
modal.className = 'fp-modal';
async function openPacket(key) {
  const trips = live.snap?.trips || [];
  const t = trips.find((x) => x.trip_id === live.selTrip) || trips[0];
  if (!t) return;
  const [, title, party, path] = PACKETS.find((p) => p[0] === key);
  modal.innerHTML = `<header><div><small>${esc(party)}</small><h3>${esc(title)}</h3></div><button data-close aria-label="Close">✕</button></header><div class="fp-mbody">Loading…</div>`;
  modal.showModal();
  const d = await (await fetch(API + '/api/runs/current' + path(t))).json();
  modal.querySelector('.fp-mbody').innerHTML = summary(key, d) + `<details><summary>Raw packet JSON</summary><pre>${esc(JSON.stringify(d, null, 2))}</pre></details>`;
}
function summary(key, d) {
  if (key === 'counterfactual') {
    const rows = [d.baseline, ...d.options].map((o) => `<tr><td>${esc(o.candidate)}</td><td>${o.lateness_min > 0 ? '+' + o.lateness_min + ' min' : 'on time'}</td><td>${o.final_R}</td><td>${o.arrival_soc_pct ?? '—'}%</td></tr>`).join('');
    const timing = d.decision_timing.map((x) => `<span class="${x.lateness_min > 0 ? 'bad' : 'good'}">${esc(x.clock)} → ${x.feasible ? (x.lateness_min > 0 ? '+' + x.lateness_min : 'on time') : 'n/a'}</span>`).join('');
    return `<p class="fp-big2">Acting saves <b>${d.minutes_saved} min</b></p><table><tr><th>Decision</th><th>Outcome</th><th>Final R</th><th>Arrival SoC</th></tr>${rows}</table><h4>Cost of deciding late</h4><div class="fp-timing">${timing}</div><p class="fp-note">${esc(d.disclaimer)}</p>`;
  }
  if (key === 'evidence-pack') {
    return `<p class="fp-big2">${d.lateness_min} min late · ${esc(d.penalty_recommendation)}</p><table><tr><th>Minutes</th><th>Party</th><th>Detail</th><th>Evidence</th></tr>${d.delay_attribution.map((l) => `<tr><td>${l.minutes}</td><td>${esc(l.party)}</td><td>${esc(l.detail)}</td><td>${l.evidence.map((e) => `<code>${esc(e.event_id)}</code>`).join(' ')}</td></tr>`).join('')}</table><p class="fp-note">sha256 ${esc(d.integrity.digest)}</p>`;
  }
  if (key === 'customer') return d.send ? `<blockquote class="fp-sms">${esc(d.text)}</blockquote><p class="fp-note">${esc(d.channel)} · trigger: ${esc(d.trigger)}</p>` : `<p>${esc(d.reason)}</p>`;
  const pick = Object.entries(d).filter(([k, v]) => typeof v !== 'object' || v === null).slice(0, 14);
  return `<table>${pick.map(([k, v]) => `<tr><th>${esc(k.replaceAll('_', ' '))}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
}
modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === modal) modal.close(); });

// inject the ecosystem bar into the dock detail whenever it re-renders
document.addEventListener('fp:render', () => queueMicrotask(() => {
  const det = document.querySelector('.fp-detail');
  if (!det || det.querySelector('.fp-eco')) return;
  const bar = document.createElement('div');
  bar.className = 'fp-eco';
  bar.innerHTML = `<h4>Ecosystem packets <small>evidence other companies would otherwise assemble by hand</small></h4>` +
    PACKETS.map(([k, title, party]) => `<button data-packet="${k}"><b>${esc(title)}</b><small>${esc(party)}</small></button>`).join('');
  det.append(bar);
}));
document.addEventListener('click', (e) => { const b = e.target.closest('[data-packet]'); if (b) openPacket(b.dataset.packet); });

document.body.append(box, modal);
render();
