# Ecosystem Theatre (`/theatre`)

**What it shows.** One screen for the video: the live City Twin with a violet **Condense** node in the centre and
eight tiles around it, one per party (VoltGrid, ServiceBay, ShieldSure, QuickKart, PulseChat, Ward War-Room,
eWay Sandbox and the EV-07 driver).

- **Beams.** When a clone receives a `partner.request` routed by the transform (stage F → `workflow.v1`), a violet beam
  travels from the centre to its tile and the tile flashes in its brand colour. When the clone replies, an amber beam
  (`raw.ops.v1`) travels back.
- **Latency chips** ("+0.2 s") are measured: the transform's emit time to arrival in this browser. Records replayed
  from the socket buffer when the page connects update the tiles but are not animated or timed as live.
- **Trigger: EV-07 overheats on SEG-12** uses the Scenario Lab to inject a battery temperature spike, three harsh
  brakes and a flood at LBS Marg. Measured on the simulator (28 Nov): ServiceBay, ShieldSure, Ward War-Room, VoltGrid,
  QuickKart and PulseChat each received their record within 0.1–2.3 s of the click.
- The **ribbon** lists the latest records with topic colour and latency. Every tile links to its clone.

Honesty: the `SIMULATED` ribbon and the pipeline status pill are always on screen; partners are fictional sandbox clones.
Layout targets 1920×1080 and 1440×900 and stacks on narrow screens. Reduced motion stops the pulse and beams.
