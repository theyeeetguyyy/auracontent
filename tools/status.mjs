// node tools/status.mjs — where every reel stands, printed at the start of a session (SessionStart hook): its beats,
// takes still to record, looks still on a stand-in, the newest render and delivery, and whether the app's dev server
// (needed for takes and look renders) is up.
import fs from 'node:fs'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const lines = ['reelkit status']
const bank = JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'bank.json'), 'utf8'))
const standins = bank.looks.filter((l) => !fs.readdirSync(path.join(KIT, 'looks', l.id)).some((f) => f.endsWith('.mp4') && f !== 'standin.mp4')).map((l) => l.id)
for (const slug of fs.readdirSync(path.join(KIT, 'reels'))) {
  const dir = path.join(KIT, 'reels', slug)
  if (!fs.existsSync(path.join(dir, 'reel.md'))) continue
  const src = fs.readFileSync(path.join(dir, 'reel.md'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const takes = [...src.matchAll(/\[take:\s*([a-z0-9-]+)/g)].map((m) => m[1])
  const missing = takes.filter((t) => !fs.existsSync(path.join(KIT, 'takes', 'recordings', t, 'take.json')))
  const renders = fs.existsSync(path.join(dir, 'renders')) ? fs.readdirSync(path.join(dir, 'renders')).filter((f) => f.endsWith('.mp4')) : []
  const exp = path.join(KIT, 'exports', slug)
  const delivered = fs.existsSync(exp) ? fs.readdirSync(exp).filter((f) => f.endsWith('.mp4')) : []
  const timing = fs.existsSync(path.join(dir, 'timing.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'timing.json'), 'utf8')) : null
  lines.push(`- ${slug}: ${timing ? `${timing.beats.length} beats, ${timing.total}s` : 'not built'} · takes ${takes.length - missing.length}/${takes.length}${missing.length ? ` (record: ${missing.join(', ')})` : ''} · renders ${renders.join(', ') || 'none'} · delivered ${delivered.join(', ') || 'no'}`)
}
if (standins.length) lines.push(`- looks still on the owner's stand-in (re-render with node looks/render.mjs <id>): ${standins.join(', ')}`)
try {
  const r = await fetch('http://localhost:5173/', { signal: AbortSignal.timeout(1500) })
  lines.push(`- AURA dev server: ${r.ok ? 'up' : `HTTP ${r.status}`}`)
} catch {
  lines.push('- AURA dev server: down (takes and look renders need it: npm run dev -- --port 5173 --strictPort in ../aurav2)')
}
console.log(lines.join('\n'))
