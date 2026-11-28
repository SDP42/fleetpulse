// Live pipeline visualiser: every real stream message animates as a packet through the topology.
const NODES = {
  src_v: [60, 90, 'Vehicles', 'GPS · CAN · EV · driving'], src_o: [60, 190, 'Operations', 'plans · actions · customers'], src_i: [60, 290, 'Infrastructure', 'roads · bays · chargers · rain'],
  t_v: [250, 90, 'raw.vehicle.v1', 'Kafka'], t_o: [250, 190, 'raw.ops.v1', 'Kafka'], t_i: [250, 290, 'raw.infra.v1', 'Kafka'],
  A: [430, 190, 'A · ingest', 'dedupe'], B: [540, 190, 'B · validate', 'bounds · UTC'], C: [650, 190, 'C · enrich', 'profiles'],
  D: [760, 190, 'D · correlate', 'windows · hazards'], E: [870, 190, 'E · risk', 'ETA · constraints'], F: [980, 190, 'F · route', 'lineage'],
  o_s: [1150, 90, 'state.v1', 'trip state'], o_a: [1150, 190, 'alerts.v1', 'cases · hazards'], o_r: [1150, 290, 'rejected.v1', 'dead letters'],
  c_ui: [1330, 60, 'Control room', 'WebSocket'], c_auto: [1330, 140, 'Automation', 'tiers · undo'], c_part: [1330, 220, 'Partners', 'OCPI · NIC · FNOL…'], c_led: [1330, 300, 'Ledger', 'hash chain'],
};
const EDGES = [['src_v', 't_v'], ['src_o', 't_o'], ['src_i', 't_i'], ['t_v', 'A'], ['t_o', 'A'], ['t_i', 'A'], ['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'E'], ['E', 'F'],
  ['F', 'o_s'], ['F', 'o_a'], ['B', 'o_r'], ['o_s', 'c_ui'], ['o_s', 'c_auto'], ['o_a', 'c_auto'], ['c_auto', 'c_part'], ['c_auto', 'c_led'], ['o_a', 'c_led']];
const COLORS = { vehicle: '#65e8cb', ops: '#9fd8ff', infra: '#f0a434', state: '#65e8cb', alert: '#f0a434', rejected: '#e5484d', auto: '#c9a2ff' };
const panel = document.createElement('section');
panel.className = 'fp-pipe';
panel.innerHTML = `<header><b>Live pipeline</b><small>Every dot is a real event in this run · Condense stages A–F run inside one transform</small><button data-close>✕</button></header>
  <svg viewBox="0 0 1420 360" role="img" aria-label="Live pipeline topology"><g class="edges"></g><g class="nodes"></g><g class="dots"></g></svg>
  <footer><span data-c="in">0 in</span><span data-c="out">0 out</span><span data-c="rej">0 rejected</span><span data-c="rate">0 ev/s</span></footer>`;
document.body.append(panel);
const svg = panel.querySelector('svg'), gE = svg.querySelector('.edges'), gN = svg.querySelector('.nodes'), gD = svg.querySelector('.dots');
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); parent.append(n); return n; };
for (const [a, b] of EDGES) { const [x1, y1] = NODES[a], [x2, y2] = NODES[b]; el('path', { d: `M${x1 + 55},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 55},${y2}`, class: 'pe' }, gE); }
const counts = {};
for (const [id, [x, y, label, sub]] of Object.entries(NODES)) {
  const g = el('g', { class: 'pn ' + (/^[A-F]$/.test(id) ? 'condense' : id.split('_')[0]), transform: `translate(${x - 55},${y - 24})` }, gN);
  el('rect', { width: 110, height: 48, rx: 10 }, g);
  el('text', { x: 55, y: 20, 'text-anchor': 'middle', class: 'l' }, g).textContent = label;
  el('text', { x: 55, y: 36, 'text-anchor': 'middle', class: 's' }, g).textContent = sub;
  counts[id] = el('text', { x: 104, y: -4, 'text-anchor': 'end', class: 'cnt' }, g);
  counts[id].textContent = '';
}
el('rect', { x: 372, y: 140, width: 676, height: 100, rx: 16, class: 'cbox' }, gE);
el('text', { x: 382, y: 134, class: 'clabel' }, gE).textContent = 'CONDENSE · fleetpulse-processor (custom transform)';
const tally = {}, dots = [];
let nIn = 0, nOut = 0, nRej = 0, recent = [];
function bump(id) { tally[id] = (tally[id] || 0) + 1; counts[id].textContent = tally[id]; }
function fly(path, color) {
  const pts = path.map((id) => [NODES[id][0], NODES[id][1]]);
  const c = el('circle', { r: 5, fill: color, class: 'dot' }, gD);
  dots.push({ c, pts, t: 0, path });
}
function tick() {
  for (let i = dots.length - 1; i >= 0; i--) {
    const d = dots[i];
    d.t += 0.018 * (d.pts.length - 1 > 4 ? 0.8 : 1);
    const seg = Math.min(d.pts.length - 2, Math.floor(d.t));
    const k = d.t - seg;
    if (d.t >= d.pts.length - 1) { bump(d.path[d.path.length - 1]); d.c.remove(); dots.splice(i, 1); continue; }
    const [x1, y1] = d.pts[seg], [x2, y2] = d.pts[seg + 1];
    d.c.setAttribute('cx', x1 + (x2 - x1) * k); d.c.setAttribute('cy', y1 + (y2 - y1) * k);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
const SRC = { 'raw.vehicle.v1': ['src_v', 't_v', 'vehicle'], 'raw.ops.v1': ['src_o', 't_o', 'ops'], 'raw.infra.v1': ['src_i', 't_i', 'infra'] };
document.addEventListener('fp:msg', (e) => {
  const m = e.detail;
  if (!panel.classList.contains('on')) return;
  if (dots.length > 120) return; // keep it legible under bursts
  if (m.type === 'input') {
    const [s, t, kind] = SRC[m.data.topic] || SRC['raw.ops.v1'];
    fly([s, t, 'A', 'B', 'C', 'D', 'E', 'F'], COLORS[kind]); nIn++; recent.push(Date.now());
  } else if (m.type === 'trip') { fly(['F', 'o_s', 'c_ui'], COLORS.state); nOut++; }
  else if (m.type === 'alert' || m.type === 'hazard') { fly(['F', 'o_a', 'c_auto'], COLORS.alert); nOut++; }
  else if (m.type === 'rejected') { fly(['A', 'B', 'o_r'], COLORS.rejected); nRej++; }
  else if (m.type === 'automation') { fly(['c_auto', m.data.payload?.partner ? 'c_part' : 'c_led'], COLORS.auto); }
  recent = recent.filter((t) => Date.now() - t < 5000);
  panel.querySelector('[data-c=in]').textContent = `${nIn} in`;
  panel.querySelector('[data-c=out]').textContent = `${nOut} out`;
  panel.querySelector('[data-c=rej]').textContent = `${nRej} rejected`;
  panel.querySelector('[data-c=rate]').textContent = `${(recent.length / 5).toFixed(1)} ev/s`;
});
document.addEventListener('fp:pipeline', () => panel.classList.toggle('on'));
panel.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) panel.classList.remove('on'); });
