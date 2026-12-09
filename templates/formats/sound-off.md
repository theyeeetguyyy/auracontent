---
title: {{title}}
size: 1080x1920
fps: 30
voice: {{voice}}
style: {{style}}
look: {{look}}
music: ignite
---

<!--
  Format: sound off / sound on (the layers format). The proof that the worlds hear the music, with no UI at all: every
  beat is one of his worlds rendered with only some stems heard (looks/render.mjs --parts none|all|Kick,Snare), and
  the track itself plays only those stems, so picture and sound switch together on the beat.
  Hook muted (silence + the voice) → sound on through the song's build → the drop → worlds switched off/on on the
  beat, each named → the name over a sharp world. Every look needs `--parts none` and `--parts all` renders on the
  bed: node looks/render-layers.mjs --bed ignite --window 6.86,20.57 <looks…> (renders both, ranks by change).
  Directives: [layer: none|all|Kick, Snare | Label] [bars: n] [beats: n] [look: id] [drop]; end takes [sharp].
{{outline}}
-->

# hook [layer: none | Off] [bars: 2]
Same world. | Sound *off*.

# build [layer: all | On] [bars: 2]
Sound on.

# drop [layer: all] [bars: 2] [drop]

# b-off [layer: none | Off] [beats: 2] [look: {{look_b}}]

# b-on [layer: all | {{word_b}}] [beats: 6]
{{word_b}}.

# c-off [layer: none | Off] [beats: 2] [look: {{look_c}}]

# c-on [layer: all | {{word_c}}] [beats: 6]
{{word_c}}.

# d-off [layer: none | Off] [beats: 1] [look: {{look_d}}]

# d-on [layer: all | {{word_d}}] [beats: 3]

# e-off [layer: none | Off] [beats: 1] [look: {{look_e}}]

# e-on [layer: all | {{word_e}}] [beats: 3]

# end [end: aura.winnn.me] [sharp]
AURA. | It hears every stem.
