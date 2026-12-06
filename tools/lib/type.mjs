// Type sizes computed at build time from the font files themselves (fontkit, the same shaping Chrome does — checked
// equal to 0.1 px), so a scene never measures text at run time. HyperFrames mounts scenes hidden, and a size measured
// in a hidden scene is wrong; here every size is a plain number in the CSS before the page loads.
import fs from 'node:fs'
import path from 'node:path'
import * as fontkit from 'fontkit'

const MODULES = path.resolve(import.meta.dirname, '..', '..', 'node_modules')

/** Every face a reel can use: the file, the CSS family it is served as, and which variation axes it has. */
export const FACES = {
  serif: { file: '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2', family: 'RK Serif', axes: ['wght', 'opsz'], css: "font-style: normal; font-weight: 200 900;" },
  'serif-italic': { file: '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-italic.woff2', family: 'RK Serif', axes: ['wght', 'opsz'], css: "font-style: italic; font-weight: 200 900;" },
  sans: { file: '@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2', family: 'RK Sans', axes: ['wght', 'wdth'], css: 'font-weight: 100 900; font-stretch: 62% 125%;' },
  mono: { file: '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2', family: 'RK Mono', axes: ['wght'], css: 'font-weight: 100 800;' },
  wide: { file: '@fontsource-variable/unbounded/files/unbounded-latin-wght-normal.woff2', family: 'RK Wide', axes: ['wght'], css: 'font-weight: 200 900;' },
  tall: { file: '@fontsource-variable/big-shoulders-display/files/big-shoulders-display-latin-wght-normal.woff2', family: 'RK Tall', axes: ['wght'], css: 'font-weight: 100 900;' },
  anton: { file: '@fontsource/anton/files/anton-latin-400-normal.woff2', family: 'RK Anton', axes: [], css: 'font-weight: 400;' },
  glitch: { file: '@fontsource/rubik-glitch/files/rubik-glitch-latin-400-normal.woff2', family: 'RK Glitch', axes: [], css: 'font-weight: 400;' },
  melt: { file: '@fontsource-variable/climate-crisis/files/climate-crisis-latin-year-normal.woff2', family: 'RK Melt', axes: ['YEAR'], css: 'font-weight: 400;' },
}

/** @font-face rules for the faces a project uses (files copied to assets/fonts/<face>.woff2 by the compiler). */
export function fontFaceCss(faces = Object.keys(FACES)) {
  return faces.map((f) => `@font-face { font-family: '${FACES[f].family}'; src: url('assets/fonts/${f}.woff2') format('woff2'); ${FACES[f].css} }`).join('\n')
}

export const fontFile = (face) => path.join(MODULES, FACES[face].file)

const fonts = {}
const variations = {}
function variant(name, axes) {
  fonts[name] ??= fontkit.create(fs.readFileSync(fontFile(name)))
  if (!FACES[name].axes.length) return fonts[name]
  const key = `${name}:${JSON.stringify(axes)}`
  variations[key] ??= fonts[name].getVariation(axes)
  return variations[key]
}

/** The height (em) of a face's text box as Chrome draws and the HyperFrames checker measures it — ascent to descent,
 *  whatever the line height. Display type set tighter than this overhangs its line by half the difference each side. */
export function contentArea(face) {
  const f = variant(face, {})
  return (f.hhea.ascent - f.hhea.descent) / f.unitsPerEm
}

/** Width in px of one line. style: { face, weight, stretch (%), opsz, year, size, tracking (em), upper, split } */
export function width(text, { face = 'sans', weight = 400, stretch = 100, opsz = 60, year = 1979, size = 100, tracking = 0, upper = false, split = false } = {}) {
  const want = FACES[face].axes
  const axes = {}
  if (want.includes('wght')) axes.wght = weight
  if (want.includes('wdth')) axes.wdth = stretch
  if (want.includes('opsz')) axes.opsz = opsz
  if (want.includes('YEAR')) axes.YEAR = year
  const f = variant(face, axes)
  const s = upper ? text.toUpperCase() : text
  // set letter by letter (one inline-block each), no kerning pair spans two letters
  const advance = split ? [...s].reduce((a, c) => a + f.layout(c).advanceWidth, 0) : f.layout(s).advanceWidth
  return (advance / f.unitsPerEm) * size + tracking * size * [...s].length
}

/** The largest size (≤ max) at which every line fits `maxWidth`, counting `pad` em of side margin per line. */
export function fit(lines, style, maxWidth, max = 400, pad = 0) {
  const per = Math.max(...[].concat(lines).map((l) => width(l, { ...style, size: 1 }) + pad))
  return Math.round(Math.min(max, maxWidth / per) * 10) / 10
}
