---
name: make-reel
description: The whole job when the owner says "make a reel" — with a project from ../projects ("use Pumpkin"), an outline, both or neither. Gets the project on the track, records the app on it, writes the script, builds, reviews frame by frame against a scored bar, iterates and delivers a finished, edited reel. Use for "make a reel", "make a video with <project>", "reel about <topic>", "another reel like the last one".
---

# make-reel

The owner gives up to three things: **a project** (a folder in `../projects`), **an outline**, **a format** ("same as
last time", "a how-to"). Whatever is missing, decide it yourself and say what you decided in one line each:

| Missing | Decide |
|---|---|
| project | `tools/make.mjs` takes the newest saved project with stems; or pick one from `looks/bank.json` that fits the topic. Making a look from scratch (`--draft <direction>`) only when he says so — his own worlds come first |
| outline | Write the lines from the format (below) |
| format | `how-to-3-steps`, or `sound-off` (no UI: his worlds muted vs heard, switched on the beat — `templates/formats/sound-off.md`) |
| voice | `unit-02` (the deeper robot) unless he names one |
| style | `wide` unless he names one; when unsure, `node tools/compare.mjs <slug> wide brutal glitch` and show him `renders/compare.mp4` |
| music | our bed (Tungsten). Only when he says to use the song in his project: `--own-song` (bed from its stems; the montage worlds are re-rendered on it) |

After the look is rendered, read it (`ffmpeg … -vf fps=0.5,tile` on `looks/<id>/<bed>.mp4`): a project often changes
state over time (his subject in one part, only background in another). Put `[from: s]` on the payoff (and the end
if needed) so it shows the part with his subject; `[drop]` on the montage when the song has an intro. Object names
that are asset file names (`model_free_download`) read badly in the takes: re-record with
`--rename "model_free_download=Model"` (that session only, never saved).

## 1 · The mechanical part — one command

```bash
node tools/make.mjs <slug> --project "<folder>" [--outline "<his words>"] [--voice unit-02] [--style wide]
```

It puts the project in the Look Bank (stems mapped by name — read the printed mapping; a drum stem must get the drums),
renders it on the bed, records `build-world` and `route-kick` on it, renders three other worlds for the montage,
writes `reels/<slug>/reel.md` from the format with his outline in a comment, then validate → build → snapshots → a
draft render. Needs the app's dev server (`npm run dev:reelkit` in `../aurav2`).

## 2 · The lines (the part that is yours)

Rewrite the lines in `reel.md` from his outline, keeping the beats unless the outline asks for others:

- **Hook** (≤ 6 words, said in ≤ 2 s): the promise, with the hit word on the thing people search ("audio-reactive",
  "music video", "visualizer"). `^` on the hit word gives the robot stutter.
- **Proof** (montage): show, don't claim — "Like these." / "All reacting to one track." Words under each world name
  what is in it (`looks/words.json`).
- **Contrast**: what they do not need (struck words). Names of other tools only as plain words, never logos.
- **Steps**: one verb each, the real action the take shows. Never a step the take does not show.
- **Payoff**: no words over the drop; the caption lands after.
- **End**: the name, the promise, the address.

Every claim must match a ✅ row of `../aurav2/docs/product/FEATURES.md`. No "unleash", "elevate", "revolutionize",
"game-changer"; no emoji; short sentences a robot voice can say.

## 3 · Review — score it, fix what is under 8, three passes at most

`node tools/reel.mjs build <slug>`, then `node tools/reel.mjs snap <slug>` and read both contact sheets; render a
draft and pull frames at every cut and hit (`ffmpeg -ss <t> -i <draft> -frames:v 1 f.png`). Score each beat 1–10:

| | 8+ means |
|---|---|
| Hook | frame 0 already shows the world through the word; the promise is readable in 1 s |
| Type | the hero fills ≥ 60 % of the column width; one hero per phrase; `npx hyperframes check` ends with 0 warnings (safe area, reading time, type floor) |
| Motion | every word arrives on its syllable; a new picture, word or move at least every 1.5 s |
| Cues | the eye always knows where to look: the outlined click, the punch-in, the progress strip |
| Sound | the drop lands on the payoff's first frame; every hit has a sound; the voice is never under the bed |
| Truth | every claim ✅; every UI frame is the real app; every world is his |

Fix in this order: the script (lines, hits, which look) → the style (`style:` or `[style: x]` on one beat) → the take
(re-frame: `focus` zooms in the script, re-record) → a template (`tools/lib/scenes.mjs`, only when a scene type itself
fails — and say so). Then `render --quality standard` and `deliver`, and report: the file, its length and QA numbers,
the scores, what you chose for anything he did not give, what you could not judge (the sound is measured, not heard).
