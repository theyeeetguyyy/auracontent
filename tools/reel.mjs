// The reel compiler. One command per stage; every stage writes files a person can open.
//
//   node tools/reel.mjs build   <slug>        voice (cached) → timing sheet → HyperFrames project in reels/<slug>/project
//   node tools/reel.mjs preview <slug>        open it in the HyperFrames studio (edit there; the agent sees your edits)
//   node tools/reel.mjs snap    <slug>        a still 0.35 s into every beat → reels/<slug>/project/.hyperframes/…
//   node tools/reel.mjs render  <slug> [--quality draft|standard|delivery]
//
// reels/<slug>/reel.md is the source. The voice is the clock: every word lands on the frame it is said, cuts snap
// forward onto the music's beat when they are close to one, and the payoff lands on a bar line with the drop.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { align, parseReel, tokens } from './lib/script.mjs'
import * as scenes from './lib/scenes.mjs'
import { FACES, fontFaceCss, fontFile } from './lib/type.mjs'
import { audible, envelopes, keyOf, partsOf } from './lib/layers.mjs'

const KIT = path.resolve(import.meta.dirname, '..')
const WORKSPACE = path.resolve(KIT, '..')
const HF = path.join(KIT, 'node_modules', '.bin', process.platform === 'win32' ? 'hyperframes.cmd' : 'hyperframes')
const HF_VERSION = JSON.parse(fs.readFileSync(path.join(KIT, 'node_modules', 'hyperframes', 'package.json'), 'utf8')).version
const brand = JSON.parse(fs.readFileSync(path.join(KIT, 'brand', 'brand.json'), 'utf8'))
const STYLES = JSON.parse(fs.readFileSync(path.join(KIT, 'templates', 'styles.json'), 'utf8')).styles

const [cmd, slug, ...rest] = process.argv.slice(2)
const opt = (name, fallback) => (rest.includes(`--${name}`) ? rest[rest.indexOf(`--${name}`) + 1] : fallback)
if (!cmd || !slug) {
  console.log('usage: node tools/reel.mjs build|preview|snap|render <slug>')
  process.exit(1)
}
const REEL = path.join(KIT, 'reels', slug)
const PROJECT = path.join(REEL, 'project')
const BUILD = path.join(REEL, 'build')
const r = (n) => Math.round(n * 1000) / 1000
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  if (!fs.existsSync(to) || fs.statSync(to).mtimeMs < fs.statSync(from).mtimeMs || fs.statSync(to).size !== fs.statSync(from).size) fs.copyFileSync(from, to)
}

// ---------------------------------------------------------------------------------------------------------------------

function loadReel() {
  const file = path.join(REEL, 'reel.md')
  if (!fs.existsSync(file)) throw new Error(`no ${file}`)
  const reel = parseReel(fs.readFileSync(file, 'utf8'))
  const [w, h] = String(reel.meta.size ?? '1080x1920').split('x').map(Number)
  if (w !== scenes.W || h !== scenes.H) throw new Error('only 1080x1920 is built so far')
  reel.fps = Number(reel.meta.fps ?? 30)
  return reel
}

/** Render every spoken line through the voice engine (cached by text + profile). */
function voice(reel) {
  const lines = reel.beats.filter((b) => b.text && !('silent' in b.directives)).map((b) => ({ id: b.id, text: b.text }))
  const dir = path.join(BUILD, 'voice')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(BUILD, 'lines.json'), JSON.stringify(lines, null, 1))
  const profile = path.join(KIT, 'voice', 'profiles', `${reel.meta.voice ?? 'unit-01'}.json`)
  const res = spawnSync('uv', ['run', '--no-sync', 'engine.py', 'batch', path.join(BUILD, 'lines.json'), '--profile', profile, '--outdir', dir], {
    cwd: path.join(KIT, 'voice'),
    encoding: 'utf8',
  })
  const log = (res.stderr ?? '').split('\n').filter((l) => /^\s+\S+: [\d.]+s/.test(l))
  if (res.status !== 0) throw new Error(`voice engine failed:\n${res.stderr}`)
  for (const l of log) console.log(`  voice ${l.trim()}`)
  return JSON.parse(fs.readFileSync(path.join(dir, 'voice.json'), 'utf8'))
}

/** The bed: reelkit/sound/beds/<name> (mix.wav + cues.json), brought over from the marketing library on first use. */
function bed(name) {
  const dir = path.join(KIT, 'sound', 'beds', name.replace(/\//g, '__'))
  if (!fs.existsSync(path.join(dir, 'cues.json'))) {
    const src = path.join(WORKSPACE, 'marketing', 'library', 'audio', 'music', name)
    if (!fs.existsSync(src)) throw new Error(`no bed "${name}" in sound/beds or the marketing library`)
    fs.cpSync(src, dir, { recursive: true })
  }
  return { dir, cues: JSON.parse(fs.readFileSync(path.join(dir, 'cues.json'), 'utf8')) }
}

/** Some of a bed's stems summed, one pass long, cached in its submix folder (a beat of the layers format). */
function stemMix(music, parts) {
  const file = path.join(music.dir, 'submix', `layer-${keyOf(parts)}.wav`)
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const inputs = parts.flatMap((p) => ['-i', path.join(music.dir, 'stems', `${p}.wav`)])
    const filter = parts.length > 1 ? ['-filter_complex', `amix=inputs=${parts.length}:normalize=0:duration=longest`] : []
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, ...filter, '-c:a', 'pcm_s24le', file])
  }
  return file
}

/** The look a beat shows: the re-render on this reel's bed when it exists, else the owner's stand-in. */
function look(id, bedName, layerKey = null) {
  const bedFile = bedName.replace(/\//g, '__')
  if (layerKey) {
    // a layered render ([layer: …]): this look with only those stems heard — never a stand-in (it would lie)
    const file = path.join(KIT, 'looks', id, `${bedFile}@${layerKey}.mp4`)
    if (!fs.existsSync(file)) throw new Error(`look "${id}" has no render with ${layerKey} heard — run: node looks/render.mjs ${id} --bed ${bedFile} --parts ${layerKey === 'none' ? 'none' : layerKey.split('+').join(',')}`)
    return { file, standin: false }
  }
  let own = path.join(KIT, 'looks', id, `${bedFile}.mp4`)
  // no plain render on this bed: the layered one with every stem heard is the same picture
  if (!fs.existsSync(own)) {
    const cues = bed(bedName).cues
    const all = path.join(KIT, 'looks', id, `${bedFile}@${keyOf(audible(cues))}.mp4`)
    if (fs.existsSync(all)) own = all
  }
  const standin = path.join(KIT, 'looks', id, 'standin.mp4')
  const file = fs.existsSync(own) ? own : standin
  if (!fs.existsSync(file)) throw new Error(`look "${id}" has no clip — run: node tools/looks.mjs ${id}`)
  return { file, standin: file === standin }
}

/** A take, preferring the one recorded on this reel's project (`<id>@<look>`) over the generic recording. */
function take(id, lookId) {
  for (const name of [lookId ? `${id}@${lookId}` : null, id].filter(Boolean)) {
    const meta = path.join(KIT, 'takes', 'recordings', name, 'take.json')
    if (!fs.existsSync(meta)) continue
    const t = JSON.parse(fs.readFileSync(meta, 'utf8'))
    // a take recorded before its script named the app page: read the page from the script
    const script = path.join(KIT, 'takes', 'scripts', `${id}.mjs`)
    if (!t.page && fs.existsSync(script)) t.page = fs.readFileSync(script, 'utf8').match(/^\s*page:\s*'([^']+)'/m)?.[1] ?? null
    return { ...t, dir: path.dirname(meta), name }
  }
  return null
}

const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const styleOf = (reel, b) => {
  const name = b.directives.style?.[0] ?? reel.meta.style ?? 'editorial'
  if (!STYLES[name]) throw new Error(`${b.id}: no style "${name}" in templates/styles.json`)
  return STYLES[name]
}

/** A clip's brightness every 0.2 s (mean luma 0–255), measured once and cached beside it. */
function lumaProfile(file) {
  const cache = file.replace(/\.mp4$/, '.luma.json')
  if (fs.existsSync(cache) && fs.statSync(cache).mtimeMs > fs.statSync(file).mtimeMs) return JSON.parse(fs.readFileSync(cache, 'utf8'))
  const res = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'fps=5,scale=64:-1,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const values = [...(res.stdout ?? '').matchAll(/YAVG=([\d.]+)/g)].map((m) => +(+m[1]).toFixed(1))
  fs.writeFileSync(cache, JSON.stringify(values))
  return values
}

/** Where a clip should start in a look rendered on the bed: of the in-sync positions (the bed's own time, in each
 *  loop the render holds), the brightest window; if every one is dark, the brightest a whole number of bars away. */
function brightIn(file, t, len, loop, bar) {
  const lum = lumaProfile(file)
  const dur = lum.length / 5
  const mean = (a) => {
    const s = lum.slice(Math.round(a * 5), Math.round((a + len) * 5))
    return s.length ? s.reduce((x, y) => x + y, 0) / s.length : 0
  }
  const phase = t % loop
  const synced = [phase, phase + loop].filter((a) => a + len <= dur)
  const best = synced.map((a) => [a, mean(a)]).sort((x, y) => y[1] - x[1])[0]
  if (best && best[1] >= 38) return r(best[0])
  // too dark where the bed is: the brightest window a whole number of bars away (still on the beat)
  let any = best ?? [phase % bar, -1]
  for (let a = phase % bar; a + len <= dur; a += bar) if (mean(a) > any[1]) any = [a, mean(a)]
  return r(any[0])
}

/** [from: s] — the part of a world to show: of the in-points that keep it on the music (the bed's own time, give or
 *  take whole 4-bar phrases), the one nearest s that fits in the render. */
function syncedNear(want, t, len, fileLen, phrase) {
  let best = null
  for (let k = -40; k <= 40; k++) {
    const a = t + k * phrase
    if (a < 0 || a + len > fileLen) continue
    if (best === null || Math.abs(a - want) < Math.abs(best - want)) best = a
  }
  return r(best ?? Math.max(0, Math.min(want, fileLen - len)))
}

/** Every hit the picture pulses on, over the reel's length, from the bed's cue sheet (the loop repeats): a song's
 *  kicks and snares when it has them (a half-time beat has few kicks), else our beds' kicks. */
function bedKicks(cues, total) {
  const one = [...new Set((cues.events?.hit ?? cues.events?.kick ?? []).map((e) => r(e.t)))].sort((a, b) => a - b)
  const out = []
  for (let base = 0; base < total + cues.duration; base += cues.duration) for (const t of one) if (base + t <= total) out.push(r(base + t))
  return out
}

// ---------------------------------------------------------------------------------------------------------------------

function kindOf(b) {
  for (const k of ['layer', 'knockout', 'strike', 'step', 'montage', 'render', 'end']) if (k in b.directives) return k
  return 'knockout'
}

function plan(reel, spoken, music) {
  const TAIL = 0.28
  const beatLen = music.cues.beat
  const barLen = music.cues.bar
  // a song's grid may start after 0 (its first beat): snap to its own beats and bar lines
  const gridAt = music.cues.offset ?? 0
  const nextOnGrid = (t, unit) => Math.ceil((t - gridAt) / unit - 1e-6) * unit + gridAt
  // [drop]: the beat starts where the bed's drop is (the music comes in on it), when that is still ahead
  const drops = (music.cues.sections ?? []).filter((s) => s.label === 'drop').map((s) => s.t)
  let cursor = 0
  const out = []
  for (const b of reel.beats) {
    const kind = kindOf(b)
    const line = spoken.lines.find((l) => l.id === b.id)
    const lead = line?.words.length ? Math.max(0, line.words[0].start - 0.05) : 0
    const said = line ? line.words.map((w) => ({ ...w, start: w.start - lead, end: w.end - lead })) : []
    const words = b.text ? align(tokens(b.text), said) : []
    const speechEnd = words.length ? words.at(-1).end : 0
    let start = cursor
    if (out.length) {
      const drop = 'drop' in b.directives ? drops.find((t) => t >= cursor - 0.01) : undefined
      if (drop !== undefined) start = drop
      else if (kind === 'render') start = nextOnGrid(cursor, barLen)
      else if (kind === 'layer') start = nextOnGrid(cursor, beatLen) // a switch lands on the beat, always
      else {
        const g = nextOnGrid(cursor, beatLen)
        if (g - cursor <= 0.14) start = g
      }
      out.at(-1).dur = r(start - out.at(-1).start)
    }
    let dur
    let cardEnd
    let takeSpec = null
    if (kind === 'step') {
      const firstPause = words.findIndex((w) => w.pause)
      const cardWord = words[firstPause === -1 ? Math.min(1, words.length - 1) : firstPause]
      cardEnd = r(Math.max(0.75, (cardWord?.end ?? 0.6) + 0.1))
      const tk = b.directives.take ? take(b.directives.take[0], reel.meta.look) : null
      if (tk) {
        // The take sets the length: its action plus a beat to see the result, played up to 1.75× so a reel stays
        // short — never slower than real time, never cut before the voice is done.
        const takeLen = tk.actionEnd + 0.8
        const slot = Math.max(speechEnd - cardEnd + 0.5, Math.min(takeLen / 1.35, 4.1))
        takeSpec = { ...tk, rate: r(Math.min(1.75, Math.max(1, takeLen / slot))) }
        dur = cardEnd + slot
      } else dur = Math.max(cardEnd + 2.4, speechEnd + 0.6)
    } else if (kind === 'layer') {
      // as long as the music says ([bars: n] and/or [beats: n]), never shorter than the line said over it
      const want = Number(b.directives.bars?.[0] ?? 0) * barLen + Number(b.directives.beats?.[0] ?? 0) * beatLen || barLen
      dur = Math.max(want, Math.ceil((speechEnd + 0.15) / beatLen - 1e-6) * beatLen)
    } else if (kind === 'render') dur = Number(b.directives.bars?.[0] ?? 4) * barLen
    else if (kind === 'montage') {
      // one world per cut, each `beats` beats long (default 2), longer only if a line is said over it
      const n = Math.max(1, list(b.directives.montage?.[0]).length)
      dur = Math.max(n * Number(b.directives.beats?.[0] ?? 2) * beatLen, speechEnd + 0.3)
    } else if (kind === 'end') dur = speechEnd + 1.6 // the closing line holds 2 s
    else dur = Math.max(1.6, speechEnd + TAIL)
    out.push({ ...b, kind, start: r(start), dur: r(dur), words, lead: r(lead), line, cardEnd, take: takeSpec })
    cursor = start + dur
  }
  return { beats: out, total: r(cursor) }
}

// ---------------------------------------------------------------------------------------------------------------------

function sfxPicker() {
  const dir = path.join(KIT, 'sound', 'sfx')
  // A clone of the public repo has no Pixabay files (see .gitignore): pick only sounds that are on disk.
  const sounds = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).sounds.filter((s) =>
    fs.existsSync(path.join(dir, s.file)),
  )
  const turn = {}
  return (role) => {
    const list = sounds.filter((s) => s.role === role)
    if (!list.length) return null
    turn[role] = ((turn[role] ?? -1) + 1) % list.length
    return list[turn[role]]
  }
}

function build() {
  const reel = loadReel()
  if (opt('style')) reel.meta.style = opt('style') // try a reel in another type style without editing it
  const musicName = reel.meta.music ?? 'tungsten/v01-drop-loop'
  const music = bed(musicName)
  console.log(`${slug}: ${reel.beats.length} beats, voice ${reel.meta.voice ?? 'unit-01'}, bed ${musicName} (${music.cues.bpm} bpm)`)
  const spoken = voice(reel)
  const { beats, total } = plan(reel, spoken, music)
  const fps = reel.fps
  const frame = 1 / fps

  fs.rmSync(path.join(PROJECT, 'compositions'), { recursive: true, force: true })
  fs.mkdirSync(path.join(PROJECT, 'compositions'), { recursive: true })
  const A = (p) => path.join(PROJECT, 'assets', p)
  for (const face of Object.keys(FACES)) copy(fontFile(face), A(`fonts/${face}.woff2`))
  copy(path.join(KIT, 'node_modules', 'gsap', 'dist', 'gsap.min.js'), A('vendor/gsap.min.js'))
  copy(path.join(KIT, 'templates', 'kit', 'cursor.svg'), A('kit/cursor.svg'))
  copy(path.join(KIT, 'templates', 'kit', 'noise.png'), A('kit/noise.png'))

  // The bed, looped to the reel's length (a loop file is seamless by construction).
  const bedFile = A('music/bed.wav')
  fs.mkdirSync(path.dirname(bedFile), { recursive: true })
  const loops = Math.ceil((total + 1) / music.cues.duration)
  const layered = beats.some((b) => b.kind === 'layer')
  if (!layered) execFileSync('ffmpeg', ['-v', 'error', '-y', '-stream_loop', String(loops - 1), '-i', path.join(music.dir, 'mix.wav'), '-t', String(r(total + 0.5)), '-c:a', 'pcm_s24le', bedFile])
  else {
    // The layers format: each beat plays only the stems it hears, at the bed's own time (a muted beat is silence), so
    // the track cuts in and out exactly where the picture switches between his world muted and heard.
    const inputs = []
    const chains = []
    const segs = beats.map((b, i) => ({ b, end: i === beats.length - 1 ? r(total + 0.5) : r(b.start + b.dur) }))
    for (const [i, { b, end }] of segs.entries()) {
      const parts = b.kind === 'layer' ? partsOf(music.cues, b.directives.layer?.[0] ?? 'all') : audible(music.cues)
      const loop = music.cues.loop !== false ? ['-stream_loop', '-1'] : []
      const all = parts.length === audible(music.cues).length
      if (!parts.length) inputs.push('-f', 'lavfi', '-i', `anullsrc=r=${music.cues.sampleRate ?? 48000}:cl=stereo`)
      else if (all) inputs.push(...loop, '-i', path.join(music.dir, 'mix.wav'))
      else inputs.push(...loop, '-i', stemMix(music, parts))
      // 3 ms edges: a hard cut, without a click
      chains.push(`[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=start=${b.start}:end=${end},asetpts=PTS-STARTPTS,afade=t=in:d=0.003,afade=t=out:st=${r(end - b.start - 0.003)}:d=0.003[s${i}]`)
    }
    const filter = `${chains.join(';')};${segs.map((_, i) => `[s${i}]`).join('')}concat=n=${segs.length}:v=0:a=1[out]`
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filter, '-map', '[out]', '-c:a', 'pcm_s24le', bedFile])
  }

  const pick = sfxPicker()
  const cues = []
  const cue = (t, role) => {
    if (t < 0 || t > total) return
    if (cues.some((c) => Math.abs(c.t - t) < 0.12 && (c.role === role || role === 'cut'))) return
    const s = pick(role)
    if (s) cues.push({ t: r(t), role, sound: s })
  }

  const hosts = []
  const voices = []
  const looksUsed = new Set()
  const takesUsed = new Set()
  const kicksAll = bedKicks(music.cues, total)
  const stepsTotal = beats.filter((b) => b.kind === 'step').length
  let stepN = 0
  const defaultLook = reel.meta.look ?? 'actual-crazy'
  let lastPlate = null
  let lastLayerLook = null
  const env = beats.some((b) => b.kind === 'layer') ? envelopes(music.dir, music.cues, fps) : null
  /** A look's clip in the project, started where the bed is at `t` when it was rendered on this bed. */
  const plateFor = (id, t) => {
    const l = look(id, musicName)
    copy(l.file, A(`looks/${id}.mp4`))
    looksUsed.add(`${id}${l.standin ? ' (stand-in: owner audio, re-render pending)' : ' (rendered on this bed)'}`)
    return { plate: `assets/looks/${id}.mp4`, from: l.standin ? 0 : r(t % music.cues.duration) }
  }
  for (const [n, b] of beats.entries()) {
    const style = styleOf(reel, b)
    const kicks = kicksAll.filter((k) => k >= b.start && k < b.start + b.dur).map((k) => r(k - b.start))
    // how the scene arrives on its cut: the first frame and the drop are hard cuts, the rest the style's arrival
    const arriveKind = n === 0 || b.kind === 'render' ? 'cut' : style.fx.arrive
    const common = { id: b.id, dur: b.dur, words: b.words, style, kicks, arriveKind }
    const lookId = b.directives.knockout?.[0] ?? b.directives.render?.[0] ?? b.directives.end?.[1] ?? lastPlate ?? defaultLook
    let plate = null
    let plateFrom = 0
    if (['knockout', 'render', 'end', 'step'].includes(b.kind)) {
      const id = b.kind === 'step' ? b.directives.plate?.[0] ?? lastPlate ?? defaultLook : lookId
      ;({ plate, from: plateFrom } = plateFor(id, b.start))
      if (b.kind !== 'step') lastPlate = id
      // the cover and the sign-off open on the world's brightest in-sync moment (the drop keeps the bed's own time)
      const l = look(id, musicName)
      if (!l.standin && b.directives.from) plateFrom = syncedNear(Number(b.directives.from[0]), b.start % music.cues.duration, b.dur, lumaProfile(l.file).length / 5, 4 * music.cues.bar)
      else if (!l.standin && (b.kind === 'knockout' || b.kind === 'end')) plateFrom = brightIn(l.file, b.start, b.dur, music.cues.duration, music.cues.bar)
    }
    let out
    if (b.kind === 'layer') {
      const parts = partsOf(music.cues, b.directives.layer?.[0] ?? 'all')
      const id = b.directives.look?.[0] ?? lastLayerLook ?? defaultLook
      lastLayerLook = id
      lastPlate = id
      const l = look(id, musicName, keyOf(parts))
      const asset = `looks/${id}@${keyOf(parts)}.mp4`
      copy(l.file, A(asset))
      looksUsed.add(`${id} (${keyOf(parts)} heard)`)
      // the bed's own time, so what moves is what plays; [from: s] moves a loop bed's world by whole 4-bar phrases
      const loopBed = music.cues.loop !== false
      let from = loopBed ? r(b.start % music.cues.duration) : b.start
      const want = b.directives.from?.[0] ?? reel.meta.from
      if (loopBed && want !== undefined) from = syncedNear(Number(want), b.start % music.cues.duration, b.dur, lumaProfile(l.file).length / 5, 4 * music.cues.bar)
      // one signal row per stem of the bed: the past heard (or flat where it was muted), the next moment faint
      const rows = audible(music.cues).map((stem) => {
        const points = []
        for (let t = -2.05; t <= b.dur + 0.7; t += 1 / 30) {
          const abs = b.start + t
          const at = beats.find((x) => abs >= x.start && abs < x.start + x.dur) ?? beats.at(-1)
          const heardThen = abs >= 0 && (at.kind !== 'layer' || partsOf(music.cues, at.directives.layer?.[0] ?? 'all').includes(stem))
          const k = Math.floor((loopBed ? abs % music.cues.duration : abs) * env.fps)
          points.push([r(t), heardThen ? env.stems[stem][k] ?? 0 : 0])
        }
        return { name: stem, on: parts.includes(stem), points }
      })
      // only when the kick is heard, and one pulse per hit (a song's cue sheet can list a kick twice, ms apart)
      const heardKicks = parts.includes('Kick') ? kicks.filter((k, i, all) => !all.slice(0, i).some((p) => k - p < 0.26)) : []
      out = scenes.layer({ ...common, kicks: heardKicks, plate: `assets/${asset}`, plateFrom: from, label: b.directives.layer?.[1] ?? '', rows, heard: parts.length > 0 })
    } else if (b.kind === 'knockout') out = scenes.knockout({ ...common, plate, plateFrom })
    else if (b.kind === 'strike') out = scenes.strike(common)
    else if (b.kind === 'render') out = scenes.payoff({ ...common, plate, plateFrom, caption: b.directives.caption?.[0] ?? 'Made in AURA' })
    else if (b.kind === 'end') out = scenes.end({ ...common, plate, plateFrom, url: b.directives.end?.[0] ?? 'aura.winnn.me', sharp: 'sharp' in b.directives })
    else if (b.kind === 'montage') {
      const ids = list(b.directives.montage?.[0])
      const labels = list(b.directives.montage?.[1])
      const len = r(b.dur / ids.length)
      const cuts = ids.map((id, i) => {
        const p = plateFor(id, b.start + i * len)
        const l = look(id, musicName)
        const from = l.standin ? p.from : brightIn(l.file, b.start + i * len, len, music.cues.duration, music.cues.bar)
        return { plate: p.plate, from, t: r(i * len), len, word: labels[i] ?? '' }
      })
      out = scenes.montage({ ...common, cuts })
    } else {
      stepN++
      const takeId = b.directives.take?.[0]
      let takeSpec = null
      if (b.take) {
        copy(path.join(b.take.dir, b.take.video), A(`takes/${b.take.name}.mp4`))
        takesUsed.add(`${b.take.name} (${b.take.rate}×)`)
        takeSpec = { ...b.take, src: `assets/takes/${b.take.name}.mp4` }
      }
      out = scenes.step({ ...common, n: Number(b.directives.step?.[0] ?? stepN), total: stepsTotal, cardEnd: b.cardEnd, take: takeSpec, takeId, plate, plateFrom })
    }
    fs.writeFileSync(path.join(PROJECT, 'compositions', `${b.id}.html`), out.html)
    hosts.push(`      <div id="${b.id}" data-composition-id="${b.id}" data-composition-src="compositions/${b.id}.html" data-start="${b.start}" data-duration="${b.dur}" data-track-index="${1 + (n % 2)}" data-track-kind="graphics" data-width="${scenes.W}" data-height="${scenes.H}" style="z-index: ${n + 1}"></div>`)
    for (const h of out.hits) cue(b.start + h.t + frame, h.kind)
    // a switch of the layers format has its own sound: the track itself cutting in or out
    if (n > 0 && b.kind !== 'render' && b.kind !== 'layer') cue(b.start, 'cut')
    if (b.line) {
      copy(path.join(BUILD, 'voice', b.line.file), A(`voice/${b.id}.wav`))
      voices.push(`      <audio id="vo-${b.id}" src="assets/voice/${b.id}.wav" data-start="${b.start}" data-media-start="${b.lead}" data-duration="${r(b.line.duration - b.lead)}" data-track-index="${9 + (voices.length % 2)}" data-volume="1"></audio>`)
    }
  }
  const payoff = beats.find((b) => b.kind === 'render') ?? beats.find((b) => b.kind === 'layer' && 'drop' in b.directives)
  if (payoff && payoff.kind === 'render') { // a song's drop brings its own riser
    const riser = pick('riser')
    if (riser) cues.push({ t: payoff.start, role: 'riser', sound: riser })
  }
  // the very first frame is a sound hook too: a low hit under the slam of the cover word
  if (beats[0].kind !== 'layer') cue(0.03, 'boom')

  // Bed automation: under the voice it ducks and darkens (low-passed, but the beat still reads); a sweep opens it into
  // the payoff, where the drop plays full; after the payoff it closes again under the sign-off and fades.
  const vol = []
  const cut = []
  const pt = (arr, t, v) => arr.push({ t: r(Math.max(0, t)), v: r(v) })
  const UNDER = 1700
  if (beats[0].kind !== 'layer') {
    pt(vol, 0, 0.6)
    pt(cut, 0, UNDER)
  }
  for (const b of beats) {
    if (b.kind === 'layer') {
      // the music is the subject: open, full, only dipped under the voice (the track itself already cuts in and out)
      const e0 = b.start + b.dur - 0.01
      pt(cut, b.start, 20000)
      pt(cut, e0, 20000)
      pt(vol, b.start, 1)
      if (b.words.length) {
        pt(vol, b.start + b.words[0].start - 0.06, 1)
        pt(vol, b.start + b.words[0].start, 0.55)
        pt(vol, b.start + b.words.at(-1).end, 0.55)
        pt(vol, b.start + b.words.at(-1).end + 0.12, 1)
      }
      pt(vol, e0, 1)
      continue
    }
    if (b.kind === 'render') {
      pt(cut, b.start - 1.6, UNDER)
      pt(cut, b.start - 0.05, 5000)
      pt(cut, b.start, 20000)
      pt(vol, b.start - 0.05, 0.62)
      pt(vol, b.start, 1)
      pt(vol, b.start + b.dur - 0.1, 1)
      pt(cut, b.start + b.dur - 0.05, 20000)
      pt(cut, b.start + b.dur + 0.25, 2200)
      continue
    }
    if (b.kind === 'montage') {
      pt(cut, b.start, 9000)
      pt(vol, b.start, 0.72)
      pt(cut, b.start + b.dur - 0.05, 9000)
      pt(cut, b.start + b.dur, UNDER)
    }
    if (!b.words.length) continue
    const s = b.start + b.words[0].start
    const e = b.start + b.words.at(-1).end
    pt(vol, s - 0.08, 0.6)
    pt(vol, s, 0.33)
    pt(vol, e, 0.33)
    pt(vol, e + 0.14, b.kind === 'end' ? 0.5 : 0.6)
  }
  pt(vol, total - 0.8, 0.45)
  pt(vol, total, 0)
  vol.sort((a, b) => a.t - b.t)
  cut.sort((a, b) => a.t - b.t)
  const chain = { version: 1, nodes: [{ type: 'lowpass', id: 'n1', label: 'Bed filter', params: { frequency: UNDER, q: 0.9, poles: '2' } }] }
  const automation = { version: 1, lanes: [{ target: 'volume', points: vol }, { target: 'fx.n1.frequency', points: cut }] }
  const attr = (o) => JSON.stringify(o).replace(/&/g, '&amp;').replace(/"/g, '&quot;')

  cues.sort((a, b) => a.t - b.t)
  const laneEnds = [] // each sound gets the first lane free at its start, so no two share a studio row
  const sfx = cues.map((c, i) => {
    copy(path.join(KIT, 'sound', 'sfx', c.sound.file), A(`sfx/${c.sound.file}`))
    const startAt = c.t - c.sound.peakAt
    const mediaStart = startAt < 0 ? -startAt : 0
    const s0 = r(Math.max(0, startAt))
    const len = r(c.sound.duration - mediaStart)
    let lane = laneEnds.findIndex((e) => e <= s0)
    if (lane === -1) lane = laneEnds.push(0) - 1
    laneEnds[lane] = s0 + len
    return `      <audio id="sfx-${i}" src="assets/sfx/${c.sound.file}" data-start="${s0}" data-media-start="${r(mediaStart)}" data-duration="${len}" data-track-index="${12 + lane}" data-volume="${r(10 ** (c.sound.gainDb / 20))}"></audio>`
  })

  const html = `<!doctype html>
<!-- Generated by reelkit (tools/reel.mjs build ${slug}) from reels/${slug}/reel.md — edit the reel.md, or edit here in
     the studio and the agent builds on your changes. ${beats.length} beats, ${total} s, ${fps} fps. -->
<html lang="en" data-resolution="portrait">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${scenes.W}, height=${scenes.H}" />
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
      ${fontFaceCss().split('\n').join('\n      ')}
      :root { --ground: ${brand.ground}; --ink: ${brand.ink}; --accent: ${brand.accent}; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: ${scenes.W}px; height: ${scenes.H}px; overflow: hidden; background: var(--ground); }
      #root { position: relative; width: 100%; height: 100%; }
      #grain { position: absolute; inset: 0; z-index: 100; pointer-events: none; background-image: url('assets/kit/noise.png'); background-size: 256px 256px; opacity: 0.055; mix-blend-mode: overlay; }
      #flash { position: absolute; inset: 0; z-index: 99; pointer-events: none; background: #fff; opacity: 0; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${scenes.W}" data-height="${scenes.H}" data-fps="${fps}">
${hosts.join('\n')}
      <div id="flash"></div>
      <div id="grain"></div>
${voices.join('\n')}
      <audio id="music" src="assets/music/bed.wav" data-start="0" data-duration="${total}" data-track-index="11" data-volume="1" data-timeline-role="music" data-fx-chain="${attr(chain)}" data-automation="${attr(automation)}"></audio>
${sfx.join('\n')}
    </div>
    <script>
      const tl = gsap.timeline({ paused: true })
      // Film grain that changes every frame (stepped, so it is a pure function of time).
      tl.fromTo('#grain', { backgroundPosition: '0px 0px' }, { backgroundPosition: '${Math.round(total * fps) * 97}px ${Math.round(total * fps) * 61}px', duration: ${total}, ease: 'steps(${Math.round(total * fps)})' }, 0)
      // one flash, on the drop (a single frame of light, far under the three-a-second ceiling)
      ${payoff ? `tl.set('#flash', { opacity: 0.6 }, ${payoff.start}).to('#flash', { opacity: 0, duration: 0.14, ease: 'power2.out' }, ${payoff.start})` : ''}
      window.__timelines['main'] = tl
    </script>
  </body>
</html>
`
  fs.writeFileSync(path.join(PROJECT, 'index.html'), html)
  fs.writeFileSync(path.join(PROJECT, 'hyperframes.json'), JSON.stringify({ $schema: 'https://hyperframes.heygen.com/schema/hyperframes.json', paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' }, media: { autoProxy: true } }, null, 2))
  fs.writeFileSync(
    path.join(PROJECT, 'package.json'),
    JSON.stringify({ name: slug, private: true, type: 'module', scripts: { dev: `npx --yes hyperframes@${HF_VERSION} preview`, check: `npx --yes hyperframes@${HF_VERSION} check`, render: `npx --yes hyperframes@${HF_VERSION} render` } }, null, 2),
  )
  const sheet = {
    reel: slug,
    total,
    fps,
    bed: { name: musicName, bpm: music.cues.bpm },
    beats: beats.map((b) => ({ id: b.id, kind: b.kind, start: b.start, end: r(b.start + b.dur), words: b.words.map((w) => ({ text: w.text, at: r(b.start + w.start), hit: w.hit || undefined, strike: w.strike || undefined })) })),
    sfx: cues.map((c) => ({ t: c.t, role: c.role, sound: c.sound.id })),
    looks: [...looksUsed],
    takes: [...takesUsed],
  }
  fs.writeFileSync(path.join(REEL, 'timing.json'), JSON.stringify(sheet, null, 1))
  console.log(`\n  ${beats.map((b) => `${b.id} ${b.start.toFixed(2)}–${(b.start + b.dur).toFixed(2)}`).join('\n  ')}`)
  console.log(`\n  ${total} s · ${cues.length} sound cues · looks: ${[...looksUsed].join(', ')}`)
  const missing = beats.filter((b) => b.kind === 'step' && b.directives.take && !b.take).map((b) => b.directives.take[0])
  if (missing.length) console.log(`  takes not recorded yet (stand-ins shown): ${missing.join(', ')}`)
  console.log(`  → ${PROJECT}`)
}

// ---------------------------------------------------------------------------------------------------------------------

function hf(args, { background = false } = {}) {
  const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1' }
  if (background) return spawn(HF, args, { cwd: PROJECT, env, stdio: 'inherit', shell: true, detached: true })
  const res = spawnSync(HF, args, { cwd: PROJECT, env, stdio: 'inherit', shell: true })
  if (res.status !== 0) process.exit(res.status ?? 1)
}

/** Fast checks of a reel.md with no rendering: directives, looks, takes, voice, bed, markup. Exit 1 on an error. */
function validate() {
  const errors = []
  const warnings = []
  let reel
  try {
    reel = loadReel()
  } catch (e) {
    console.log(`✗ ${e.message}`)
    process.exit(1)
  }
  const KNOWN = ['knockout', 'strike', 'step', 'take', 'render', 'bars', 'caption', 'end', 'plate', 'silent', 'montage', 'beats', 'style', 'drop', 'from', 'layer', 'look', 'sharp']
  for (const b of reel.beats) {
    const s = b.directives.style?.[0] ?? reel.meta.style
    if (s && !STYLES[s]) errors.push(`${b.id}: no style "${s}" in templates/styles.json (${Object.keys(STYLES).join(', ')})`)
  }
  const bank = JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'bank.json'), 'utf8'))
  const lookIds = new Set(bank.looks.map((l) => l.id))
  if (!fs.existsSync(path.join(KIT, 'voice', 'profiles', `${reel.meta.voice ?? 'unit-01'}.json`))) errors.push(`voice profile "${reel.meta.voice}" is not in voice/profiles`)
  const music = reel.meta.music ?? 'tungsten/v01-drop-loop'
  if (!fs.existsSync(path.join(KIT, 'sound', 'beds', music.replace(/\//g, '__'))) && !fs.existsSync(path.join(WORKSPACE, 'marketing', 'library', 'audio', 'music', music))) errors.push(`no bed "${music}"`)
  for (const b of reel.beats) {
    for (const d of Object.keys(b.directives)) if (!KNOWN.includes(d)) errors.push(`${b.id}: unknown directive [${d}]`)
    for (const k of ['knockout', 'render', 'plate', 'look']) {
      const id = b.directives[k]?.[0]
      if (id && !lookIds.has(id)) errors.push(`${b.id}: look "${id}" is not in looks/bank.json`)
    }
    for (const id of list(b.directives.montage?.[0])) if (!lookIds.has(id)) errors.push(`${b.id}: montage look "${id}" is not in looks/bank.json`)
    // no words at all is a pictures-only pass; some words must be one per look
    const montageWords = list(b.directives.montage?.[1]).length
    if ('montage' in b.directives && montageWords && montageWords !== list(b.directives.montage?.[0]).length) warnings.push(`${b.id}: [montage: looks | words] — give one word per look, or none for pictures only`)
    const takeId = b.directives.take?.[0]
    if (takeId && !fs.existsSync(path.join(KIT, 'takes', 'recordings', takeId, 'take.json'))) {
      if (fs.existsSync(path.join(KIT, 'takes', 'scripts', `${takeId}.mjs`))) warnings.push(`${b.id}: take "${takeId}" not recorded yet — node takes/record.mjs ${takeId}`)
      else errors.push(`${b.id}: no take script takes/scripts/${takeId}.mjs`)
    }
    if ((b.text.match(/\*/g) ?? []).length % 2) errors.push(`${b.id}: an unclosed *hit*`)
    if ((b.text.match(/~/g) ?? []).length % 2) errors.push(`${b.id}: an unclosed ~strike~`)
    if ('strike' in b.directives && !/~[^~]+~/.test(b.text)) warnings.push(`${b.id}: [strike] with no ~word~ to strike`)
    if (kindOf(b) === 'step' && !b.directives.step?.[1]) warnings.push(`${b.id}: [step: n | title] has no title`)
    for (const w of aiTells(b.text)) warnings.push(`${b.id}: ${w}`)
  }
  for (const w of warnings) console.log(`! ${w}`)
  for (const e of errors) console.log(`✗ ${e}`)
  if (!errors.length) console.log(`✓ ${slug}: ${reel.beats.length} beats`)
  process.exit(errors.length ? 1 : 0)
}

if (cmd === 'validate') validate()
else if (cmd === 'build') build()
else if (cmd === 'preview') hf(['preview'])
else if (cmd === 'check') hf(['check'])
else if (cmd === 'snap') {
  const sheet = JSON.parse(fs.readFileSync(path.join(REEL, 'timing.json'), 'utf8'))
  const times = sheet.beats.flatMap((b) => [r(b.start + 0.05), r(Math.min(b.end - 0.05, b.start + (b.end - b.start) * 0.6))])
  hf(['snapshot', '--at', times.join(',')])
} else if (cmd === 'render') {
  const quality = opt('quality', 'standard')
  fs.mkdirSync(path.join(REEL, 'renders'), { recursive: true })
  const out = path.join(REEL, 'renders', `${slug}${opt('style') ? `_${opt('style')}` : ''}_${quality}.mp4`)
  hf(['render', '--quality', quality, '-o', out])
  console.log(`→ ${out}`)
} else if (cmd === 'deliver') {
  // The posted file: −14 LUFS, true peak ≤ −1 dBTP, poster, QA numbers — from the newest standard (or given) render.
  const quality = opt('quality', 'standard')
  const master = path.join(REEL, 'renders', `${slug}_${quality}.mp4`)
  if (!fs.existsSync(master)) throw new Error(`render it first: node tools/reel.mjs render ${slug} --quality ${quality}`)
  const sheet = JSON.parse(fs.readFileSync(path.join(REEL, 'timing.json'), 'utf8'))
  const res = spawnSync(process.execPath, [path.join(KIT, 'tools', 'deliver.mjs'), master, '--name', `${slug}_9x16_1080x1920_${sheet.fps}fps`, '--out', path.join(KIT, 'exports', slug), '--poster', opt('poster', '0')], { stdio: 'inherit' })
  process.exit(res.status ?? 1)
} else {
  console.log(`unknown command ${cmd}`)
  process.exit(1)
}

/** What makes a line read as an ad or as written by a model (docs/CONTENT-PLAN.md, "Copy that doesn't read as AI";
 *  after Wikipedia's "Signs of AI writing"). Warnings, not errors: the owner's own words stand. */
function aiTells(text) {
  const t = text.replace(/[*~^|]/g, '')
  const out = []
  const hype = t.match(/\b(unleash\w*|elevate\w*|revolution\w*|game[- ]?changer|next[- ]level|insane(ly)?|mind[- ]?blowing|supercharge\w*|seamless\w*|stunning|breathtaking|effortless\w*|unlock\w*|transform\w*|pivotal|testament|magic(al)?)\b/i)
  if (hype) out.push(`"${hype[0]}" reads as ad copy — say the thing it does`)
  if (/—|–/.test(t)) out.push('a dash reads as generated — use a full stop or nothing')
  if (/\bnot (just|only)\b|\b(isn't|is not|it's not)\b[^.]*,\s*it's\b|\bwithout\b[^.]*\.\s*without\b/i.test(t)) out.push('a "not X, but Y" / "without X. without Y." contrast reads as generated — say the one true thing')
  if (/^\s*(how to|here'?s|meet|introducing|step (one|two|three))\b/i.test(t)) out.push('a narrator opener — start on the thing itself, or a specific (the stem, the bpm, what drives what)')
  if (/\b(which one would you|comment below|follow for more|tag a friend|like and (follow|share))\b/i.test(t)) out.push('engagement bait — cut it; a question only if you would really ask it')
  return out
}
