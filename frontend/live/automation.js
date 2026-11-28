// Automation Center: what ran on its own, what is inside an undo window, what waits for a human.
const API = location.origin.includes(':5173') ? 'http://127.0.0.1:8000' : '';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TIERS = [
  ['human_required', 'Needs your approval', 'Changes who does the work, files with an authority, or claims money'],
  ['auto_with_undo', 'Running — undo window', 'Reversible actions that reach outside; cancel before the timer ends'],
  ['autonomous', 'Done automatically', 'Internal, reversible, no money or legal effect'],
];
const STATUS = { executed: 'done', undo_window: 'undo window', pending_approval: 'awaiting approval', approved: 'approved',
  rejected: 'rejected', undone: 'undone', expired: 'expired — no longer needed' };

const root = document.createElement('section');
root.className = 'fp-auto';
let open = false, tab = 'runs', items = [], policy = [], integ = null, timer, health = null, labMsg = '', links = [];

async function load() {
  const [r, p, i] = await Promise.all([fetch(API + '/api/automation/runs'), fetch(API + '/api/automation/policy'), fetch(API + '/api/integrations')]);
  items = (await r.json()).items; policy = await p.json(); integ = await i.json();
  render();
}
async function decide(id, decision) {
  const r = await fetch(API + '/api/automation/runs/' + id, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) });
  if (!r.ok) alert((await r.json()).detail || 'Not possible any more');
  load();
}
function countdown(a) {
  if (a.status !== 'undo_window' || !a.execute_after) return '';
  const s = Math.max(0, Math.round((new Date(a.execute_after) - Date.now()) / 1000));
  return `<span class="fp-cd" style="--p:${s}">${s}s</span>`;
}
function partner(a) {
  const p = a.payload?.partner;
  if (!p) return '';
  const resp = p.response ? JSON.stringify(p.response).slice(0, 140) : p.error || p.skipped || '';
  return `<div class="fp-partner"><b>${esc(p.target || 'partner')}</b> ${p.http_status ? 'HTTP ' + p.http_status : ''} <code>${esc((p.url || '').replace(/^https?:\/\/[^/]+/, ''))}</code><small>${esc(resp)}</small></div>`;
}
function card(a) {
  return `<article class="fp-ai s-${a.status}">
    <header><b>${esc(a.title)}</b>${countdown(a)}<em>${esc(STATUS[a.status] || a.status)}</em></header>
    <p>${esc(a.summary)}</p>
    <small>${esc(a.party)}${a.escalated_by?.length ? ` · <span class="esc">escalated to human: ${esc(a.escalated_by.join(', '))}</span>` : ''}</small>
    ${partner(a)}
    <div class="fp-acts">
      ${a.status === 'pending_approval' ? `<button data-d="approve" data-id="${a.id}">Approve</button><button data-d="reject" data-id="${a.id}" class="ghost">Reject</button>` : ''}
      ${a.status === 'undo_window' ? `<button data-d="undo" data-id="${a.id}" class="ghost">Undo</button>` : ''}
    </div></article>`;
}
function render() {
  // never repaint while the user is typing in the panel (would wipe the input); retry shortly
  const active = document.activeElement;
  if (active && root.contains(active) && active.tagName === 'INPUT') {
    clearTimeout(timer); timer = setTimeout(render, 800);
    return;
  }
  root.classList.toggle('open', open);
  const pending = items.filter((a) => a.status === 'pending_approval').length;
  let body = '';
  if (tab === 'runs') {
    body = TIERS.map(([tier, title, why]) => {
      const rows = items.filter((a) => a.tier === tier);
      return `<section><h4>${title} <span>${rows.length}</span></h4><p class="why">${why}</p>${rows.map(card).join('') || '<p class="empty">Nothing yet.</p>'}</section>`;
    }).join('');
  } else if (tab === 'policy') {
    body = `<table><tr><th>Automation</th><th>Tier</th><th>Why</th><th>Escalates on</th></tr>${policy.map((r) => `<tr><td>${esc(r.title)}<small>${esc(r.party)}</small></td><td><i class="t-${r.tier}">${esc(r.tier.replaceAll('_', ' '))}</i></td><td>${esc(r.why_tier)}</td><td>${esc(r.escalates_to_human_on.join(', ') || '—')}</td></tr>`).join('')}</table>`;
  } else if (tab === 'lab') {
    const btns = [['road_closure', '🚧 Close SEG-12', 'SEG-12'], ['road_recover', '✅ Reopen SEG-12', 'SEG-12'], ['bay_blocked', '🅿️ Block bay Z-2', 'Z-2'],
      ['bay_free', '🅿️ Free bay Z-1', 'Z-1'], ['charger_offline', '🔌 Station B offline', 'STN-B'], ['charger_online', '🔌 Station B online', 'STN-B'],
      ['flood', '🌊 Flood Sion underpass', 'HS-SION-CIRCLE'], ['battery_overheat', '🔥 EV-07 overheats', 'EV-07'], ['harsh_braking', '⚠ EV-03 harsh braking', 'EV-03'], ['rain', '🌧 Heavy rain', null]];
    body = `<p class="why">Inject disruptions into the live pipeline. They enter as ordinary sensor events and flow through validation, risk, automation and the ledger.</p>
      <form class="fp-lab" data-lab><input name="t" placeholder="Try: flooding near Kurla · close SEG-12 · bay Z-1 blocked 25 min" autocomplete="off"><button>Run</button></form>
      ${labMsg ? `<p class="fp-labmsg">${labMsg}</p>` : ''}
      <div class="fp-labgrid">${btns.map(([k, l, t]) => `<button data-lk="${k}" data-lt="${t || ''}">${l}</button>`).join('')}</div>
      <p class="why">Live weather: <button class="link" data-wx>inject current Mumbai rain from Open-Meteo</button></p>`;
  } else if (tab === 'health') {
    const h = health;
    body = !h ? 'Loading…' : `<div class="fp-kpis">
        <div><small>Ingest→projection p95</small><b class="${h.q.latency_ms.slo_met ? 'good' : 'bad'}">${h.q.latency_ms.ingest_to_projection_p95 ?? '—'} ms</b><em>SLO ${h.q.latency_ms.slo_p95_ms} ms</em></div>
        <div><small>p50 / p99</small><b>${h.q.latency_ms.ingest_to_projection_p50 ?? '—'} / ${h.q.latency_ms.ingest_to_projection_p99 ?? '—'}</b><em>${h.q.latency_ms.samples} samples</em></div>
        <div><small>Rejected / duplicates</small><b>${(h.q.data_quality.rejected_rate * 100).toFixed(1)}% / ${(h.q.data_quality.duplicate_rate * 100).toFixed(1)}%</b><em>${h.q.data_quality.events_in} events</em></div>
        <div><small>Audit ledger</small><b class="${h.v.valid ? 'good' : 'bad'}">${h.v.valid ? '✓ verified' : '✗ broken'}</b><em>${h.v.entries} entries · ${esc((h.v.head || '').slice(0, 10))}…</em></div></div>
      <h4>Feed freshness</h4><table><tr><th>Feed</th><th>Events</th><th>Last age</th><th>Status</th></tr>${h.q.feeds.map((f) => `<tr><td>${esc(f.feed)}</td><td>${f.events}</td><td>${f.last_age_s ?? '—'} s</td><td><i class="q-${f.status}">${f.status}</i></td></tr>`).join('')}</table>
      <h4>Latest ledger entries</h4>${h.l.slice(0, 8).map((e) => `<div class="fp-led"><code>#${e.seq} ${esc(e.hash.slice(0, 10))}</code> <b>${esc(e.kind)}</b> ${esc(e.ref)} <small>${esc(e.actor)}</small></div>`).join('')}`;
  } else if (tab === 'apps') {
    body = `<p class="why">Connected apps — each one feeds data back into the same pipeline.</p>
      <div class="fp-apps">
        <a href="${API}/app/driver/" target="_blank"><b>📱 Driver app (PWA)</b><small>Assignment, hazards, handoffs, one-tap field reports</small></a>
        ${links.map((l) => `<a href="${API}${l.url}" target="_blank"><b>🔗 Customer tracking · ${esc(l.delivery_id)}</b><small>Signed link — honest ETA window, reschedule, safe drop</small></a>`).join('')}
        <a href="${API}/api/reports/handover.md" target="_blank"><b>📝 Shift handover report</b><small>Generated Markdown briefing</small></a>
        <a href="${API}/api/ops/charging-plan" target="_blank"><b>🔋 Overnight charging plan</b><small>ToD tariff + grid carbon vs plug-in-on-arrival</small></a>
        <a href="${API}/api/ops/maintenance" target="_blank"><b>🛠 Predictive maintenance</b><small>Minutes to warning / critical at current trend</small></a>
        <a href="${API}/api/ops/promise" target="_blank"><b>🤝 Promise quote</b><small>Keepable delivery window for a new order</small></a>
        <a href="${API}/api/ops/yard" target="_blank"><b>🅿️ Bay schedule</b><small>Atomic holds, conflicts, expiry</small></a>
        <a href="${API}/docs" target="_blank"><b>🧩 API (OpenAPI)</b><small>Every endpoint, try it live</small></a>
      </div>`;
  } else if (integ) {
    body = `<table><tr><th>Integration</th><th>Mode</th><th>License</th><th>Used for</th></tr>${integ.integrations.map((x) => `<tr><td>${esc(x.name)}</td><td><i class="m-${esc(x.kind.split(' ')[0])}">${esc(x.kind)}</i></td><td>${esc(x.license)}</td><td>${esc(x.used_for)}</td></tr>`).join('')}</table>
      <p class="why">Partner sandbox received: ${Object.entries(integ.sandbox_activity).map(([k, v]) => `${esc(k)} ${v}`).join(' · ')} — ${esc(integ.how_to_go_live)}</p>
      <p class="why">Exports: <a href="${API}/api/export/fleet.geojson" target="_blank">GeoJSON</a> · <a href="${API}/api/export/service-bookings.ics" target="_blank">Calendar (.ics)</a> · <a href="${API}/metrics" target="_blank">Prometheus</a></p>`;
  }
  root.innerHTML = `<button class="fp-abtn" data-toggle>⚙ Automation ${pending ? `<em>${pending}</em>` : ''}</button>
    <div class="fp-apanel"><header><b>Automation Center</b><nav>${[['runs', 'Decisions'], ['lab', 'Lab'], ['health', 'Health'], ['apps', 'Apps'], ['policy', 'Policy'], ['integrations', 'Integrations']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</nav></header>
    <div class="fp-abody">${body}</div></div>`;
}
async function lab(body, path) {
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json();
  const inp = root.querySelector('[data-lab] input');
  if (inp) { inp.value = ''; inp.blur(); }
  labMsg = r.ok ? `✓ ${esc((d.understood || d).kind)} ${esc((d.understood || d).target || '')} → ${d.injected} event(s) at ${esc(d.clock_ist)} IST`
    : `✗ ${esc(d.detail)}`;
  render();
}
async function loadHealth() {
  const [q, v, l] = await Promise.all(['/api/quality', '/api/ledger/verify', '/api/ledger?limit=20'].map((p) => fetch(API + p).then((r) => r.json())));
  health = { q, v, l }; render();
}
async function loadLinks() { links = await (await fetch(API + '/api/track-links')).json(); render(); }
root.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-lab]')) return;
  e.preventDefault();
  const t = new FormData(e.target).get('t')?.toString().trim();
  if (t) lab({ text: t }, '/api/lab/command');
});
root.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-toggle')) { open = !open; if (open) load(); else render(); }
  if (b.dataset.tab) { tab = b.dataset.tab; if (tab === 'health') loadHealth(); if (tab === 'apps') loadLinks(); render(); }
  if (b.dataset.lk) lab({ kind: b.dataset.lk, target: b.dataset.lt || null }, '/api/lab/inject');
  if (b.hasAttribute('data-wx')) fetch(API + '/api/integrations/weather/inject', { method: 'POST' }).then((r) => r.json())
    .then((d) => { labMsg = d.injected ? `Injected live rain ${d.rain_mm_h} mm/h (${esc(d.attribution)})` : 'Weather unavailable'; render(); });
  if (b.dataset.d) decide(b.dataset.id, b.dataset.d);
});
document.addEventListener('fp:msg', (e) => {
  const m = e.detail;
  if (m.type === 'automation') {
    const i = items.findIndex((x) => x.id === m.data.id);
    if (i >= 0) items[i] = m.data; else items.unshift(m.data);
    clearTimeout(timer); timer = setTimeout(render, 250);
  } else if (m.type === 'sim' && items.length && open) {
    /* keep countdowns ticking */ render();
  }
});
setInterval(() => { if (open && items.some((a) => a.status === 'undo_window')) render(); }, 1000);
setInterval(() => { if (open && tab === 'health') loadHealth(); }, 5000);
document.body.append(root);
load();
