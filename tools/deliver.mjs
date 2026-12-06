// node deliver.mjs <video.mp4> --name <slug-aspect> [--poster 0] [--out ../exports/<slug>]
// Turns a rendered video into the file that gets posted, and checks it.
//   · sound: two-pass loudness normalisation to −14 LUFS integrated, true peak ≤ −1 dBTP (what Instagram, YouTube and
//     TikTok play back at — louder is turned down, quieter sounds weak next to everything else); AAC 320k 48 kHz
//   · picture: the H.264 stream is copied untouched when it already is H.264 4:2:0, else encoded at CRF 17; +faststart
//   · a poster PNG at --poster seconds (default 0: frame 0 is the thumbnail on every social player)
//   · QA, printed and written as <name>.qa.json: size, fps, duration, loudness, true peak, first-frame luma, and the
//     worst one-second count of large luminance swings (a photosensitivity guard: 3 a second is the WCAG ceiling)
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const input = path.resolve(args[0] ?? '')
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
const name = opt('name')
if (!fs.existsSync(input) || !name) throw new Error('usage: node deliver.mjs <video.mp4> --name <slug-aspect> [--poster 0] [--out dir]')
const out = path.resolve(opt('out', path.join(import.meta.dirname, '..', 'exports', name.replace(/_(9x16|16x9|1x1|4x5).*$/, ''))))
const poster = Number(opt('poster', 0))
fs.mkdirSync(out, { recursive: true })
const run = (cmd, a) => execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 })
// ffmpeg's measurements (loudnorm, ebur128, signalstats) are printed on stderr.
const runErr = (a) => spawnSync('ffmpeg', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr ?? ''
const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', input]))
const v = probe.streams.find((s) => s.codec_type === 'video')
const a = probe.streams.find((s) => s.codec_type === 'audio')

// ── loudness: measure, then normalise linearly to the measured values ──
let audioArgs = ['-an']
if (a) {
  const m = execLoud(['-i', input, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'])
  const filter = `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`
  audioArgs = ['-af', filter, '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-ac', '2']
}
function execLoud(a2) {
  const text = runErr(['-hide_banner', '-nostats', ...a2])
  return JSON.parse(text.slice(text.lastIndexOf('{'), text.lastIndexOf('}') + 1))
}
const copy = v.codec_name === 'h264' && v.pix_fmt === 'yuv420p'
const videoArgs = copy ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-profile:v', 'high']
const file = path.join(out, `${name}.mp4`)
run('ffmpeg', ['-v', 'error', '-y', '-i', input, ...videoArgs, ...audioArgs, '-movflags', '+faststart', file])
const posterFile = path.join(out, `${name}.png`)
run('ffmpeg', ['-v', 'error', '-y', '-ss', String(poster), '-i', file, '-frames:v', '1', posterFile])

// ── QA ──
const fps = v.r_frame_rate.split('/').reduce((x, y) => Number(x) / Number(y))
const loud = a ? runErr(['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-']) : ''
const pick = (re) => Number((loud.match(re) ?? [])[1])
const lum = runErr(['-hide_banner', '-i', file, '-vf', 'scale=160:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-an', '-f', 'null', '-'])
const ys = [...lum.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]) / 255)
// A flash: a swing of more than 10% of full luminance that reverses within the second (WCAG 2.3.1, simplified).
let worst = 0
const per = Math.round(fps)
for (let i = 0; i + per <= ys.length; i++) {
  let swings = 0
  let dir = 0
  let anchor = ys[i]
  for (let j = i + 1; j < i + per; j++) {
    const d = ys[j] - anchor
    if (Math.abs(d) > 0.1) {
      const s = Math.sign(d)
      if (s !== dir) swings++
      dir = s
      anchor = ys[j]
    }
  }
  worst = Math.max(worst, Math.floor(swings / 2))
}
const qa = {
  file: path.relative(path.join(import.meta.dirname, '..'), file).replace(/\\/g, '/'),
  size: `${v.width}×${v.height}`,
  fps: Math.round(fps * 100) / 100,
  duration: Math.round(Number(probe.format.duration) * 100) / 100,
  video: copy ? 'h264 copied' : 'h264 crf 17',
  loudness: a ? pick(/I:\s+(-?[\d.]+) LUFS/) : null,
  truePeak: a ? pick(/Peak:\s+(-?[\d.]+) dBFS/) : null,
  firstFrameLuma: Math.round((ys[0] ?? 0) * 1000) / 1000,
  worstFlashesPerSecond: worst,
  bytes: fs.statSync(file).size,
}
const verdict = [
  ['loudness −14 ± 1', a && Math.abs(qa.loudness + 14) <= 1],
  ['true peak ≤ −1', a && qa.truePeak <= -1],
  ['frame 0 not black', qa.firstFrameLuma > 0.04],
  ['flashes ≤ 3 / s', qa.worstFlashesPerSecond <= 3],
]
fs.writeFileSync(path.join(out, `${name}.qa.json`), JSON.stringify({ ...qa, checks: Object.fromEntries(verdict) }, null, 1))
console.log(`${file}`)
console.log(`  ${qa.size} · ${qa.fps} fps · ${qa.duration} s · ${qa.video} · ${(qa.bytes / 1e6).toFixed(1)} MB`)
console.log(`  loudness ${qa.loudness} LUFS · true peak ${qa.truePeak} dBTP · frame-0 luma ${qa.firstFrameLuma} · worst ${qa.worstFlashesPerSecond} flashes/s`)
for (const [label, ok] of verdict) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`)
