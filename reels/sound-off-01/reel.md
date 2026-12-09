---
title: Sound off, sound on
size: 1080x1920
fps: 30
voice: unit-02
style: wide
look: city
music: ignite
---

<!--
  Reel #5, a new format (sound off / sound on, templates/formats/sound-off.md). Owner's brief 2026-12-09: a new type,
  not steps; fewer empty spaces than blender-is-dead; more of his projects, new uses, a better bed.
  Every beat is one of his worlds rendered with only some stems heard — muted (none) or heard (all) — and the track
  plays exactly that, so picture and sound switch together on the beat. Bed: Ignite (ours, 140 bpm, drop at 6.86).
  Worlds picked by looks/render-layers.mjs (how much the picture changes when the sound comes on), then by eye:
  city (the skyline rises), tutorial-proj (a dot becomes rings), crazy-camera, blue-web-kalideoscope, idek.
  No lasers (owner, 2026-12-09). Layer renders: 1080p, unmarked, from the dev server as `npm run dev:reelkit`.
  Markup: *hit*  ~strike~  ^stutter  | pause.
-->

# hook [layer: none | Off] [bars: 2]
Same world. | Sound *off*.

# build [layer: all | On] [bars: 2]
Sound on.

# drop [layer: all] [bars: 2] [drop]

# b-off [layer: none | Off] [beats: 2] [look: tutorial-proj]

# b-on [layer: all | Rings] [beats: 6]

# c-off [layer: none | Off] [beats: 2] [look: crazy-camera]

# c-on [layer: all | Particles] [beats: 6]

# d-off [layer: none | Off] [beats: 1] [look: blue-web-kalideoscope]

# d-on [layer: all | Kaleido] [beats: 3]

# e-off [layer: none | Off] [beats: 1] [look: idek]

# e-on [layer: all | 3D text] [beats: 3]

# end [end: aura.winnn.me | city] [sharp]
AURA. | It hears every stem.
