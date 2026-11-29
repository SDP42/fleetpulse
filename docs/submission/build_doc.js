// Builds docs/submission/FleetPulse-Submission.docx (Times New Roman 12, justified, A4).
//   cd docs/submission && node build_doc.js
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, ShadingType,
  BorderStyle, ImageRun, PageBreak, Header, Footer, PageNumber, TableOfContents, LevelFormat, PageOrientation, VerticalAlign,
} = require('docx');

const FONT = 'Times New Roman';
const NAVY = '1F2A44', VIOLET = '5B4BD6', GREY = '555555', LIGHT = 'EEF0F7';
const CONTENT_W = 9026; // A4 width 11906 − 2×1440 margins (DXA)
const img = (f) => fs.readFileSync(path.join(__dirname, 'img', f));

// ---------------------------------------------------------------- text helpers (supports **bold** and `code`)
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, size: 24, ...base }));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(new TextRun({ text: tok.slice(2, -2), font: FONT, size: 24, bold: true, ...base }));
    else out.push(new TextRun({ text: tok.slice(1, -1), font: 'Courier New', size: 21, ...base }));
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, size: 24, ...base }));
  return out;
}
const P = (text, o = {}) => new Paragraph({ children: runs(text, o.run), alignment: o.align ?? AlignmentType.JUSTIFIED,
  spacing: { after: o.after ?? 140, line: 300 }, indent: o.indent, keepNext: o.keepNext });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })], pageBreakBefore: true });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })] });
const H3 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: t, font: FONT })] });
const B = (text, level = 0) => new Paragraph({ children: runs(text), numbering: { reference: 'bullets', level },
  alignment: AlignmentType.JUSTIFIED, spacing: { after: 80, line: 290 } });
const N = (text, ref = 'steps') => new Paragraph({ children: runs(text), numbering: { reference: ref, level: 0 },
  alignment: AlignmentType.JUSTIFIED, spacing: { after: 80, line: 290 } });
const Caption = (t) => new Paragraph({ children: [new TextRun({ text: t, font: FONT, size: 20, italics: true, color: GREY })],
  alignment: AlignmentType.CENTER, spacing: { before: 60, after: 220 } });
function Figure(file, caption, w = 600) {
  const ext = file.endsWith('.png') ? 'png' : 'jpg';
  const dims = { 'architecture.png': [2960, 1720], 'condense-pipeline.jpg': [800, 500], 'condense-processor.jpg': [800, 500] }[file] || [1440, 900];
  const h = Math.round(w * dims[1] / dims[0]);
  return [new Paragraph({ children: [new ImageRun({ type: ext, data: img(file), transformation: { width: w, height: h },
    altText: { title: caption, description: caption, name: file } })], alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, keepNext: true }),
  Caption(caption)];
}

// ---------------------------------------------------------------- tables
const border = { style: BorderStyle.SINGLE, size: 4, color: 'B8BCCB' };
const borders = { top: border, bottom: border, left: border, right: border };
function T(headers, rows, ratios) {
  const total = ratios.reduce((a, b) => a + b, 0);
  const widths = ratios.map((r) => Math.floor((CONTENT_W * r) / total));
  widths[widths.length - 1] += CONTENT_W - widths.reduce((a, b) => a + b, 0);
  const cell = (text, i, head) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA }, borders, verticalAlign: VerticalAlign.CENTER,
    shading: head ? { fill: NAVY, type: ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: [new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 0, line: 260 },
      children: runs(text, head ? { bold: true, color: 'FFFFFF', size: 21 } : { size: 21 }) })],
  });
  return [new Table({
    width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r, ri) => new TableRow({ children: r.map((c, i) => {
        const tc = cell(c, i, false);
        return ri % 2 ? tc : new TableCell({ ...tc.options, width: { size: widths[i], type: WidthType.DXA }, borders,
          shading: { fill: LIGHT, type: ShadingType.CLEAR, color: 'auto' }, margins: { top: 70, bottom: 70, left: 110, right: 110 },
          children: [new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 0, line: 260 }, children: runs(c, { size: 21 }) })] });
      }) }))],
  }), new Paragraph({ spacing: { after: 160 }, children: [] })];
}
const Callout = (text) => new Paragraph({ children: runs(text, { italics: true }), alignment: AlignmentType.JUSTIFIED,
  spacing: { before: 120, after: 200, line: 290 }, indent: { left: 360, right: 360 },
  border: { left: { style: BorderStyle.SINGLE, size: 18, color: VIOLET, space: 10 } }, shading: { fill: 'F3F1FF', type: ShadingType.CLEAR, color: 'auto' } });

// ---------------------------------------------------------------- cover
const cover = [
  new Paragraph({ spacing: { before: 1800, after: 0 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'CONFIGURE 2026 · CONDENSE × BOSCH MOBILITY PLATFORMS & SOLUTIONS', font: FONT, size: 20, color: GREY, characterSpacing: 40 })] }),
  new Paragraph({ spacing: { before: 600, after: 120 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'FleetPulse', font: FONT, size: 80, bold: true, color: NAVY })] }),
  new Paragraph({ spacing: { after: 600 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Real-time fleet disruption intelligence for urban delivery, decided inside a Condense stream', font: FONT, size: 30, italics: true, color: VIOLET })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, border: { top: { style: BorderStyle.SINGLE, size: 6, color: VIOLET, space: 12 } }, spacing: { before: 200, after: 120 }, children: [new TextRun({ text: 'Project Submission Document', font: FONT, size: 30, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 700 }, children: [new TextRun({ text: 'Problem · Solution · Architecture · Condense and Kafka · Personas · Features · Results', font: FONT, size: 24, color: GREY })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 100 }, children: [new TextRun({ text: 'Team Outliers', font: FONT, size: 32, bold: true, color: NAVY })] }),
  ...['Swayam Panchal', 'Jeevesh Bodhani', 'Rishit Lahoti'].map((n) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [new TextRun({ text: n, font: FONT, size: 26 })] })),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 700, after: 40 }, children: [new TextRun({ text: 'Repository: github.com/SDP42/fleetpulse  ·  Licence: MIT', font: FONT, size: 22, color: GREY })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Build window 28–29 November 2026', font: FONT, size: 22, color: GREY })] }),
];

// ---------------------------------------------------------------- body
const body = [
  new Paragraph({ children: [new PageBreak()] }),
  new Paragraph({ children: [new TextRun({ text: 'Contents', font: FONT, size: 32, bold: true, color: NAVY })], spacing: { after: 200 } }),
  new TableOfContents('Contents', { hyperlink: true, headingStyleRange: '1-2' }),
  P('(If the table of contents appears empty, right-click it in Word and choose Update Field.)', { run: { italics: true, color: GREY, size: 20 } }),

  H1('1. Executive Summary'),
  P('**FleetPulse** is a real-time disruption intelligence platform for urban last-mile delivery fleets, built for Configure 2026 on Condense. Its target user is the **dispatcher or fleet operations lead** of a Mumbai delivery fleet that runs many electric vans on promised delivery windows.'),
  P('Today that dispatcher watches GPS, vehicle health, traffic, loading bays, EV batteries, chargers, weather and driver behaviour as separate alerts. None of those screens answers the two questions that decide the outcome: **which delivery will actually miss its promise, and why**, and **what can still be done about it that is genuinely feasible**. As a result, late deliveries are discovered after they are late, and every company around the trip learns late and separately.'),
  P('FleetPulse fuses every signal **inside a Condense stream** into one explainable risk score per delivery, broken into points per cause. It ranks recovery options (handoff to another van, reroute, alternate bay, charging stop or wait), checks each against hard constraints, prices its knock-on cost for other deliveries, and lets a human approve with one click. The approval travels back through Kafka as an event and is re-decided in the stream. The transform also decides which partner must hear about each change and fans the request out to seven partner companies through their own consumer groups. Finally, every approved decision is measured against "continue and wait" and sealed in a tamper-evident chain.'),
  ...T(['What', 'Result'], [
    ['Condense workspace **Outliers**', '8 of 10 connectors, all Running, 0 errors: 2 Data Simulators, 1 custom input, 4 custom transforms, 1 custom output'],
    ['Kafka', '9 of 10 topics (prefix `outliers_`), one kept spare; every consumer group STABLE with a Condense member'],
    ['Efficiency', '80 % fewer state messages and 78 % fewer bytes through change suppression; processor lag drains to 0 at 250m CPU'],
    ['Accuracy (simulator)', 'ETA error 12.4 min (GPS only) → 4.4 min (rules) → 3.4 min (ML); late-delivery F1 0.88'],
    ['Quality', '89 automated tests, granular commit history, every number explained and every simulated value labelled'],
  ], [3, 7]),

  H1('2. The Challenge and Our Problem Statement'),
  H2('2.1 The hackathon challenge'),
  P('Configure 2026 asks teams to build a real-time data pipeline and application that solves a real mobility problem, with **Condense as the streaming backbone**. Every project must run its pipeline on Condense (ingestion, processing, transformation and routing), solve a clear mobility problem for a defined user, show real-time behaviour (offline or batch-only solutions do not qualify) and stay in a sandbox with synthetic or licensed data. Projects are judged on effective use of Condense (30 %), mobility relevance and impact (25 %), technical completeness (20 %), innovation and creativity (15 %) and presentation and clarity (10 %).'),
  P('FleetPulse covers all eight domains listed in the rules: fleet management and tracking, vehicle health and predictive maintenance, geofencing and real-time alerts, EV battery and charging intelligence, driver behaviour and safety, logistics and last-mile optimisation, connected vehicle insights, and traffic and congestion intelligence.'),
  H2('2.2 The problem we solve'),
  P('Picture a monsoon morning in Mumbai. The dispatcher, Priya, runs forty-one delivery vans. Van EV-07 is carrying delivery DL-17 for a grocer in Bandra Kurla Complex, promised for 10:40. Its battery is running hot and low, a stretch of road ahead is flooding, the loading bay at the destination is occupied, and the grocer\'s receiving dock closes at 10:50. Each of these facts lives on a different screen as a different alert, and none of them tells Priya that DL-17 is about to fail, why, or what she can still do.'),
  ...T(['Pain point', 'Who suffers', 'Consequence today'], [
    ['Signals arrive as separate alerts', 'Dispatcher', 'The late delivery is noticed after it is already late'],
    ['No feasibility check on fixes', 'Dispatcher, driver', 'A "fix" fails: the backup van lacks charge, the bay is full'],
    ['Partners learn late and by phone', 'Customer, insurer, charge-point operator, dealer, shipper, city', 'Penalties, failed first attempts, missed claims, idle chargers'],
    ['Monsoon waterlogging is found by drivers', 'Drivers, city control room', 'Vans and EV batteries driven into floods'],
    ['"Ghost" chargers look free but deliver nothing', 'EV drivers, energy planners', 'Wasted detours and stranded vans'],
    ['Decisions are not measured or provable', 'Operations lead, auditors', 'No evidence of what was decided, why, or what it saved'],
  ], [3, 3, 4]),
  Callout('Target user: the dispatcher / fleet operations lead of an urban last-mile fleet. Secondary users: driver, end customer, fleet maintenance manager, yard coordinator, EV energy planner, safety reviewer and the city control room.'),

  H1('3. Our Solution'),
  P('FleetPulse turns many raw streams into one decision per delivery, made where the data flows: inside Condense.'),
  H2('3.1 One explainable risk per delivery'),
  P('For every delivery the transform computes a risk score R from six components, each between 0 and 1:'),
  P('**R = 100 × (0.35·D + 0.20·H + 0.15·E + 0.10·C + 0.10·L + 0.10·S)**', { align: AlignmentType.CENTER }),
  P('where D is deadline pressure, H vehicle health, E energy deficit at arrival, C congestion, L loading-bay uncertainty and S driving-safety pattern. R is shown in **points per cause** so the dispatcher sees exactly why a delivery is at risk. If an input is missing the state is marked provisional rather than guessed, and alerts open only after 30 seconds above threshold and resolve after 60 seconds below it, so nothing flaps.'),
  H2('3.2 Ranked recovery that passes hard constraints'),
  P('For deliveries at risk the transform generates recovery options: continue and wait, alternate route, alternate loading bay, charging stop, or handoff to another van. Every option is checked against hard constraints (energy reserve at arrival, vehicle health, van availability, bay fit and feed freshness). Infeasible options are shown with the reason they fail. Feasible options are ranked by the delivery\'s own lateness, then by **knock-on cost** to other deliveries (Domino View), then by extra distance and waiting.'),
  H2('3.3 A closed loop through the stream'),
  P('When the dispatcher presses **Approve**, the decision is not applied by the app. It is published to Kafka as an `action.review` event carrying the state version it was based on. The transform re-decides with the decision included; stale approvals are refused with a conflict, infeasible ones are rejected, and every request is idempotent.'),
  H2('3.4 Evidence for everyone around the trip'),
  P('Stage F of the transform decides which party must hear about each change and publishes a `partner.request` on the workflow topic: the charge-point operator, the dealer workshop, the insurer, the shipper, the customer chat, the ward control room and the e-way bill desk. Each sandbox partner is its own consumer group; their replies (slot confirmed, van booked, safe-drop chosen, road closed) flow back through Condense and change the next decision.'),
  H2('3.5 Measured and provable outcomes'),
  P('Every approved decision is compared with "continue and wait" and recorded in the Impact Scorecard: late minutes avoided, ₹ penalties avoided, kg CO₂ avoided and failed first attempts prevented. Alerts and partner requests are hashed and sealed into chained Merkle checkpoints by a notary transform, so any later change is detectable.'),

  H1('4. Why FleetPulse Is Unique'),
  ...T(['Typical fleet tools', 'FleetPulse'], [
    ['Many alerts, one per system', '**One decision per delivery**, fused from every signal'],
    ['Black-box scores', '**Explained in points per cause**, provisional when data is missing'],
    ['Suggestions that may not work', '**Only options that pass hard constraints**, with the reason others fail'],
    ['Fix one delivery, break another', '**Domino View** prices the knock-on cost on other deliveries'],
    ['Logic in a backend database', '**Decided in the stream**, inside Condense transforms; the app only displays'],
    ['Partners informed by phone', '**Fan-out** to seven partner consumer groups who reply through the stream'],
    ['No proof of impact', '**Measured against doing nothing** and **sealed** in a tamper-evident chain'],
    ['Failed first attempts discovered at the door', '**First-Attempt Guard** asks the customer before the van arrives'],
  ], [4, 6]),
  P('Three ideas set FleetPulse apart. First, the decision is made **inside the stream** rather than in an application database, which keeps it real-time, replayable and observable. Second, it is **honest by design**: every number is explained, every simulated value is labelled, and the header always states where decisions are computed. Third, it treats a delivery as an **ecosystem event**: the same stream that informs the dispatcher also informs and listens to every company around the trip.'),

  H1('5. How We Solved It: The Decision Loop'),
  N('A van publishes GPS, CAN health and EV battery readings; road, bay, charger, weather and tide feeds publish to the raw input topics.'),
  N('**Stage A (ingest)** reads the four raw topics; **stage B (validate and geofence)** rejects malformed or out-of-region records to the dead-letter topic with a reason code.'),
  N('**Stage C (enrich)** joins each record with reference data; **stage D (window and correlate)** builds rolling windows: multi-vehicle congestion, sustained temperature, charger reliability.'),
  N('**Stage E (risk, constraints, recovery)** computes R, the ETA and its window, ranked feasible options, Domino knock-on cost and the First-Attempt Guard.'),
  N('**Stage F (route)** publishes the trip state, opens or resolves alerts and fans `partner.request` records out to the partners who must know.'),
  N('The dispatcher sees DL-17 at the top of Dispatch with its reasons and options, and approves the handoff to EV-02.'),
  N('The approval returns to Kafka as `action.review`; Condense re-decides; DL-17 is now on time and the alert resolves.'),
  N('Partners reply through the stream, the notary seals the decisions, and Insights records the measured impact.'),
  Callout('Canonical scenario: DL-17 on EV-07, promised 10:40, recovered by a handoff to EV-02 and delivered on time. Every figure on screen is computed live from the stream.'),

  H1('6. System Architecture'),
  ...Figure('architecture.png', 'Figure 1. FleetPulse architecture: sources → Condense-managed Kafka → Condense connectors and transforms → outputs → backend → persona apps and partners.'),
  ...T(['Layer', 'Components', 'Responsibility'], [
    ['Sources', 'Two Condense Data Simulators, `open-meteo-feed` (live rain, air quality, tide), seeded fleet generator, driver and customer apps', 'Publish raw events to `raw.vehicle`, `raw.ops`, `raw.infra`, `raw.context`'],
    ['Streaming backbone', 'Condense-managed Kafka (SASL/SCRAM), 9 topics with prefix `outliers_`', 'Durable, ordered transport; consumer groups per application'],
    ['Decision layer (Condense)', '`fleetpulse-processor`, `pulse-city`, `fleetpulse-quality`, `fleetpulse-notary`', 'All detection, scoring, constraint checks, routing, data quality and sealing'],
    ['Outputs', '`partner-gateway` custom output connector; `state`, `alerts`, `workflow`, `rejected`, `ml` topics', 'Deliver decisions and partner requests (HTTPS webhooks with idempotency keys)'],
    ['Application backend', 'FastAPI, SQLAlchemy projector, WebSocket hub, ML second opinion, copilot', 'Consumes outputs, stores projections, serves REST and live updates; records commands'],
    ['Experience layer', 'React 19, Vite, MapLibre GL, deck.gl, three.js', 'Persona apps, partner sandboxes, pipeline canvas, X-Ray, Theatre'],
  ], [2.2, 4.3, 3.5]),
  P('The backend never decides. It consumes what Condense publishes, projects it for the screens and records human commands as events. If the shared cluster is unreachable, the identical transform code runs in-process as a labelled failover, so the screens never go blank and never pretend.'),

  H1('7. Condense and Kafka'),
  H2('7.1 Why Condense'),
  P('Condense runs our own stream applications next to managed Kafka, so the decision logic lives where the data flows: versioned, deployed as connectors, observable in the console, and scalable without us operating brokers. We used Condense for ingestion (Data Simulators and a custom input), processing (four custom transforms) and routing and output (a custom output connector), exactly as the rules require.'),
  H2('7.2 The pipeline in the Condense workspace'),
  ...Figure('condense-pipeline.jpg', 'Figure 2. Condense → Pipelines: 8 services, all Running, 0 errors.', 520),
  ...T(['Connector', 'Type', 'Role'], [
    ['`probe-telematics`, `fleet-sim-2`', 'Prebuilt Data Simulators (input)', 'Telematics traffic into `raw.vehicle.v1`; stage B adapts its schema and geofences it to Mumbai'],
    ['`open-meteo-feed`', 'Custom input connector', 'Live rain, air quality and tide into `raw.context.v1`'],
    ['`fleetpulse-processor`', 'Custom transform', 'Stages A–F: ingest, validate, enrich, window and correlate, risk + constraints + recovery, route and fan out'],
    ['`pulse-city`', 'Custom transform', 'Flood risk (tide + rain + crawling vans), Cargo Shield, heat and duty welfare, Golden-Hour crash response'],
    ['`fleetpulse-quality`', 'Custom transform', 'Turns the dead-letter topic into source health scores and schema-drift alerts'],
    ['`fleetpulse-notary`', 'Custom transform', 'SHA-256 leaves sealed into chained Merkle checkpoints'],
    ['`partner-gateway`', 'Custom output connector', 'Partner requests to HTTPS webhooks with idempotency keys and retries'],
  ], [3, 2.4, 4.6]),
  ...Figure('condense-processor.jpg', 'Figure 3. fleetpulse-processor running in Condense at its 250m CPU request.', 520),
  H2('7.3 Kafka topics and consumer groups'),
  ...T(['Topic', 'Produced by → consumed by'], [
    ['`raw.vehicle.v1`', 'Simulators, generator, driver app → processor, pulse-city'],
    ['`raw.ops.v1`', 'Delivery plans, dispatcher approvals, partner replies → processor'],
    ['`raw.infra.v1`', 'Roads, bays, chargers, charging sessions → processor'],
    ['`raw.context.v1`', 'open-meteo-feed (weather, air, tide) → processor, pulse-city'],
    ['`state.v1`', 'Trip states and `pipeline.metrics` → app, quality, notary'],
    ['`alerts.v1`', 'Opened/resolved alerts, flood risk, security, welfare → app, notary'],
    ['`workflow.v1`', '`partner.request` fan-out, agent turns → partner consumer groups, gateway'],
    ['`rejected.v1`', 'Dead letters with reason codes → quality transform'],
    ['`ml.v1`', 'ML second-opinion predictions → consumers'],
  ], [3, 7]),
  P('Only nine of the ten allowed topics are used; one is kept spare. New capabilities add **event types**, never topics. Every consumer group uses the team prefix (`outliers_processor-v1`, `outliers_pulse-city-v1`, `outliers_quality-v1`, `outliers_notary-v1`, `outliers_partner-gateway-v1` and one per partner sandbox).'),
  H2('7.4 Using the shared cluster responsibly'),
  B('**Change suppression and batch coalescing:** each poll recomputes every affected trip once, and a state is published only when something material changes (plus a 30-second heartbeat): 0.33 outputs per input instead of 2.85.'),
  B('**Right-sized resources:** Condense observability showed the processor pinned at its 50m CPU limit; at 250m the lag drains to zero.'),
  B('**Resilient clients:** idempotent lz4 producers, bounded reconnect backoff, commits only after outputs are flushed, event-ID de-duplication on replay.'),
  B('**Honest runtime:** every transform publishes `pipeline.metrics` with `runtime: condense`; the app header shows Condense · live only when that is true.'),

  H1('8. Personas and Their Apps'),
  ...T(['Persona', 'App', 'What they do there'], [
    ['Operations supervisor', 'Command `/command`', 'One inbox of every open issue across domains, with the action that resolves it'],
    ['Dispatcher (primary)', 'Dispatch `/ops`', 'Deliveries ranked by risk on the City Twin, why it changed, feasible options, Approve'],
    ['Driver', 'Driver PWA `/driver`', 'Next stop, navigation hand-off, handoffs, voice and hazard reports that return as events'],
    ['End customer', 'Tracking `/track`', 'Honest arrival window, privacy circle instead of exact position, reschedule or safe-drop'],
    ['Maintenance manager', 'Fleet `/fleet`', 'Health per van, time to critical, anomaly score, 3D vehicle twin'],
    ['Yard coordinator', 'Yard `/yard`', 'Dock plan, bay holds with conflict detection, Gantt of holds and inbound ETAs'],
    ['EV energy planner', 'Energy `/energy`, Exchange `/exchange`', 'Arrival charge vs reserve, Charger Truth, smart overnight plan, charge-slot exchange'],
    ['Safety reviewer', 'Safety `/safety`', 'Harsh-event patterns with context-fair driver scores; camera-justified brakes'],
    ['City control room', 'City `/city`', 'Live weather and air, tide-plus-rain flood risk, crowd-sensed hazards'],
    ['Operations lead', 'Insights `/insights`', 'On-time rate, causes, Impact Scorecard, model quality'],
    ['Platform / judges', 'Hub `/hub`, Flow `/flow`, X-Ray `/xray`, Quality `/quality`, Notary `/notary`', 'See the Condense pipeline working: topology, stages, data quality, tamper evidence'],
    ['Partner companies', 'Sandboxes `/c/*`, Theatre `/theatre`', 'Seven fictional companies receiving and answering requests through Condense'],
  ], [2.4, 2.8, 4.8]),
  ...Figure('ops.jpg', 'Figure 4. Dispatch: deliveries ranked by risk on the City Twin, explanation in points, ranked feasible options and Approve.'),
  ...Figure('hub.jpg', 'Figure 5. City at a glance: the Condense core lit by the transform\'s own metrics, beside live app instruments.'),

  H1('9. Features and Use Cases'),
  ...T(['Feature', 'Use case', 'How it works'], [
    ['Explainable risk', 'Priya sees DL-17 jump to the top with "deadline +34, health +18, energy +12 points"', 'Six-factor R in stage E, points per cause, provisional state, hysteresis'],
    ['Constraint-checked recovery', 'Only a handoff to a van with enough charge and clean health is offered', 'Options generated and checked against reserve, health, availability, bay fit, freshness'],
    ['Domino View', 'Taking the free bay would delay DL-57 by 6 min, so another fix ranks first', 'Knock-on minutes per option, used as a ranking tie-breaker'],
    ['First-Attempt Guard', 'The grocer\'s dock closes at 10:50; the customer is asked before arrival and picks safe-drop', 'Receiver profile + ETA window → explainable risk; pre-arrival request to customer chat'],
    ['Closed action loop', 'Approve is re-decided in Condense; a stale click gets a conflict, not a wrong action', '`action.review` on `raw.ops.v1`, versioned and idempotent'],
    ['Ecosystem fan-out', 'The charger operator holds a port, the dealer books a slot, the insurer gets an FNOL draft', '`partner.request` per party on `workflow.v1`; replies change the next decision'],
    ['Charger Truth', 'A charger that looks free but delivers 0 kW is excluded automatically', 'Rolling 24 h reliability per station from the fleet\'s own charging sessions'],
    ['Charge Exchange', 'Low-reserve vans bid for ports by need, not by who arrives first', 'Order book cleared inside the transform; priced by tariff × time of day × queue'],
    ['Flood risk (pulse-city)', 'LBS Marg is flagged 90 minutes before high tide meets heavy rain', 'F = 0.45 rain + 0.35 tide + 0.20 probe-speed collapse, with hysteresis'],
    ['Cargo Shield', 'A GPS jump of 5 km in 5 s raises a security alert for the insurer', 'Physics checks, stationary energy drain, night stops'],
    ['Golden-Hour response', 'A detected impact opens a corridor and an FNOL with the sealed telemetry window', 'Impact detection, nearest hospital, yield advisories (coordination only, simulated)'],
    ['Data quality', 'A malformed batch raises a schema-drift alert within seconds', '`fleetpulse-quality` turns dead letters into health scores and drift alerts'],
    ['Notary', 'Changing one digit in a sealed record breaks the Merkle root in the browser', 'SHA-256 leaves, chained Merkle checkpoints, WebCrypto verification'],
    ['Impact Scorecard', 'DL-17 delivered on time: late minutes, rupees and CO₂ avoided are recorded', 'Each decision vs "continue and wait", written to a hash-chained ledger'],
    ['Agent War Room', 'Five role agents argue one delivery from live evidence; a human approves', 'Each turn is `agent.turn` on Kafka; agents cannot act'],
    ['Pipeline canvas and X-Ray', 'Judges follow one record through every stage with its latency', 'Topology from each transform\'s metrics; stage funnel and record tape'],
    ['Copilot and voice', 'Drivers report a hazard by voice; dispatchers ask questions in Hinglish', 'Claude tool-runner when configured; offline intent engine otherwise'],
  ], [2.3, 4.2, 3.5]),
  ...Figure('flow.jpg', 'Figure 6. Pipeline canvas: sources, topics, Condense transforms and consumer groups as a live graph.'),
  ...Figure('xray.jpg', 'Figure 7. X-Ray: the processor stage by stage, with suppression, dead letters and stage latency.'),
  ...Figure('theatre.jpg', 'Figure 8. Ecosystem Theatre: one incident, seven partner companies reacting through their own consumer groups.'),
  ...Figure('quality.jpg', 'Figure 9. Data quality: source health by error code, drift alerts and the one-click malformed-batch test.'),
  ...Figure('notary.jpg', 'Figure 10. Notary: Merkle-sealed checkpoints verified on the server and in the browser.'),
  ...Figure('insights.jpg', 'Figure 11. Insights: causes, risk landscape and the Impact Scorecard.'),

  H1('10. Technology Stack'),
  ...T(['Layer', 'Technology'], [
    ['Stream processing', 'Condense custom applications in Python 3.12, `confluent-kafka` (vendored official wheel), Condense Data Simulators, Condense-managed Kafka with SASL/SCRAM'],
    ['Backend', 'FastAPI, SQLAlchemy (SQLite or PostgreSQL), WebSocket fan-out, Pydantic settings'],
    ['Machine learning', 'scikit-learn HistGradientBoosting (ETA correction), MLP late classifier, IsolationForest (health anomalies); fastembed bge-small hybrid retrieval; optional Claude copilot'],
    ['Frontend', 'React 19, Vite, TypeScript, MapLibre GL, deck.gl, three.js / React Three Fiber, framer-motion'],
    ['Data and services', 'Seeded synthetic generator anchored to Mumbai; OSRM routing; OpenStreetMap / OpenFreeMap tiles; Open-Meteo weather, air quality and tide'],
    ['Quality', '89 automated tests, CI type-check and build, connector-budget check'],
  ], [2.5, 7.5]),

  H1('11. Data, Quality and Results'),
  H2('11.1 Data'),
  P('All vehicles, trips, roads, bays, chargers and messages are synthetic and generated from a fixed seed, so every run is reproducible. Live public data (weather, air quality and tide from Open-Meteo; routing from OSRM; map data from OpenStreetMap) is used under its licence with attribution. Vehicle plates are format-only placeholders and partner APIs are sandboxed.'),
  H2('11.2 Measured results'),
  ...T(['Measure', 'Result (simulator)'], [
    ['ETA error', '12.4 min GPS-only → 4.4 min rules → 3.4 min ML (600 held-out scenarios)'],
    ['Late-delivery prediction', 'F1 0.88, AUC 0.96'],
    ['Ingest to projection latency', 'p95 ≈ 11 ms'],
    ['Kafka efficiency', '80 % fewer state messages, 78 % fewer bytes; lag drains to 0 at 250m CPU'],
    ['Concurrency safety', 'A five-way bay race yields exactly one hold'],
    ['Tests', '89 automated tests covering canonical numbers, constraints, idempotency and every transform'],
  ], [3.5, 6.5]),

  H1('12. Rules Compliance'),
  ...T(['Rule', 'How FleetPulse meets it'], [
    ['§03 Run the pipeline on Condense', 'Ingestion, processing, routing and output all run in the Condense workspace'],
    ['§03 Solve a mobility problem for a defined user', 'Late deliveries, EV energy, chargers, flooding, crashes and fairness for a fleet dispatcher'],
    ['§03 Show real-time behaviour', 'Event-driven decisions in milliseconds; no batch path'],
    ['§03 / §14 Stay in a sandbox', 'Synthetic and licensed data only; partners fictional; nothing controls a real vehicle or infrastructure'],
    ['§07 Team prefix and ≤ 10 connectors', 'Every resource uses `outliers_`; 8 connectors deployed'],
    ['§07 Fair use of the shared cluster', 'Change suppression, bounded backoff, idempotent producers, no personal data'],
    ['§08 Built in the window, real history, AI disclosed', 'Backend and pipeline built 28–29 Nov 2026; granular commits; AI use disclosed'],
    ['§10 Submission contents', 'Public repository, MIT licence, README, architecture diagram, write-up, video'],
  ], [3.5, 6.5]),

  H1('13. Challenges, Limitations and Next Steps'),
  H2('13.1 Challenges we solved'),
  B('**No PyPI on Condense build servers:** every connector vendors the official Kafka client wheel and installs offline.'),
  B('**Resource caps:** 10 topics, 10 connectors and 5 drafts. We added event types instead of topics and kept two connectors spare.'),
  B('**Throughput on a shared cluster:** batch coalescing and change suppression cut output by 80 %.'),
  B('**Canvas edges for custom nodes:** Condense draws edges only for prebuilt connectors, so the `/flow` page draws the full topology from each transform\'s own metrics.'),
  H2('13.2 Limitations (honest)'),
  P('All fleet data is synthetic and partners are fictional sandbox companies. Money and CO₂ factors are illustrative and model metrics describe the simulator, not the real world. The crash response models coordination only; real emergencies go to 108 and 112. The web apps run locally rather than at a hosted URL, and the notary chain is not anchored outside Condense.'),
  H2('13.3 Next steps'),
  B('Real telematics and dashcam adapters through Condense connectors (CAN, OBD-II, MQTT).'),
  B('Driver Drive Mode and a 3D dashcam-moment reconstruction.'),
  B('External anchoring of notary roots and an urgent-alert filter on the reserved topic.'),
  B('A multi-city rollout with per-city reference data.'),

  H1('14. Reproducing the Demo'),
  N('Clone `github.com/SDP42/fleetpulse` and run `make demo`: it installs dependencies, runs the 89 tests and the build, then starts the API on port 8000 and the apps on port 5173 in local mode (no Kafka needed).', 'steps2'),
  N('Open `http://localhost:5173/hub`, then `/ops?trip=TR-09` to follow DL-17, `/theatre` to trigger an incident, and `/flow` and `/xray` to watch the pipeline.', 'steps2'),
  N('To consume decisions computed in Condense, put the Kafka values in a private `.env` with `FP_MODE=kafka`; the header then reads Condense · live.', 'steps2'),

  H1('15. Team and Declarations'),
  ...T(['Member', 'Team'], [['Swayam Panchal', 'Outliers'], ['Jeevesh Bodhani', 'Outliers'], ['Rishit Lahoti', 'Outliers']], [5, 5]),
  B('**Reused code:** a static control-room prototype prepared before the build window is disclosed in `frontend/REUSE.md` and retired; the backend, pipeline, generator, apps, tests and documentation were built during the window.'),
  B('**AI tools:** Claude Code assisted with code, Condense deployment steps and documentation; every change was verified with tests and live runs against Condense and Kafka. Details are in `docs/ai-disclosure.md`. No event credentials, other teams\' code or personal data were given to any AI tool.'),
  B('**Licences:** open-source libraries as listed in the repository; map data © OpenStreetMap contributors; weather, air quality and tide by Open-Meteo (CC BY 4.0); routing by OSRM. Project licence: MIT.'),
  B('**Data:** synthetic only; nothing is filed, charged, claimed or controlled in the real world.'),
];

const doc = new Document({
  creator: 'Team Outliers', title: 'FleetPulse — Configure 2026 Submission', description: 'FleetPulse submission document',
  styles: {
    default: { document: { run: { font: FONT, size: 24 }, paragraph: { alignment: AlignmentType.JUSTIFIED } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 34, bold: true, color: NAVY }, paragraph: { spacing: { before: 0, after: 220 }, keepNext: true, outlineLevel: 0,
          border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: VIOLET, space: 6 } } } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 28, bold: true, color: VIOLET }, paragraph: { spacing: { before: 260, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 24, bold: true, color: NAVY }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: { config: [
    { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 300 } } } },
      { level: 1, format: LevelFormat.BULLET, text: '◦', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1000, hanging: 300 } } } }] },
    { reference: 'steps2', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
    { reference: 'steps', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
  ] },
  sections: [
    { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } }, titlePage: true },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'FleetPulse · Team Outliers · Configure 2026', font: FONT, size: 18, color: GREY })] })] }),
        first: new Header({ children: [new Paragraph({ children: [] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], font: FONT, size: 18, color: GREY })] })] }),
        first: new Footer({ children: [new Paragraph({ children: [] })] }) },
      children: [...cover, ...body] },
  ],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(path.join(__dirname, 'FleetPulse-Submission.docx'), buf); console.log('written FleetPulse-Submission.docx'); });
