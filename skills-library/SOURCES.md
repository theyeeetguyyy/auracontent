# Skill sources

Claude skills taken from public repositories, each folder with its own LICENSE. Active ones (loaded every session)
are in `../.claude/skills`; the rest are here, read when a job needs them. All were read before they were copied;
scripts that reach paid or remote services were left out.

| Skill | Where | Repository @ commit | Licence | What we use it for |
|---|---|---|---|---|
| motionboard | `.claude/skills` | krisyangdev/motionboard @ 36b76a9 | MIT | 79 shot recipes from Apple/Linear/Figma launch films, as HyperFrames sources — new scenes start here |
| kinetic-typography | `.claude/skills` | PHANTOMTONYT/motion-design-skills @ 1aba2ac | MIT | Move vocabulary (slam, stack, stretch, cascade, flip, split), reading floors, self-critique |
| short-form-video | `.claude/skills` | iart-ai/tiktok-video-skills @ 88e7152 | MIT | Hook → retention → loop grammar, pattern interrupts, 9:16 safe areas |
| caption-animation | `.claude/skills` | iart-ai/tiktok-video-skills @ 88e7152 | MIT | Word-level captions, active-word highlight |
| app-promo-reel | here | hamen/app-promo-reel @ 54cc3a1 | MIT | Kick-locked beat grids for 9:16 app reels on HyperFrames; loudness and sync checks |
| cursorcam | here | Avijit07x/cursorcam @ d7055a2 | Apache-2.0 | Auto-zoom, cursor and click-ripple conventions for click demos |
| demo-video | here | surajshetty3416/demo-video-skill @ ebcaa98 | MIT | The frame-stepped capture idea and its cinematography rules (camera decoupled from cursor) |
| product-launch-motion | here | AbubakrChan/product-launch-motion @ edbfb10 | MIT | Launch-film direction: one shape never cut, springs, logo slams |
| business-motion-film | here | echris6/motion-video-kit @ e4b1c00 | MIT | The independent-critic "Gauntlet" review loop and quality bar |
| product-demo-director | here | crimeacs/product-demo-director @ 8de3b3b | MIT | Narration-safe cuts, exact-frame QA, judge loop |
| demo-video-creator | here | chacha95/demo-video-creator @ 7947a8b | MIT | Beat-locked build, fps re-render speed-ups, layered impact sound |
| ship-video | here | patryk-penczek/ship-video @ 8b1e3e8 | MIT | Music-synced launch films cut on the beat |
| editing-videos | here | kmilo93sd/agent-video-editor @ 8e32c0a | MIT | Editing judgement (pacing, cuts, audio); its CC0 sound library seeded `../sound/sfx` |
| viralforge | here | fendouai/ViralForge @ d1a1008 | Apache-2.0 | Deconstructing a viral short into a remakeable structure |
| hyperframes-motion-reel | here | Sunwood-ai-labs/hyperframes-motion-reel-skill @ be78681 | MIT | Showreel-grade motion on HyperFrames (Japanese) |
| kinetic-typography-craft | here | iart-ai/kinetic-typography-skills @ 2b79c81 | MIT | Split-text, staggers, variable-font motion |

Not taken: imMamdouhaboammar/motion-graphics-skills (all rights reserved), OpenMontage and Recordly (AGPL-3.0 — ideas
only), beatra-ai/viral-video-remake-skill (its scripts call a paid remote service), tugrawork-creator/saas-motion-kit
(no clear licence). Index used: growbymedia1-ctrl/awesome-claude-video-skills.
