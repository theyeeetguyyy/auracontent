// Kinetic effects, generated at build time as GSAP lines. Anything random is drawn here from a seeded generator and
// written into the timeline as numbers, so every frame is a pure function of time (seek-safe, render = preview).
import { FACES } from './type.mjs'

export const r = (n) => Math.round(n * 1000) / 1000
const q = (s) => JSON.stringify(s)

/** A small deterministic generator (LCG), seeded per effect so two effects never share a sequence. */
export function rng(seed) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}
export const seedOf = (str) => [...String(str)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/** A role's font-variation-settings (a pumped axis reads a CSS variable the timeline tweens). */
export function axisVars(role) {
  const vars = []
  if (role.face.startsWith('serif')) vars.push(`'opsz' ${role.opsz ?? 60}`)
  if (role.pump === 'wght') vars.push(`'wght' var(--wght, ${role.weight ?? 400})`)
  if (FACES[role.face].axes.includes('YEAR')) vars.push(`'YEAR' var(--year, ${role.year ?? 1979})`)
  return vars.join(', ')
}

/** CSS for a type role from templates/styles.json: family, style, weight, stretch, case, tracking, line height and
 *  the variation axes. */
export function roleCss(role) {
  const face = FACES[role.face]
  const vars = axisVars(role)
  return [
    `font-family: '${face.family}', sans-serif`,
    role.face === 'serif-italic' ? 'font-style: italic' : 'font-style: normal',
    `font-weight: ${role.weight ?? 400}`,
    role.stretch ? `font-stretch: ${role.stretch}%` : null,
    role.upper ? 'text-transform: uppercase' : null,
    `letter-spacing: ${role.tracking ?? 0}em`,
    `line-height: ${role.lh ?? 1}`,
    vars ? `font-variation-settings: ${vars}` : null,
  ]
    .filter(Boolean)
    .join('; ')
}

/** The measuring style for type.mjs from a role (at the widest the role ever gets, when it pumps; a pumping role is
 *  set letter by letter, so it is measured without kerning). */
export const measure = (role) => ({ face: role.face, weight: role.pump === 'wght' ? Math.max(role.weight ?? 400, role.pumpTo ?? 900) : role.weight ?? 400, stretch: role.stretch ?? 100, opsz: role.opsz ?? 60, year: role.year ?? 1979, tracking: role.tracking ?? 0, upper: !!role.upper, split: !!role.pump })

// ── entrances ────────────────────────────────────────────────────────────────────────────────────────────────────

// Type is set flush left on the safe column, so a word that scales in grows from its left edge, away from the margin.
export function enter(sel, t, kind = 'slam') {
  if (kind === 'stretch') return `tl.from(${q(sel)}, { scaleY: 2.4, scaleX: 0.55, opacity: 0, duration: 0.26, ease: 'expo.out', transformOrigin: '0% 100%' }, ${r(t)})`
  if (kind === 'drop') return `tl.from(${q(sel)}, { y: -140, opacity: 0, duration: 0.3, ease: 'back.out(2.2)' }, ${r(t)})`
  // (hidden until it rises: a word waiting under its mask is clipped, but still counts as on screen to the checker)
  if (kind === 'rise') return `tl.from(${q(sel)}, { yPercent: 108, autoAlpha: 0, duration: 0.3, ease: 'power4.out' }, ${r(t)})`
  return `tl.from(${q(sel)}, { scale: 1.4, opacity: 0, duration: 0.22, ease: 'expo.out', transformOrigin: '0% 60%' }, ${r(t)})`
}

/** Scramble-decode: wrong glyphs that lock left to right, one row per frame (best on a monospaced role). */
export function scramble(sel, text, t, { fps = 30, frames = 12, seed = 1 } = {}) {
  const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*+/<>=_'
  const chars = [...text]
  const next = rng(seed)
  const lock = chars.map((_, i) => Math.round((frames * (i + 1)) / chars.length))
  // hidden until its moment (GSAP turns a blank textContent into "0"), then one row of glyphs per frame
  const lines = [`gsap.set(${q(sel)}, { autoAlpha: 0 })`, `tl.set(${q(sel)}, { autoAlpha: 1 }, ${r(t)})`]
  for (let f = 0; f <= frames; f++) {
    const row = chars.map((c, i) => (/\s/.test(c) || f >= lock[i] ? c : glyphs[Math.floor(next() * glyphs.length)])).join('')
    lines.push(`tl.set(${q(sel)}, { textContent: ${q(row)} }, ${r(t + f / fps)})`)
  }
  return lines.join('; ')
}

/** RGB split: the red and cyan copies of a word jitter apart for `dur`, then settle. Needs rgbHtml() markup. */
export function rgb(id, t, dur, { amp = 18, fps = 30, seed = 1 } = {}) {
  const next = rng(seed)
  const lines = []
  const n = Math.max(2, Math.round(dur * fps))
  for (let f = 0; f < n; f++) {
    const k = 1 - f / n
    lines.push(`tl.set('#${id}-r', { x: ${r((next() - 0.3) * amp * 2 * k)}, y: ${r((next() - 0.5) * amp * 0.4 * k)} }, ${r(t + f / fps)})`)
    lines.push(`tl.set('#${id}-c', { x: ${r(-(next() - 0.3) * amp * 2 * k)}, y: ${r((next() - 0.5) * amp * 0.4 * k)} }, ${r(t + f / fps)})`)
  }
  lines.push(`tl.set(['#${id}-r', '#${id}-c'], { x: 0, y: 0 }, ${r(t + n / fps)})`)
  return lines.join('; ')
}
export const rgbHtml = (id, cls, style, text) =>
  `<span class="rgbwrap"><span id="${id}-r" class="${cls} rgb-r" style="${style}">${text}</span><span id="${id}-c" class="${cls} rgb-c" style="${style}">${text}</span><span id="${id}" class="${cls}" style="${style}">${text}</span></span>`
export const RGB_CSS = (scope) => `
${scope} .rgbwrap { display: inline-grid; }
${scope} .rgbwrap > * { grid-area: 1 / 1; }
${scope} .rgb-r { color: #ff2a3d !important; mix-blend-mode: screen; opacity: 0.85; }
${scope} .rgb-c { color: #1de9ff !important; mix-blend-mode: screen; opacity: 0.85; }`

/** A glitch tear on a layer: three frames of horizontal jitter and skew (a cut that hiccups). */
export function tear(sel, t, { fps = 30, seed = 1, amp = 28 } = {}) {
  const next = rng(seed)
  const lines = []
  for (let f = 0; f < 3; f++) lines.push(`tl.set(${q(sel)}, { x: ${r((next() - 0.5) * 2 * amp)}, skewX: ${r((next() - 0.5) * 12)} }, ${r(t + f / fps)})`)
  lines.push(`tl.set(${q(sel)}, { x: 0, skewX: 0 }, ${r(t + 3 / fps)})`)
  return lines.join('; ')
}

/** Every kick moves the role's pumped axis (weight, or the melt axis) and settles before the next. With `wave`, the
 *  targets are letters (data-i) and the swell runs through them left to right, `wave` seconds apart — the word itself
 *  reacts to the music. Kicks outside [start, end) are skipped. */
export function pump(sel, kicks, { axis = 'wght', from = 700, to = 900, start = -Infinity, end = Infinity, wave = 0 } = {}) {
  const v = axis === 'YEAR' ? '--year' : '--wght'
  const st = wave ? `, stagger: (i, el) => Number(el.dataset.i || 0) * ${wave}` : ''
  const lines = [`gsap.set(${q(sel)}, { ${q(v)}: ${from} })`]
  for (const k of kicks.filter((x) => x >= start && x < end)) {
    lines.push(`tl.to(${q(sel)}, { ${q(v)}: ${to}, duration: 0.04, ease: 'power2.out'${st} }, ${r(k)}).to(${q(sel)}, { ${q(v)}: ${from}, duration: 0.24, ease: 'power3.out'${st} }, ${r(k + 0.04)})`)
  }
  return lines.join('; ')
}

/** The beat layer of a scene swells a little on every kick, so the edit itself breathes with the track. */
export function pulse(sel, kicks, { amount = 0.014, end = Infinity } = {}) {
  return kicks
    .filter((k) => k < end)
    .map((k) => `tl.to(${q(sel)}, { scale: ${r(1 + amount)}, duration: 0.035, ease: 'power2.out' }, ${r(k)}).to(${q(sel)}, { scale: 1, duration: 0.2, ease: 'power2.out' }, ${r(k + 0.035)})`)
    .join('; ')
}

/** How a scene arrives on its cut: a zoom-blur push, a glitch tear, or nothing (a hard cut). */
export function arrive(id, kind, seed) {
  if (kind === 'zoomblur') return `tl.fromTo('#${id}-in', { scale: 1.16, filter: 'blur(16px)' }, { scale: 1, filter: 'blur(0px)', duration: 0.22, ease: 'power3.out' }, 0)`
  if (kind === 'tear') return tear(`#${id}-in`, 0, { seed })
  if (kind === 'whip') return `tl.fromTo('#${id}-in', { xPercent: 22, filter: 'blur(18px)' }, { xPercent: 0, filter: 'blur(0px)', duration: 0.24, ease: 'expo.out' }, 0)`
  return ''
}
