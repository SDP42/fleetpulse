"""Compose the demo video: animated scenes + live localhost clips, captions, chapter chips, VO, ducked music.
   python3 compose.py            → out/fleetpulse-demo.mp4
Slot for every scene = its voiceover + 1.1 s (VO starts 0.35 s in). Segments are joined with 0.5 s cross-fades.
"""
import json, math, os, re, subprocess, wave, struct, random

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
XF = 0.5          # cross-fade length
LEAD = 0.35       # VO starts this long into its slot
FPS = 30
os.makedirs("out/seg", exist_ok=True)
os.makedirs("out/ov", exist_ok=True)

def sh(args):
    subprocess.run(args, check=True)

def dur(f):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))

scenes = json.load(open("script.json"))
timing = {s["id"]: s for s in json.loads(re.sub(r"^window\.SCENES=|;\s*$", "", open("timing.js").read().strip()))}
CHIPS = {"s08": ("Stream flow", "/flow · topology from each transform's own metrics"),
         "s09": ("Pipeline X-Ray", "/xray · stage by stage, live"),
         "s10": ("Dispatch", "/ops · DL-17 on EV-07 · Approve → Condense"),
         "s11": ("Ecosystem Theatre", "/theatre · 7 partner consumer groups"),
         "s12": ("City", "/city · pulse-city: tide + rain + probes"),
         "s13": ("Energy · Exchange", "/energy → /exchange"),
         "s14": ("Data quality", "/quality · inject malformed batch"),
         "s15": ("Notary", "/notary · Merkle tamper drill"),
         "s16": ("Insights", "/insights · impact vs doing nothing"),
         "s17": ("War Room", "/warroom · agents advise, a human decides")}

ACTS = {"s02": ("ACT 1", "The problem"), "s03": ("ACT 2", "The insight"), "s05": ("ACT 3", "The engine: Condense + Kafka"),
        "s08": ("ACT 4", "Live demo"), "s17b": ("ACT 5", "The proof"), "s18": ("THE ASK", "Ready for real fleets")}
# ---------------------------------------------------------------- overlays (captions + chips + act cards)
overlays, plan = [], []
for i, s in enumerate(scenes):
    vo = f"vo2/{s['id']}.mp3"; d_vo = dur(vo); slot = d_vo + 1.1
    sent = [x.strip() for x in re.split(r"(?<=[.!?])\s+", s["say"]) if x.strip()]
    words = [max(1, len(x.split())) for x in sent]; tot = sum(words)
    t = LEAD; caps = []
    for k, (x, w) in enumerate(zip(sent, words)):
        d = d_vo * w / tot
        f = f"out/ov/{s['id']}_c{k}.png"
        # long sentences are split in two caption cards so text stays readable
        if len(x) > 120:
            mid = len(x.split()) // 2; parts = [" ".join(x.split()[:mid]), " ".join(x.split()[mid:])]
            for j, ptxt in enumerate(parts):
                fj = f"out/ov/{s['id']}_c{k}_{j}.png"; overlays.append({"file": fj, "kind": "cap", "text": ptxt})
                caps.append((fj, t + j * d / 2, t + (j + 1) * d / 2))
        else:
            overlays.append({"file": f, "kind": "cap", "text": x}); caps.append((f, t, t + d))
        t += d
    chip = None
    if s["id"] in CHIPS:
        chip = f"out/ov/{s['id']}_chip.png"
        overlays.append({"file": chip, "kind": "chip", "text": CHIPS[s["id"]][0], "sub": CHIPS[s["id"]][1]})
    act = None
    if s["id"] in ACTS:
        act = f"out/ov/{s['id']}_act.png"
        overlays.append({"file": act, "kind": "act", "text": ACTS[s["id"]][1], "sub": ACTS[s["id"]][0]})
    plan.append({"id": s["id"], "kind": s["kind"], "slot": slot, "vo": vo, "caps": caps, "chip": chip, "act": act})
json.dump(overlays, open("out/overlays.json", "w"))
sh(["node", "captions.mjs", "out/overlays.json"])

# ---------------------------------------------------------------- segments
for p in plan:
    out = f"out/seg/{p['id']}.mp4"
    if p["kind"] == "anim":
        tm = timing[p["id"]]
        src = ["-ss", f"{tm['start']:.3f}", "-t", f"{p['slot']:.3f}", "-i", "out_anim_silent.mp4"]
        base = f"[0:v]fps={FPS},scale=1920:1080,tpad=stop_mode=clone:stop_duration=3,trim=duration={p['slot']:.3f},setpts=PTS-STARTPTS[b]"
    else:
        # the recorded page fills ~993 of 1080 px (grey band below): crop a top-centred 16:9 window
        meta = json.load(open(f"clips/{p['id']}.json"))
        src = ["-ss", f"{max(0, meta['ready'] - 0.1):.3f}", "-i", f"clips/{p['id']}.webm"]
        S = p["slot"]; dirx = 0.5 + (0.28 if plan.index(p) % 2 else -0.28)
        # slow camera: push in 8 % over the slot while panning gently left or right
        base = (f"[0:v]fps={FPS},crop=1764:992:78:0,scale=1920:1080,tpad=stop_mode=clone:stop_duration=4,trim=duration={S:.3f},setpts=PTS-STARTPTS,"
                f"scale=w='1920*(1+0.08*t/{S:.2f})':h=-2:eval=frame,crop=1920:1080:x='(iw-1920)*(0.5+({dirx:.2f}-0.5)*t/{S:.2f})':y='(ih-1080)*0.25',setsar=1[b]")
    ins, chain, last = [], [base], "b"
    n = 1
    for f, a, b in p["caps"]:
        ins += ["-loop", "1", "-t", f"{p['slot']:.3f}", "-i", f]
        chain.append(f"[{n}:v]format=rgba,fade=t=in:st={a:.2f}:d=0.22:alpha=1,fade=t=out:st={max(a + 0.3, b - 0.18):.2f}:d=0.18:alpha=1[c{n}]")
        chain.append(f"[{last}][c{n}]overlay=0:'18*max(0,1-(t-{a:.2f})/0.3)':enable='between(t,{a:.2f},{b:.2f})'[v{n}]"); last = f"v{n}"; n += 1
    if p["chip"]:
        ins += ["-loop", "1", "-t", f"{p['slot']:.3f}", "-i", p["chip"]]
        chain.append(f"[{n}:v]format=rgba,fade=t=out:st={p['slot'] - 0.6:.2f}:d=0.3:alpha=1[c{n}]")
        chain.append(f"[{last}][c{n}]overlay=x='-760*pow(max(0,1-(t-0.3)/0.45),3)':y=0:enable='gte(t,0.3)'[v{n}]"); last = f"v{n}"; n += 1
    if p.get("act"):
        ins += ["-loop", "1", "-t", f"{p['slot']:.3f}", "-i", p["act"]]
        chain.append(f"[{n}:v]format=rgba,fade=t=in:st=0.15:d=0.3:alpha=1,fade=t=out:st=2.1:d=0.35:alpha=1[c{n}]")
        chain.append(f"[{last}][c{n}]overlay=x='120*pow(max(0,1-(t-0.15)/0.5),3)':y=0:enable='between(t,0.15,2.5)'[v{n}]"); last = f"v{n}"; n += 1
    sh(["ffmpeg", "-v", "error", "-y", *src, *ins, "-filter_complex", ";".join(chain), "-map", f"[{last}]",
        "-t", f"{p['slot']:.3f}", "-r", str(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", out])
    print("segment", p["id"], f"{p['slot']:.2f}s")

# ---------------------------------------------------------------- join with cross-fades
segs = [f"out/seg/{p['id']}.mp4" for p in plan]
ins = sum([["-i", s] for s in segs], [])
chain, last, off = [], "0:v", 0.0
starts = [0.0]
for i in range(1, len(segs)):
    off += plan[i - 1]["slot"] - XF
    starts.append(off)
    tr = "smoothleft" if plan[i]["kind"] != plan[i - 1]["kind"] else "fade"
    chain.append(f"[{last}][{i}:v]xfade=transition={tr}:duration={XF}:offset={off:.3f}[x{i}]"); last = f"x{i}"
total = starts[-1] + plan[-1]["slot"]
acts_at = [starts[i] for i, p in enumerate(plan) if p.get("act")]
bar = [f"drawbox=x=0:y=1072:w=iw:h=8:color=0x0a0d10@0.55:t=fill", f"drawbox=x=0:y=1073:w='iw*t/{total:.2f}':h=6:color=0x4fd18b@0.95:t=fill"]
bar += [f"drawbox=x={int(1920 * a / total)}:y=1068:w=3:h=12:color=0xe6e9e4@0.8:t=fill" for a in acts_at]
chain.append(f"[{last}]" + ",".join(bar) + "[final]"); last = "final"
sh(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(chain), "-map", f"[{last}]", "-c:v", "libx264",
    "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "out/video_only.mp4"])
print("video", round(total, 2), "s")

# ---------------------------------------------------------------- voiceover track
vo_in = sum([["-i", p["vo"]] for p in plan], [])
mix = [f"[{i}:a]adelay={int((starts[i] + LEAD) * 1000)}|{int((starts[i] + LEAD) * 1000)},aresample=48000[a{i}]" for i in range(len(plan))]
mix.append("".join(f"[a{i}]" for i in range(len(plan))) + f"amix=inputs={len(plan)}:normalize=0,apad,atrim=0:{total:.3f}[vo]")
sh(["ffmpeg", "-v", "error", "-y", *vo_in, "-filter_complex", ";".join(mix), "-map", "[vo]", "-ac", "2", "out/vo.wav"])

# ---------------------------------------------------------------- music bed: soft synthesized pad, ~100 BPM pulse
sr = 48000; n = int(total * sr); random.seed(7)
chords = [(220.0, 277.18, 329.63), (196.0, 246.94, 293.66), (174.61, 220.0, 261.63), (196.0, 246.94, 329.63)]
beat = 60 / 100
with wave.open("out/music.wav", "w") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr)
    frames = bytearray()
    for i in range(n):
        t = i / sr; ch = chords[int(t / (beat * 8)) % 4]
        pad = sum(math.sin(2 * math.pi * f * t) + 0.5 * math.sin(2 * math.pi * f * 2.003 * t) for f in ch) / 9
        ph = (t % beat) / beat; pulse = 0.35 * math.exp(-ph * 9) * math.sin(2 * math.pi * 55 * t)
        fade = min(1, t / 3, (total - t) / 4)
        v = int(max(-1, min(1, (pad * 0.55 + pulse) * fade)) * 9000)
        frames += struct.pack("<hh", v, v)
        if len(frames) > 1 << 22:
            w.writeframes(frames); frames = bytearray()
    w.writeframes(frames)

# ---------------------------------------------------------------- mix: music ducked under VO, loudness −16 LUFS
sh(["ffmpeg", "-v", "error", "-y", "-i", "out/video_only.mp4", "-i", "out/vo.wav", "-i", "out/music.wav", "-filter_complex",
    "[2:a]volume=-21dB[m];[m][1:a]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[md];"
    "[1:a][md]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[a]",
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "out/fleetpulse-demo.mp4"])
print("done:", "out/fleetpulse-demo.mp4", round(dur("out/fleetpulse-demo.mp4"), 2), "s")
