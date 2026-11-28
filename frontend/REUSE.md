# Frontend reuse disclosure

Per Configure 2026 Official Rules §8 ("Frontend work can be reused, as long as you say so"):

- The static dispatcher UI in this folder (HTML/CSS/vanilla JS modules and the images in `assets/`)
  was prepared by our team **before** the build window opened, as a design prototype of the ten
  FleetPulse screens. It contained no backend, Kafka client, topics or Condense pipeline.
- It was produced with AI coding assistance (OpenAI Codex) from our own design specification.
- Illustrations in `assets/` were generated for the design study; the Tata Ace preview image is from
  "TATA ACE MODEL" by ppetrickshiv on Sketchfab, licensed CC BY 4.0.
- All backend, pipeline, Condense transform, generator, live data wiring and AI services in this
  repository were written during the 48-hour window (28–29 Nov 2026) — see commit history.
