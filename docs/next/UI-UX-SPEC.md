# FleetPulse v2 · UI/UX design spec

> **Planning document.** Written during the build to decide what to make. Not everything here was built: see the README section *Built vs planned* for what actually runs.


The design spec for the coding agents. It's based on a walkthrough of the running app (Sat 28 Nov, 16:50 IST) at 1440×900 and 375×812. It extends `.impeccable/surfaces/persona-apps.md`; where they conflict, **this file wins** for v2 surfaces.

---

## 1. Audit of the current UI (what I saw, and the verdict)

| Screen | What works | What's broken / weak | Verdict |
|---|---|---|---|
| Landing `/` | 3D night city, strong headline, scroll-story, floating signal cards, preloader "100 · scoring delivery risk" | Nothing major | **Keep.** Only add an "Experiences" strip before the final CTA |
| `/hub` | Clear grouping (Run the operation / In the field) | Plain text list on a dark page; no live signal; the energy drops right after the 3D landing | **Redesign** → "City at a glance" launcher |
| `/command` | Inbox concept is right; evidence + resolve actions | **Map is a black void** with one blue line; markers overlap the left list; tabs row is crowded; the right panel is a wall of text | **Rebuild the map, simplify the layout** |
| `/ops` | Ranked risk list, +25 min late headline, factor bars, "why it changed", Approve | **Black-void map**; markers bleed over the right drawer; the drawer is long (needs collapsible sections); small type in the risk rows | **Fix the map + drawer hierarchy** |
| `/fleet` | Dense sortable table, health chips, twin panel | Twin panel is empty grey; the table is good but static-looking | Add live sparkline per row; render the 3D twin |
| `/energy` | Basemap works; SoC bars per van; KPI row | The map dominates without data on it (no chargers or vans drawn); KPI tiles look generic | Draw chargers (pillars) + arrival-SoC rings |
| `/city` | Basemap + vans + weather/AQI charts | Charts are generic; there's empty space in "Next 24 hours" | Feed City Twin; animate rain/flood |
| `/insights` | Good BI content | Empty "Collecting live points…" tiles; bar-only visuals | Seed history; add one hero chart |
| `/driver` (mobile) | Excellent bottom sheet, Navigate CTA, turn list | Top map area blank (no route/van) | Fix the map content |
| `/track` (mobile) | Honest window "10:53–10:58", stepper, privacy note | **Horizontal overflow** (text and tabs cut off); grey map | Fix the layout |
| Global header | App switcher, clock | **"Kafka · local failover" pill** reads as failure | Three-state honest pill (see §6) |

**Overall diagnosis.** The *information design* is good (decision-first, explainable). What's missing is **spatial drama and hierarchy**: maps that are alive, one hero element per screen, and motion that shows causality (event → Condense → effect). Everything currently has equal visual weight.

---

## 2. Design principles for v2

1. **One hero per screen.** Every screen has exactly one dominant element (map, wall, terminal, pipeline), with everything else subordinate.
2. **Show causality, not just state.** When something changes, animate *why*: a beam from the cause, a bar growing, a number rolling. A judge watching the video must *see* the stream doing work.
3. **The map is alive.** No screen has an empty map. Vans move with trails; risk glows; infrastructure has height.
4. **Decision first, evidence on demand** (keep the existing principle). Headline outcome → 3 reasons → options → Approve. The rest sits in collapsible "Evidence".
5. **Honest by design.** `SIMULATED`, `SANDBOX`, `LIVE`, `STALE` and `UNKNOWN` are first-class visual states, not footnotes.
6. **Many companies, one stream.** Clones look like *different products* (own light palette, own type accent), but they share layout primitives so they're quick to build.
7. **Readable from a 1080p video.** Minimum 13 px body in operator screens, 16 px for anything that's a "money number"; keep contrast at AA or better.

---

## 3. Design system (tokens)

Keep the existing tokens; add the missing ones.

```css
/* Control-room (dark) — existing */
--ground:#0b1118; --panel:#111a24; --panel-2:#16212d; --hairline:#1e2a37; --ink:#e8eef3; --ink-2:#9fb0c0; --ink-3:#6b7d8f;
--live:#3ee6c1;   /* healthy / live */
--warn:#ffb020;   /* at risk */
--crit:#ff5468;   /* critical */
--sel:#6cb6ff;    /* selection */
/* NEW */
--condense:#8b7bff;   /* anything that happened INSIDE Condense (pipeline beams, stage chips, "computed by Condense" tags) */
--sim:#c0a6ff1a;      /* simulated-data wash, used on "SIMULATED" ribbons */
--glass: rgba(17,26,36,.72); --glass-blur: 14px;   /* floating panels over maps */
--elev-1: 0 1px 0 #ffffff08 inset, 0 8px 24px #00000059;
--elev-2: 0 1px 0 #ffffff0d inset, 0 18px 48px #00000080;
--radius-s:8px; --radius-m:12px; --radius-l:18px;
/* Field (light) — existing */
--f-ground:#f4f6f8; --f-ink:#0d1720; --f-accent:#00897b;
```

**Topic colours** (used consistently in X-Ray, Theatre beams and the raw feed): `raw.vehicle #6cb6ff` · `raw.ops #ffb020` · `raw.infra #3ee6c1` · `raw.context #7dd3fc` · `state #e8eef3` · `alerts #ff5468` · `workflow #8b7bff` · `ml #f472b6` · `rejected #ff5468 dashed`.

**Typography:** keep the system UI sans. Use tabular numerals everywhere numbers change (`font-variant-numeric: tabular-nums`). Add a display size for money numbers: `--t-hero: 600 44px/1 var(--sans)`, plus a `--t-kpi: 600 28px/1.1`. Mono only for IDs, offsets and JSON.

**Motion:** standard 180 ms `cubic-bezier(.2,.8,.2,1)`; data transitions 600 ms; camera flights 1.2–1.8 s; beams 700 ms travel with 300 ms fade. Respect `prefers-reduced-motion` (beams become a pulse; orbit off).

**Core components (build once, in `landing/src/apps/ui/`):**
- `GlassPanel`: floating panel over the map (blur, elev-2, collapsible header).
- `KpiTicker`: rolling number + delta chip + sparkline (40×16).
- `RiskBadge`: score + band colour + trend arrow.
- `FactorBars`: six bars D/H/E/C/L/S with point values; animates to new values; hover shows the reason code.
- `EvidenceChip`: event-id pill → opens the X-Ray inspector at that event.
- `CondenseTag`: tiny violet tag "computed in Condense · stage E · 3 ms".
- `StateRibbon`: LIVE / STALE / UNKNOWN / SIMULATED / SANDBOX.
- `Beam`: SVG path with an animated dash + head dot, coloured by topic (used by Theatre and X-Ray).
- `CommandPalette` (⌘K).
- `Toast` stack (bottom-left) for "Condense recomputed DL-17: +18 pts".

Before writing any chart, follow the repo's validated chart kit (`charts.tsx`) and keep one chart grammar across the app.

---

## 4. Information architecture

```
/                 Landing (unchanged) ──► Launch
/hub              City at a glance (new launcher)
  Operate         /command  /ops  /yard  /energy  /fleet  /safety  /insights
  Field           /driver  /track
  City & public   /city  /c/wardroom  /c/lifeline
  Ecosystem       /c/voltgrid  /c/servicebay  /c/shieldsure  /c/quickkart  /c/pulsechat  /c/fleetfin  /c/eway
  Experiences     /theatre  /xray  /exchange  /warroom
```
Global header: brand · app switcher (grouped as above) · ⌘K search · the Condense status pill · clock (IST, sim clock when simulated) · Ask (copilot).

---

## 5. Screen specs (wireframes)

### 5.1 `/hub`: City at a glance
```
┌───────────────────────────────────────────────────────────────────────────────┐
│ header                                                                         │
├──────────────────────────────────────┬────────────────────────────────────────┤
│                                      │ 41 vans · 27 deliveries · 3 at risk    │
│   LIVE MINI CITY TWIN (pitched 45°,  │ ┌──────────┐┌──────────┐┌──────────┐   │
│   slow orbit, trails, risk hexes)    │ │Command  ↗││Dispatch ↗││Energy   ↗│   │
│                                      │ │ 19 open  ││ 3 late   ││ 1 <res.  │   │
│   caption: "Every tile on the right  │ │ ▁▂▅▇▅    ││ ▁▃▂▅▇    ││ ▇▅▃▂▁    │   │
│   reads this same Condense stream"   │ └──────────┘└──────────┘└──────────┘   │
│                                      │ Field · City · Ecosystem (clone logos) │
│                                      │ EXPERIENCES  [Theatre] [X-Ray]         │
│                                      │              [Exchange] [War Room]     │
└──────────────────────────────────────┴────────────────────────────────────────┘
```
Each tile: icon, persona, one live KPI with ticker, a 40 px sparkline, and a "what you do here" line. Experiences are large cards with a looping 3-second animated preview (CSS/SVG, not video).

### 5.2 `/ops`: Dispatch (hero = City Twin)
```
┌─header────────────────────────────────────────────────────────────────────────┐
│┌─Risk rail (glass, 320px)─┐                              ┌─Trip drawer (glass, 400px)─┐
││ 27 active · 1 at risk    │                              │ DL-40 · EV-31   +25 min    │
││ [61] DL-40 EV-11  +25    │      CITY TWIN (full bleed)  │ ETA 10:45 · due 10:20      │
││ [53] DL-17 EV-07  +14    │   trails · hexes · chargers  │ ▸ Why (3 reasons, pts)     │
││ ...                      │   selected route + 2 alts    │ ▸ Options (ranked)         │
││ filters: hub · band      │   (scored, coloured)         │   #1 Reassign → EV-26 ✓    │
│└──────────────────────────┘                              │     [Approve]              │
│  legend · layer toggles (bottom-left)   timeline scrubber│ ▸ Evidence (collapsed)     │
└───────────────────────────────────────────────────────────┴────────────────────────────┘
```
Rules: markers live *inside* the map canvas (deck.gl), so overflow is impossible. The drawer's sections are collapsible, and "Why" is open by default. The Approve button is sticky at the drawer bottom. When the selected trip changes, the camera flies and the factor bars animate.

### 5.3 `/command`: one inbox, one map
Left: an issue inbox (cards with domain icon, severity, age, one-line cause). Centre: City Twin with the selected issue's geometry highlighted. Right: the case thread (evidence → resolve actions). Collapse the 8 tabs into a **segmented control with 4 groups** (Live · Plans · Automation · Pipeline) plus an overflow menu.

### 5.4 `/theatre`: Ecosystem Theatre (16:9, recording-first)
```
┌───────────────┬───────────────┬───────────────┐
│ VoltGrid      │ ServiceBay    │ ShieldSure    │
├───────────────┼───────────────┼───────────────┤
│ QuickKart     │  CONDENSE ◉   │ PulseChat     │   ← centre: City Twin + violet Condense node
├───────────────┼───────────────┼───────────────┤
│ Ward War-Room │ Driver phone  │ Lifeline 108  │
└───────────────┴───────────────┴───────────────┘
 [▶ Trigger: EV-07 overheats]  timeline ribbon: ● raw.vehicle@1043 → ● state@2210 → ● workflow@331 …
```
Beams travel from the centre to each tile in topic colour. The receiving tile does a 600 ms "receive" flash (border glow in its brand colour) and its content updates. A latency chip appears on the beam ("+1.8 s"). Captions run along the bottom in demo mode.

### 5.5 `/xray`: Pipeline X-Ray
Left → right swimlane: **Sources** (generator, driver app, clones, Open-Meteo) → **Input topics** (4 pills with msg/s) → **Condense** (a violet frame titled with the workspace + transform names, containing stage panels A–F, each with in/out counts and p95 ms) → **Output topics** (5 pills) → **Consumer groups** (persona apps + clones with lag bars). Particles move along the paths; red particles drop into `rejected`. Clicking a particle opens an inspector drawer with a two-column JSON diff (raw | enriched) and the stage timeline. Top-right shows the honest status pill and a "Condense UI ↗" link.

### 5.6 `/exchange`: Charge Exchange (original terminal design)
Three columns. **Watchlist** (stations: name, live price ₹/kWh-slot, Δ, uptime score from the Charger Truth Layer, queue) | **Chart** (15-min candles + volume, an overlay of predicted demand, and the selected station's depth ladder underneath) | **Order ticket + My fleet orders** (auto-bids from vans with a reason: "EV-07 arrives 9% SoC, slack 6 min → bid ₹14.2"). A top strip shows the market state, fills/min, and "matched in Condense · pulse-exchange". Use the dark control-room palette with violet accents, so it's clearly not a broker clone.

### 5.7 `/warroom`: Agent War Room
A chat column (agents with distinct avatars and role colours), each message carrying evidence chips and an objection style (amber left border on the message card is fine *inside* a card). A right panel holds the live "proposal" card that mutates as agents agree, then shows the Approve/Reject buttons for the human. A bottom bar reads "Agents can't act. Approval goes through the dispatcher action loop."

### 5.8 Clone template (`/c/<name>`)
Light UI, one brand colour per clone, and a shared skeleton:
```
[Logo-mark (drawn SVG, fictional)  Brand name   ·  SANDBOX · synthetic ribbon        ⓘ consumer group · lag]
[Left nav: 3 items]  [Main: the clone's signature board]  [Right: Inbox of events from FleetPulse (live)]
```
Suggested brand colours: VoltGrid `#16a34a` · ServiceBay `#2563eb` · ShieldSure `#7c3aed` · QuickKart `#ea580c` · PulseChat `#0d9488` · Ward War-Room `#0f172a` + `#facc15` · Lifeline `#dc2626` · FleetFin `#0e7490` · eWay `#334155`. Each clone gets an original geometric SVG mark; no real logos.

### 5.9a Driver Drive Mode (moving) vs Stopped mode
```
MOVING (speed > 5 km/h)                 STOPPED
┌──────────────────────────┐            ┌──────────────────────────┐
│  ↱  200 m                │            │ map 55%  (route, van)    │
│  Left onto LBS Marg      │            ├──────────────────────────┤
│                          │            │ Next drop · DL-17        │
│  ETA 10:55   +16 min     │            │ [Navigate]  [Report]     │
│ ┌──────────────────────┐ │            │ Queued while driving (2):│
│ │ ⚠ Flood ahead · SEG-12│ │            │  • Handoff to EV-02 →    │
│ │   rerouting by voice  │ │            │    [Accept] [Call hub]   │
│ └──────────────────────┘ │            │ Safe moments today: 3 ✓  │
│ 🎙 "Say: report pothole" │            └──────────────────────────┘
└──────────────────────────┘
```
Moving: one card, ≥ 28 px primary text, no tappable targets except a full-width "Voice" button and SOS. All other content is hidden. Stopped: the full sheet, plus a "Queued while driving" list. The transition animates over 300 ms. Night auto-dims to `#05080c` with an amber accent.

### 5.9b Dashcam Moment (3D reconstruction): Safety page, ShieldSure, Theatre
A three.js scene (≈ 480×270 card, expandable to full screen) rebuilt from the vision + CAN events in a ±10 s window:
- Low-poly road with lane lines, our van (mint), the other actor (amber: car / 2-wheeler / pedestrian), and bounding boxes with labels + confidence.
- Timeline scrubber under it, with tracks: speed, brake pressure, TTC, and detection events as dots.
- Verdict chip: **"Justified brake: cut-in detected 1.4 s before"** or "Coaching: following distance 0.9 s".
- `SIMULATED · reconstructed from event data · no video` ribbon.
- Camera presets: Driver view, Top-down, Chase. Auto-plays once in demo mode.

### 5.9 Mobile (driver, track, clones)
375 px first. No horizontal scroll ever (`overflow-x: clip` on root, scrolling chip strips with scroll-snap). The driver map takes the top 55–60 % and follows heading; the bottom sheet has three snap points. Tracking shows a privacy circle, not the exact position.

---

## 6. The Condense status pill (exact behaviour)

| State | Condition | Look |
|---|---|---|
| `Condense · live` | Transform output consumed ≤10 s ago | violet dot, pulsing; tooltip: workspace, transform version, last offset |
| `Condense · degraded` | Outputs 10–60 s old, or consumer lag > 1,000 | amber dot; tooltip with the reason |
| `Local failover` | Shared cluster unreachable; in-process runner active | grey dot + "same processor code, running locally; rules §07 resilience" |

Clicking the pill opens `/xray`.

---

## 7. Demo / recording mode (`?demo=1`)
Hide the cursor after 1 s idle. Captions bar (bottom, 18 px, glass). Auto camera paths. Deterministic seed. A "beat" indicator (1/8…). Keyboard: `→` next beat, `R` restart, `T` trigger scenario. All experiences should look right at **1920×1080 and 1440×900**.

---

## 8. Acceptance checklist (per screen)
- [ ] No empty, black or grey map; no element overflows its container at 1440 and 375.
- [ ] One clear hero; you can tell what the screen is for in 5 seconds.
- [ ] Every changing number rolls; every changed bar animates.
- [ ] Every number links to its evidence (chip → X-Ray).
- [ ] Honest ribbons are present where data is simulated or sandboxed.
- [ ] `prefers-reduced-motion` works.
- [ ] Lighthouse accessibility ≥ 90 on `/hub`, `/ops`, `/track`.
