# Content plan — proposed 2026-12-11

Status: **proposed, waiting on the owner's picks.** The full plan, with sources, lives in the Claude Doc
"Aura Studio content engine and distribution plan". This file is the short version the tools and agents follow.

## Brand voice

- Show the thing working on a real song; the sound does the selling. No hype words — `reel.mjs validate` warns on
  "unleash", "elevate", "revolutionary", "game-changer", "next-level", "insane", "mind-blowing", "supercharge".
- Every claim matches a ✅ row of `../aurav2/docs/product/FEATURES.md`. No people or studio names.
- Tagline: owner to pick — "Every stem moves something" / "It hears every stem" / "Your stems, your world".
- The robot voice stops being the default; most posts run on the music alone with on-screen type.

## Copy that doesn't read as AI

The owner's note (2026-12-11): the short punchy one-liners read as AI. What gives text away, after Wikipedia's
"Signs of AI writing": inflated or ad words, "not X, but Y" contrasts, groups of three, dashes, tidy narrator
openers, and lines that could sit under any product. What real producer posts do instead:

- **No text by default.** The picture and the sound carry it. Add a line only when the video can't say it.
- **One specific a maker would know**, not an adjective: the stem, the bpm, what drives what ("808 → camera",
  "only the hats are on", "140, the kick is wired to the zoom"). A number or a stem name beats "insane visuals".
- **Written like a text to a friend.** Lowercase is fine, no full stop at the end, no title case, contractions.
- **The app's own words as type.** The real stem names and knob labels from the UI read as real because they are.
- **The owner's words first.** His own lines from his messages and notes beat anything written for him; the agent
  offers options taken from what he said and he picks.
- **Never:** "How to…", "Step one.", "Without X. Without Y.", "Which one would you post?", "follow for more", dashes,
  "seamless", "stunning", "unlock", "transform", "magic". `reel.mjs validate` warns on these.
- **Post captions the same:** one line, a specific, 3 to 5 hashtags that name the thing (#visualizer #808 #producer),
  no walls of tags.

## Pillars

1. **Stem studies** — one stem (808, hats, vocal) drives one part of a world; sound on.
2. **Made with Aura** — finished worlds on real songs, producers' stems with written permission.
3. **How it works** — 3-step how-tos (existing `how-to-3-steps` format).
4. **Builder notes** — one person building it in a browser; X and Reddit.

## Platforms and rhythm

| Platform | Format | Rhythm |
| --- | --- | --- |
| Instagram Reels | 9:16 reel + 4:5 carousel (`stills.mjs`) | 4 a week; post again within a day or two after one takes off |
| YouTube Shorts | same 9:16 cut | 4 a week |
| X | 9:16 or 1:1 clip + builder thread | daily short posts |
| Reddit, Threads, Bluesky | clips where the community allows | weekly |

TikTok is blocked in India (government statement, August 2025); not planned.

## Funnel

Bio link → the app (free, 720p, watermarked) → Patreon Pro for 1080p+ and no watermark. Posts point to the app, not
to Patreon. Watermark text should read the domain (change in the main app, owner's call).

## Music

Only music with rights in hand: our beds (`sound/beds`, makers to be confirmed and written down), the owner's songs
when he asks, producers' stems with written permission. No library track without reading its licence and Content ID
status first.

## Tools in this repo

- `node tools/finish.mjs <render.mp4> --finish film|clean|night [--compare]` — film finish (deband, colour, halation,
  vignette, grain). Presets in `templates/finishes.json` are proposals until the owner picks one.
- `node tools/stills.mjs <render.mp4> [--count 6] [--aspect 4:5]` — picks the strongest frames for carousels and
  thumbnails.
- `node tools/captions.mjs <slug> [--words 3]` — `.srt` and `.vtt` from `timing.json`.

## First five pieces

1. Stem Study #1: the 808.
2. Sound off / sound on — re-cut of `sound-off-01` without the voice, finished, with a carousel.
3. Send me your stems #1 — a producer's song, written permission first.
4. The cover comes alive — Image Relief with depth on a cover.
5. One person, one browser — builder piece for X and Reddit.

## Waiting on the owner

Voice default, tagline, finish preset, bed makers, scheduling (by hand / Postiz / paid tool), first producer,
watermark domain, re-title of "Blender is dead in 2026".
