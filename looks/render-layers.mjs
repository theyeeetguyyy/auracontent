// Render many looks muted and heard on one bed, for the layers format, and say which ones change most when the sound
// comes on (the mean pixel difference between the two, per second, over the part of the song asked for).
//   node looks/render-layers.mjs --bed ignite [--size 720p] [--window 6.86,20.57] [--skip-render] look-a look-b …
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
const flags = new Set(['bed', 'size', 'window'].flatMap((n) => (args.includes(`--${n}`) ? [args.indexOf(`--${n}`), args.indexOf(`--${n}`) + 1] : [])))
const ids = args.filter((a, i) => !a.startsWith('--') && !flags.has(i))
const bed = opt('bed', 'ignite')
const [w0, w1] = opt('window', '0,12.8').split(',').map(Number)
const file = (id, key) => path.join(KIT, 'looks', id, `${bed}@${key}.mp4`)

const out = []
for (const id of ids) {
  if (!args.includes('--skip-render')) {
    for (const parts of ['none', 'all']) {
      if (fs.existsSync(file(id, parts === 'none' ? 'none' : allKey()))) continue
      const res = spawnSync(process.execPath, [path.join(KIT, 'looks', 'render.mjs'), id, '--bed', bed, '--parts', parts, '--size', opt('size', '720p')], { encoding: 'utf8' })
      if (res.status !== 0) {
        console.log(`${id} ${parts}: failed — ${(res.stderr || res.stdout).split('\n').find((l) => /Error/.test(l))}`)
        break
      }
    }
  }
  const a = file(id, 'none')
  const b = file(id, allKey())
  if (!fs.existsSync(a) || !fs.existsSync(b)) continue
  const res = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(w0), '-t', String(w1 - w0), '-i', a, '-ss', String(w0), '-t', String(w1 - w0), '-i', b, '-filter_complex', '[0:v]fps=5,scale=90:160,format=gray[a];[1:v]fps=5,scale=90:160,format=gray[b];[a][b]blend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const v = [...res.stdout.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1])
  const lum = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(w0), '-t', String(w1 - w0), '-i', b, '-vf', 'fps=2,scale=64:-1,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { encoding: 'utf8' })
  const l = [...lum.stdout.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1])
  const mean = (x) => x.reduce((p, c) => p + c, 0) / (x.length || 1)
  out.push({ id, change: +mean(v).toFixed(1), luma: +mean(l).toFixed(0) })
  console.log(`${id}: change ${mean(v).toFixed(1)} · luma heard ${mean(l).toFixed(0)}`)
}
console.log('\nmost change when the sound comes on:\n' + out.sort((x, y) => y.change - x.change).map((o) => `  ${o.id} ${o.change} (luma ${o.luma})`).join('\n'))

function allKey() {
  const cues = JSON.parse(fs.readFileSync(path.join(KIT, 'sound', 'beds', bed, 'cues.json'), 'utf8'))
  return cues.stems.filter((s) => !(cues.silent ?? []).includes(s)).join('+')
}
