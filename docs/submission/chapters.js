// Extra chapters for the long submission document: persona walkthrough, feature deep-dives, judging criteria.
const fs = require('fs');
const path = require('path');
const md2docx = require('./md2docx');

module.exports = function chapters(h) {
  const { P, H1, H2, H3, B, T, Callout, Figure } = h;
  const FEAT = path.join(__dirname, '..', 'features');
  const feat = (f) => md2docx(fs.readFileSync(path.join(FEAT, f + '.md'), 'utf8'), h);
  const title = (f) => (fs.readFileSync(path.join(FEAT, f + '.md'), 'utf8').match(/^#\s+(.*)/m) || [, f])[1].replace(/`/g, '');

  // ------------------------------------------------------------ persona walkthrough
  const persona = (n, name, route, shot, who, moment, sees, does, tech) => [
    H2(`${n} ${name}`),
    ...Figure(shot, `Figure ${n}. ${name} (${route}), captured from the running prototype.`, 350),
    ...T(['Aspect', 'Detail'], [
      ['Persona and moment', `${who}: ${moment}`], ['What they see and do', `${sees} ${does}`], ['Under the hood', tech],
    ], [2, 8]),
  ];
  const personas = [
    H1('10. Persona Walkthrough with Live Prototype Screens'),
    P('Every screen in this chapter was captured from the running prototype on `localhost` while it consumed decisions computed by the transforms in the Condense workspace (header: **Condense · live**). Each section names the persona, the moment they use the screen, what they see, what they can do and the stream mechanics behind it.'),
    Callout('Every value on these screens comes from the stream. Fleet data is synthetic and partner companies are sandboxes; both are labelled on screen as well as here.'),
    ...persona('10.1', 'City at a glance', '/hub', 'live-hub.jpg', 'Operations supervisor, judges, anyone opening the product',
      'Start of a shift: "is the whole operation healthy right now?"',
      'A machined 3D model of the Condense transform whose status lamps follow its own `pipeline.metrics`, plus live instruments for every app: open issues, at-risk deliveries, energy, fleet health, city conditions.',
      'Jump into any persona app with one click; see whether decisions are being computed in Condense.',
      'Reads `state.v1` metrics published by each transform with `runtime: condense`; WebSocket fan-out from the projector.'),
    ...persona('10.2', 'Command', '/command', 'live-command.jpg', 'Operations supervisor',
      'Several things go wrong at once across vehicles, bays, chargers and the city.',
      'One inbox of every open issue across domains, the delivery it threatens and the action that resolves it, beside a live map.',
      'Acknowledge, assign or open the issue in the right app; see what automation already handled.',
      'Alerts opened and resolved by stage F on `alerts.v1`, with hysteresis so the inbox does not flap.'),
    ...persona('10.3', 'Dispatch (primary persona)', '/ops', 'live-ops.jpg', 'Priya, the dispatcher',
      'DL-17 on EV-07 is promised for 10:40 and its risk is rising.',
      'Deliveries ranked by risk on the City Twin; for the selected delivery, R broken into points per cause, a "why it changed" sentence, the ETA window, and ranked recovery options with infeasible ones greyed out with the reason.',
      'Approve an option with one click; the approval becomes an `action.review` event and is re-decided in the stream.',
      'Stage E risk, constraints, Domino View and First-Attempt Guard in `fleetpulse-processor`; versioned, idempotent approvals.'),
    ...persona('10.4', 'Driver PWA', '/driver', 'live-driver.jpg', 'The driver of EV-07 or EV-02',
      'On the road, phone on the dashboard, no time to read.',
      'Next stop, navigation hand-off to Google Maps, battery against reserve, handoff instructions and dispatch messages.',
      'Report a hazard, a road closure or flooding by tap or voice; accept a handoff; mark delivered.',
      'Every report returns to `raw.ops.v1` as an event and changes the next decision; works as an installable PWA.'),
    ...persona('10.5', 'Customer tracking', '/track', 'live-track.jpg', 'The grocer receiving DL-17',
      'Wants to know when the van will really arrive and whether the dock will be open.',
      'An honest arrival window (not a single fake minute), progress steps, and a privacy circle instead of the van\'s exact position.',
      'Reschedule, choose safe-drop or leave instructions before the van arrives.',
      'First-Attempt Guard asks before arrival; the customer\'s reply flows back through Condense and resolves the risk.'),
    ...persona('10.6', 'Fleet health', '/fleet', 'live-fleet.jpg', 'Fleet maintenance manager',
      'Which van will fail next, and can it finish today\'s route?',
      'Health per van, trend-based time to critical, anomaly score, and a 3D vehicle twin with x-ray components.',
      'Book a workshop slot with the dealer sandbox; produce a warranty pre-assessment.',
      'Sustained-temperature windows in stage D; IsolationForest anomaly model as a labelled second opinion.'),
    ...persona('10.7', 'Yard', '/yard', 'live-yard.jpg', 'Hub bay coordinator',
      'Three vans will arrive at the same hub inside ten minutes.',
      'Dock plan, bay instruments, a Gantt of holds and inbound ETAs, and an hourly utilisation heat strip.',
      'Hold a bay for a delivery; conflicts are detected and the nearest free interval is offered.',
      'Bay holds are events; a five-way race for one bay yields exactly one hold (tested).'),
    ...persona('10.8', 'Energy', '/energy', 'live-energy.jpg', 'EV energy planner',
      'Low reserves and a monsoon detour: who must charge, and where can they actually charge?',
      'Arrival charge against reserve for every EV, chargers you can trust (Charger Truth), smart overnight plan and public chargers from OpenStreetMap.',
      'Plan a charging stop; kill or derate a station in the lab to watch options change.',
      'Rolling 24 h reliability from the fleet\'s own sessions inside stage D; ghost chargers are never offered.'),
    ...persona('10.9', 'Charge Exchange', '/exchange', 'live-exchange.jpg', 'EV energy planner, charge-point operator',
      'Several vans need the same ports at the same time.',
      'An order book of charge requests by need, the clearing price and the result compared with first-come-first-served.',
      'Watch the book clear; see which van got which port and why.',
      'The book clears inside the transform, priced by tariff × time of day × queue.'),
    ...persona('10.10', 'Safety', '/safety', 'live-safety.jpg', 'Safety reviewer',
      'Harsh braking spikes on one corridor: is it the driver or the road?',
      'Harsh-event patterns on a map, context-fair driver scores and brakes explained by the dashcam.',
      'Review events; brakes marked `JUSTIFIED_BY_VISION` never count against the driver.',
      'Weighted harsh events in a 5-minute window feed the S factor of R.'),
    ...persona('10.11', 'City', '/city', 'live-city.jpg', 'City control room',
      'Heavy rain meets high tide; which roads will flood first?',
      'Live weather and air quality, tide, crowd-sensed flood cells and hazards reported by drivers.',
      'Use the command palette to jump to a hazard; publish an advisory.',
      '`pulse-city` combines rain, tide and probe-speed collapse into a flood risk with hysteresis.'),
    ...persona('10.12', 'Insights', '/insights', 'live-insights.jpg', 'Operations lead',
      'End of week: what went wrong, why, and what did FleetPulse save?',
      'Hub → cause → outcome Sankey, risk landscape, factor heatmap, Impact Scorecard and model quality.',
      'Export the evidence pack or the shift handover.',
      'Each decision compared with "continue and wait"; outcomes written to a hash-chained ledger.'),
    ...persona('10.13', 'Pipeline canvas', '/flow', 'live-flow.jpg', 'Platform engineer, judges',
      'Proving that the pipeline really runs on Condense.',
      'Sources, topics, Condense transforms and consumer groups as a live graph with records moving at their measured rate and the connector budget.',
      'Follow one record through the topology; zoom; export a PNG.',
      'Topology drawn from each transform\'s own metrics, since Condense draws edges only for prebuilt connectors.'),
    ...persona('10.14', 'Pipeline X-Ray', '/xray', 'live-xray.jpg', 'Platform engineer, judges',
      'What happens inside the processor, stage by stage?',
      'A funnel from stage A to F, suppression and dead letters, a live record tape and per-stage latency.',
      'Inspect any record on the tape and its stage outcome.',
      'Per-stage counters and timings published in `pipeline.metrics`.'),
    ...persona('10.15', 'Data quality', '/quality', 'live-quality.jpg', 'Data owner, platform engineer',
      'A partner silently changes its payload format.',
      'Every source scored by error code, health history, drift markers and the exact data contract.',
      'Inject a malformed batch with one click and watch the drift alert appear.',
      '`fleetpulse-quality` turns the dead-letter topic into source health and schema-drift alerts.'),
    ...persona('10.16', 'Notary', '/notary', 'live-notary.jpg', 'Auditor, insurer',
      'Proving later that a decision was not changed after the fact.',
      'Merkle-sealed checkpoints chained to each other, and a live Merkle tree.',
      'Verify a checkpoint in the browser; run the tamper drill that changes one digit and breaks the root.',
      '`fleetpulse-notary` hashes alerts and partner requests (SHA-256) into chained Merkle checkpoints.'),
    ...persona('10.17', 'Ecosystem Theatre', '/theatre', 'live-theatre.jpg', 'Partner companies, judges',
      'One incident affects seven companies at once.',
      'Seven partner apps reacting to the same incident through their own consumer groups, with measured latency.',
      'Trigger an incident (EV-07 overheats on SEG-12) and watch the cascade.',
      '`partner.request` fan-out on `workflow.v1`; each sandbox is its own consumer group.'),
    ...persona('10.18', 'Agent War Room', '/warroom', 'live-warroom.jpg', 'Supervisor',
      'A hard trade-off between energy, yard, customer and insurance concerns.',
      'Five role agents (Dispatch, Energy, Yard, Customer, Insurer) argue one delivery from live evidence and propose one option.',
      'A human approves through the normal action loop; agents cannot act.',
      'Each turn is published as `agent.turn` on Kafka.'),
    H2('10.19 Partner sandboxes'),
    P('Seven fictional companies show what the stream gives the ecosystem around a delivery. Each runs as its own consumer group (`outliers_close-<name>-v1`), and its replies flow back through Condense to change the next decision.'),
    ...T(['Sandbox', 'Company type', 'What it receives and returns'], [
      ['VoltGrid `/c/voltgrid`', 'Charge-point operator', 'Port holds for low-reserve vans; uptime SLA measured from real sessions'],
      ['ServiceBay `/c/servicebay`', 'Dealer workshop', 'Workshop jobs from vehicle health; slot confirmations'],
      ['ShieldSure `/c/shieldsure`', 'Insurer', 'Security reviews and FNOL drafts with the sealed telemetry window'],
      ['QuickKart `/c/quickkart`', 'Shipper / merchant', 'SLA updates and penalty exposure per order'],
      ['PulseChat `/c/pulsechat`', 'Customer messaging', 'Proactive delay messages; reschedule and safe-drop replies'],
      ['Ward War-Room `/c/wardroom`', 'Ward control room', 'Flood and road cells; road-closure acknowledgements'],
      ['eWay Sandbox `/c/eway`', 'E-way bill desk', 'Part-B vehicle updates after a handoff'],
    ], [3, 2.5, 4.5]),
    ...Figure('live-c-quickkart.jpg', 'Figure 10.19a. QuickKart merchant sandbox: orders on the road, SLA state and penalty exposure from the stream.', 400),
    ...Figure('live-c-pulsechat.jpg', 'Figure 10.19b. PulseChat: the proactive delay message and the customer\'s safe-drop reply.', 400),
  ];

  // ------------------------------------------------------------ feature deep-dives
  const groups = [
    ['11.1 Stream engine and decision core', ['stream-engine', 'risk-model', 'why-it-changed', 'recovery-options', 'domino-view', 'first-attempt-guard', 'counterfactual', 'action-loop']],
    ['11.2 Fleet health and EV energy', ['predictive-maintenance', 'anomaly-model', 'charger-truth', 'smart-charging', 'charge-exchange']],
    ['11.3 Yard, field apps and maps', ['bay-booking', 'field-apps']],
    ['11.4 City, safety and emergency', ['pulse-city', 'monsoon-hazard', 'golden-hour', 'dashcam-vision', 'driver-fair-score']],
    ['11.5 Ecosystem and collaboration', ['ecosystem-theatre', 'war-room']],
    ['11.6 Trust and observability', ['data-quality-transform', 'notary-transform', 'audit-ledger']],
    ['11.7 Intelligence, automation and reporting', ['ml-models', 'copilot', 'automation', 'scenario-lab', 'impact-scorecard']],
  ];
  const deep = [
    H1('11. Feature Deep-Dives'),
    P('This chapter explains every feature in detail: the problem it solves, who benefits, how it works inside the stream, where it lives in the code, how to try it in the prototype and its honest limits. Section headings follow the product areas; each subsection is one feature.'),
  ];
  let n = 0;
  for (const [g, files] of groups) {
    deep.push(H2(g));
    for (const f of files) { n++; deep.push(H3(`${g.split(' ')[0]}.${files.indexOf(f) + 1} ${title(f)}`), ...feat(f)); }
  }

  // ------------------------------------------------------------ judging criteria
  const crit = (name, w, what, ev) => [H2(`${name} (${w})`), P(`**What judges look for:** ${what}`), ...ev.map((e) => B(e))];
  const judging = [
    H1('12. How FleetPulse Meets the Judging Criteria'),
    P('Configure 2026 scores each criterion from 0 to 5 and weights it to a total out of 100; ties go to the higher Condense score, then mobility, then technical completeness. The table and sections below map every criterion to concrete, verifiable evidence in the submission.'),
    ...T(['Criterion', 'Weight', 'Strongest evidence'], [
      ['Effective use of Condense', '30 %', '8 connectors running with 0 errors; 4 custom transforms decide everything; custom input and output connectors; observability-driven tuning'],
      ['Mobility relevance and impact', '25 %', 'Late urban deliveries for a named dispatcher; 8 of 8 listed domains; measured impact vs doing nothing'],
      ['Technical completeness', '20 %', 'End-to-end closed loop, 89 tests, `make demo`, Kafka and local modes, live failover'],
      ['Innovation and creativity', '15 %', 'Decisions inside the stream, Domino View, First-Attempt Guard, Charger Truth, Charge Exchange, notary, partner fan-out'],
      ['Presentation and clarity', '10 %', 'Story-driven video, this document, README, architecture diagram, honest limitations and labelled simulations'],
    ], [3, 1.2, 5.8]),
    ...crit('12.1 Effective use of Condense', '30 %', 'running pipelines, transforms, connectors and real-time behaviour.', [
      'Ingestion, processing, routing and output all run in the Condense workspace: 2 prebuilt Data Simulators, 1 custom input, 4 custom transforms and 1 custom output connector, all Running with 0 errors.',
      'All decision logic (validation, geofencing, enrichment, windowing, risk, constraints, recovery, routing, fan-out, flood risk, data quality, sealing) lives in Condense transforms, not in the app backend.',
      'Resources are used responsibly: 9 of 10 topics and 8 of 10 connectors, change suppression (−80 % messages, −78 % bytes), and the processor CPU right-sized from 50m to 250m using Condense observability, after which lag drains to 0.',
      'Every transform publishes `pipeline.metrics` with `runtime: condense`; the pipeline canvas and X-Ray make the Condense pipeline visible end to end.',
    ]),
    ...crit('12.2 Mobility relevance and impact', '25 %', 'a clear mobility problem and a useful outcome for the target user.', [
      'One clear user (the dispatcher of an urban EV delivery fleet) and one clear question: which delivery will miss its promise, why, and what can still be done.',
      'Covers all eight mobility domains in the rules, grounded in Mumbai realities: monsoon flooding, tide, congestion, EV charging reliability, loading-bay contention and receiver dock hours.',
      'Outcome measured against doing nothing: late minutes, rupees, CO₂ and failed first attempts avoided, per decision, in a tamper-evident ledger.',
      'The ecosystem around the trip (customer, charge-point operator, dealer, insurer, shipper, city, e-way desk) is informed through the stream instead of by phone.',
    ]),
    ...crit('12.3 Technical completeness', '20 %', 'a working, reproducible, end-to-end solution.', [
      'End to end: sources → Kafka → Condense transforms → outputs → backend projection → persona apps → human approval → back through Kafka.',
      '89 automated tests covering canonical numbers, constraints, idempotency, concurrency and every transform; CI type-check and build.',
      'Reproducible with one command (`make demo`), a seeded data generator, and both a Kafka mode and a labelled in-process failover.',
      'Measured: ETA error 12.4 → 4.4 → 3.4 min, late-delivery F1 0.88, p95 ingest-to-projection ≈ 11 ms.',
    ]),
    ...crit('12.4 Innovation and creativity', '15 %', 'an original approach, beyond a basic example.', [
      'Decisions are made inside the stream, with a closed action loop that re-decides approvals and refuses stale ones.',
      'Domino View prices the knock-on cost of a fix on other deliveries; First-Attempt Guard prevents failed doorstep attempts before arrival.',
      'Charger Truth detects ghost and derated chargers from the fleet\'s own sessions; Charge Exchange clears ports by need.',
      'Crowd-sensed monsoon flood risk, a notary transform with browser-side Merkle verification, and an agent war room that can advise but never act.',
    ]),
    ...crit('12.5 Presentation and clarity', '10 %', 'a clear demo, architecture and documentation, with honest limitations.', [
      'A five-minute story-driven video: the problem, the approach, Condense and Kafka for about a minute and a half, then real clicks through each persona.',
      'This document, the README, an architecture diagram and 52 feature explainers in the repository.',
      'Honest by design: every simulated value is labelled, and the header always states where decisions are computed.',
    ]),
  ];

  return { personas, deep, judging };
};
