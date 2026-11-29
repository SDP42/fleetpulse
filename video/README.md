# Demo video build (work in progress)

Story-driven 4:50 demo: problem → approach → why different → Condense/Kafka (1:41) → live app → why we win → close.

| File | What |
|---|---|
| `script.json` | 20 scenes: voiceover text, kind (`anim` = rendered here, `live` = screen recording of localhost route), durations |
| `anim.html` + `timing.js` | animated scenes as a `seek(t)` canvas page (open in a browser to preview) |
| `render.mjs` | `node render.mjs anim.html out_anim.mp4 30 2 8` renders the animated scenes (uses installed Chrome) |
| `console/c1-c6.png` | real Condense console stills (broker address masked) |

**Remaining steps**
1. Voiceover: `say -v Samantha -r 182 -o vo/<id>.aiff "<say text>"` for every scene in `script.json`.
2. Record the `live` scenes (s08–s17) at 1920×1080 from `http://localhost:5173` with the backend in `FP_MODE=kafka`
   (`FP_SIM_SPEED=1`), each clip as long as its `dur`.
3. Compose with ffmpeg: cut `out_anim.mp4` by `timing.js`, `xfade` 0.5 s between all 20 segments, overlay VO at
   segment start + 0.35 s, captions as PNG overlays, quiet music bed ducked under the VO, `loudnorm` to −16 LUFS.
