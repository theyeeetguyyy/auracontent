# reelkit — agent rules

Reels for AURA Studio, made from one script file and cut like an editor cuts: a voice that sets the clock, kinetic
type on the spoken syllable, the real app recorded frame-exact, the owner's own AURA worlds as the payoff, sound on
every visible action. The owner's taste drives; the agent assembles, times, checks and renders.

Start of a session: the SessionStart hook prints where every reel stands (`node tools/status.mjs`).

## "Make a reel with <project>" — one command, then your judgement

`node tools/make.mjs <slug> --project "<folder in ../projects>" [--outline "…"] [--voice unit-02] [--style wide]`
does the mechanical part (project into the bank, rendered on the bed, takes recorded on it, montage worlds, reel.md
from `templates/formats/`, build, snapshots, a draft). Then write the lines, review against the bar and iterate —
`.claude/skills/make-reel/SKILL.md`. Nothing named? Decide, and say what you decided.

## The loop for one reel

1. **Script** — `reels/<slug>/reel.md` (format and every directive: `.claude/skills/reel/SKILL.md`). A PostToolUse
   hook validates it on every edit; by hand: `node tools/reel.mjs validate <slug>`.
2. **Takes** — each `[take: id]` needs `takes/scripts/<id>.mjs` and a recording: `node takes/record.mjs <id>`
   (`.claude/skills/take/SKILL.md`). Needs the app's dev server: `npm run dev:reelkit` in
   `../aurav2`. When the UI changed and a target is gone: `node takes/probe.mjs`, fix the script, record again.
3. **Looks** — AURA footage comes only from `looks/bank.json` (the owner's own projects). Render one on the reel's
   bed: `node looks/render.mjs <id>`; until then the compiler shows his export muted, labelled a stand-in.
4. **Build** — `node tools/reel.mjs build <slug>`: voice (cached), timing sheet, HyperFrames project in
   `reels/<slug>/project`, `reels/<slug>/timing.json`.
5. **Look at it** — `node tools/reel.mjs snap <slug>` and read the contact sheets; `npx hyperframes check` inside the
   project. Fix the template or the script, never the generated project by hand (a build overwrites it).
6. **Render, deliver** — `node tools/reel.mjs render <slug> --quality draft|standard`, then `deliver <slug>`:
   −14 LUFS, true peak ≤ −1 dBTP, poster, QA numbers in `exports/<slug>/`.
7. **The owner's pass** — the Reel Desk (`node desk/server.mjs`, http://127.0.0.1:7800): Voice Lab sliders, the
   script, renders, and Open studio (the HyperFrames studio on the project). Build on what he changed.

## Rules

- **Taste is the owner's.** Never invent a look: footage from the Look Bank, the voice from a profile he tuned by ear,
  the brand from `brand/`. A PreToolUse hook blocks agent edits to `looks/bank.json`, `voice/profiles/*` and `brand/*`
  — propose the change to him instead. New motion pieces start from a recipe (`motionboard`) and enter the templates
  only when he approves them.
- **True claims only** — every claim matches a ✅ row of `../aurav2/docs/product/FEATURES.md`. Never show the Beat
  page or the Groovepad (the recorder hides them). No names of people or studios (a take can tidy an asset's file
  name for the screen: `record.mjs --rename "skull_x_free_download=Skull"`, session only). Beds are ours
  (`sound/beds`); the owner's own songs never — unless he asks for the song inside a project ("use the song in it"):
  then `node tools/bed.mjs "<folder>"` or `make.mjs --own-song`, and only that song.
- **The voice is the clock.** Words land two frames before the syllable; cuts snap forward onto the music's beat when
  within 0.14 s; the payoff starts on a bar line with the drop; a look rendered on the bed starts at the bed's own
  time, so what reacts on screen is what plays.
- **Every sound has a cause on screen**, peaks one frame after its picture, rotates takes (`sound/sfx/manifest.json`).
- **Type sizes come from the font files at build time** (`tools/lib/type.mjs`). Never measure text at run time:
  HyperFrames mounts later scenes hidden, and a size measured there is wrong.
- **Phone-safe** (TikTok, Reels and Shorts at once): every word in x 120–888 and y 288–1248, nothing right of x 780
  below y 840 (the action rail); type flush left on x 120; ≤ 3 flashes a second. `tools/lib/scenes.mjs` lays type out
  inside this (`SAFE`, `block()`), measuring text as Chrome draws it (the font's ascent-to-descent box, which tight
  display leading overhangs). `npx hyperframes check` must end with 0 warnings; texture that is not read (echoes,
  marquees) carries `data-layout-allow-safe-zone data-layout-ignore`.
- Craft references: `.claude/skills/motionboard` (79 shot recipes), `kinetic-typography` (move vocabulary, reading
  times), `short-form-video` (hook → retention → loop), `caption-animation`; more in `skills-library/` (read on
  demand, `skills-library/SOURCES.md`). HyperFrames itself: the user-level `hyperframes*` skills.

## Posts beyond the reel

The plan they serve is `docs/CONTENT-PLAN.md` (proposed 2026-12-11, waiting on the owner's picks). After a render:
`node tools/finish.mjs <render.mp4> --compare` (the film finish — a proposal until he picks one, so show him the
compare still), `node tools/stills.mjs <render.mp4>` (carousel and thumbnail stills),
`node tools/captions.mjs <slug>` (caption files for the platforms). Validate warns on ad-copy words.

## Where things are

```
reels/<slug>/      reel.md (source) · project/ (generated HyperFrames) · timing.json · renders/
voice/             engine.py (Kokoro + character chain) · profiles/ (owner's) · cache/
takes/             record.mjs · scripts/<id>.mjs · recordings/<id>/{take.mp4, take.json} · probe.mjs · aura.mjs
looks/             bank.json (owner's) · add.mjs · render.mjs · words.json · <id>/{standin.mp4, <bed>.mp4}
sound/             beds/<bed>/{mix.wav, stems/, cues.json} · sfx/ (manifest.json, licences)
templates/         styles.json (type styles) · formats/<format>.md (reel skeletons) · kit/
tools/             reel.mjs (validate|build|snap|render|deliver) · make.mjs · compare.mjs · lib/{script,scenes,type,fx}.mjs
                   · finish.mjs (film finish, templates/finishes.json) · stills.mjs (4:5 stills) · captions.mjs (.srt/.vtt)
                   · hooks/ · deliver.mjs
desk/              server.mjs + index.html — the Reel Desk
brand/             brand.json (owner's)
```
