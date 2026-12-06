// node looks/add.mjs "<project folder>" [--id <id>] [--bed tungsten__v01-drop-loop] [--render]
// node looks/add.mjs --draft <direction> [--id <id>] [--render]
// Put one of the owner's projects (a folder in ../projects) in the Look Bank: its stems are read from the .aura file
// and each is mapped to the bed's stems by what its name says, so his wires keep reacting to the right part of our
// track. --render also renders it on the bed (looks/render.mjs). --draft makes a look in AURA itself from one of its
// art directions instead — AI-made, flagged as such; the owner's own projects come first.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const KIT = path.resolve(import.meta.dirname, '..')
const WORKSPACE = path.resolve(KIT, '..')
const args = process.argv.slice(2)
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
const BANK = path.join(KIT, 'looks', 'bank.json')
const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'))
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const bedName = opt('bed', 'tungsten__v01-drop-loop')
const bedStems = JSON.parse(fs.readFileSync(path.join(KIT, 'sound', 'beds', bedName, 'cues.json'), 'utf8')).stems

/** Which of the bed's stems feed one of the owner's stems, from its name. */
export function mapStem(name) {
  const n = name.toLowerCase()
  const has = (s) => bedStems.includes(s)
  const pick = (...want) => want.filter(has)
  if (/full|mix|master|song|track/.test(n)) return [...bedStems]
  const out = new Set()
  if (/kick|bd\b/.test(n)) pick('Kick').forEach((s) => out.add(s))
  if (/snare|clap|sd\b/.test(n)) pick('Snare').forEach((s) => out.add(s))
  if (/hat|hh|cymbal|ride|shaker/.test(n)) pick('Hats').forEach((s) => out.add(s))
  if (/drum|beat|perc|loop|break|kit|groove/.test(n) && !out.size) pick('Kick', 'Snare', 'Hats').forEach((s) => out.add(s))
  if (/bass|808|sub|low/.test(n)) pick('808').forEach((s) => out.add(s))
  if (/gun|wub|growl|dist|reese/.test(n)) pick('Growl').forEach((s) => out.add(s))
  if (/lead|synth|melod|arp|pluck|key|piano|guitar|horn|vox|vocal|voice|chop/.test(n)) pick('Lead').forEach((s) => out.add(s))
  if (/pad|bg|back|chord|ambien|atmo|string|choir|intro|drone|texture/.test(n)) pick('Pad').forEach((s) => out.add(s))
  if (/fx|riser|sweep|noise|siren|fill|impact|transition/.test(n)) pick('FX').forEach((s) => out.add(s))
  return out.size ? [...out] : pick('Lead', 'Pad')
}

let entry
if (opt('draft')) {
  const direction = opt('draft')
  entry = { id: opt('id', `draft-${slug(direction)}`), roles: ['broll'], aura: null, draft: direction, note: `AI-made in AURA from the "${direction}" art direction — not the owner's own state.` }
} else {
  const folder = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')))
  if (!folder) throw new Error('usage: node looks/add.mjs "<project folder>" [--id x] [--render]  |  --draft <direction>')
  const dir = path.join(WORKSPACE, 'projects', folder)
  const auraFile = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => f.endsWith('.aura')) : null
  if (!auraFile) throw new Error(`no .aura file in projects/${folder} — it cannot be re-rendered (only a folder with a saved project can)`)
  const project = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, auraFile))).toString())
  const stems = Object.fromEntries((project.stems ?? []).map((s) => [s.name, mapStem(s.name)]))
  const exportFile = fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')).sort((a, b) => fs.statSync(path.join(dir, b)).size - fs.statSync(path.join(dir, a)).size)[0]
  entry = {
    id: opt('id', slug(folder)),
    roles: ['payoff', 'knockout', 'broll'],
    aura: `projects/${folder}`,
    ...(exportFile ? { source: `projects/${folder}/${exportFile}`, crop: 'center', from: 0, length: 12 } : {}),
    stems,
    note: `${(project.objects ?? []).length} objects; added by looks/add.mjs — stems mapped by name, check the mapping.`,
  }
}
const at = bank.looks.findIndex((l) => l.id === entry.id || (entry.aura && l.aura === entry.aura))
if (at >= 0) {
  console.log(`${bank.looks[at].id} is already in the bank — kept as it is`)
  entry = bank.looks[at]
} else {
  bank.looks.push(entry)
  fs.writeFileSync(BANK, JSON.stringify(bank, null, 2) + '\n')
  console.log(`added ${entry.id}${entry.stems ? `: ${Object.entries(entry.stems).map(([k, v]) => `${k} ← ${v.join('+')}`).join(' · ')}` : ` (draft: ${entry.draft})`}`)
}
if (args.includes('--render')) {
  const res = spawnSync(process.execPath, [path.join(KIT, 'looks', 'render.mjs'), entry.id, '--bed', bedName], { stdio: 'inherit' })
  process.exit(res.status ?? 1)
}
console.log(entry.id)
