// How much each layer of a look moves the picture: for two renders of the same look on the same bed time (different
// stems heard), the mean pixel difference per second. A big number = what those stems drive is visible on screen.
//   node tools/layer-diff.mjs <look> <partsA> <partsB> [...]   (parts as in looks/render.mjs --parts; "none" = silent)
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const [look, ...sets] = process.argv.slice(2)
const file = (p) => path.join(KIT, 'looks', look, `tungsten__v01-drop-loop@${p.split(',').join('+')}.mp4`)
for (let i = 1; i < sets.length; i++) {
  const res = spawnSync('ffmpeg', ['-v', 'error', '-i', file(sets[i - 1]), '-i', file(sets[i]), '-filter_complex', '[0:v]fps=5,scale=90:160,format=gray[a];[1:v]fps=5,scale=90:160,format=gray[b];[a][b]blend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-t', '12.8', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const v = [...res.stdout.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1])
  const per = []
  for (let s = 0; s < 13; s++) per.push(v.slice(s * 5, s * 5 + 5).reduce((a, b) => a + b, 0) / 5 || 0)
  console.log(`${look} ${sets[i - 1]} → ${sets[i]}: mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} · per s ${per.map((x) => x.toFixed(0)).join(' ')}`)
}
