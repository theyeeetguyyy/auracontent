// node tools/make.mjs <slug> [--project "<folder in ../projects>"] [--draft <direction>] [--outline "<text>"]
//                            [--format how-to-3-steps] [--voice unit-02] [--style wide] [--bed tungsten__v01-drop-loop]
//                            [--own-song] [--no-render]
// Everything mechanical between "make a reel with this project" and a first draft to look at:
//   1. the look: the named project put in the Look Bank (stems mapped by name) — or, with nothing named, the newest
//      project of the owner's that can be re-rendered; --draft makes one in AURA instead (flagged as AI-made)
//   2. that look rendered on the bed, 9:16 — the bed is ours, or with --own-song the song inside his project
//      (tools/bed.mjs: his stems, its tempo, its drop), only when he asks for that song
//   3. the takes the format needs, recorded on that project (takes/recordings/<take>@<look>)
//   4. three other worlds for the montage, rendered on the bed
//   5. reels/<slug>/reel.md from the format (never overwritten) with the outline kept in it for the lines
//   6. validate → build → snapshots → a draft render
// The creative part stays with the agent (or the owner): rewrite the lines, look at the frames, rebuild.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const WORKSPACE = path.resolve(KIT, '..')
const [slug, ...args] = process.argv.slice(2)
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
if (!slug || slug.startsWith('--')) throw new Error('usage: node tools/make.mjs <slug> [--project "<folder>"] [--outline "..."] [--voice ...] [--style ...]')
let bedName = opt('bed', 'tungsten__v01-drop-loop')
const ownSong = args.includes('--own-song')
const format = opt('format', 'how-to-3-steps')
const node = (...a) => {
  console.log(`\n$ node ${a.join(' ')}`)
  const res = spawnSync(process.execPath, a, { cwd: KIT, stdio: 'inherit' })
  if (res.status !== 0) throw new Error(`failed: node ${a.join(' ')}`)
}
const bank = () => JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'bank.json'), 'utf8')).looks
const rendered = (id) => fs.existsSync(path.join(KIT, 'looks', id, `${bedName}.mp4`))

// 1 · the look
let lookId
if (opt('draft')) {
  node('looks/add.mjs', '--draft', opt('draft'), '--bed', bedName)
  lookId = bank().find((l) => l.draft === opt('draft')).id
} else {
  let folder = opt('project')
  if (!folder) {
    // nothing named: the owner's most recent saved project that has stems
    const dirs = fs.readdirSync(path.join(WORKSPACE, 'projects')).filter((d) => {
      const dir = path.join(WORKSPACE, 'projects', d)
      return fs.statSync(dir).isDirectory() && fs.readdirSync(dir).some((f) => f.endsWith('.aura'))
    })
    folder = dirs.sort((a, b) => fs.statSync(path.join(WORKSPACE, 'projects', b)).mtimeMs - fs.statSync(path.join(WORKSPACE, 'projects', a)).mtimeMs)[0]
    console.log(`no project named — using the newest: "${folder}"`)
  }
  if (!fs.existsSync(path.join(WORKSPACE, 'projects', folder))) {
    const close = fs.readdirSync(path.join(WORKSPACE, 'projects')).find((d) => d.toLowerCase() === folder.toLowerCase() || d.toLowerCase().includes(folder.toLowerCase()))
    if (!close) throw new Error(`no project folder "${folder}" in ../projects`)
    folder = close
  }
  const known = bank().find((l) => l.aura === `projects/${folder}`)
  if (!known) node('looks/add.mjs', folder, '--bed', bedName)
  lookId = bank().find((l) => l.aura === `projects/${folder}`).id
}
console.log(`look: ${lookId}`)
if (ownSong) {
  // his song becomes the bed: built once from the project's stems and AURA's analysis of them
  const folder = bank().find((l) => l.id === lookId).aura.replace(/^projects\//, '')
  bedName = folder.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  if (!fs.existsSync(path.join(KIT, 'sound', 'beds', bedName, 'cues.json'))) node('tools/bed.mjs', folder, '--id', bedName)
  console.log(`music: the song in ${folder} (bed ${bedName})`)
}

// 2 · rendered on the bed
if (!rendered(lookId)) node('looks/render.mjs', lookId, '--bed', bedName)

// 3 · the takes on that project
const formatSrc = fs.readFileSync(path.join(KIT, 'templates', 'formats', `${format}.md`), 'utf8')
const takes = [...new Set([...formatSrc.matchAll(/\[take:\s*([a-z0-9-]+)/g)].map((m) => m[1]))]
for (const t of takes) {
  const script = fs.readFileSync(path.join(KIT, 'takes', 'scripts', `${t}.mjs`), 'utf8')
  // on his own song even the empty-project take imports that song's stems, so it is recorded for this look too
  const perLook = /^\s*look:/m.test(script) || ownSong
  const name = perLook ? `${t}@${lookId}` : t
  if (fs.existsSync(path.join(KIT, 'takes', 'recordings', name, 'take.json'))) continue
  node('takes/record.mjs', t, ...(perLook ? ['--look', lookId] : []), '--bed', bedName)
}

// 4 · three other worlds for the montage (the owner's own, rendered on this bed), then this one
const words = JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'words.json'), 'utf8')).words
const others = bank().filter((l) => l.id !== lookId && l.aura && !l.draft)
const pick = [...others.filter((l) => rendered(l.id)), ...others.filter((l) => !rendered(l.id))].slice(0, 3)
for (const l of pick) if (!rendered(l.id)) node('looks/render.mjs', l.id, '--bed', bedName)
const montageLooks = [...pick.map((l) => l.id), lookId]
const montageWords = montageLooks.map((id, i) => (i === montageLooks.length - 1 ? 'Any world' : words[id] ?? 'Any track'))

// 5 · the script, from the format (an existing reel.md is never overwritten)
const dir = path.join(KIT, 'reels', slug)
const file = path.join(dir, 'reel.md')
if (!fs.existsSync(file)) {
  fs.mkdirSync(dir, { recursive: true })
  const outline = opt('outline')
  const filled = formatSrc
    .replaceAll('{{title}}', opt('title', slug))
    .replaceAll('{{voice}}', opt('voice', 'unit-02'))
    .replaceAll('{{style}}', opt('style', 'wide'))
    .replaceAll('{{look}}', lookId)
    .replaceAll('{{music}}', bedName.replace(/__/g, '/'))
    .replaceAll('{{montage_looks}}', montageLooks.join(', '))
    .replaceAll('{{montage_words}}', montageWords.join(', '))
    .replaceAll('{{outline}}', outline ? `  OUTLINE from the owner (turn it into the lines below):\n  ${outline.replace(/-->/g, '- ->')}` : '  No outline given: the format\'s own lines stand until rewritten.')
  fs.writeFileSync(file, filled)
  console.log(`\nwrote ${file}`)
} else console.log(`\n${file} exists — kept as it is`)

// 6 · build, look, draft
node('tools/reel.mjs', 'validate', slug)
node('tools/reel.mjs', 'build', slug)
node('tools/reel.mjs', 'snap', slug)
if (!args.includes('--no-render')) node('tools/reel.mjs', 'render', slug, '--quality', 'draft')
console.log(`\nnext: read the contact sheets (reels/${slug}/project/.hyperframes/artifacts/snapshots/…), rewrite lines in reel.md,
rebuild; when it holds up: node tools/reel.mjs render ${slug} --quality standard && node tools/reel.mjs deliver ${slug}`)
