// node looks/render.mjs <look-id> [--bed tungsten__v01-drop-loop] [--until <s>] [--fps 30] [--quality high]
// Render one Look Bank look on a reel's own track, 9:16, through AURA's own exporter (the file is the preview).
//   · an owner's project: opened in AURA with our stems swapped in (his wires, camera and timeline untouched)
//   · a draft look ("draft": a direction): an empty project with the bed's stems, drafted by AURA in that direction
// Writes looks/<id>/<bed>.mp4, which the reel compiler prefers over any stand-in.
import fs from 'node:fs'
import path from 'node:path'
import { KIT, loadBed, openProject, openSession, setOutput, setPro, slash } from '../takes/aura.mjs'

const args = process.argv.slice(2)
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
const id = args[0]
if (!id) throw new Error('usage: node looks/render.mjs <look-id> [--bed <bed>] [--until <s>]')
const bedName = opt('bed', 'tungsten__v01-drop-loop')
const bank = JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'bank.json'), 'utf8'))
const look = bank.looks.find((l) => l.id === id)
if (!look) throw new Error(`no look ${id} in looks/bank.json (add one: node looks/add.mjs "<project folder>")`)
if (!look.aura && !look.draft) throw new Error(`${id} has no AURA project (stand-in only)`)
const bed = path.join(KIT, 'sound', 'beds', bedName)
const cues = JSON.parse(fs.readFileSync(path.join(bed, 'cues.json'), 'utf8'))
const out = path.join(KIT, 'looks', id, `${bedName}.mp4`)
fs.mkdirSync(path.dirname(out), { recursive: true })

const log = []
const s = await openSession({ width: 1600, height: 900, scale: 1, port: 28751, log: (l) => log.push(l) })
const started = Date.now()
try {
  await setPro(s)
  if (look.aura) {
    console.log(`${id}: ${(await openProject(s, { aura: look.aura, bed, stems: look.stems })).join(', ')}`)
  } else {
    await loadBed(s, bed)
    await s.call('build', { ops: [{ op: 'set', on: 'project', values: { name: `${id}` } }, { op: 'draft', what: look.draft }] })
    console.log(`${id}: drafted in "${look.draft}" on ${bedName}`)
  }
  await setOutput(s, 1080, 1920)
  // our beds loop: two passes; a song bed is long already — enough for any reel
  const until = Number(opt('until', cues.loop === false ? Math.min(cues.duration, 40) : look.aura ? cues.duration * 2 : cues.duration))
  const res = await s.call('export_video', { path: slash(out), aspect: '9:16', size: '1080p', fps: Number(opt('fps', 30)), quality: opt('quality', 'high'), from: 0, until })
  console.log(res.split('\n').filter((l) => /^exported|written/i.test(l)).slice(0, 2).join('\n'))
  console.log(`→ ${out} in ${((Date.now() - started) / 1000).toFixed(0)} s`)
} finally {
  fs.writeFileSync(path.join(path.dirname(out), `${bedName}.log.txt`), log.join('\n\n'))
  await s.close()
}
