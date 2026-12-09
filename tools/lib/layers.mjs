// The layers format: a beat hears only some stems of the bed ([layer: none] · [layer: all] · [layer: Kick, Snare]),
// and shows the owner's world rendered with only those stems heard (looks/render.mjs --parts). One name for a set of
// parts, shared by the renderer and the compiler, so both find the same file.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** The stems a bed's mix really plays: its stems minus any taken out of the mix (cues.silent, e.g. a part he hates). */
export const audible = (cues) => cues.stems.filter((s) => !(cues.silent ?? []).includes(s))

/** A layer spec ("none", "all", or part names) → the parts heard, in the bed's own stem order. */
export function partsOf(cues, spec) {
  const list = (Array.isArray(spec) ? spec : String(spec ?? '').split(',')).map((s) => s.trim()).filter(Boolean)
  if (!list.length || (list.length === 1 && list[0].toLowerCase() === 'none')) return []
  if (list.length === 1 && list[0].toLowerCase() === 'all') return audible(cues)
  const unknown = list.filter((p) => !cues.stems.includes(p))
  if (unknown.length) throw new Error(`no stem ${unknown.join(', ')} in this bed (${cues.stems.join(', ')})`)
  return cues.stems.filter((s) => list.includes(s))
}

/** The file-name key of a set of parts: "none", or the parts joined by "+". */
export const keyOf = (parts) => (parts.length ? parts.join('+') : 'none')

/** Every audible stem's loudness at 30 fps over one pass of the bed, 0–1 (each stem against its own loud end), cached
 *  beside the bed as envelopes.json. What the signal rows draw: the real stem, not a picture of one. */
export function envelopes(bedDir, cues, fps = 30) {
  const cache = path.join(bedDir, 'envelopes.json')
  if (fs.existsSync(cache)) {
    const c = JSON.parse(fs.readFileSync(cache, 'utf8'))
    if (c.fps === fps && audible(cues).every((s) => c.stems[s])) return c
  }
  const RATE = 6000
  const per = RATE / fps
  const stems = {}
  for (const s of audible(cues)) {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(bedDir, 'stems', `${s}.wav`), '-t', String(cues.duration), '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
    const x = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 4))
    const rms = []
    for (let i = 0; i + per <= x.length; i += per) {
      let a = 0
      for (let k = i; k < i + per; k++) a += x[k] * x[k]
      rms.push(Math.sqrt(a / per))
    }
    const sorted = [...rms].sort((a, b) => a - b)
    const top = sorted[Math.floor(sorted.length * 0.98)] || 1
    stems[s] = rms.map((v) => Math.round(Math.min(1, v / top) * 1000) / 1000)
  }
  const out = { fps, duration: cues.duration, stems }
  fs.writeFileSync(cache, JSON.stringify(out))
  return out
}
