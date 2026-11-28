// FleetPulse live layer — binds the control room to the backend stream.
// REST snapshot + WebSocket changes (cursor-based), with reconnect/backoff and stale-state honesty.
const API = location.origin.includes(':5173') ? 'http://127.0.0.1:8000' : '';
const WS_URL = (API ? 'ws://127.0.0.1:8000' : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host) + '/api/ws/changes';

const store = { snap: null, cursor: null, connected: false, lastMsgAt: 0, inputs: [], open: false, selTrip: null, busy: false, changes: {} };
const listeners = new Set();
const emit = () => listeners.forEach((f) => f(store));
export const onLive = (f) => (listeners.add(f), f(store), () => listeners.delete(f));
export const live = store;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ist = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }) : '—');

async function api(path, opts) {
  const r = await fetch(API + path, { headers: { 'content-type': 'application/json' }, ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status, body });
  return body;
}

async function snapshot() {
  try {
    store.snap = await api('/api/runs/current/fleet');
    store.cursor = store.snap.cursor;
    store.selTrip ??= store.snap.trips[0]?.trip_id;
    emit();
  } catch {
    store.connected = false;
    emit();
  }
}

let ws, backoff = 500, refreshTimer;
function connect() {
  ws = new WebSocket(WS_URL + (store.cursor != null ? '?after=' + store.cursor : ''));
  ws.onopen = () => { store.connected = true; backoff = 500; emit(); };
  ws.onclose = () => {
    store.connected = false; emit();
    setTimeout(connect, (backoff = Math.min(8000, backoff * 2)) + Math.random() * 300);
  };
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    store.lastMsgAt = Date.now();
    document.dispatchEvent(new CustomEvent('fp:msg', { detail: msg }));
    if (msg.type === 'reset') return snapshot();
    store.cursor = msg.cursor;
    const d = msg.data;
    if (!store.snap) return;
    if (msg.type === 'trip') {
      const i = store.snap.trips.findIndex((t) => t.trip_id === d.trip_id);
      if (i < 0 || store.snap.trips[i].state_version < d.state_version) {
        if (i < 0) store.snap.trips.push(d); else store.snap.trips[i] = d;
        store.snap.trips.sort((a, b) => b.risk.R - a.risk.R);
      }
    } else if (msg.type === 'alert') {
      toast(d);
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(snapshot, 300);
    } else if (msg.type === 'sim') {
      if (store.snap.sim?.run_id && store.snap.sim.run_id !== d.run_id) { store.snap.sim = d; return snapshot(); }
      store.snap.sim = d;
    } else if (msg.type === 'change') {
      (store.changes[d.trip_id] ||= []).unshift(d);
      store.changes[d.trip_id].length = Math.min(store.changes[d.trip_id].length, 6);
    } else if (msg.type === 'input') {
      store.inputs.unshift(d);
      store.inputs.length = Math.min(store.inputs.length, 40);
    } else if (msg.type === 'rejected') {
      store.inputs.unshift({ topic: 'rejected.v1', event_type: d.error_code, entity_id: d.entity_id, payload: { reason: d.reason } });
    }
    scheduleEmit();
  };
}
// Throttle repaints to 2/s so buttons stay clickable while the stream is busy.
let pendingPaint = 0;
const scheduleEmit = () => {
  if (pendingPaint || document.activeElement?.closest?.('.fp-dock select')) return;
  pendingPaint = setTimeout(() => { pendingPaint = 0; emit(); }, 500);
};

export async function sim(op, value) {
  await api('/api/sim', { method: 'POST', body: JSON.stringify({ op, value }) });
  if (op === 'reset' || op === 'baseline') setTimeout(snapshot, 400);
}

export async function decide(trip, candidate) {
  store.busy = true; emit();
  try {
    const res = await api('/api/runs/current/actions', {
      method: 'POST',
      body: JSON.stringify({ trip_id: trip.trip_id, candidate_id: candidate.candidate_id, expected_version: trip.state_version, action_type: 'accept' }),
    });
    flash(`Accepted · ${candidate.label}. Waiting for the pipeline to apply it…`, 'ok');
    return res;
  } catch (e) {
    const reason = e.body?.detail?.message || e.body?.detail?.reason || e.message;
    flash(e.status === 409 ? 'Evidence changed since you looked — comparison refreshed. Choose again.' : 'Not applied: ' + reason, 'warn');
    snapshot();
  } finally {
    store.busy = false; emit();
  }
}

// ------------------------------------------------------------------ UI
const dock = document.createElement('aside');
dock.className = 'fp-dock';
dock.setAttribute('aria-label', 'Live operations');
const toasts = document.createElement('div');
toasts.className = 'fp-toasts';
toasts.setAttribute('role', 'status');
toasts.setAttribute('aria-live', 'polite');

function flash(text, kind = 'info') {
  const el = document.createElement('div');
  el.className = 'fp-toast ' + kind;
  el.innerHTML = `<b>${kind === 'ok' ? '✓' : kind === 'warn' ? '!' : '•'}</b><span>${esc(text)}</span>`;
  toasts.prepend(el);
  setTimeout(() => el.classList.add('out'), 5200);
  setTimeout(() => el.remove(), 5800);
}
function toast(a) {
  const verb = a.event_type === 'alert.opened' ? 'Case opened' : a.event_type === 'alert.resolved' ? 'Case resolved' : 'Case escalated';
  flash(`${verb} · ${a.trip_id} · R ${Math.round(a.score)} · ${(a.reason_codes || []).slice(0, 3).join(', ')}`, a.event_type === 'alert.resolved' ? 'ok' : 'warn');
}

const bandClass = (b) => ({ routine: 'b-ok', monitor: 'b-mon', high: 'b-high', urgent: 'b-urg' })[b] || '';
const comp = ['D', 'H', 'E', 'C', 'L', 'S'];
const compName = { D: 'Deadline', H: 'Health', E: 'Energy', C: 'Congestion', L: 'Loading', S: 'Safety' };

function tripCard(t, sel) {
  return `<button class="fp-trip ${sel ? 'sel' : ''}" data-trip="${esc(t.trip_id)}">
    <span class="fp-r ${bandClass(t.risk.band)}">${Math.round(t.risk.R)}</span>
    <span class="fp-t"><b>${esc(t.delivery_id)}</b> · ${esc(t.vehicle_id)}<small>ETA ${ist(t.eta)} · due ${ist(t.deadline)}</small></span>
    <span class="fp-late ${t.lateness_min > 0 ? 'bad' : ''}">${t.lateness_min > 0 ? '+' + Math.round(t.lateness_min) + 'm' : 'on time'}</span>
  </button>`;
}

function detail(t) {
  if (!t) return '<p class="fp-empty">Waiting for the first trip state…</p>';
  const bars = comp.map((k) => {
    const v = t.risk.components[k];
    return `<div class="fp-bar"><span>${k}</span><i><em style="width:${v == null ? 0 : v * 100}%"></em></i><small>${v == null ? 'n/a' : compName[k]}</small></div>`;
  }).join('');
  const cands = (t.candidates || []).map((c) => `<div class="fp-cand ${c.feasible ? '' : 'off'} ${c.rank === 1 ? 'top' : ''}">
      <div><b>${c.rank ? '#' + c.rank + ' ' : ''}${esc(c.label)}</b><small>ETA ${ist(c.eta)} · ${c.lateness_min > 0 ? '+' + c.lateness_min + ' min late' : 'on time'}${c.extra_km ? ' · +' + c.extra_km + ' km' : ''}</small>
      ${c.feasible ? '' : `<small class="why">✕ ${c.rejected_reasons.map(esc).join(', ')} — ${esc(c.constraint_checks.filter((x) => !x.ok).map((x) => x.detail).join('; '))}</small>`}</div>
      ${c.feasible ? `<button class="fp-accept" data-accept="${esc(c.candidate_id)}" ${store.busy || !store.connected ? 'disabled' : ''}>Review &amp; accept</button>` : ''}
    </div>`).join('');
  const choice = t.choice ? `<div class="fp-applied">✓ Applied: ${esc(t.last_action?.candidate_id || t.choice.kind)} · state v${t.state_version}</div>` : '';
  return `<div class="fp-head"><div><small>${esc(t.trip_id)} · ${esc(t.customer || '')}</small><h3>${esc(t.delivery_id)} <span class="${bandClass(t.risk.band)}">${t.risk.critical ? 'CRITICAL' : esc(t.risk.band)}</span></h3></div>
    <div class="fp-big ${t.lateness_min > 0 ? 'bad' : 'good'}">${t.lateness_min > 0 ? '+' + Math.round(t.lateness_min) : Math.round(t.slack_min)}<small>${t.lateness_min > 0 ? 'min late' : 'min slack'}</small></div></div>
    <div class="fp-kv"><span>ETA <b>${ist(t.eta)}</b> <small>(${ist(t.eta_interval[0])}–${ist(t.eta_interval[1])})</small></span><span>Due <b>${ist(t.deadline)}</b></span>
    <span>Arrival SoC <b class="${t.arrival_soc_pct != null && t.arrival_soc_pct < t.reserve_pct ? 'bad' : ''}">${t.arrival_soc_pct ?? '—'}%</b> / ${t.reserve_pct}%</span><span>Bay <b>${esc(t.zone_id)}</b></span></div>
    ${t.ml && t.ml.p_late != null ? `<div class="fp-ml"><span>ML second opinion</span><b class="${t.ml.p_late >= 0.5 ? 'bad' : 'good'}">P(late) ${Math.round(t.ml.p_late * 100)}%</b>
      <em>model ETA ${t.ml.ml_lateness_min > 0 ? '+' + t.ml.ml_lateness_min + ' min' : Math.abs(t.ml.ml_lateness_min) + ' min early'} · correction ${t.ml.eta_correction_min > 0 ? '+' : ''}${t.ml.eta_correction_min} min vs rules</em><small>${esc(t.ml.model_version)}</small></div>` : ''}
    <div class="fp-codes">${(t.reason_codes || []).map((r) => `<i>${esc(r)}</i>`).join('') || '<i class="ok">NO_ISSUES</i>'}</div>
    <div class="fp-bars">${bars}</div>
    ${choice}
    ${(store.changes[t.trip_id] || []).length ? `<h4>Why it changed</h4><div class="fp-why">${store.changes[t.trip_id].slice(0, 3).map((c) => `<div><b class="${c.risk_to > c.risk_from ? 'bad' : 'good'}">${c.risk_to > c.risk_from ? '▲' : '▼'}</b> ${esc(c.sentence)}</div>`).join('')}</div>` : ''}
    <h4>Ranked recovery options <small>valid until ${ist(t.valid_until)} · human review required</small></h4>
    <div class="fp-cands">${cands || '<p class="fp-empty">No action needed — continue monitoring.</p>'}</div>
    <p class="fp-fresh">${t.freshness_status === 'fresh' ? 'Evidence fresh' : '⚠ Provisional: ' + esc((t.missing_inputs || []).join(', ') || 'low-confidence inputs')} · ${esc(t.model_or_rule_version)} · as of ${ist(t.feature_as_of)}</p>`;
}

function render() {
  const s = store.snap;
  const sim = s?.sim;
  const stale = store.connected && store.lastMsgAt && Date.now() - store.lastMsgAt > 8000;
  const trips = s?.trips || [];
  const sel = trips.find((t) => t.trip_id === store.selTrip) || trips[0];
  const c = sim?.counters || {};
  dock.classList.toggle('open', store.open);
  dock.innerHTML = `
    <button class="fp-tab" data-toggle aria-expanded="${store.open}">
      <span class="fp-dot ${store.connected ? (stale ? 'stale' : 'on') : 'off'}"></span>
      <b>LIVE</b> ${sim ? esc(sim.clock_ist) + ' IST' : 'connecting…'}
      ${s?.open_cases?.length ? `<em>${s.open_cases.length} case${s.open_cases.length > 1 ? 's' : ''}</em>` : ''}
    </button>
    <div class="fp-panel">
      <div class="fp-top">
        <div><small>Run</small><b>${esc(sim?.run_id || '—')}</b></div>
        <div><small>Mode</small><b>${esc(sim?.mode || '—')}</b></div>
        <div><small>In</small><b>${c.in ?? 0}</b></div>
        <div><small>Dupes</small><b>${c.duplicates ?? 0}</b></div>
        <div><small>Rejected</small><b class="${c.rejected ? 'bad' : ''}">${c.rejected ?? 0}</b></div>
        <div><small>Out</small><b>${c.out ?? 0}</b></div>
      </div>
      <div class="fp-ctl">
        <button data-sim="${sim?.paused ? 'resume' : 'pause'}">${sim?.paused ? '▶ Resume' : '❚❚ Pause'}</button>
        <button data-sim="reset">↺ Disruption run</button>
        <button data-sim="baseline">↺ Baseline run</button>
        <button data-sim="malformed">⚠ Inject bad events</button>
        <label>Speed <select data-speed>${[1, 2, 4, 8, 15, 30].map((v) => `<option ${sim?.speed == v ? 'selected' : ''}>${v}</option>`).join('')}</select>×</label>
      </div>
      <div class="fp-progress"><i style="width:${(sim?.progress || 0) * 100}%"></i></div>
      ${!store.connected ? '<div class="fp-warn">Disconnected — showing last known values. Decisions disabled until the stream reconnects.</div>' : stale ? '<div class="fp-warn">Stream quiet for 8 s — values may be stale.</div>' : ''}
      <div class="fp-cols">
        <section class="fp-list"><h4>Delivery risk board</h4>${trips.map((t) => tripCard(t, t === sel)).join('') || '<p class="fp-empty">No trips yet.</p>'}
          <h4>Stream · raw.* → Condense</h4><div class="fp-feed">${store.inputs.slice(0, 12).map((e) => `<div class="${e.topic === 'rejected.v1' ? 'bad' : ''}"><span>${esc(e.topic)}</span><b>${esc(e.event_type)}</b><em>${esc(e.entity_id)}</em></div>`).join('')}</div>
        </section>
        <section class="fp-detail">${detail(sel)}</section>
      </div>
    </div>`;
  document.dispatchEvent(new Event('fp:render'));
}

dock.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-toggle')) { store.open = !store.open; return render(); }
  if (b.dataset.trip) { store.selTrip = b.dataset.trip; return render(); }
  if (b.dataset.sim) return sim(b.dataset.sim);
  if (b.dataset.accept) {
    const t = store.snap.trips.find((x) => x.trip_id === store.selTrip) || store.snap.trips[0];
    const c = t.candidates.find((x) => x.candidate_id === b.dataset.accept);
    if (c && confirm(`Confirm sandbox action for ${t.delivery_id}:\n\n${c.label}\nProjected completion ${ist(c.eta)} (${c.lateness_min > 0 ? '+' + c.lateness_min + ' min' : 'on time'})\n\nThis records a simulated decision; no real vehicle is controlled.`)) decide(t, c);
  }
});
dock.addEventListener('change', (e) => { if (e.target.matches('[data-speed]')) sim('speed', Number(e.target.value)); });
addEventListener('keydown', (e) => { if (e.key === 'L' && e.shiftKey) { store.open = !store.open; render(); } });

onLive(render);
setInterval(() => store.connected && render(), 4000);
document.body.append(dock, toasts);
snapshot().then(connect);
