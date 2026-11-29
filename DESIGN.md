---
name: FleetPulse
description: Glass-cockpit instrument panel for real-time fleet disruption intelligence.
colors:
  ground: "#0a0d10"
  bezel: "#12171c"
  bezel-2: "#181e24"
  bezel-3: "#1f262d"
  hairline: "#222a32"
  hairline-2: "#2e3740"
  bone: "#e6e9e4"
  ink-2: "#aab2b9"
  ink-3: "#7c858d"
  ink-4: "#5f6870"
  normal-green: "#4fd18b"
  select-cyan: "#4cc9f0"
  route-magenta: "#e05ad6"
  caution-amber: "#f2a93b"
  warning-red: "#f0524f"
  condense-steel: "#9fb0bf"
  field-ground: "#eceeeb"
  field-panel: "#f8f9f7"
  field-ink: "#111518"
typography:
  display:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(48px, 6.4vw, 92px)"
    fontWeight: 600
    lineHeight: 0.98
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(34px, 4.4vw, 60px)"
    fontWeight: 600
    lineHeight: 1.02
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0.002em"
  label:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "10.5px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.08em"
  readout:
    fontFamily: "B612, ui-monospace, monospace"
    fontSize: "26px"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  annunciator:
    fontFamily: "B612 Mono, ui-monospace, monospace"
    fontSize: "10.5px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.06em"
rounded:
  tag: "2px"
  control: "6px"
  panel: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.normal-green}"
    textColor: "#06170e"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 13px"
    height: "34px"
  button-secondary:
    backgroundColor: "{colors.bezel-2}"
    textColor: "{colors.bone}"
    rounded: "{rounded.control}"
    padding: "0 13px"
    height: "34px"
  chip:
    backgroundColor: "{colors.bezel-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.tag}"
    padding: "0 7px"
    height: "22px"
  panel:
    backgroundColor: "{colors.bezel}"
    textColor: "{colors.bone}"
    rounded: "{rounded.panel}"
    padding: "14px 16px"
  annunciator-live:
    backgroundColor: "{colors.bezel}"
    textColor: "{colors.normal-green}"
    typography: "{typography.annunciator}"
    rounded: "{rounded.tag}"
    height: "24px"
---

# Design System: FleetPulse

## Overview

**Creative North Star: "The Glass Cockpit"**

FleetPulse is a dispatcher's flight deck. A modern airliner's displays are calm because every mark is calibrated and every colour has exactly one meaning; the same discipline governs every FleetPulse surface, from the control-room apps to the landing page. Graphite instrument bezels sit on a near-black ground, numbers are set in Airbus's B612 cockpit face, words in Barlow (a grotesk modelled on highway signage, since the road is this product's home), and nothing glows.

Density follows the task: the Command and Dispatch consoles are packed, the hub and landing breathe. 3D exists where it carries real data (the machined Condense instrument on /hub, the lit night city on /, the vehicle twin on /fleet), rendered with physically based materials and studio light, never bloom.

**Key Characteristics:**
- Colour is a role, never decoration (EICAS discipline).
- Every figure, ID, time and measurement is B612 with tabular digits.
- Instruments, not widgets: graduated scales, gauges with ticks and a needle, monotone trend traces with a baseline.
- State reads by line form as well as hue: solid live, dashed stale, hollow provisional.
- One radius family (2 / 6 / 8 px) and one bezel depth everywhere.

## Colors

### Primary
- **Normal Green** (#4fd18b): live, healthy, on time, the primary action.
- **Select Cyan** (#4cc9f0): selection, user input, focus rings, the thing under your hand.
- **Route Magenta** (#e05ad6): the active route and the active plan (recommended recovery). Nothing else is magenta.

### Secondary
- **Caution Amber** (#f2a93b): at risk, stale, degraded.
- **Warning Red** (#f0524f): urgent, failed, rejected.
- **Condense Steel** (#9fb0bf): anything computed inside the Condense transform.

### Neutral
- **Ground** (#0a0d10), **Bezel** (#12171c, #181e24, #1f262d), **Hairline** (#222a32, #2e3740).
- **Bone** (#e6e9e4) for information, stepping down through #aab2b9, #7c858d and #5f6870 for secondary text.
- Field regime for driver and customer apps in daylight: ground #eceeeb, panel #f8f9f7, ink #111518, roles darkened for sunlight (green #11804a, amber #a8620a, red #c22f2c, cyan #0b6f99, magenta #a8239f).

### Named Rules
**The One Meaning Rule.** A hue appears only when it carries its role. A chart series, a decorative accent or a brand flourish never borrows a role colour.

**The Line Form Rule.** Colour is never the only carrier of state: stale annunciators go dashed, provisional values go hollow or striped, unknown factors show a dashed track and "n/a".

## Typography

**Words:** Barlow 400/500/600/700, self-hosted. **Figures:** B612 400/700 (proportional, equal-width digits). **Fixed-width code and annunciators:** B612 Mono.

### Hierarchy
- **Display** (600, clamp 48 to 92px, -0.03em): landing hero only.
- **Headline** (600, clamp 34 to 60px, -0.025em): landing section heads.
- **Title** (600, 22px): app page titles.
- **Body** (400, 14px apps, 16 to 17px landing, 1.45 to 1.6 line height, 54 to 70ch measure).
- **Label** (600, 10.5px, 0.08em, uppercase): table heads and panel section labels inside dense consoles.
- **Readout** (B612 400, 24 to 30px): KPIs, risk, ETAs.

### Named Rules
**The Instrument Face Rule.** If it is a number, an ID, a time or a unit, it is B612. Prose never is.

## Layout

A 4px grid. Apps: 48px instrument strip, 20 to 22px page padding, 10 to 16px gaps between bezels. Landing: 6vw side margins, sections at full viewport height, split compositions (copy left, instrument right). Maps fill their panels edge to edge. Responsive from 375px: grids collapse to one column, the strip drops the sim clock first below 460px.

## Elevation & Depth

Two levels only, both hairline plus a soft offset shadow, never a halo.

### Shadow Vocabulary
- **Bezel** (`inset 0 1px 0 rgb(255 255 255 / .045), 0 1px 0 rgb(0 0 0 / .5), 0 10px 24px -12px rgb(0 0 0 / .7)`): every panel and card.
- **Float** (`inset 0 1px 0 rgb(255 255 255 / .06), 0 2px 4px rgb(0 0 0 / .35), 0 24px 48px -20px rgb(0 0 0 / .8)`): overlays on maps, menus, palette, assistant, landing instruments.

### Named Rules
**The No Glow Rule.** No outer glows, no bloom, no gradient text, no decorative blur. Light comes from the scene (PBR materials, light-formers), not from CSS halos.

## Shapes

2px for tags, annunciators and bar tracks; 6px for controls; 8px for panels. Field apps keep native bottom-sheet corners on phones.

## Components

### Buttons
Primary: green face with a 1px darker keyline and a faint top highlight; secondary: bezel face. 34px in apps, 40 to 48px on the landing. Press moves 1px down. One label per intent ("Open the control room").

### Chips
2px tags with a role-tinted border and 8% fill. The pipeline status is an annunciator: B612 Mono caps, a square lamp, solid when live, dashed when degraded, hollow when local.

### Cards / Containers
Opaque bezels (no blur). Hub tiles add a React Bits spotlight at 7% intensity that follows the pointer.

### Navigation
The instrument strip: brand mark, persona switcher, command palette key, assistant, annunciator, live dot, sim clock in B612.

### Signature Components
- **Odometer readout** (React Bits CountUp, roll mode): digit columns spring to new values.
- **Arc gauge**: 240 degree sweep, ticks every 5, majors every 25, band arcs, sprung needle.
- **Graduated bar scale**: 6px track with ticks every 10 %.
- **Vehicle symbol**: heading chevron inside a risk ring whose diameter follows a fixed 0 to 100 magnitude ramp, with a data tag on a leader line.
- **Condense instrument** (/hub): six anodised stage modules with silk-screened legends and status lamps driven by pipeline.metrics, a glass conduit, steel feeder lines, records as solid capsules in topic colours.

## Do's and Don'ts

### Do:
- **Do** use a role colour only for its role, and pair it with a line form.
- **Do** set every figure in B612 with tabular digits.
- **Do** keep 3D physically lit and data-driven, behind a guard that keeps the page alive without WebGL.
- **Do** label synthetic and sample data as such (SIMULATED, SANDBOX, SAMPLE).

### Don't:
- **Don't** add glows, bloom, gradient text, glass blur, custom cursors or preloaders.
- **Don't** put a kicker or eyebrow label above a heading, or number sections.
- **Don't** use a coloured side stripe on cards, rows, toasts or alerts.
- **Don't** use em-dashes in visible copy; unknown values read "--" or "n/a".
