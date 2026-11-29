// Builds docs/submission/FleetPulse-Submission.pdf from report.html (A4, Times New Roman 12, 25 pages).
//   node docs/submission/build_pdf.mjs     (uses Playwright from video/node_modules)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(path.join(here, '../../video/package.json'))('playwright');

const HDR = (t) => `<div class="hdr"><span><b>FleetPulse</b> · Team Outliers</span><span>${t}</span></div>`;
const FTR = `<div class="ftr"><span>Configure 2026 · Project Submission</span><span class="n">Page </span></div>`;
const page = (title, inner, cls = '') => `<section class="page ${cls}">${HDR(title)}${inner}${FTR}</section>`;
const ch = (n, kick, h) => `<div class="ch"><div class="num">${n}</div><div><div class="kick">${kick}</div><h1>${h}</h1></div></div>`;

// ------------------------------------------------------------ personas: [no, name, route, shot, who & moment, sees & does, under the hood]
const P = [
  ['9.1', 'City at a glance', '/hub', 'hub', 'Supervisor at the start of a shift: is the whole operation healthy?', 'A 3D model of the Condense transform lit by its own metrics, beside live instruments for every app. One click into any persona.', '<code>pipeline.metrics</code> on <code>state.v1</code>, WebSocket fan-out.'],
  ['9.2', 'Command', '/command', 'command', 'Supervisor when several things fail at once.', 'One inbox of every open issue across domains, the delivery it threatens and the action that resolves it; acknowledge or assign.', 'Stage F alerts on <code>alerts.v1</code> with hysteresis.'],
  ['9.3', 'Dispatch', '/ops', 'ops', 'Priya, as DL-17\'s risk rises towards its 10:40 promise.', 'Deliveries ranked by risk on the City Twin, R in points per cause, "why it changed", ETA window and ranked options; <b>Approve</b> with one click.', 'Stage E risk, constraints, Domino View; <code>action.review</code> loop.'],
  ['9.4', 'Driver PWA', '/driver', 'driver', 'Driver of EV-07 or EV-02, phone on the dashboard.', 'Next stop, navigation hand-off, battery vs reserve and handoff instructions; report hazards by tap or voice.', 'Reports return to <code>raw.ops.v1</code> and change the next decision.'],
  ['9.5', 'Customer tracking', '/track', 'track', 'The grocer receiving DL-17.', 'An honest arrival window and progress, with a privacy circle instead of exact position; reschedule or choose safe-drop.', 'First-Attempt Guard pre-arrival check; reply flows back through Condense.'],
  ['9.6', 'Fleet health', '/fleet', 'fleet', 'Maintenance manager: which van fails next?', 'Health per van, time to critical, anomaly score and a 3D twin; book a dealer slot or a warranty pre-assessment.', 'Stage D sustained-temperature windows; IsolationForest second opinion.'],
  ['9.7', 'Yard', '/yard', 'yard', 'Bay coordinator: three vans due in ten minutes.', 'Dock plan, bay instruments, Gantt of holds and inbound ETAs; hold a bay, with conflicts and nearest free slots.', 'Atomic holds: a five-way race yields exactly one hold.'],
  ['9.8', 'Energy', '/energy', 'energy', 'Energy planner during a monsoon detour.', 'Arrival charge vs reserve per EV, trusted chargers, overnight plan and public chargers; kill or derate a station in the lab.', 'Charger Truth: rolling 24 h reliability in stage D.'],
  ['9.9', 'Charge Exchange', '/exchange', 'exchange', 'Energy planner when many vans need few ports.', 'An order book of bids by need, the clearing price and the result against first-come-first-served.', 'Book cleared in stage E; tariff × time of day × queue.'],
  ['9.10', 'Safety', '/safety', 'safety', 'Safety reviewer: driver or road?', 'Harsh-event map, context-fair driver scores and brakes explained by the dashcam.', '<code>JUSTIFIED_BY_VISION</code> brakes never feed the S factor.'],
  ['9.11', 'City', '/city', 'city', 'City control room as rain meets high tide.', 'Live weather, air and tide, crowd-sensed flood cells and driver hazards; jump to any hazard from the palette.', '<code>pulse-city</code>: F = 0.45 rain + 0.35 tide + 0.20 probe collapse.'],
  ['9.12', 'Insights', '/insights', 'insights', 'Operations lead at the end of the week.', 'Hub → cause → outcome Sankey, risk landscape, factor heatmap, Impact Scorecard and model quality.', 'Decisions vs "continue and wait" in a hash-chained ledger.'],
  ['9.13', 'Pipeline canvas', '/flow', 'flow', 'Platform team and judges proving the pipeline.', 'Sources, topics, transforms and consumer groups as a live graph; follow one record through the topology.', 'Topology built from each transform\'s own metrics.'],
  ['9.14', 'Pipeline X-Ray', '/xray', 'xray', 'Engineer looking inside the processor.', 'Stage funnel A–F, suppression, dead letters, record tape and per-stage latency.', 'Per-stage counters and timings in <code>pipeline.metrics</code>.'],
  ['9.15', 'Data quality', '/quality', 'quality', 'Data owner when a partner changes its format.', 'Every source scored by error code, drift markers and the data contract; inject a malformed batch.', '<code>fleetpulse-quality</code> on the dead-letter topic.'],
  ['9.16', 'Notary', '/notary', 'notary', 'Auditor or insurer checking a decision later.', 'Merkle-sealed checkpoints and a live tree; verify in the browser and run the tamper drill.', '<code>fleetpulse-notary</code>: SHA-256 leaves, chained roots.'],
  ['9.17', 'Ecosystem Theatre', '/theatre', 'theatre', 'Seven partner companies hit by one incident.', 'All partner apps reacting live to "EV-07 overheats on SEG-12", with measured latency.', '<code>partner.request</code> fan-out on <code>workflow.v1</code>.'],
  ['9.18', 'Agent War Room', '/warroom', 'warroom', 'Supervisor facing a hard trade-off.', 'Dispatch, Energy, Yard, Customer and Insurer agents argue one delivery and propose one option; a human approves.', 'Each turn published as <code>agent.turn</code>; agents cannot act.'],
];
const pcard = ([no, name, route, shot, who, sees, tech]) => `<div class="card"><img src="img/live-${shot}.jpg" alt="${name}">
  <h3>${no} ${name}<small>${route}</small></h3>
  <p><span class="k">Persona · </span>${who}</p><p><span class="k">Sees and does · </span>${sees}</p><p><span class="k">Under the hood · </span>${tech}</p></div>`;
const personaPages = [];
for (let i = 0; i < 16; i += 4) {
  const head = i === 0 ? ch(9, 'Live prototype screens', 'Persona Walkthrough') : '';
  personaPages.push(page('Persona Walkthrough', `${head}<div class="grid">${P.slice(i, i + 4).map(pcard).join('')}</div>`));
}
personaPages.push(page('Persona Walkthrough', `<div class="grid">${P.slice(16).map(pcard).join('')}</div>
  <h2>9.19 Partner sandboxes</h2>
  <p class="ni">Seven fictional companies show what the stream gives the ecosystem around a delivery. Each runs as its own consumer group (<code>outliers_close-&lt;name&gt;-v1</code>), and its replies flow back through Condense.</p>
  <table><tr><th style="width:30%">Sandbox</th><th style="width:24%">Company type</th><th>Receives and returns</th></tr>
  <tr><td>VoltGrid</td><td>Charge-point operator</td><td>Port holds; uptime SLA from real sessions</td></tr>
  <tr><td>ServiceBay</td><td>Dealer workshop</td><td>Workshop jobs; slot confirmations</td></tr>
  <tr><td>ShieldSure</td><td>Insurer</td><td>Security reviews; FNOL drafts with sealed telemetry</td></tr>
  <tr><td>QuickKart</td><td>Shipper</td><td>SLA updates and penalty exposure</td></tr>
  <tr><td>PulseChat</td><td>Customer messaging</td><td>Delay notices; reschedule and safe-drop replies</td></tr>
  <tr><td>Ward War-Room</td><td>Ward control room</td><td>Flood cells; road-closure acknowledgements</td></tr>
  <tr><td>eWay Sandbox</td><td>E-way bill desk</td><td>Part-B updates after a handoff</td></tr></table>`));

// ------------------------------------------------------------ features: [area, name, use case, how it works, tech]
const F = [
  ['Decision core', 'Explainable risk', 'Priya sees DL-17 jump to the top as "deadline +14, bay wait +8 points", not just "50".', 'Six components in [0,1] weighted into R; bands 35/60/80; alerts open after 30 s and resolve after 60 s at least 5 points below.', 'Stage E, <code>risk.py</code>; worked example verified at 55.4 by test.'],
  ['Decision core', 'Why it changed', 'A jump from 28 to 50 comes with a sentence: what moved, by how many points, and which event caused it.', 'Each new state is compared with the previous one; component deltas become points of R; only meaningful changes are stored (|ΔR| ≥ 2, new reasons, ETA ≥ 1 min).', 'Projector + lineage to input events.'],
  ['Decision core', 'Constraint-checked recovery', 'Only a handoff to a van with enough charge and clean health is offered; the rest show why they fail.', 'Options: wait, reroute, alternate bay, charging stop, handoff. Checks: reserve at arrival, health, availability, bay fit, feed freshness. Ranked by own lateness, knock-on, then km and wait.', 'Stage E candidates and checks.'],
  ['Decision core', 'Domino View', 'Taking the free bay would delay DL-57 by six minutes, so a cleaner fix ranks first.', 'Each option carries <code>cascade {minutes, affected[]}</code>: bay neighbours within ±30 min, EVs queued at a full station, a backup van\'s own drop left ~30 min late.', 'Stage E; shown beside every option.'],
  ['Decision core', 'First-Attempt Guard', 'The grocer\'s dock closes at 10:50; the customer is asked before arrival and picks safe-drop.', 'Points: ETA after closing +45, window passes closing +20, late and unacknowledged +20, cash with no safe-drop +10. At ≥ 40 a pre-arrival check goes to PulseChat.', 'Stage E reason <code>FIRST_ATTEMPT_RISK</code>.'],
  ['Decision core', 'Closed action loop', 'Two dispatchers click at once; one succeeds and the stale click gets a conflict, not a wrong action.', 'Approve publishes <code>action.review</code> with the state version; the transform re-decides, rejects stale or infeasible requests, and treats retries idempotently.', '<code>raw.ops.v1</code> → processor.'],
  ['Decision core', 'Counterfactual replay', 'After the shift: would acting earlier have helped?', 'The seeded generator and deterministic processor replay identical inputs: waiting gives +15.8 min late; handoff at 10:05 is on time; deciding at 10:01:30 locks in a worse bay.', 'Sandbox replay per option and decision time.'],
  ['Decision core', 'Promise engine', 'Sales quotes a window the fleet can actually keep.', 'Every van is costed from its live position (OSRM road time × congestion, bay wait, service), after health and reserve checks; window width from the held-out model error.', '<code>GET /api/ops/promise</code>.'],
  ['Fleet and energy', 'Predictive maintenance', 'V-03 at 110 °C rising 3.6 °C per minute is pulled before it fails.', 'A least-squares trend on temperature and vibration projects minutes to warning and critical, with confidence; actions from "pull now" to "inspect at end of shift".', '<code>GET /api/ops/maintenance</code>.'],
  ['Fleet and energy', 'ML second opinion', 'The dispatcher sees where the model disagrees with the rules.', 'HistGradientBoosting corrects ETA (MAE 3.4 min), an MLP predicts lateness (F1 0.88), IsolationForest scores health anomalies; reported separately, never silently mixed into R.', '<code>ml.v1</code> topic.'],
  ['Fleet and energy', 'Charger Truth', 'A station that says "online" but delivers 0 kW is never offered to a low van.', 'Rolling 24 h record per station from real sessions: reliability 0–100, ghost after three failures, derated below 60 % of rated power; derated stations are planned at real power.', 'Stage D <code>truth.py</code>; <code>charger.truth</code> events.'],
  ['Fleet and energy', 'Smart overnight charging', 'Vans charge off-peak and are all ready for the morning shift.', 'Energy for the next shift plus 15 % reserve; slots ranked by tariff × time of day + shadow carbon price; neediest first. ₹376 vs ₹452 per night for four vans.', '<code>GET /api/ops/charging-plan</code>.'],
  ['Fleet and energy', 'Charge Exchange', 'The van far below reserve and nearly late gets the port first.', 'Bid priority = 2 × reserve gap + max(0, 15 − slack); the book clears free ports then queue slots; price = ₹18 × time-of-day × (1 + 0.15 × queue); compared with first-come-first-served.', 'Stage E inside the processor.'],
  ['Yard and field', 'Bay booking', 'Two dispatchers request the same slot; exactly one hold is committed.', 'Half-open intervals, capacity and vehicle-length fit in one critical section; idempotent <code>request_id</code>; conflicts return 409 with up to three free alternatives.', 'Yard API; tested with five concurrent requests.'],
  ['Yard and field', 'Driver and customer apps', 'The driver reports flooding by voice; the customer chooses safe-drop.', 'An installable driver PWA and a privacy-preserving tracking page; every action is an event back into the stream, signed tracking links expire.', '<code>/driver</code>, <code>/track</code>.'],
  ['City and safety', 'Monsoon flood risk', 'LBS Marg is flagged before high tide meets heavy rain.', 'Per low-lying cell: F = 0.45 rain + 0.35 tide + 0.20 probe-speed collapse; opens at ≥ 0.6 for two windows, clears below 0.4 for three; tide from the live marine forecast.', '<code>pulse-city</code> transform.'],
  ['City and safety', 'Cargo Shield', 'A 5 km GPS jump in 5 s raises a security review for the insurer.', 'Physics checks on position, stationary energy drain and night stops in the wrong place; each finding is an alert with evidence.', '<code>pulse-city</code>; ShieldSure sandbox.'],
  ['City and safety', 'Golden-Hour response', 'A detected crash opens a corridor and an insurance claim in seconds.', 'Impact ≥ 4 g opens an incident: nearest of 8 trauma hospitals, golden-hour clock, ambulance corridor; vans within 1.2 km get yield advisories; FNOL with sealed evidence.', 'Coordination only, simulated.'],
  ['City and safety', 'Dashcam Vision and fair scores', 'A brake for a pedestrian does not count against the driver.', 'A harsh brake within ±6 s of a justifying edge-camera label (confidence ≥ 0.6) is marked justified and excluded from S; driver scores discount context.', '<code>vehicle.vision</code> events (synthetic).'],
  ['Ecosystem', 'Partner fan-out', 'The charger operator holds a port, the dealer books a slot, the insurer gets an FNOL draft.', 'Stage F decides who must know and publishes one <code>partner.request</code> per party; each sandbox is its own consumer group; replies change the next decision.', '<code>workflow.v1</code>; <code>partner-gateway</code> webhooks.'],
  ['Ecosystem', 'Agent War Room', 'Five viewpoints on DL-17 in one screen, with a single proposal.', 'Rule-based role agents argue from live evidence and propose one option; the human approves through the normal loop; agents cannot act.', '<code>agent.turn</code> on Kafka.'],
  ['Intelligence', 'Copilot and voice', 'A dispatcher asks in Hinglish "which vans will be late?" and gets deep links.', 'Tools: fleet overview, trip details, read-only SQL, playbook retrieval, what-if, vehicle health. Claude decides tool calls when configured; otherwise an offline planner with 28 intents.', 'Never acts; answers from evidence.'],
  ['Intelligence', 'Risk-tiered automation', 'Malformed events are quarantined instantly; reassigning a van always waits for a human.', 'Autonomous: internal and reversible. Auto with undo: customer notice (60 s), soft holds (45 s). Human required: reassignment, money or legal effect. Scenario Lab injects floods, outages and crashes.', 'Policy in ADR-006.'],
  ['Intelligence', 'Impact Scorecard', 'Judges and owners ask "what did it change?"', 'Each approved option is compared with "continue and wait" from the same trip version: late minutes, rupees, CO₂ and first attempts avoided, written with the decision to the ledger.', '<code>GET /api/impact</code>; evidence packs.'],
];
const fcard = ([area, name, use, how, tech]) => `<div class="card fc"><div class="tag">${area}</div><h3>${name}</h3>
  <p><span class="k">Use case · </span>${use}</p><p><span class="k">How it works · </span>${how}</p><p><span class="k">Tech · </span>${tech}</p></div>`;
const featurePages = [];
for (let i = 0; i < F.length; i += 6) {
  const head = i === 0 ? ch(10, 'Use case · how it works · tech', 'Feature Deep-Dives') : '';
  featurePages.push(page('Feature Deep-Dives', `${head}<div class="grid">${F.slice(i, i + 6).map(fcard).join('')}</div>`));
}

let html = readFileSync(path.join(here, 'report.html'), 'utf8')
  .replace('<!--PERSONAS-->', personaPages.join('\n')).replace('<!--FEATURES-->', featurePages.join('\n'));

// ------------------------------------------------------------ unified 3D chapter heroes
// real 3D components captured from the app: Condense core (/hub), lit city (/), 3D map (/ops), vehicle twin (/fleet)
const ART = { '§': 'core', 1: 'city', 2: 'map', 3: 'core', 4: 'twin', 5: 'core', 6: 'core', 7: 'core', 8: 'twin', 9: 'map', 10: 'twin', 11: 'core', 12: 'city', 13: 'map', 14: 'core', 15: 'city', 16: 'twin' };
html = html.replace(/<div class="ch"([^>]*)><div class="num">([^<]+)<\/div>/g, (m, a, n) => `<div class="ch"${a}><div class="art" style="background-image:url(img/app3d/${ART[n] || 'core'}-crop.jpg)"></div><span class="live">■ LIVE 3D · FLEETPULSE</span><div class="num">${n}</div>`);
let lastNum = '§';
html = html.replace(/<section class="page([^"]*)">([\s\S]*?)<\/section>/g, (m, cls, inner) => {
  if (cls.includes('cover')) return m;
  const n = inner.match(/<div class="num">([^<]+)<\/div>/); if (n) { lastNum = n[1]; return m; }
  const t = (inner.match(/<div class="hdr"><span>[\s\S]*?<\/span><span>([^<]+)<\/span><\/div>/) || [, ''])[1];
  const strip = `<div class="ch slim"><div class="art" style="background-image:url(img/app3d/${ART[lastNum] || 'core'}-crop.jpg)"></div><div class="num">${lastNum}</div><div><div class="kick">Continued</div><h1>${t}</h1></div></div>`;
  return `<section class="page${cls}">${inner.replace(/(<div class="hdr">[\s\S]*?<\/div>)/, `$1${strip}`)}</section>`;
});
writeFileSync(path.join(here, 'report.built.html'), html);

const browser = await chromium.launch({ channel: 'chrome' });
const pg = await browser.newPage();
await pg.goto(pathToFileURL(path.join(here, 'report.built.html')).href, { waitUntil: 'networkidle' });
const over = await pg.evaluate(() => [...document.querySelectorAll('.page')].map((p, i) => {
  const f = p.querySelector('.ftr'); const lim = f ? f.offsetTop : p.clientHeight;
  const kids = [...p.children].filter((c) => !c.classList.contains('ftr') && !c.classList.contains('hdr') && !c.classList.contains('in'));
  const bottom = Math.max(0, ...kids.map((c) => c.offsetTop + c.offsetHeight));
  return bottom > lim - 4 ? `page ${i + 1} overflows by ${bottom - lim + 4}px` : null;
}).filter(Boolean));
console.log(over.length ? over.join('\n') : 'no overflow');
await pg.pdf({ path: path.join(here, 'FleetPulse-Submission.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log('pages:', (await pg.context ? '' : ''), 'written FleetPulse-Submission.pdf');
