// node tools/captions.mjs <slug> [--words 3]
// The reel's spoken lines as caption files: reels/<slug>/captions.srt and captions.vtt, from the timing sheet the
// build writes (reels/<slug>/timing.json). Upload them as the platform's own captions (YouTube, and Instagram where
// it takes a file) instead of a word on screen for every syllable: captions stay readable for people watching with
// the sound off, and the picture stays the worlds.
// A cue is a run of at most --words words inside one beat, broken at a pause; it shows from its first word until
// the next cue (or the end of its beat, at most 2.5 s). A reel with no voice has nothing to caption and says so.
import fs from 'node:fs'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const slug = args[0]
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
if (!slug) throw new Error('usage: node tools/captions.mjs <slug> [--words 3]')
const REEL = path.join(KIT, 'reels', slug)
const sheetFile = path.join(REEL, 'timing.json')
if (!fs.existsSync(sheetFile)) throw new Error(`no ${path.relative(KIT, sheetFile)} — build first: node tools/reel.mjs build ${slug}`)
const sheet = JSON.parse(fs.readFileSync(sheetFile, 'utf8'))
const maxWords = Number(opt('words', 3))
const PAUSE = 0.25 // a gap this long between two words starts a new cue

const cues = []
for (const beat of sheet.beats) {
  let cue = null
  beat.words.forEach((w, i) => {
    const gap = i ? w.at - beat.words[i - 1].at : 0
    if (!cue || cue.words.length >= maxWords || gap > PAUSE + 0.35) {
      cue = { start: w.at, words: [], beatEnd: beat.end }
      cues.push(cue)
    }
    cue.words.push(w.text)
  })
}
if (!cues.length) {
  console.log(`${slug}: no spoken words, nothing to caption`)
  process.exit(0)
}
cues.forEach((c, i) => {
  const next = cues[i + 1]?.start ?? Infinity
  c.end = Math.min(next, c.beatEnd, c.start + 2.5)
})

const stamp = (t, sep) => {
  const ms = Math.max(0, Math.round(t * 1000))
  const p = (n, w = 2) => String(n).padStart(w, '0')
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`
}
const text = (c) => c.words.join(' ').replace(/\s+([,.!?])/g, '$1')
const srt = cues.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${text(c)}\n`).join('\n')
const vtt = `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${text(c)}\n`).join('\n')}`
fs.writeFileSync(path.join(REEL, 'captions.srt'), srt)
fs.writeFileSync(path.join(REEL, 'captions.vtt'), vtt)
console.log(`reels/${slug}/captions.srt, captions.vtt — ${cues.length} cues`)
