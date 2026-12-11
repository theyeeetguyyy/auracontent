// node tools/stills.mjs <video.mp4> [--count 6] [--aspect 4:5] [--gap 1.5] [--out <dir>]
// The strongest frames of a render as posts: carousel slides, an X image, a YouTube thumbnail, a Patreon cover.
// Every frame sampled at 4 a second is scored on what makes a still stop a scroll: contrast (the gap between its
// darkest and brightest tenth), detail (how much edge it has) and colour (mean saturation); near-black and
// flash-white frames are left out. The best are taken at least --gap seconds apart, cropped from the centre to the
// aspect and written as PNG at full width, with stills.json (time and scores) and contact.png (all of them in a row).
// FFmpeg only. A cut still keeps whatever the render had on it: pick from a finished (tools/finish.mjs) render so the
// stills wear the same finish as the reel.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const input = path.resolve(args[0] ?? '')
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
if (!args[0] || !fs.existsSync(input)) throw new Error('usage: node tools/stills.mjs <video.mp4> [--count 6] [--aspect 4:5] [--gap 1.5] [--out dir]')
const count = Number(opt('count', 6))
const gap = Number(opt('gap', 1.5))
const [aw, ah] = opt('aspect', '4:5').split(':').map(Number)
if (!(aw > 0 && ah > 0)) throw new Error('--aspect is w:h, e.g. 4:5, 1:1, 16:9')
const out = path.resolve(opt('out', path.join(path.dirname(input), 'stills', path.basename(input, path.extname(input)))))
fs.mkdirSync(out, { recursive: true })

// metadata=print writes "frame:N pts:… pts_time:T" and then one line per key, on stderr
function measure(vf) {
  const text = spawnSync('ffmpeg', ['-hide_banner', '-i', input, '-vf', `fps=4,scale=270:-2,${vf},metadata=print`, '-an', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr
  const frames = []
  for (const line of text.split('\n')) {
    const t = line.match(/pts_time:([\d.]+)/)
    if (t) frames.push({ t: Number(t[1]) })
    const kv = line.match(/lavfi\.signalstats\.([A-Z]+)=([\d.]+)/)
    if (kv && frames.length) frames.at(-1)[kv[1]] = Number(kv[2])
  }
  return frames
}
const stats = measure('signalstats')
const edges = measure('edgedetect=low=0.1:high=0.3,signalstats')
if (!stats.length) throw new Error('no frames measured')
const maxEdge = Math.max(1e-6, ...edges.map((e) => e.YAVG ?? 0))
const maxSat = Math.max(1e-6, ...stats.map((s) => s.SATAVG ?? 0))
const scored = stats
  .map((s, i) => {
    const contrast = ((s.YHIGH ?? 0) - (s.YLOW ?? 0)) / 255
    const detail = (edges[i]?.YAVG ?? 0) / maxEdge
    const colour = (s.SATAVG ?? 0) / maxSat
    return { t: s.t, contrast, detail, colour, score: 0.45 * contrast + 0.35 * detail + 0.2 * colour, luma: (s.YAVG ?? 0) / 255 }
  })
  .filter((s) => s.luma > 0.04 && s.luma < 0.9)
  .sort((a, b) => b.score - a.score)
const picks = []
for (const s of scored) {
  if (picks.length >= count) break
  if (picks.every((p) => Math.abs(p.t - s.t) >= gap)) picks.push(s)
}
picks.sort((a, b) => a.t - b.t)

const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', input], { encoding: 'utf8' }))
const { width: W, height: H } = probe.streams[0]
// the largest centred crop of the wanted aspect, even sizes
const cw = Math.floor(Math.min(W, (H * aw) / ah) / 2) * 2
const ch = Math.floor(Math.min(H, (W * ah) / aw) / 2) * 2
const files = picks.map((p, i) => {
  const file = path.join(out, `still-${String(i + 1).padStart(2, '0')}.png`)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', p.t.toFixed(3), '-i', input, '-frames:v', '1', '-vf', `crop=${cw}:${ch}`, file])
  return file
})
if (files.length) {
  const row = files.length > 1 ? `;${files.map((_, i) => `[s${i}]`).join('')}hstack=inputs=${files.length}` : ''
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `${files.map((_, i) => `[${i}:v]scale=-2:480${files.length > 1 ? `[s${i}]` : ''}`).join(';')}${row}`, path.join(out, 'contact.png')])
}
const r = (n) => Math.round(n * 1000) / 1000
fs.writeFileSync(path.join(out, 'stills.json'), JSON.stringify({ source: input, aspect: `${aw}:${ah}`, size: `${cw}×${ch}`, stills: picks.map((p, i) => ({ file: path.basename(files[i]), t: r(p.t), score: r(p.score), contrast: r(p.contrast), detail: r(p.detail), colour: r(p.colour) })) }, null, 1))
console.log(`${out}\n  ${files.length} stills, ${cw}×${ch} (${aw}:${ah}) at ${picks.map((p) => `${p.t.toFixed(2)} s`).join(', ')}`)
