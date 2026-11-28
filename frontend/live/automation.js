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
let open = false, tab = 'runs', items = [], policy = [], integ = null, timer;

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
  } else if (integ) {
    body = `<table><tr><th>Integration</th><th>Mode</th><th>License</th><th>Used for</th></tr>${integ.integrations.map((x) => `<tr><td>${esc(x.name)}</td><td><i class="m-${esc(x.kind.split(' ')[0])}">${esc(x.kind)}</i></td><td>${esc(x.license)}</td><td>${esc(x.used_for)}</td></tr>`).join('')}</table>
      <p class="why">Partner sandbox received: ${Object.entries(integ.sandbox_activity).map(([k, v]) => `${esc(k)} ${v}`).join(' · ')} — ${esc(integ.how_to_go_live)}</p>
      <p class="why">Exports: <a href="${API}/api/export/fleet.geojson" target="_blank">GeoJSON</a> · <a href="${API}/api/export/service-bookings.ics" target="_blank">Calendar (.ics)</a> · <a href="${API}/metrics" target="_blank">Prometheus</a></p>`;
  }
  root.innerHTML = `<button class="fp-abtn" data-toggle>⚙ Automation ${pending ? `<em>${pending}</em>` : ''}</button>
    <div class="fp-apanel"><header><b>Automation Center</b><nav>${[['runs', 'Decisions'], ['policy', 'Policy'], ['integrations', 'Integrations']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</nav></header>
    <div class="fp-abody">${body}</div></div>`;
}
root.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-toggle')) { open = !open; if (open) load(); else render(); }
  if (b.dataset.tab) { tab = b.dataset.tab; render(); }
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
document.body.append(root);
load();
