// node tools/cut-ci.mjs <reel dir> <renders dir> <mix.wav> <out.mp4>
// Cut a reel from AURA renders that all play the same track (tools/aura-ci.mjs): each shot is its render at the reel's
// own time, so what reacts on screen is what plays. 1080x1920, words in the phone-safe area flush left on x 120
// (CLAUDE.md), the track at −14 LUFS. reels/<slug>/edl.json holds the shots and the words, all in the song's time;
// the reel runs from edl.start (default 0) to edl.length.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [reelDir, rendersDir, mix, out] = process.argv.slice(2)
if (!out) throw new Error('usage: node tools/cut-ci.mjs <reel dir> <renders dir> <mix.wav> <out.mp4>')
const edl = JSON.parse(fs.readFileSync(path.join(reelDir, 'edl.json'), 'utf8'))
const KIT = path.resolve(import.meta.dirname, '..')
const font = path.join(KIT, 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2')
const start = edl.start ?? 0
const looks = [...new Set(edl.shots.map((s) => s.look))]
for (const l of looks) if (!fs.existsSync(path.join(rendersDir, `${l}.mp4`))) throw new Error(`no render for ${l}`)

const inputs = looks.flatMap((l) => ['-i', path.join(rendersDir, `${l}.mp4`)])
const parts = edl.shots.map((s, i) => {
  const until = edl.shots[i + 1]?.from ?? edl.length
  const k = looks.indexOf(s.look)
  return `[${k}:v]trim=start=${Math.max(start, s.from)}:end=${until},setpts=PTS-STARTPTS,scale=1080:1920:flags=lanczos,setsar=1,fps=30[s${i}]`
})
const esc = (t) => t.replace(/\\/g, '\\\\').replace(/'/g, "\\\\'").replace(/:/g, '\\:')
const words = edl.words.map((w) => {
  const size = w.small ? 44 : 76
  const y = w.small ? 1180 : 300
  return `drawtext=fontfile=${font}:text='${esc(w.text)}':fontsize=${size}:fontcolor=0xF2EDE4:x=120:y=${y}:shadowcolor=black@0.55:shadowx=0:shadowy=2:enable='between(t,${w.from - start},${w.until - start})'`
})
const graph = [
  ...parts,
  `${edl.shots.map((_, i) => `[s${i}]`).join('')}concat=n=${edl.shots.length}:v=1:a=0[cut]`,
  `[cut]${words.join(',')}[v]`,
  `[${looks.length}:a]atrim=${start}:${edl.length},asetpts=PTS-STARTPTS,afade=t=out:st=${edl.length - start - 0.08}:d=0.08,loudnorm=I=-14:TP=-1.5:LRA=11[a]`,
].join(';')
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-i', mix, '-filter_complex', graph, '-map', '[v]', '-map', '[a]',
  '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', '-t', String(edl.length - start), out], { stdio: 'inherit' })
console.log(`→ ${out}`)
