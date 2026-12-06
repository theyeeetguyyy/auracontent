// node tools/bed.mjs "<folder in ../projects>" [--id <bed id>]
// A reel bed from the song inside one of the owner's projects — used only when he asks for that song ("use the song
// in it"); otherwise beds are ours. Reads the project's .aura for which stems it plays and AURA's own analysis of
// them (tempo, beat grid, drum hits), finds the drop (where the drums come in), and writes sound/beds/<id>/:
//   stems/<stem>.wav  the song from its start, then its groove (drop → last full bar) once more, so a reel can run
//                     past the end of the song without a jump in the music
//   mix.wav           the stems at the project's own volumes
//   cues.json         bpm, beat, bar, grid offset, sections (intro, drop), kick/snare/hit events in bed time, and a
//                     parts map so the other Look Bank worlds (mapped to our own beds' parts) can play on this song
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const KIT = path.resolve(import.meta.dirname, '..')
const WORKSPACE = path.resolve(KIT, '..')
const args = process.argv.slice(2)
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
const folder = args[0]
if (!folder || folder.startsWith('--')) throw new Error('usage: node tools/bed.mjs "<project folder>" [--id <bed id>]')
const dir = path.join(WORKSPACE, 'projects', folder)
const auraFile = fs.readdirSync(dir).find((f) => f.endsWith('.aura'))
if (!auraFile) throw new Error(`no .aura in ${dir}`)
const id = opt('id', folder.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''))
const OUT = path.join(KIT, 'sound', 'beds', id)
const r = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d
const probe = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString())

const raw = fs.readFileSync(path.join(dir, auraFile))
const project = JSON.parse((() => { try { return zlib.gunzipSync(raw) } catch { return raw } })().toString('utf8'))

// each stem the project plays → its file in <folder>/stems (by name; of two same-named files, the one as long as the
// analysis says the stem is)
const files = fs.existsSync(path.join(dir, 'stems')) ? fs.readdirSync(path.join(dir, 'stems')) : []
const stems = project.stems.map((s) => {
  const base = s.fileName.replace(/\.[^.]+$/, '')
  const candidates = files.filter((f) => f.replace(/\.[^.]+$/, '').replace(/ \d+$/, '') === base).map((f) => path.join(dir, 'stems', f))
  const file = candidates.map((f) => [f, Math.abs(probe(f) - (s.features?.duration ?? 0))]).sort((a, b) => a[1] - b[1])[0]?.[0]
  if (!file) throw new Error(`stem "${s.name}" (${s.fileName}) not found in ${path.join(dir, 'stems')}`)
  return { name: s.name.replace(/[^\w -]/g, '').trim(), file, volume: s.mute ? 0 : s.volume ?? 0.8, features: s.features ?? {} }
})

// the beat grid from the drum stem's analysis (the most reliable tempo), the drop where its first hit lands
const isDrum = (s) => /drum|beat|perc|kick|snare/i.test(s.name)
const drum = stems.find(isDrum) ?? stems[0]
const grid = drum.features.beatGrid ?? []
if (grid.length < 8) throw new Error(`no beat grid for ${drum.name} — open the project in AURA once so it analyses the stems`)
const beat = (grid.at(-1) - grid[0]) / (grid.length - 1)
const offset = r(((grid[0] % beat) + beat) % beat)
const bpm = r(60 / beat, 3)
const bar = beat * 4
const hits = drum.features.partOnsets ?? {}
const firstHit = Math.min(...[...(hits['hit-kick'] ?? []), ...(hits['hit-snare'] ?? []), ...(drum.features.onsetTimes ?? [])].filter((t) => t > 0.2))
const drop = r(offset + Math.round((firstHit - offset) / beat) * beat)
const songEnd = Math.min(...stems.map((s) => probe(s.file)))
const loopEnd = r(drop + Math.floor((songEnd - drop + 0.02) / bar) * bar)
const grooveLen = loopEnd - drop
const duration = r(loopEnd + grooveLen)
console.log(`${folder}: ${stems.map((s) => s.name).join(', ')} · ${bpm} bpm · grid +${offset}s · drop ${drop}s · groove ${r(grooveLen, 2)}s (${Math.round(grooveLen / bar)} bars) · bed ${duration}s`)

// the stems: song to the end of its last full bar, then the groove again (6 ms fades at the seam)
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(path.join(OUT, 'stems'), { recursive: true })
for (const s of stems) {
  const f = `[0:a]aresample=48000,atrim=0:${loopEnd},asetpts=N/SR/TB,afade=t=out:st=${r(loopEnd - 0.006)}:d=0.006[a];` +
    `[0:a]aresample=48000,atrim=${drop}:${loopEnd},asetpts=N/SR/TB,afade=t=in:d=0.006[b];[a][b]concat=n=2:v=0:a=1[out]`
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', s.file, '-filter_complex', f, '-map', '[out]', '-ac', '2', '-c:a', 'pcm_s24le', path.join(OUT, 'stems', `${s.name}.wav`)])
}
const inputs = stems.flatMap((s) => ['-i', path.join(OUT, 'stems', `${s.name}.wav`)])
const mixF = stems.map((s, i) => `[${i}:a]volume=${s.volume}[v${i}]`).join(';') + `;${stems.map((_, i) => `[v${i}]`).join('')}amix=inputs=${stems.length}:normalize=0:duration=longest[m]`
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', mixF, '-map', '[m]', '-c:a', 'pcm_s24le', path.join(OUT, 'mix.wav')])

// events in bed time: the song's hits, then the groove's again
const ev = (list) => {
  const one = (list ?? []).filter((t) => t >= 0 && t < loopEnd)
  const again = one.filter((t) => t >= drop - 0.02).map((t) => t + grooveLen)
  return [...one, ...again].filter((t) => t < duration).map((t) => ({ t: r(Math.max(0, t), 3) }))
}
const kick = ev(hits['hit-kick'])
const snare = ev(hits['hit-snare'])
const hit = [...kick, ...snare].sort((a, b) => a.t - b.t).filter((e, i, a) => i === 0 || e.t - a[i - 1].t > 0.08)

// our own beds' parts → this song's stems, by role
const bassStem = stems.find((s) => /bass|808|sub/i.test(s.name))
const melodic = stems.find((s) => s !== drum && s !== bassStem) ?? bassStem ?? drum
const partsMap = { Kick: drum.name, Snare: drum.name, Hats: drum.name, '808': (bassStem ?? melodic).name, Growl: (bassStem ?? melodic).name, Lead: melodic.name, Pad: melodic.name, FX: melodic.name }

const cues = {
  name: id,
  title: folder,
  kind: 'song',
  source: `projects/${folder} — the owner's own song, used at his request`,
  bpm,
  beat: r(beat, 6),
  bar: r(bar, 6),
  offset,
  bars: Math.round(duration / bar),
  beatsPerBar: 4,
  duration,
  loop: false,
  sampleRate: 48000,
  stems: stems.map((s) => s.name),
  partsMap,
  sections: [{ label: 'intro', t: 0 }, { label: 'drop', t: drop }, { label: 'groove-again', t: r(loopEnd, 3) }],
  events: { kick, snare, hit },
}
fs.writeFileSync(path.join(OUT, 'cues.json'), JSON.stringify(cues, null, 1))
console.log(`→ ${OUT} (${kick.length} kicks, ${snare.length} snares)`)
