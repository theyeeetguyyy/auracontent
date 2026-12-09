---
name: reel
description: Make, edit or fix an AURA Studio reel with reelkit — write the reel.md script (beats, directives, *hit* ~strike~ markup), pick looks from the owner's Look Bank, record app takes, build the HyperFrames project, check the frames, render and deliver. Use for any request to make a reel, short, TikTok, Instagram or YouTube Shorts video about AURA, to change a line, a beat, the voice or the timing of one, or to add a scene type.
---

# reel

A reel is one file, `reels/<slug>/reel.md`. Everything else is generated from it: `node tools/reel.mjs build <slug>`.

## The script

```md
---
title: How to make audio-reactive visuals
size: 1080x1920            only 9:16 is built
fps: 30
voice: unit-01             voice/profiles/<name>.json
music: tungsten/v01-drop-loop   a bed in sound/beds (or the marketing library on first use)
---

# hook [knockout: actual-crazy]
How to make *audio-reactive* visuals.

# without [strike]
Without ~Blender~. Without ~TouchDesigner~.

# step-1 [step: 1 | Import your stems] [take: import-stems]
Step one. | Import your stems.

# payoff [render: actual-crazy] [bars: 3] [caption: Made in AURA]

# end [end: aura.winnn.me]
AURA Studio. | Free in your browser.
```

- A beat is a `# id` heading (lowercase, digits, dashes) with directives, then the line the voice says (empty: no
  voice). `<!-- comments -->` are ignored.
- **Line markup**: `*word*` a hit (accent, punch-in, impact sound), `~word~` struck through, `^word` stutters in the
  voice (au-au-audio), `|` a short pause, `||` a long one.

| Directive | Scene | Notes |
|---|---|---|
| `[knockout: look]` | The look seen through giant italic serif letters, lit from frame 0; words before the hit ride above in condensed caps, after it below in serif | The hook. The hit word is the hero |
| `[strike]` | Each `~word~` slams, a Tungsten slash cuts it, its halves slide apart | Groups (label + struck word) replace each other on the voice |
| `[step: n \| title]` | STEP + giant numeral card for the first phrase, then the take in a window with the rest of the line typed under it | With `[take: id]`; without one, a labelled stand-in |
| `[take: id]` | The recording `takes/recordings/<id>` (camera, cursor, ripples from its take.json) | Played 1–1.6× so the reel stays short |
| `[montage: lookA, lookB, … \| WordA, WordB, …] [beats: 2]` | B-roll cut on the beat: one world per cut, full-bleed, a giant word slamming on each, an index counting | Each cut starts on the brightest in-sync moment of its render; a line said over it rides as a caption |
| `[render: look] [bars: n] [caption: text]` | The payoff: full-bleed on the drop (one white flash), flaring on every kick, then the owner's poster frame with a giant caption | Starts on a bar line; the bed opens there |
| `[end: url]` | The name as a knockout over the same look, the promise as a kicker, the address decoded | Mirrors the hook so the reel loops |
| `[layer: none\|all\|Kick, Snare \| Label] [bars: n] [beats: n] [look: id]` | Sound off / on: his world full-frame and sharp, rendered with only those stems heard; the track plays only them (none = silence); a giant label; one live signal row per stem of the bed | Needs `looks/<id>/<bed>@<parts>.mp4`: `node looks/render-layers.mjs --bed <bed> <looks…>` (renders none + all, ranks by how much the sound changes the picture). Starts on the beat; `[drop]` puts it on the bed's drop with the flash. Format: `templates/formats/sound-off.md` |
| `[sharp]` | On `[end]`: the world full-frame as it is, the name solid over a shade (no blurred ground) | |
| `[style: name]` | This beat in another type style | Styles: `templates/styles.json` |
| `[drop]` | This beat starts on the bed's drop (`sections` in its cues.json) — the music comes in on it | A song with an intro: put it on the montage; on our own beds (all drop) it does nothing |
| `[from: s]` | Show the look from about `s` seconds of its render (the part with the subject in it) | Snapped to the in-sync point nearest `s` (the bed's own time ± whole 4-bar phrases), so it still reacts on the beat. Read the look's render first |
| `[plate: look]` | The look behind a step's stand-in | Rarely needed |

Front matter also takes `style:` (editorial · brutal · wide · glitch · melt — `templates/styles.json`), `look:`
(the project the takes were recorded on: a step uses `takes/recordings/<take>@<look>` when it exists) and `music:`
(a bed in `sound/beds` — ours, or the song inside one of his projects, made by `node tools/bed.mjs "<folder>"` when he
asks for that song).

**Type styles** set four roles (hero, kicker, body, numeral) and the effects: knockout or solid or RGB-split heroes,
slam / stretch / drop entrances, scramble-decoded kickers, echo-outline stacks, weight (or the melt axis) pumping on
every kick, zoom-blur or glitch-tear arrivals. Judge them side by side: `node tools/compare.mjs <slug> wide brutal
glitch` → `renders/compare.mp4` + `compare.png`. Every scene also pulses on the bed's kicks, outlines what a take
clicks, and shows a progress strip on steps.

## What the build does (so you know what to change where)

- Voice: `voice/engine.py batch` — Kokoro with the profile's blend and pace, the character chain, −16 LUFS, word
  times from Kokoro itself. Kokoro's padding is cut from every phrase (a breath kept), so `|` (0.3 s) and `||`
  (0.6 s) are the real pauses. Cached on (line, profile, engine version); only changed lines re-render.
- Timing: the voice is the clock (words land 2 frames early); a step's length comes from its take; cuts snap forward
  onto the beat ≤ 0.14 s away; the payoff sits on the next bar line. Durations print after every build.
- Sound: the bed loops under everything, ducked to 0.33 under each line and low-passed (1.7 kHz) until a sweep opens
  it into the payoff; effects from `sound/sfx/manifest.json` by role (hit, land, slash, click, tick, cut, riser,
  boom), each peaking one frame after its picture, takes rotated.
- Scenes: `tools/lib/scenes.mjs`, one function per scene type; sizes from `tools/lib/type.mjs`. A new scene type is
  a new function there plus a directive in `kindOf()` (`tools/reel.mjs`) — build it from a motionboard recipe or the
  kinetic-typography move vocabulary, never from nothing, and show the owner before it is used.

## Checking a reel (do all of it before you say it is done)

1. `node tools/reel.mjs validate <slug>` → ✓.
2. Build, then `node tools/reel.mjs snap <slug>`; read both contact sheets. Every beat: the hero readable at phone
   size, the take's action visible (zoom ≥ 1.15 when the UI is the subject), no empty frame.
3. `npx hyperframes check` in `reels/<slug>/project`: 0 errors and 0 warnings. The layout keeps every word in the
   platforms' safe area by construction (x 120–888, y 288–1248, x ≤ 780 below y 840); a warning there means a
   template bug — fix `tools/lib/scenes.mjs`, never the generated project.
4. Render a draft and look at frames at every cut and every hit (`ffmpeg -ss <t> -i … -frames:v 1`).
5. `deliver` and read its QA line: −14 LUFS ± 1, true peak ≤ −1 dBTP, frame 0 not black, flashes ≤ 3/s.
6. Say what you could not judge: the sound was measured, not heard — the owner listens.
