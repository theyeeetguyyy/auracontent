// node tools/looks.mjs [id ...] — cut each Look Bank stand-in from the owner's export: muted, 9:16, 1080x1920, 30 fps.
// Writes looks/<id>/standin.mp4. A re-render on the reel's own track (looks/<id>/<track>.mp4) is preferred by the
// compiler whenever it exists; the stand-in only keeps the edit moving until then.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const WORKSPACE = path.resolve(KIT, '..')
const bank = JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'bank.json'), 'utf8'))
const wanted = process.argv.slice(2)

for (const look of bank.looks) {
  if (wanted.length && !wanted.includes(look.id)) continue
  const src = path.join(WORKSPACE, look.source)
  const out = path.join(KIT, 'looks', look.id, 'standin.mp4')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  // centre crop to 9:16 when the export is wider, then exactly 1080x1920
  const crop = look.crop === 'center' ? "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'," : ''
  const vf = `${crop}scale=1080:1920:flags=lanczos,fps=30,format=yuv420p`
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(look.from), '-t', String(look.length), '-i', src, '-an', '-vf', vf, '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-movflags', '+faststart', out])
  const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]).toString().trim()
  console.log(`${look.id}: ${out} (${(+dur).toFixed(2)} s)`)
}
