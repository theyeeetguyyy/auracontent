---
name: take
description: Write, record or fix a take — a frame-exact recording of the real AURA app driven by a script (takes/scripts/<id>.mjs) with the camera, cursor and clicks logged for the reel to draw. Use when a reel needs a screen recording of AURA, when a take fails because the interface changed, or to re-frame a take.
---

# take

`node takes/record.mjs <id>` runs `takes/scripts/<id>.mjs` against the app on its dev server (`../aurav2`,
`npm run dev -- --port 5173 --strictPort`) and writes `takes/recordings/<id>/take.mp4` + `take.json`.

How it records: one frame at a time. Each frame the real mouse moves one step along an eased path (hovers and menus
react for real), the transport steps to that frame's time when the take plays (the viewport shows the exact frame AURA
would export), then a screenshot at 2.5× (1280×720 CSS → 3200×1800). Playback is a true 30 fps whatever the
machine's speed. CSS transitions run at a quarter speed while it shoots, so menus still open over several frames.
The camera, the big cursor, click ripples and carried files are NOT in the video — they are drawn by the reel from
take.json, so re-framing is a rebuild, never a re-shoot.

## A script

```js
export default {
  name: 'Tungsten',            // the project name shown in the top bar
  look: 'actual-crazy',        // optional: open this Look Bank project on the bed (our stems swapped in)
  page: 'scene-shapes',        // media-stems · scene-shapes · look · routing · camera · timeline · deliver
  async setup(rec) { … },      // before recording: select things, hide things
  async steps(rec, { bed }) {
    rec.play(0)                                   // from now on every frame is the transport's own frame
    await rec.focus({ x: 0, y: 20, w: 800, h: 640 }, 1.15)   // camera target (CSS px rect or a target) and zoom
    await rec.hold(0.25)                          // still frames (live when playing)
    await rec.move({ role: 'button', text: 'Show Cube' }, { sec: 0.45 })
    await rec.click()                             // or click('right')
    await rec.wait(0.3)                           // live frames: the app animates
    rec.mark('wired')                             // a named moment (drop and wired get sounds)
  },
}
```

Targets: a CSS selector, `{ text, in, role, pick: 'top' }` (Playwright text/role lookup, like the interface's own
labels), or `{ x, y, w, h }` in CSS px. Also `rec.carry(['Kick.wav', …])` + `rec.drop(target, files)` (real drag
events with real files — the app imports them), `rec.dragOver(target)`, `rec.js(body)` (in-page, with `m(path)` to
import an app module).

## Cinematography (what took iteration elsewhere — `skills-library/demo-video`)

- The camera holds on a region; the action moves, not the camera. One zoom per shot, 1.15–1.8×, then hold.
- Open close enough to read (≥ 1.15); zoom past 1.8 goes soft (the capture is 2.5×).
- Slow enough to read: 0.45–0.6 s per move, 0.2–0.35 s after each click; a beat on the result.
- End wide on the result (the viewport reacting), with 1.5 s of tail the reel can trim.
- The step's length comes from the take (played up to 1.6×), so cut dead time in the script, not in the edit.

## When a target is gone

`node takes/probe.mjs [--look <id>]` writes every page's buttons and labelled regions with their boxes to
`takes/probe/<page>.txt` and screenshots to `takes/probe/<page>.jpg`. Find the new label, fix the script, record
again. Known labels today: outliner rows `Show <name>` / `Hide <name>`; inspector `aside[aria-label="Inspector"]`;
the drop zone `[aria-label="Import audio stems"]`; right-click a knob → `Jump on hits` ▸ the stem names.
