# reelkit

AURA Studio reels from one script file: a robotic signature voice, kinetic type on every spoken word, the real app
recorded frame-exact, your own AURA worlds as the payoff, sound on every cut and click — assembled by an agent,
finished by you.

```
reels/how-to-01/reel.md  ──▶  voice  ──▶  timing  ──▶  HyperFrames project  ──▶  render  ──▶  exports/<reel>/…mp4
                               ▲            ▲                ▲
                       voice profile   music bed     takes (the app, recorded) + looks (your projects, re-rendered)
```

## The fast way

Open Claude Code in this folder and say what you want — "make a reel with Pumpkin", "a how-to reel, glitch style,
outline: …", or just "make a reel". Under the hood:

```bash
node tools/make.mjs pumpkin-howto --project "Pumpkin" [--outline "…"] [--style wide] [--voice unit-02]
#   your project → Look Bank (stems mapped) → rendered on the track → app takes recorded on it → montage worlds
#   → reel.md from templates/formats → build → snapshots → draft. Then the agent writes the lines and iterates.
node tools/compare.mjs pumpkin-howto wide brutal glitch   # the same reel in three type styles, side by side
node tools/make.mjs bluefire-howto --project bluefire --own-song   # on the song inside the project instead of our bed
```

Type styles (`templates/styles.json`): **editorial** (your carousel's serif), **brutal** (Anton, echo stacks),
**wide** (Unbounded stretched tall, weight pumping on the kick), **glitch** (Rubik Glitch, RGB split, tears),
**melt** (Climate Crisis melting on every kick).

## Use it

```bash
node desk/server.mjs                         # the Reel Desk → http://127.0.0.1:7800
                                             #   Voice: sliders on the voice, heard at once · Script: reel.md, Build
                                             #   Reel: watch, render, Open studio (HyperFrames timeline editor)
node tools/reel.mjs build how-to-01          # voice + timing + project
node tools/reel.mjs snap how-to-01           # a still per beat (contact sheets)
node tools/reel.mjs render how-to-01 --quality draft      # or standard
node tools/reel.mjs deliver how-to-01        # −14 LUFS, poster, QA → exports/how-to-01/
node takes/record.mjs route-kick             # (re)record a take — needs the app: npm run dev:reelkit in ../aurav2
node looks/render.mjs actual-crazy           # one of your projects re-rendered on the reel's music, 9:16
node tools/finish.mjs <render.mp4> --compare # film finish (grade, halation, grain) + a before | after still
node tools/stills.mjs <render.mp4>           # the strongest frames as 4:5 stills: carousels, X, thumbnails
node tools/captions.mjs how-to-01            # the spoken lines as captions.srt / .vtt for the platform's captions
```

The content plan these serve (brand, pillars, platforms, formats): `docs/CONTENT-PLAN.md`. The finishes in
`templates/finishes.json` are proposals until you pick one by eye.

Or open Claude Code in this folder and ask for a reel: `CLAUDE.md` and `.claude/skills` tell the agent the whole loop.

## A new reel

Copy `reels/how-to-01` to `reels/<name>`, delete `project/`, `renders/`, `timing.json`, and edit `reel.md`:

```md
# hook [knockout: actual-crazy]
How to make *audio-reactive* visuals.
```

`*word*` hit · `~word~` strike · `^word` stutter · `|` pause. Scenes: `knockout`, `strike`, `step` (+ `take`),
`render` (payoff), `end`. Every directive: `.claude/skills/reel/SKILL.md`.

## What is yours (the agent cannot change these)

- `looks/bank.json` — which of your projects may appear, and how your stems map to the reel's music.
- `voice/profiles/*.json` — the voice; tune it by ear in the Desk's Voice tab and press Save.
- `brand/brand.json` — ground, ink, accent.

## Parts and licences

HyperFrames (Apache-2.0) renders; Kokoro-82M (Apache-2.0) speaks; GSAP; fonts Source Serif 4, Archivo, JetBrains
Mono (OFL); sound effects CC0 (+3 Pixabay); Claude skills in `.claude/skills` and `skills-library/` with their
licences (`skills-library/SOURCES.md`). Music: our own beds in `sound/beds` — never the owner's songs.
