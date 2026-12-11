// node tools/finish.mjs <video.mp4> [--finish film] [--out <file.mp4>] [--until <s>] [--compare [<s>]]
// One film finish over a finished render, so everything AURA posts reads as one family and nothing reads as clean CG:
//   deband (render gradients band in the dark) → optional 3D LUT → black lift → split tone (cool shadows, warm
//   highlights) → halation (the brightest edges bleed red-orange, as on film) → vignette → fine moving luma grain.
// FFmpeg filters only (deband, lut3d, curves, colorbalance, gblur, colorchannelmixer, blend, vignette, noise); the
// looks are in templates/finishes.json and are proposals until the owner picks one by eye.
//   --compare [s]  also writes <out>.compare.png: the frame at s (default: the middle), before | after, side by side
//   --until s      finish only the first s seconds (a quick look)
// Run it on the rendered reel before tools/deliver.mjs: deliver keeps an H.264 4:2:0 stream as it is, so the grain
// survives to the posted file.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const input = path.resolve(args[0] ?? '')
const has = (n) => args.includes(`--${n}`)
const opt = (n, f) => {
  const v = has(n) ? args[args.indexOf(`--${n}`) + 1] : undefined
  return v === undefined || v.startsWith('--') ? f : v
}
if (!args[0] || !fs.existsSync(input)) throw new Error('usage: node tools/finish.mjs <video.mp4> [--finish film] [--out file.mp4] [--until s] [--compare [s]]')

const { finishes } = JSON.parse(fs.readFileSync(path.join(KIT, 'templates', 'finishes.json'), 'utf8'))
const name = opt('finish', 'film')
const f = finishes[name]
if (!f) throw new Error(`no finish "${name}" in templates/finishes.json (have: ${Object.keys(finishes).join(', ')})`)
const out = path.resolve(opt('out', input.replace(/\.mp4$/i, `.${name}.mp4`)))
if (out === input) throw new Error('--out must differ from the input')

const run = (a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: ['ignore', 'inherit', 'inherit'] })
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', input], { encoding: 'utf8' }))
const v = probe.streams.find((s) => s.codec_type === 'video')
const hasAudio = probe.streams.some((s) => s.codec_type === 'audio')
const scale = v.width / 1080 // sigmas are written for a 1080-wide frame
const n = (x) => Number(x.toFixed(4))

function graph(fin, k = 1) {
  const chain = []
  if (fin.deband > 0) chain.push(`deband=1thr=${n(0.015 * fin.deband)}:2thr=${n(0.015 * fin.deband)}:3thr=${n(0.015 * fin.deband)}:range=${Math.round(16 * k)}:blur=1`)
  if (fin.lut) chain.push(`lut3d=file='${path.join(KIT, 'templates', 'luts', fin.lut).replace(/\\/g, '/').replace(/:/g, '\\:')}'`)
  chain.push('format=gbrp')
  if (fin.lift > 0) chain.push(`curves=all='0/${n(fin.lift)} 1/1'`)
  const s = fin.shadows
  const h = fin.highlights
  if ([s.r, s.g, s.b, h.r, h.g, h.b].some((x) => x !== 0)) chain.push(`colorbalance=rs=${s.r}:gs=${s.g}:bs=${s.b}:rh=${h.r}:gh=${h.g}:bh=${h.b}`)
  let g = `[0:v]${chain.join(',')}`
  const hal = fin.halation
  if (hal.opacity > 0) {
    // the highlights above the threshold, blurred and tinted red-orange, screened back over the frame
    const t = n(Math.min(0.99, hal.threshold))
    g += `,split[base][hl];[hl]curves=all='0/0 ${t}/0 1/1',gblur=sigma=${n(hal.sigma * k)},colorchannelmixer=rr=1:gg=0.38:bb=0.12[glow];[base][glow]blend=all_mode=screen:all_opacity=${hal.opacity}`
  }
  if (fin.vignette > 0) g += `,vignette=angle=${fin.vignette}`
  g += ',format=yuv420p'
  if (fin.grain > 0) g += `,noise=c0s=${fin.grain}:c0f=t+u` // luma only, changing every frame, even (uniform)
  return `${g}[v]`
}

const until = opt('until')
run([
  '-i', input,
  ...(until ? ['-t', String(until)] : []),
  '-filter_complex', graph(f, scale),
  '-map', '[v]', ...(hasAudio ? ['-map', '0:a', '-c:a', 'copy'] : []),
  '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', out,
])
console.log(`${out}  (${name})`)

if (has('compare')) {
  const dur = Number(probe.format.duration)
  const at = Number(opt('compare', Math.min(dur, until ? Number(until) : dur) / 2))
  const png = out.replace(/\.mp4$/i, '.compare.png')
  // before on the left, after on the right, each 540 wide
  run(['-ss', String(at), '-i', input, '-ss', String(at), '-i', out, '-filter_complex', '[0:v]scale=540:-2[a];[1:v]scale=540:-2[b];[a][b]hstack', '-frames:v', '1', png])
  console.log(`${png}  (before | after at ${at.toFixed(2)} s)`)
}
