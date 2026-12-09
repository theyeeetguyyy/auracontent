// Scene templates: one HyperFrames sub-composition per beat, written from the beat's words, times and type style.
// Type comes from templates/styles.json (roles: hero, kicker, body, numeral) and is sized here from the font files
// (type.mjs), never at run time. Every scene has five layers so effects never fight over one property:
//   in (how it arrives on the cut) › stage (slow drift) › cam (punch, shake) › beat (kick pulse) › fx (glitch tears)
// Layout: one left edge for the whole reel, every word inside the platforms' safe area (SAFE), type laid down from the
// top of it at the largest size that still fits there. Motion follows the kinetic-typography skill: a move on every
// spoken syllable, entrances 0.2–0.36 s, exits faster, one hero per phrase; the edit breathes with the bed's kicks.
import { contentArea, width } from './type.mjs'
import { RGB_CSS, arrive, axisVars, enter, measure, pulse, pump, r, rgb, rgbHtml, roleCss, scramble, seedOf, tear } from './fx.mjs'

export const W = 1080
export const H = 1920
// HyperFrames' safe area for TikTok, Reels and Shorts on 1080×1920 (`npx hyperframes check` → outside_safe_zone):
// every word in x 120–888 and y 288–1248, and nothing right of x 780 below y 840, where TikTok's action rail widens.
export const SAFE = { top: 288, bottom: 1248, left: 120, right: 888, lowY: 840, lowRight: 780 }
const X = SAFE.left // the one left edge every line starts on
const TOP = SAFE.top + 24 // where a scene's first line starts
const AIR = 1.045 // a line keeps this much room for the drift and the kick pulse that scale it from the left edge
const COL = Math.floor((SAFE.right - X) / AIR) // 734: a line that ends above y 840
const COL_LOW = Math.floor((SAFE.lowRight - X) / AIR) // 631: a line that reaches below y 840
const HIT = 0.92 // a word that hits swells (×1.06) while the frame punches (×1.035): fitted that much narrower
const GAP = 0.24 // the space between two words, in em of their size
const MASK_V = 0.16 // a mask's vertical padding (em): room for descenders as a word rises in
const LEAD = 2 / 30 // words land two frames before the syllable: light arrives before sound
const DECOR = 'data-layout-allow-safe-zone data-layout-ignore' // texture (echoes, marquees): not read, may sit anywhere

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const at = (w) => r(Math.max(0, w.start - LEAD))
const px = (n) => `font-size:${n}px`
const clean = (s) => String(s).replace(/[.,!?;:]+$/, '')
const sy = (role, inner) => (role.sy ? `<span style="display:inline-block;transform:scaleY(${role.sy});transform-origin:50% 55%">${inner}</span>` : inner)
const tall = (role) => role.sy ?? 1
/** A hero word's markup: letter by letter when the role pumps (each letter swells on its own, see fx.pump wave). */
const heroText = (text, style) => (style.hero.pump ? [...text].map((c, i) => `<span class="ch" data-i="${i}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('') : esc(text))
const WAVE = 0.022 // seconds between two letters of a pump wave
/** The look as a soft, dark, moving ground behind a knockout, so the cover frame is never empty black. It ends a
 *  millisecond before the sharp copy (two media entries with the same source, start and length are discovered twice). */
const backdropCss = (id) => `
#${id}-bg { position: absolute; left: -90px; top: -90px; width: ${W + 180}px; height: ${H + 180}px; object-fit: cover; filter: blur(26px) brightness(0.3) saturate(1.35); }
#${id}-knock { position: absolute; inset: 0; isolation: isolate; mix-blend-mode: lighten; }`
const backdropHtml = (id, plate, dur, from) =>
  `<video id="${id}-bg" class="clip" src="${plate}" data-start="0" data-duration="${r(dur - 0.001)}" data-media-start="${r(from)}" muted playsinline data-hf-media-start-basis="local"></video>`
const flareBg = (id, t) =>
  `tl.to('#${id}-bg', { filter: 'blur(26px) brightness(0.62) saturate(1.35)', duration: 0.06, ease: 'none' }, ${r(t)}).to('#${id}-bg', { filter: 'blur(26px) brightness(0.3) saturate(1.35)', duration: 0.5, ease: 'power2.out' }, ${r(t + 0.06)})`

// ── layout ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The space a line of n words needs besides its glyphs, in em: the gaps between words, the masks' right padding. */
const padOf = (n, masked) => GAP * Math.max(0, n - 1) + (masked ? 0.06 * n : 0)

/** A block of lines in one role laid down from `top` (where its text may begin): the largest size (≤ max) at which it
 *  stays in the safe area — a block ending above y 840 may run to x 888, one reaching below it only to x 780.
 *  Text is measured as Chrome draws it: a face's ascent-to-descent box overhangs a tighter line height, and a role
 *  with scaleY stretches it about 55% of its box (`joint`: all lines inside one stretched box, not each its own).
 *  Returns the size, the pitch between lines, the first line's box top and the block's bottom. */
function block(lines, role, max, top, { hit = false, words = null, masked = false, joint = false } = {}) {
  const m = measure(role)
  const w1 = Math.max(...lines.map((l, i) => width(l, { ...m, size: 1 }) + padOf(words?.[i] ?? 1, masked)))
  const s = tall(role)
  const lh = role.lh ?? 1
  const box = lh + (masked ? MASK_V : 0) // a line's box (em), the pitch before scaleY
  const half = Math.max(0, contentArea(role.face) - lh) / 2 // overhang of the text past its line, each side (em)
  const overTop = Math.max(0, half - (masked ? MASK_V / 4 : 0))
  const overBot = Math.max(0, half - (masked ? (MASK_V * 3) / 4 : 0))
  const n = lines.length
  for (let size = Math.floor(max); size >= 12; size--) {
    const h = size * box
    const bottom = top + (overTop + overBot) * size * s + n * h * s
    const col = (bottom > SAFE.lowY ? COL_LOW : COL) * (hit ? HIT : 1)
    if (w1 * size > col || bottom > SAFE.bottom) continue
    const boxTop = top + overTop * size * s + 0.55 * (joint ? n * h : h) * (s - 1)
    return { size, pitch: r(h * s), boxTop: r(boxTop), bottom: r(bottom) }
  }
  return { size: 12, pitch: r(12 * box * s), boxTop: top, bottom: r(top + n * 12 * box * s) }
}

/** Words split into two lines of about equal width (a caption too long for one). */
function twoLines(words, role) {
  const m = measure(role)
  const w = words.map((x) => width(x.text, { ...m, size: 1 }) + GAP)
  let best = [words.length, Infinity]
  for (let i = 1; i < words.length; i++) {
    const a = w.slice(0, i).reduce((p, c) => p + c, 0)
    const b = w.slice(i).reduce((p, c) => p + c, 0)
    if (Math.max(a, b) < best[1]) best = [i, Math.max(a, b)]
  }
  return [words.slice(0, best[0]), words.slice(best[0])]
}

/** Masked words on one line (each rises in on its syllable). A mask carries its word's size, so its padding is in
 *  the word's em. */
const maskedLine = (id, prefix, ws, cls, size, top, extra = '') =>
  `<div class="line" style="top:${top}px;gap:${r(size * GAP)}px">${ws.map((w, k) => `<span class="mask" style="${px(size)}"><span id="${id}-${prefix}${k}" class="w ${cls} ${w.hit ? 'accent' : 'ink'}" style="${px(size)}">${esc(w.text)}</span></span>`).join('')}</div>${extra}`

const BASE = (id, style) => `
#root { position: absolute; inset: 0; background: var(--ground); overflow: hidden; }
#${id}-in, #${id}-stage, #${id}-cam, #${id}-beat, #${id}-fx { position: absolute; inset: 0; transform-origin: ${X}px 768px; }
#${id}-root .w { display: inline-block; white-space: nowrap; }
#${id}-root .line { position: absolute; left: ${X}px; right: ${W - SAFE.right}px; display: flex; justify-content: flex-start; align-items: flex-start; }
#${id}-root .mask { overflow: hidden; padding: ${MASK_V / 4}em 0.06em ${(MASK_V * 3) / 4}em 0; }
#${id}-root .ink { color: var(--ink); }
#${id}-root .accent { color: var(--accent); }
#${id}-root .hero { ${roleCss(style.hero)}; }
#${id}-root .hero .ch { display: inline-block;${axisVars(style.hero) ? ` font-variation-settings: ${axisVars(style.hero)};` : ''} }
#${id}-root .kicker { ${roleCss(style.kicker)}; }
#${id}-root .body { ${roleCss(style.body)}; }
#${id}-root .num { ${roleCss(style.numeral)}; }
#${id}-root .mono { font-family: 'RK Mono', monospace; font-weight: 600; }
#${id}-root .marquee { position: absolute; left: 0; white-space: nowrap; color: transparent; -webkit-text-stroke: 2px rgba(244, 242, 237, 0.1); pointer-events: none; }
${RGB_CSS(`#${id}-root`)}`

function wrap(id, dur, css, html, js, { style, kicks = [], arriveKind = 'cut', pulseAmount }) {
  const amount = pulseAmount ?? style.fx.pulse ?? 0
  return `<template>
  <style>${BASE(id, style)}
${css}
  </style>
  <div id="root" data-composition-id="${id}" data-width="${W}" data-height="${H}">
    <div id="${id}-root" style="position:absolute;inset:0">
      <div id="${id}-in"><div id="${id}-stage"><div id="${id}-cam"><div id="${id}-beat"><div id="${id}-fx">
${html}
      </div></div></div></div></div>
    </div>
  </div>
  <script>
    (function () {
      const tl = gsap.timeline({ paused: true })
      gsap.set(['#${id}-in', '#${id}-cam', '#${id}-beat', '#${id}-fx'], { x: 0, y: 0, scale: 1 })
      ${arrive(id, arriveKind, seedOf(id))}
      ${amount ? pulse(`#${id}-beat`, kicks, { amount, end: dur }) : ''}
${js.map((l) => `      ${l}`).join('\n')}
      tl.set({}, {}, ${r(dur)})
      window.__timelines['${id}'] = tl
    })()
  </script>
</template>
`
}

const drift = (id, dur, to = 1.02) => `tl.fromTo('#${id}-stage', { scale: 1 }, { scale: ${to}, duration: ${r(dur)}, ease: 'none' }, 0)`
// an impact jolts the frame vertically (a sideways shake would push the left edge out of the safe area)
const shake = (id, t) =>
  `tl.to('#${id}-cam', { y: 9, duration: 0.035, ease: 'none' }, ${r(t + 0.12)}).to('#${id}-cam', { y: -7, duration: 0.035, ease: 'none' }, '>').to('#${id}-cam', { y: 3, duration: 0.035, ease: 'none' }, '>').to('#${id}-cam', { y: 0, duration: 0.035, ease: 'none' }, '>')`
const punch = (id, t, s = 1.035) =>
  `tl.to('#${id}-cam', { scale: ${s}, duration: 0.07, ease: 'power2.out' }, ${r(t)}).to('#${id}-cam', { scale: 1, duration: 0.32, ease: 'power3.out' }, ${r(t + 0.07)})`

/** A kicker word: scrambles in (monospaced roles) or rises from its mask. Returns [html, js]. */
function kickerWord(id, k, text, t, style, size, extraCls = 'ink') {
  const sel = `#${id}-k${k}`
  if (style.fx.kicker === 'scramble') {
    return [`<span id="${id}-k${k}" class="w kicker ${extraCls}" style="${px(size)}">${esc(text)}</span>`, scramble(sel, text, t, { frames: Math.min(10, 4 + text.length), seed: seedOf(id + k) })]
  }
  return [`<span class="mask" style="${px(size)}"><span id="${id}-k${k}" class="w kicker ${extraCls}" style="${px(size)}">${esc(text)}</span></span>`, enter(sel, t, 'rise')]
}

/** Split a long hyphenated hero into two lines at the hyphen ("audio-reactive" → "audio-", "reactive"). */
function heroLines(text) {
  if (text.length > 9 && text.includes('-')) {
    const i = text.indexOf('-')
    return [text.slice(0, i + 1), text.slice(i + 1)]
  }
  return [text]
}

/** A giant outlined word drifting behind a scene — texture for a black ground. */
function marquee(id, word, style, top, dur, dir = -1) {
  const text = Array(4).fill(clean(word)).join(' · ')
  const size = 300
  const w = width(text, { ...measure(style.hero), size })
  return {
    html: `<div id="${id}-mq" class="marquee hero" ${DECOR} style="top:${top}px;${px(size)}">${esc(text)}</div>`,
    js: `tl.fromTo('#${id}-mq', { x: ${dir < 0 ? 0 : r(-w / 2)} }, { x: ${dir < 0 ? r(-w / 2) : 0}, duration: ${r(dur)}, ease: 'none' }, 0)`,
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// knockout — the hook. The hero word is lit from frame 0 (the cover already shows the payoff through it) and hits when
// the voice says it; words before it ride above as kickers, words after sit below in the body role.

export function knockout({ id, dur, words, plate, plateFrom = 0, style, kicks, arriveKind }) {
  const hitIdx = words.findIndex((w) => w.hit)
  const hi = hitIdx === -1 ? words.length - 1 : hitIdx
  const before = words.slice(0, hi)
  const hero = words[hi]
  const after = words.slice(hi + 1)
  const lines = heroLines(clean(hero.text))
  const mode = style.fx.hero
  const knock = mode === 'knockout'
  // laid down from the top of the safe area: the line before the hero, the hero, the words after it
  const scrambled = style.fx.kicker === 'scramble'
  const kb = before.length ? block([before.map((w) => w.text).join(' ')], style.kicker, 96, TOP, { words: [before.length], masked: !scrambled }) : { size: 0, boxTop: TOP, bottom: TOP - 30 }
  const hb = block(lines, style.hero, 360, kb.bottom + 30, { hit: true })
  const ab = after.length ? block([after.map((w) => w.text).join(' ')], style.body, 190, hb.bottom + 28, { words: [after.length], masked: true }) : null
  const heroSpan = (l, k, pre) => sy(style.hero, `<span id="${id}-${pre}${k}" class="w hero" style="${px(hb.size)}">${heroText(l, style)}</span>`)
  const line = (inner, k, cls, attrs = '') => `          <div class="line ${cls}" ${attrs} style="top:${r(hb.boxTop + k * hb.pitch)}px">${inner}</div>`
  const echo = style.fx.echo
    ? lines.map((l, k) => [1, 2, 3].map((e) => `          <div class="line echo" ${DECOR} style="top:${r(hb.boxTop + k * hb.pitch + e * 26)}px;opacity:${r(0.42 / e)}">${sy(style.hero, `<span class="w hero" style="${px(hb.size)}">${heroText(l, style)}</span>`)}</div>`).join('\n')).join('\n')
    : ''
  const css = `${knock ? backdropCss(id) : ''}
#${id}-plate { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(${knock ? 1.35 : 0.42}) saturate(1.25) contrast(1.08); }
#${id}-mask { position: absolute; inset: 0; background: #000; mix-blend-mode: multiply; }
#${id}-mask .hero { color: #fff; }
#${id}-over { position: absolute; inset: 0; }
#${id}-over .outline .hero, #${id}-over .echo .hero { color: transparent; -webkit-text-stroke: 2.5px rgba(244, 242, 237, 0.85); }
#${id}-over .solid .hero { color: var(--ink); }`
  const kick = before.map((w, k) => kickerWord(id, k, w.text, at(w), style, kb.size))
  const mq = marquee(id, lines.join(''), style, 1330, dur)
  const heroLayer = knock ? `        <div id="${id}-mask">\n${lines.map((l, k) => line(heroSpan(l, k, 'h'), k, '')).join('\n')}\n        </div>` : ''
  const overLines = knock
    ? lines.map((l, k) => line(heroSpan(l, k, 'o'), k, 'outline')).join('\n')
    : lines.map((l, k) => line(mode === 'rgb' ? rgbHtml(`${id}-h${k}`, 'w hero', px(hb.size), esc(l)) : heroSpan(l, k, 'h'), k, 'solid')).join('\n')
  const plateHtml = `<video id="${id}-plate" class="clip" src="${plate}" data-start="0" data-duration="${r(dur)}" data-media-start="${r(plateFrom)}" muted playsinline data-hf-media-start-basis="local"></video>`
  // knockout: the world, blurred and dark, fills the frame; the letters are windows onto it sharp and bright
  const html = `${knock ? `        ${backdropHtml(id, plate, dur, plateFrom)}\n        <div id="${id}-knock">\n        ${plateHtml}\n${heroLayer}\n        </div>` : `        ${plateHtml}`}
        <div id="${id}-over">
          ${knock ? '' : mq.html}
${echo}
${overLines}
          ${before.length ? `<div class="line" style="top:${kb.boxTop}px;gap:${r(kb.size * GAP)}px">${kick.map((k) => k[0]).join('')}</div>` : ''}
          ${ab ? maskedLine(id, 'a', after, 'body', ab.size, ab.boxTop) : ''}
        </div>`
  const heroSel = lines.flatMap((_, k) => (knock ? [`#${id}-h${k}`, `#${id}-o${k}`] : [`#${id}-h${k}`]))
  const plateRest = `brightness(${knock ? 1.35 : 0.42}) saturate(1.25) contrast(1.08)`
  const js = [
    drift(id, dur),
    ...(knock ? [] : [mq.js]),
    ...kick.map((k) => k[1]),
    // the hit: the letters swell from the left edge, the world inside them flares, the frame punches
    `tl.fromTo(${JSON.stringify(heroSel)}, { scale: 1 }, { scale: 1.06, duration: 0.07, ease: 'power2.out', transformOrigin: '0% 50%' }, ${at(hero)}).to(${JSON.stringify(heroSel)}, { scale: 1, duration: 0.4, ease: 'power3.out' }, ${r(at(hero) + 0.07)})`,
    `tl.to('#${id}-plate', { filter: 'brightness(${knock ? 2.2 : 0.9}) saturate(1.25) contrast(1.08)', duration: 0.06, ease: 'none' }, ${at(hero)}).to('#${id}-plate', { filter: '${plateRest}', duration: 0.45, ease: 'power2.out' }, ${r(at(hero) + 0.06)})`,
    ...(knock ? [flareBg(id, at(hero))] : []),
    punch(id, at(hero)),
    ...(style.fx.echo ? [`tl.from('#${id}-over .echo', { opacity: 0, y: -20, duration: 0.25, ease: 'power3.out', stagger: 0.05 }, ${r(at(hero) + 0.05)})`] : []),
    ...(mode === 'rgb' ? lines.map((_, k) => `${rgb(`${id}-h${k}`, 0, 0.3, { seed: seedOf(id + k) })}; ${rgb(`${id}-h${k}`, at(hero), 0.35, { seed: seedOf(id + k + 'h'), amp: 26 })}`) : []),
    ...(style.fx.tear ? [tear(`#${id}-fx`, 0.02, { seed: seedOf(id + 'open') }), tear(`#${id}-fx`, at(hero), { seed: seedOf(id + 'hit') })] : []),
    ...(style.hero.pump ? [pump(`#${id}-root .hero .ch`, kicks, { axis: style.hero.pump, from: style.hero.pumpFrom, to: style.hero.pumpTo, end: dur, wave: WAVE })] : []),
    ...after.map((w, k) => `${enter(`#${id}-a${k}`, at(w), 'slam')};${shake(id, at(w))}`),
  ]
  const hits = [{ t: at(hero), kind: 'hit' }, ...after.map((w) => ({ t: at(w), kind: 'land' })), ...(style.fx.tear ? [{ t: at(hero), kind: 'glitch' }] : []), ...(scrambled && before.length ? [{ t: at(before[0]), kind: 'tick' }] : [])]
  return { html: wrap(id, dur, css, html, js, { style, kicks, arriveKind }), hits }
}

// ---------------------------------------------------------------------------------------------------------------------
// strike — each struck word slams in the hero face, a Tungsten slash cuts it and its halves part; the struck word
// drifts huge and hollow below. Groups (the words before a strike plus the strike) replace each other.

export function strike({ id, dur, words, style, kicks, arriveKind }) {
  const groups = []
  let cur = []
  for (const w of words) {
    cur.push(w)
    if (w.strike) {
      groups.push(cur)
      cur = []
    }
  }
  if (cur.length) groups.push(cur)
  const css = `
#${id}-root .group { position: absolute; inset: 0; }
#${id}-root .struck { position: absolute; left: ${X}px; display: grid; justify-items: start; }
#${id}-root .struck > * { grid-area: 1 / 1; }
#${id}-root .struck .hero { color: var(--ink); }
#${id}-root .top { clip-path: inset(0 0 50% 0); }
#${id}-root .bot { clip-path: inset(50% 0 0 0); }
#${id}-root .slash { width: 980px; height: 18px; margin-left: -60px; align-self: center; background: var(--accent); }`
  let html = ''
  const js = [drift(id, dur)]
  const hits = []
  const scrambled = style.fx.kicker === 'scramble'
  groups.forEach((g, n) => {
    const struck = g.find((w) => w.strike) ?? g.at(-1)
    const label = g.filter((w) => w !== struck)
    const start = at(g[0])
    const next = groups[n + 1] ? at(groups[n + 1][0]) : null
    const sid = `${id}-g${n}`
    const angle = n % 2 ? 8 : -8
    const word = clean(struck.text)
    const lb = label.length ? block([label.map((w) => w.text).join(' ')], style.kicker, 96, TOP, { words: [label.length], masked: !scrambled }) : { size: 0, boxTop: TOP, bottom: TOP - 26 }
    // a compound word too small on one line breaks at its inner capital (TouchDesigner → TOUCH / DESIGNER)
    const parts = word.replace(/([a-z])([A-Z])/g, '$1\n$2').split('\n')
    // (the rows share one scaleY wrapper: a joint block)
    let rows = [word]
    let sb = block(rows, style.hero, 320, lb.bottom + 26, { joint: true })
    if (sb.size < 200 && parts.length > 1) {
      const two = block(parts, style.hero, 320, lb.bottom + 26, { joint: true })
      if (two.size > sb.size) [rows, sb] = [parts, two]
    }
    const boxTop = sb.boxTop
    const mq = marquee(sid, word, style, Math.round(sb.bottom + 140), Math.max(0.5, dur - start), n % 2 ? 1 : -1)
    const kick = label.map((w, k) => kickerWord(sid, k, w.text, at(w), style, lb.size))
    const text = rows.map(esc).join('<br>')
    html += `        <div id="${sid}" class="group">
          ${mq.html}
          ${label.length ? `<div class="line" style="top:${lb.boxTop}px;gap:${r(lb.size * GAP)}px">${kick.map((k) => k[0]).join('')}</div>` : ''}
          <div class="struck" style="top:${boxTop}px">${sy(style.hero, `<span id="${sid}-t" class="w hero top" style="${px(sb.size)}">${text}</span>`)}${sy(style.hero, `<span id="${sid}-b" class="w hero bot" style="${px(sb.size)}">${text}</span>`)}<div id="${sid}-x" class="slash"></div></div>
        </div>\n`
    const room = next === null ? 1 : next - at(struck)
    const cut = r(at(struck) + Math.min(0.24, Math.max(0.14, room - 0.45)))
    js.push(`gsap.set('#${sid}', { autoAlpha: 0 }); tl.set('#${sid}', { autoAlpha: 1 }, ${start})`)
    js.push(mq.js.replace(/, 0\)$/, `, ${start})`))
    for (const k of kick) js.push(k[1])
    js.push(enter(`#${sid}-t, #${sid}-b`, at(struck), style.fx.enter === 'stretch' ? 'stretch' : 'slam'))
    js.push(shake(id, at(struck)))
    js.push(`gsap.set('#${sid}-x', { rotation: ${angle}, scaleX: 0, transformOrigin: '0% 50%' })`)
    js.push(`tl.to('#${sid}-x', { scaleX: 1, duration: 0.11, ease: 'power3.out' }, ${cut})`)
    // the halves part up and down (never sideways, out of the column)
    js.push(`tl.to('#${sid}-t', { y: -34, rotation: ${angle > 0 ? 2 : -2}, opacity: 0.28, duration: 0.32, ease: 'power3.out' }, ${r(cut + 0.08)})`)
    js.push(`tl.to('#${sid}-b', { y: 34, rotation: ${angle > 0 ? -2 : 2}, opacity: 0.28, duration: 0.32, ease: 'power3.out' }, ${r(cut + 0.08)})`)
    js.push(`tl.to('#${sid}-x', { opacity: 0, duration: 0.25, ease: 'power2.in' }, ${r(cut + 0.2)})`)
    if (style.fx.tear) js.push(tear(`#${id}-fx`, cut, { seed: seedOf(sid) }))
    if (next !== null) js.push(`tl.to('#${sid}', { y: -70, autoAlpha: 0, duration: 0.1, ease: 'power2.in' }, ${r(Math.max(cut + 0.3, next - 0.1))})`)
    hits.push({ t: at(struck), kind: 'land' }, { t: cut, kind: 'slash' })
    if (style.fx.tear) hits.push({ t: cut, kind: 'glitch' })
  })
  return { html: wrap(id, dur, css, html, js, { style, kicks, arriveKind }), hits }
}

// ---------------------------------------------------------------------------------------------------------------------
// The take layer: the video is the real app; the camera eases between the recorded focus points (clamped so the UI
// always fills the window), the big cursor follows the logged path inside the same transform, a click presses it,
// sends a Tungsten ripple and outlines what it clicked; carried files ride under it until the drop.
// Take time τ plays at scene time t0 + τ / rate.

function takeLayer(id, take, t0, slot, win) {
  const vp = take.viewport
  const base = win.h / vp.h
  const rate = take.rate
  const T = (x) => r(t0 + x / rate)
  const cam = (k) => {
    const sc = k.zoom * base
    const x = Math.min(0, Math.max(win.w - vp.w * sc, win.w / 2 - k.x * sc))
    const y = Math.min(0, Math.max(win.h - vp.h * sc, win.h / 2 - k.y * sc))
    return { x: r(x), y: r(y), scale: r(sc) }
  }
  const keys = take.camera.length ? take.camera : [{ t: 0, x: vp.w / 2, y: vp.h / 2, zoom: 1 }]
  const chips = take.carry ? take.carry.labels.map((l, k) => `<div class="chip" id="${id}-chip${k}"><i></i>${esc(l)}</div>`).join('') : ''
  const html = `          <div id="${id}-view"><video id="${id}-take" class="clip" src="${take.src}" data-start="${r(t0)}" data-duration="${r(slot)}" data-media-start="0" data-playback-rate="${r(rate)}" muted playsinline data-hf-media-start-basis="local" style="width:${vp.w}px;height:${vp.h}px"></video>
            <div id="${id}-hl0" class="hl"></div><div id="${id}-hl1" class="hl"></div>
            <div id="${id}-ring0" class="ring"></div><div id="${id}-ring1" class="ring"></div><div id="${id}-ring2" class="ring"></div>
            <div id="${id}-cur"><img id="${id}-arrow" src="assets/kit/cursor.svg" alt="" /><div id="${id}-chips">${chips}</div></div>
          </div>`
  const css = `
#${id}-view { position: absolute; left: 0; top: 0; width: ${vp.w}px; height: ${vp.h}px; transform-origin: 0 0; }
#${id}-view video { position: absolute; left: 0; top: 0; }
#${id}-cur { position: absolute; left: 0; top: 0; width: 0; height: 0; }
#${id}-arrow { position: absolute; left: -4.6px; top: -2.9px; width: 28px; height: 28px; transform-origin: 4.6px 2.9px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.5)); }
#${id}-chips { position: absolute; left: 26px; top: 30px; display: flex; flex-direction: column; gap: 7px; }
#${id}-root .chip { font-family: 'RK Mono', monospace; font-size: ${Math.ceil(30 / Math.max(0.5, base))}px; color: #eee; background: #1b1b1b; border: 1px solid rgba(255,255,255,0.16); border-radius: 10px; padding: 0.25em 0.6em 0.25em 0.45em; white-space: nowrap; display: flex; align-items: center; gap: 0.25em; box-shadow: 0 4px 10px rgba(0,0,0,0.45); }
#${id}-root .chip i { display: block; width: 0.22em; height: 0.9em; border-radius: 2px; background: var(--accent); }
#${id}-root .ring { position: absolute; left: -27px; top: -27px; width: 54px; height: 54px; border-radius: 50%; border: 3px solid var(--accent); opacity: 0; }
#${id}-root .hl { position: absolute; left: 0; top: 0; width: 10px; height: 10px; border: 2.5px solid var(--accent); border-radius: 6px; opacity: 0; box-shadow: 0 0 0 4px rgba(255, 171, 48, 0.18); }`
  const js = [`gsap.set('#${id}-view', ${JSON.stringify(cam(keys[0]))})`]
  for (const k of keys.slice(1)) js.push(`tl.to('#${id}-view', { ...${JSON.stringify(cam(k))}, duration: 0.6, ease: 'power2.inOut' }, ${T(k.t)})`)
  if (take.cursor.length) {
    const c0 = take.cursor[0]
    js.push(`gsap.set('#${id}-cur', { x: ${c0.x0}, y: ${c0.y0} })`)
    for (const m of take.cursor) js.push(`tl.to('#${id}-cur', { x: ${m.x1}, y: ${m.y1}, duration: ${r(Math.max(0.05, (m.t1 - m.t0) / rate))}, ease: 'power2.inOut' }, ${T(m.t0)})`)
  } else js.push(`gsap.set('#${id}-cur', { opacity: 0 })`)
  const outlined = (c) => c.box && c.box.w < vp.w * 0.6
  for (const [i, c] of take.clicks.entries()) {
    js.push(`tl.to('#${id}-arrow', { scale: 0.8, duration: 0.05, ease: 'power2.in' }, ${T(c.t)}).to('#${id}-arrow', { scale: 1, duration: 0.14, ease: 'power2.out' }, ${r(T(c.t) + 0.05)})`)
    js.push(`tl.set('#${id}-ring${i % 3}', { x: ${c.x}, y: ${c.y}, scale: 0.25, opacity: 0.95 }, ${T(c.t)}).to('#${id}-ring${i % 3}', { scale: 1.7, opacity: 0, duration: 0.45, ease: 'power2.out' }, ${T(c.t)})`)
    // what was clicked gets an accent outline for a moment — the eye knows where to look
    if (outlined(c)) {
      const p = 4
      const hl = `#${id}-hl${i % 2}`
      // two outlines take turns; on fast clicks one is reused sooner, so its fade ends before that reuse
      const t0 = T(c.t)
      const reuse = take.clicks.findIndex((d, k) => k > i && k % 2 === i % 2 && outlined(d))
      const room = reuse === -1 ? Infinity : T(take.clicks[reuse].t) - 0.02 - t0
      const inDur = r(Math.min(0.16, room / 3))
      const outDur = r(Math.min(0.3, room / 3))
      const outAt = r(Math.max(t0 + inDur, Math.min(t0 + 0.55, t0 + room - outDur)))
      js.push(`tl.set('${hl}', { x: ${r(c.box.x - p)}, y: ${r(c.box.y - p)}, width: ${r(c.box.w + 2 * p)}, height: ${r(c.box.h + 2 * p)}, opacity: 0, scale: 1.25, transformOrigin: '50% 50%' }, ${t0}).to('${hl}', { opacity: 1, scale: 1, duration: ${inDur}, ease: 'power3.out' }, ${t0}).to('${hl}', { opacity: 0, duration: ${outDur}, ease: 'power2.in' }, ${outAt})`)
    }
  }
  if (take.carry) {
    js.push(`gsap.set('#${id}-chips .chip', { opacity: 0, x: 14 })`)
    js.push(`tl.to('#${id}-chips .chip', { opacity: 1, x: 0, duration: 0.25, ease: 'power3.out', stagger: 0.05 }, ${T(take.carry.from)})`)
    if (take.carry.until !== null) js.push(`tl.to('#${id}-chips', { scale: 0.5, opacity: 0, duration: 0.22, ease: 'power2.in', transformOrigin: '0 0' }, ${T(take.carry.until)})`)
  }
  const hits = [...take.clicks.map((c) => ({ t: T(c.t), kind: 'click' })), ...(take.marks.drop !== undefined ? [{ t: T(take.marks.drop), kind: 'land' }] : []), ...(take.marks.wired !== undefined ? [{ t: r(T(take.marks.wired) + 0.08), kind: 'hit' }] : [])]
  return { html, css, js, hits }
}

const PAGES = { 'media-stems': 'Media & Stems', 'scene-shapes': 'Scene & Shapes', look: 'Look', routing: 'Routing', camera: 'Camera', timeline: 'Timeline', deliver: 'Deliver' }

// ---------------------------------------------------------------------------------------------------------------------
// step — a progress strip (01 / 03), a card (STEP · giant numeral with echoes), then the take in a window: the app's
// page name scrambles in above it, the rest of the line types on under it in the body role.

export function step({ id, dur, words, n, total, cardEnd, take, takeId, plate, plateFrom = 0, style, kicks, arriveKind }) {
  const num = String(n).padStart(2, '0')
  const card = words.filter((w) => w.start - LEAD < cardEnd)
  const caption = words.filter((w) => !card.includes(w))
  // the window holds the app inside the safe column; the caption sits under it, above the platform's own text
  const win = { x: X, y: TOP + 96, w: SAFE.right - X, h: 640 }
  const capTop = win.y + win.h + 30
  const nb = block([num], style.numeral, 700, TOP + 150)
  // the caption on one line or two, whichever sets it bigger
  const capBlock = (rows) => block(rows.map((ws) => ws.map((w) => w.text).join(' ')), style.body, 84, capTop, { words: rows.map((ws) => ws.length), masked: true })
  let capRows = [caption]
  let cb = caption.length ? capBlock(capRows) : null
  if (caption.length > 2) {
    const two = twoLines(caption, style.body)
    const cb2 = capBlock(two)
    if (cb2.size > cb.size) [capRows, cb] = [two, cb2]
  }
  const page = take?.page ? PAGES[take.page] ?? take.page : null
  // the world the reel is about, far back and dark: the app sits inside it instead of on flat black
  const ambient = take && plate
  const css = `${ambient ? `
#${id}-amb { position: absolute; left: -120px; top: -120px; width: ${W + 240}px; height: ${H + 240}px; object-fit: cover; filter: blur(40px) brightness(0.2) saturate(1.3); }` : ''}
#${id}-card { position: absolute; inset: 0; }
#${id}-label { position: absolute; left: ${X}px; top: ${TOP + 72}px; font-size: 54px; }
#${id}-numwrap { position: absolute; left: ${X}px; top: ${nb.boxTop}px; overflow: hidden; padding: 0 40px 30px 0; }
#${id}-num { display: block; color: var(--ink); }
#${id}-root .numecho { position: absolute; left: 0; color: transparent; -webkit-text-stroke: 2.5px rgba(244, 242, 237, 0.5); }
#${id}-progress { position: absolute; left: ${X}px; right: ${W - SAFE.right}px; top: ${TOP}px; display: flex; gap: 10px; align-items: center; }
#${id}-progress .seg { flex: 1; height: 6px; border-radius: 3px; background: rgba(244, 242, 237, 0.16); overflow: hidden; }
#${id}-progress .seg i { display: block; height: 100%; width: 100%; background: var(--accent); transform-origin: 0 50%; }
#${id}-progress b { font-family: 'RK Mono', monospace; font-weight: 600; font-size: 30px; color: var(--ink); margin-right: 8px; letter-spacing: 0.04em; }
#${id}-win { position: absolute; left: ${win.x}px; top: ${win.y}px; width: ${win.w}px; height: ${win.h}px; border-radius: 22px; overflow: hidden; background: #0d0d0d; box-shadow: 0 0 0 1px rgba(255,255,255,0.13), 0 30px 80px rgba(0,0,0,0.6); }
#${id}-standin { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.32; }
#${id}-tag { position: absolute; left: 40px; bottom: 34px; font-size: 30px; color: #cfcfcf; }
#${id}-page { position: absolute; left: ${X}px; top: ${win.y - 44}px; font-size: 28px; color: #bdbbb6; letter-spacing: 0.08em; }`
  const layer = take ? takeLayer(id, take, cardEnd, dur - cardEnd, win) : null
  const view = layer
    ? layer.html
    : `          <video id="${id}-standin" class="clip" src="${plate}" data-start="${r(cardEnd)}" data-duration="${r(dur - cardEnd)}" muted playsinline data-hf-media-start-basis="local"></video>
          <div id="${id}-tag" class="mono">take · ${esc(takeId ?? id)} · not recorded yet</div>`
  const echoes = style.fx.echo ? [3, 2, 1].map((e) => `<span class="num numecho" ${DECOR} style="${px(nb.size)};top:${e * 30}px;opacity:${r(0.5 / e)}">${num}</span>`).join('') : ''
  let k0 = 0
  const capHtml = cb ? capRows.map((ws, row) => { const h = maskedLine(id, 'c', ws, 'body', cb.size, r(capTop + row * cb.pitch)).replace(new RegExp(`id="${id}-c(\\d+)"`, 'g'), (_, k) => `id="${id}-c${k0 + Number(k)}"`); k0 += ws.length; return h }).join('\n          ') : ''
  const html = `${ambient ? `        <video id="${id}-amb" class="clip" src="${plate}" data-start="0" data-duration="${r(dur)}" data-media-start="${r(plateFrom)}" muted playsinline data-hf-media-start-basis="local"></video>\n` : ''}        <div id="${id}-progress"><b>${num} / ${String(total).padStart(2, '0')}</b>${Array.from({ length: total }, (_, i) => `<span class="seg"><i id="${id}-seg${i}"></i></span>`).join('')}</div>
        <div id="${id}-card">
          <div id="${id}-label" class="kicker accent">Step</div>
          <div id="${id}-numwrap"><div style="position:relative">${echoes}<span id="${id}-num" class="num" style="${px(nb.size)}">${num}</span></div></div>
        </div>
        <div id="${id}-take-scene" style="position:absolute;inset:0">
          ${page ? `<div id="${id}-page" class="mono"></div>` : ''}
          <div id="${id}-win">
${view}
          </div>
          ${capHtml}
        </div>`
  const stepWord = card[0] ?? { start: 0.1 }
  const js = [
    `gsap.set('#${id}-take-scene', { autoAlpha: 0 })`,
    ...Array.from({ length: total }, (_, i) => `gsap.set('#${id}-seg${i}', { scaleX: ${i < n - 1 ? 1 : 0} })`),
    `tl.to('#${id}-seg${n - 1}', { scaleX: 1, duration: ${r(Math.max(0.3, cardEnd))}, ease: 'power2.inOut' }, 0)`,
    style.fx.kicker === 'scramble' ? scramble(`#${id}-label`, 'STEP', at(stepWord), { frames: 7, seed: seedOf(id) }) : `tl.from('#${id}-label', { x: 40, opacity: 0, duration: 0.3, ease: 'power3.out' }, ${at(stepWord)})`,
    `tl.from('#${id}-num', { yPercent: 100, duration: 0.36, ease: 'power4.out' }, ${at(stepWord)})`,
    ...(style.fx.echo ? [`tl.from('#${id}-card .numecho', { yPercent: 100, duration: 0.4, ease: 'power4.out', stagger: 0.05 }, ${r(at(stepWord) + 0.06)})`] : []),
    ...(style.numeral.pump ? [pump(`#${id}-num`, kicks, { axis: style.numeral.pump, from: style.numeral.pumpFrom, to: style.numeral.pumpTo, end: cardEnd })] : []),
    `tl.to('#${id}-card', { yPercent: -6, autoAlpha: 0, duration: 0.14, ease: 'power2.in' }, ${r(cardEnd - 0.14)})`,
    `tl.set('#${id}-take-scene', { autoAlpha: 1 }, ${r(cardEnd)})`,
    `tl.fromTo('#${id}-win', { scale: 1.08, filter: 'blur(14px)', opacity: 0, transformOrigin: '0% 0%' }, { scale: 1, filter: 'blur(0px)', opacity: 1, duration: 0.3, ease: 'power3.out' }, ${r(cardEnd)})`,
    ...(page ? [scramble(`#${id}-page`, page.toUpperCase(), r(cardEnd + 0.08), { frames: 9, seed: seedOf(id + 'page') })] : []),
    ...caption.map((w, k) => (w.hit ? `${enter(`#${id}-c${k}`, at(w), 'slam')};${punch(id, at(w), 1.03)}` : enter(`#${id}-c${k}`, at(w), 'rise'))),
  ]
  if (layer) js.push(...layer.js)
  if (!take) js.push(`tl.fromTo('#${id}-standin', { scale: 1.06 }, { scale: 1, duration: ${r(dur - cardEnd)}, ease: 'none' }, ${r(cardEnd)})`)
  const hits = [{ t: at(stepWord), kind: 'land' }, { t: r(cardEnd), kind: 'cut' }, ...caption.filter((w) => w.hit).map((w) => ({ t: at(w), kind: 'hit' })), ...(layer ? layer.hits : [])]
  return { html: wrap(id, dur, css + (layer ? layer.css : ''), html, js, { style, kicks, arriveKind, pulseAmount: 0.008 }), hits }
}

// ---------------------------------------------------------------------------------------------------------------------
// montage — b-roll cut on the beat: a different world per cut, full-bleed, a giant word slamming on each, a small
// index counting through. The worlds are the owner's own looks, rendered on this bed and started where the bed is.

export function montage({ id, dur, cuts, words, style, kicks, arriveKind }) {
  const wordTop = TOP + 210
  // a cut without a word is pictures only (a fast pass: the worlds change under one steady line)
  const blocks = cuts.map((c) => (clean(c.word) ? block([clean(c.word)], style.hero, 300, wordTop) : null))
  const css = `
#${id}-root .cut { position: absolute; inset: 0; }
#${id}-root .cut video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#${id}-root .cut .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.12) 42%, rgba(0,0,0,0.05) 60%, rgba(0,0,0,0.4) 100%); }
#${id}-root .cut .word .hero { color: var(--ink); text-shadow: 0 6px 40px rgba(0,0,0,0.55); }
#${id}-root .w.body { text-shadow: 0 2px 22px rgba(0,0,0,0.7), 0 0 3px rgba(0,0,0,0.6); }
#${id}-root .idx { position: absolute; left: ${X}px; top: ${TOP}px; font-size: 30px; color: var(--ink); letter-spacing: 0.06em; }`
  let html = ''
  const js = []
  const hits = []
  cuts.forEach((c, i) => {
    const cid = `${id}-c${i}`
    const t0 = r(c.t)
    const len = r(c.len)
    const word = clean(c.word)
    const b = blocks[i]
    html += `        <div id="${cid}" class="cut">
          <video id="${cid}-v" class="clip" src="${c.plate}" data-start="${t0}" data-duration="${len}" data-media-start="${r(c.from)}" muted playsinline data-hf-media-start-basis="local"></video>
          <div id="${cid}-z" class="shade"></div>
          ${b ? `<div class="line word" style="top:${b.boxTop}px">${style.fx.hero === 'rgb' ? rgbHtml(`${cid}-w`, 'w hero', px(b.size), esc(word)) : sy(style.hero, `<span id="${cid}-w" class="w hero" style="${px(b.size)}">${heroText(word, style)}</span>`)}</div>` : ''}
          <div class="idx mono">${String(i + 1).padStart(2, '0')} / ${String(cuts.length).padStart(2, '0')}</div>
        </div>\n`
    js.push(`gsap.set('#${cid}', { autoAlpha: 0 }); tl.set('#${cid}', { autoAlpha: 1 }, ${t0})`)
    if (i < cuts.length - 1) js.push(`tl.set('#${cid}', { autoAlpha: 0 }, ${r(c.t + c.len)})`)
    if (b) js.push(enter(`#${cid}-w`, t0, style.fx.enter === 'stretch' ? 'stretch' : 'slam'))
    if (b && style.fx.hero === 'rgb') js.push(rgb(`${cid}-w`, t0, 0.3, { seed: seedOf(cid) }))
    // the word swells letter by letter on the kicks under its cut, like the world behind it
    if (b && style.hero.pump && style.fx.hero !== 'rgb') js.push(pump(`#${cid}-w .ch`, kicks, { axis: style.hero.pump, from: style.hero.pumpFrom, to: style.hero.pumpTo, start: c.t, end: c.t + c.len, wave: WAVE }))
    // (set then tween: a fromTo placed later would apply its "from" at once and blur the first cut)
    if (i > 0) js.push(style.fx.tear ? tear(`#${id}-fx`, t0, { seed: seedOf(cid) }) : `tl.set('#${id}-fx', { scale: 1.05, filter: 'blur(10px)' }, ${t0}).to('#${id}-fx', { scale: 1, filter: 'blur(0px)', duration: ${r(Math.min(0.18, len * 0.25))}, ease: 'power3.out' }, ${t0})`)
    hits.push({ t: t0, kind: i % 2 ? 'land' : 'hit' })
  })
  // a line said over the montage rides under the words, on one line or two
  if (words?.length) {
    const bottoms = blocks.filter(Boolean).map((b) => b.bottom)
    const top = bottoms.length ? Math.max(...bottoms) + 40 : wordTop
    let rows = [words]
    let cb = block([words.map((w) => w.text).join(' ')], style.body, 64, top, { words: [words.length], masked: true })
    if (cb.size < 46 && words.length > 2) {
      rows = twoLines(words, style.body)
      cb = block(rows.map((ws) => ws.map((w) => w.text).join(' ')), style.body, 64, top, { words: rows.map((ws) => ws.length), masked: true })
    }
    let k0 = 0
    for (const [row, ws] of rows.entries()) {
      html += `        ${maskedLine(id, 'v', ws, 'body', cb.size, r(top + row * cb.pitch)).replace(new RegExp(`id="${id}-v(\\d+)"`, 'g'), (_, k) => `id="${id}-v${k0 + Number(k)}"`)}\n`
      k0 += ws.length
    }
    words.forEach((w, k) => js.push(enter(`#${id}-v${k}`, at(w), 'rise')))
  }
  return { html: wrap(id, dur, css, html, js, { style, kicks, arriveKind, pulseAmount: 0.018 }), hits }
}

// ---------------------------------------------------------------------------------------------------------------------
// payoff — the render full-bleed on the drop, flaring on every kick (it is the product's own output, reacting to the
// music playing), then it settles into a poster frame inside the safe area with a giant caption under it.

export function payoff({ id, dur, plate, caption, plateFrom = 0, style, kicks, arriveKind }) {
  const frameAt = r(dur * 0.6)
  const frameBottom = 1030
  const capWord = style.hero.upper ? caption.toUpperCase() : caption
  const cb = block([capWord], style.hero, 220, frameBottom + 34, { words: [capWord.split(' ').length], masked: true })
  const css = `
#${id}-stage { transform-origin: 50% 50%; }
#${id}-clip { position: absolute; inset: 0; clip-path: inset(0px 0px 0px 0px round 0px); }
#${id}-plate { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#${id}-cap { position: absolute; left: ${X}px; top: ${cb.boxTop}px; display: flex; }
#${id}-cap .hero { color: var(--ink); }`
  const capHtml = style.fx.hero === 'rgb' ? rgbHtml(`${id}-c`, 'w hero', px(cb.size), esc(caption)) : sy(style.hero, `<span id="${id}-c" class="w hero" style="${px(cb.size)}">${esc(caption)}</span>`)
  const html = `        <div id="${id}-clip"><video id="${id}-plate" class="clip" src="${plate}" data-start="0" data-duration="${r(dur)}" data-media-start="${r(plateFrom)}" muted playsinline data-hf-media-start-basis="local"></video></div>
        <div id="${id}-cap"><span class="mask" style="${px(cb.size)}">${capHtml}</span></div>`
  const flares = kicks.filter((k) => k > 0.3 && k < frameAt)
  const js = [
    `tl.fromTo('#${id}-stage', { scale: 1.16 }, { scale: 1, duration: 0.6, ease: 'expo.out' }, 0)`,
    `tl.fromTo('#${id}-plate', { filter: 'brightness(1.6)' }, { filter: 'brightness(1)', duration: 0.3, ease: 'power2.out' }, 0)`,
    ...flares.map((k) => `tl.to('#${id}-plate', { filter: 'brightness(1.28)', duration: 0.03, ease: 'none' }, ${r(k)}).to('#${id}-plate', { filter: 'brightness(1)', duration: 0.2, ease: 'power2.out' }, ${r(k + 0.03)})`),
    // the world settles into a frame on the safe column, the caption under it
    `tl.to('#${id}-clip', { clipPath: 'inset(${TOP}px ${W - SAFE.right}px ${H - frameBottom}px ${X}px round 10px)', duration: 0.55, ease: 'power3.inOut' }, ${frameAt})`,
    `tl.from('#${id}-c', { yPercent: 110, autoAlpha: 0, duration: 0.34, ease: 'power4.out' }, ${r(frameAt + 0.3)})`,
    ...(style.fx.hero === 'rgb' ? [rgb(`${id}-c`, r(frameAt + 0.3), 0.35, { seed: seedOf(id) })] : []),
    ...(style.fx.tear ? [tear(`#${id}-fx`, 0, { seed: seedOf(id + 'drop'), amp: 40 })] : []),
  ]
  return { html: wrap(id, dur, css, html, js, { style, kicks, arriveKind, pulseAmount: 0.03 }), hits: [{ t: 0, kind: 'boom' }, { t: r(frameAt + 0.3), kind: 'land' }] }
}

// ---------------------------------------------------------------------------------------------------------------------
// end — the name as a knockout over the same moving world (so the last frame flows into the first), the promise as a
// kicker, the address decoded in mono.

export function end({ id, dur, words, plate, url, plateFrom = 0, style, kicks, arriveKind, sharp = false }) {
  const name = words.findIndex((w) => /aura/i.test(w.text))
  const hero = words[name === -1 ? 0 : name]
  const rest = words.filter((w) => w !== hero)
  const second = rest.length && /studio/i.test(rest[0].text) ? rest.shift() : null
  const name0 = clean(hero.text)
  const nb = block([name0], style.hero, 440, TOP, { hit: true })
  const sb = second ? block([clean(second.text)], style.body, 220, nb.bottom + 14, { masked: true }) : { bottom: nb.bottom }
  const pb = rest.length ? block([rest.map((w) => w.text).join(' ')], style.kicker, 66, sb.bottom + 34, { words: [rest.length], masked: true }) : { bottom: sb.bottom, size: 0, boxTop: sb.bottom }
  const urlTop = r(pb.bottom + 26)
  // sharp: the world full-frame as it is, the name solid over a shade (no blurred ground, no letters cut from black)
  const css = sharp ? `
#${id}-plate { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(1.04) saturate(1.12) contrast(1.04); }
#${id}-shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0.66) 0%, rgba(0,0,0,0.3) 38%, rgba(0,0,0,0) 56%); }
#${id}-oname .hero { color: var(--ink); text-shadow: 0 6px 40px rgba(0,0,0,0.45); }
#${id}-root .w { text-shadow: 0 2px 22px rgba(0,0,0,0.7); }
#${id}-url { position: absolute; left: ${X}px; top: ${urlTop}px; font-size: 50px; letter-spacing: 0.01em; text-shadow: 0 2px 18px rgba(0,0,0,0.8); }` : `${backdropCss(id)}
#${id}-plate { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(1.45) saturate(1.25) contrast(1.08); }
#${id}-mask { position: absolute; inset: 0; background: #000; mix-blend-mode: multiply; }
#${id}-mask .hero { color: #fff; }
#${id}-oname .hero { color: transparent; -webkit-text-stroke: 2.5px rgba(244, 242, 237, 0.85); }
#${id}-url { position: absolute; left: ${X}px; top: ${urlTop}px; font-size: 50px; letter-spacing: 0.01em; }`
  const html = sharp ? `        <video id="${id}-plate" class="clip" src="${plate}" data-start="0" data-duration="${r(dur)}" data-media-start="${r(plateFrom)}" muted playsinline data-hf-media-start-basis="local"></video>
        <div id="${id}-shade"></div>
        <div id="${id}-oname" class="line" style="top:${nb.boxTop}px">${sy(style.hero, `<span id="${id}-on" class="w hero" style="${px(nb.size)}">${heroText(name0, style)}</span>`)}</div>
        ${second ? maskedLine(id, 's', [{ text: clean(second.text) }], 'body', sb.size, sb.boxTop) : ''}
        ${rest.length ? maskedLine(id, 'p', rest, 'kicker', pb.size, pb.boxTop) : ''}
        <div id="${id}-url" class="mono accent"></div>` : `        ${backdropHtml(id, plate, dur, plateFrom)}
        <div id="${id}-knock">
        <video id="${id}-plate" class="clip" src="${plate}" data-start="0" data-duration="${r(dur)}" data-media-start="${r(plateFrom)}" muted playsinline data-hf-media-start-basis="local"></video>
        <div id="${id}-mask"><div class="line" style="top:${nb.boxTop}px">${sy(style.hero, `<span id="${id}-n" class="w hero" style="${px(nb.size)}">${heroText(name0, style)}</span>`)}</div></div>
        </div>
        <div id="${id}-oname" class="line" style="top:${nb.boxTop}px">${sy(style.hero, `<span id="${id}-on" class="w hero" style="${px(nb.size)}">${heroText(name0, style)}</span>`)}</div>
        ${second ? maskedLine(id, 's', [{ text: clean(second.text) }], 'body', sb.size, sb.boxTop) : ''}
        ${rest.length ? maskedLine(id, 'p', rest, 'kicker', pb.size, pb.boxTop) : ''}
        <div id="${id}-url" class="mono accent"></div>`
  const urlAt = rest.length ? r(at(rest.at(-1)) + 0.25) : r(at(hero) + 0.8)
  const js = [
    drift(id, dur),
    `tl.from(${sharp ? `'#${id}-on'` : `['#${id}-n', '#${id}-on']`}, { scale: 1.3, opacity: 0, duration: 0.26, ease: 'expo.out', transformOrigin: '0% 55%' }, ${at(hero)})`,
    punch(id, at(hero)),
    ...(sharp ? [] : [flareBg(id, at(hero))]),
    ...(style.hero.pump ? [pump(`#${id}-root .hero .ch`, kicks, { axis: style.hero.pump, from: style.hero.pumpFrom, to: style.hero.pumpTo, end: dur, wave: WAVE })] : []),
    ...(style.fx.tear ? [tear(`#${id}-fx`, at(hero), { seed: seedOf(id) })] : []),
    ...(second ? [enter(`#${id}-s0`, at(second), 'rise')] : []),
    ...rest.map((w, k) => enter(`#${id}-p${k}`, at(w), 'rise')),
    scramble(`#${id}-url`, String(url), urlAt, { frames: 14, seed: seedOf(url) }),
  ]
  return { html: wrap(id, dur, css, html, js, { style, kicks, arriveKind }), hits: [{ t: at(hero), kind: 'hit' }, ...(second ? [{ t: at(second), kind: 'tick' }] : []), { t: urlAt, kind: 'tick' }] }
}

// ---------------------------------------------------------------------------------------------------------------------
// layer — the layers format (sound off / sound on). The owner's world fills the whole frame, sharp: rendered with only
// this beat's stems heard (looks/render.mjs --parts), so what moves is what plays. A giant label at the top (OFF, ON, a
// world's name), the spoken line under it, and across the bottom of the safe band one signal row per stem of the bed —
// its real loudness scrolling past a now-line (heard: solid; the next moment: faint; not heard in this beat: flat).

const ROW = { top: 946, pitch: 35, h: 28, label: 28, x0: 262, w: 516, now: 0.76, hist: 2.0 }

export function layer({ id, dur, words, plate, plateFrom = 0, label = '', rows = [], heard = true, style, kicks, arriveKind }) {
  const text = clean(label)
  // the type stays above the signal rows: the hero gives up size until the line under it clears them
  let hb = null
  let bb = null
  for (let max = 380; max >= 120; max -= 10) {
    hb = text ? block([style.hero.upper ? text.toUpperCase() : text], style.hero, max, TOP, { hit: true }) : null
    const bodyTop = hb ? hb.bottom + 26 : TOP
    bb = words.length ? block([words.map((w) => w.text).join(' ')], style.body, hb ? 92 : 150, bodyTop, { words: [words.length], masked: true }) : null
    if ((bb?.bottom ?? hb?.bottom ?? 0) <= ROW.top - 30) break
  }
  const nowX = ROW.x0 + ROW.w * ROW.now
  const pps = (ROW.w * ROW.now) / ROW.hist // pixels per second of signal
  const css = `
#${id}-plate { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(1.04) saturate(1.12) contrast(1.04); }
#${id}-shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0.18) 30%, rgba(0,0,0,0) 44%, rgba(0,0,0,0) 46%, rgba(0,0,0,0.42) 60%, rgba(0,0,0,0.72) 72%, rgba(0,0,0,0.3) 88%, rgba(0,0,0,0) 100%); }
#${id}-root .hero { color: var(--ink); text-shadow: 0 6px 40px rgba(0,0,0,0.45); }
#${id}-root .w.body { text-shadow: 0 2px 22px rgba(0,0,0,0.7), 0 0 3px rgba(0,0,0,0.6); }
#${id}-rows { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; }
#${id}-rows .lab { position: absolute; left: ${X}px; font-size: ${ROW.label}px; letter-spacing: 0.06em; color: var(--ink); text-shadow: 0 0 10px rgba(0,0,0,0.9), 0 1px 3px rgba(0,0,0,0.9); }
#${id}-rows .lab.off { opacity: 0.34; }
#${id}-rows svg { position: absolute; left: 0; top: 0; overflow: visible; }`
  // the signal: one area per row, drawn over [start − hist, end + the faint future], slid left as the beat plays
  const sigs = rows.map((row, i) => {
    const y0 = ROW.top + i * ROW.pitch
    const pts = row.points.map(([t, v]) => `${r(nowX + t * pps)},${r(y0 + ROW.h - v * ROW.h)}`)
    const first = pts[0]?.split(',')[0] ?? nowX
    const last = pts.at(-1)?.split(',')[0] ?? nowX
    const area = pts.length ? `M${first},${y0 + ROW.h} L${pts.join(' L')} L${last},${y0 + ROW.h} Z` : ''
    const line = pts.length ? `M${pts.join(' L')}` : ''
    return { y0, area, line, on: row.on, name: row.name }
  })
  const defs = sigs.map((s, i) => `<clipPath id="${id}-pa${i}"><rect x="${ROW.x0}" y="${s.y0 - 4}" width="${r(nowX - ROW.x0)}" height="${ROW.h + 8}"/></clipPath><clipPath id="${id}-fu${i}"><rect x="${r(nowX)}" y="${s.y0 - 4}" width="${r(ROW.x0 + ROW.w - nowX)}" height="${ROW.h + 8}"/></clipPath>`).join('')
  const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${DECOR}><defs>${defs}</defs>
${sigs.map((s, i) => `          <line x1="${ROW.x0}" x2="${ROW.x0 + ROW.w}" y1="${s.y0 + ROW.h}" y2="${s.y0 + ROW.h}" stroke="rgba(244,242,237,0.16)" stroke-width="1.5"/>
          <g clip-path="url(#${id}-pa${i})"><g class="slide"><path d="${s.area}" fill="var(--accent)" fill-opacity="0.32"/><path d="${s.line}" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round"/></g></g>
          <g clip-path="url(#${id}-fu${i})"><g class="slide"><path d="${s.line}" fill="none" stroke="rgba(244,242,237,0.3)" stroke-width="2" stroke-linejoin="round"/></g></g>`).join('\n')}
          <line id="${id}-now" x1="${r(nowX)}" x2="${r(nowX)}" y1="${ROW.top - 10}" y2="${ROW.top + rows.length * ROW.pitch - 2}" stroke="var(--ink)" stroke-width="2" opacity="${heard ? 0.9 : 0.4}"/>
        </svg>`
  const labels = sigs.map((s, i) => `<div id="${id}-l${i}" class="lab mono${s.on ? '' : ' off'}" style="top:${r(s.y0 + (ROW.h - ROW.label * 1.2) / 2)}px">${esc(s.name.toUpperCase())}</div>`).join('')
  const heroHtml = hb ? `<div class="line" style="top:${hb.boxTop}px">${sy(style.hero, `<span id="${id}-h" class="w hero" style="${px(hb.size)}">${heroText(style.hero.upper ? text.toUpperCase() : text, style)}</span>`)}</div>` : ''
  const html = `        <video id="${id}-plate" class="clip" src="${plate}" data-start="0" data-duration="${r(dur)}" data-media-start="${r(plateFrom)}" muted playsinline data-hf-media-start-basis="local"></video>
        <div id="${id}-shade"></div>
        ${heroHtml}
        ${bb ? maskedLine(id, 'b', words, 'body', bb.size, bb.boxTop) : ''}
        <div id="${id}-rows">
        ${svg}
        ${labels}
        </div>`
  const js = [
    drift(id, dur, 1.025),
    `tl.fromTo('#${id}-rows .slide', { x: 0 }, { x: ${r(-dur * pps)}, duration: ${r(dur)}, ease: 'none' }, 0)`,
    ...(hb ? [enter(`#${id}-h`, 0, style.fx.enter === 'stretch' ? 'stretch' : 'slam')] : []),
    ...(hb && heard && style.hero.pump ? [pump(`#${id}-h .ch`, kicks, { axis: style.hero.pump, from: style.hero.pumpFrom, to: style.hero.pumpTo, end: dur, wave: WAVE })] : []),
    ...words.map((w, k) => enter(`#${id}-b${k}`, at(w), 'rise')),
    // the rows that come on in this beat light up on its first frame
    ...sigs.map((s, i) => (s.on ? `tl.fromTo('#${id}-l${i}', { color: '#ffffff', opacity: 1 }, { color: 'rgba(244,242,237,1)', duration: 0.35, ease: 'power2.out' }, 0)` : '')).filter(Boolean),
  ]
  const hits = words.filter((w) => w.hit).map((w) => ({ t: at(w), kind: 'hit' }))
  return { html: wrap(id, dur, css, html, js, { style, kicks, arriveKind, pulseAmount: heard ? 0.02 : 0 }), hits }
}
