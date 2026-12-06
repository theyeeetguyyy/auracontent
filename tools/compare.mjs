// node tools/compare.mjs <slug> [style ...] — the same reel in several type styles, side by side, to judge by eye:
// builds and renders a draft per style, then writes reels/<slug>/renders/compare.mp4 (the styles left to right, with
// the reel's own sound) and compare.png (one row of stills per style at the same moments).
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const [slug, ...wanted] = process.argv.slice(2)
if (!slug) throw new Error('usage: node tools/compare.mjs <slug> [style ...]')
const all = Object.keys(JSON.parse(fs.readFileSync(path.join(KIT, 'templates', 'styles.json'), 'utf8')).styles)
const styles = wanted.length ? wanted : all
const R = path.join(KIT, 'reels', slug, 'renders')
const run = (...a) => {
  const res = spawnSync(process.execPath, [path.join(KIT, 'tools', 'reel.mjs'), ...a], { encoding: 'utf8' })
  if (res.status !== 0) throw new Error(`${a.join(' ')} failed:\n${(res.stdout ?? '').slice(-1500)}${(res.stderr ?? '').slice(-1500)}`)
}
const files = []
for (const s of styles) {
  const t0 = Date.now()
  run('build', slug, '--style', s)
  run('render', slug, '--quality', 'draft', '--style', s)
  files.push(path.join(R, `${slug}_${s}_draft.mp4`))
  console.log(`${s}: ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}
const inputs = files.flatMap((f) => ['-i', f])
const scaled = files.map((_, i) => `[${i}:v]scale=360:640,setsar=1[v${i}]`).join(';')
const stack = `${files.map((_, i) => `[v${i}]`).join('')}hstack=inputs=${files.length}[v]`
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', `${scaled};${stack}`, '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-c:a', 'aac', '-shortest', path.join(R, 'compare.mp4')])
const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', files[0]]).toString())
const rows = files.map((f, i) => {
  const row = path.join(R, `.compare-${i}.png`)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-vf', `fps=8/${dur.toFixed(2)},scale=200:-2,tile=8x1`, '-frames:v', '1', row])
  return row
})
execFileSync('ffmpeg', ['-v', 'error', '-y', ...rows.flatMap((r) => ['-i', r]), '-filter_complex', `vstack=inputs=${rows.length}`, path.join(R, 'compare.png')])
for (const r of rows) fs.rmSync(r)
console.log(`styles, left to right / top to bottom: ${styles.join(', ')}\n→ ${path.join(R, 'compare.mp4')}\n→ ${path.join(R, 'compare.png')}`)
