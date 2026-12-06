// node tools/sfx-index.mjs — measure every sound in sound/sfx (length, where its peak lands) and write manifest.json.
// A cue is placed so its PEAK lands one frame after the picture it belongs to, so the peak time matters more than
// the file's start. Roles are the jobs the editor asks for; each role has 2+ takes so a repeated cue rotates.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const DIR = path.resolve(import.meta.dirname, '..', 'sound', 'sfx')

// file stem → [role, gain dB under the bed, source, licence]
const ROLES = {
  'impact-soft-1': ['hit', -9, 'agent-video-editor (Kenney/generated)', 'CC0'],
  'impact-soft-2': ['hit', -9, 'agent-video-editor (Kenney/generated)', 'CC0'],
  'impact-soft-3': ['hit', -9, 'agent-video-editor (Kenney/generated)', 'CC0'],
  'mb-thud': ['hit', -8, 'motionboard (Kenney)', 'CC0'],
  'stamp-thud': ['land', -10, 'agent-video-editor', 'CC0'],
  'dry-thud': ['land', -10, 'agent-video-editor', 'CC0'],
  'drop-item': ['land', -12, 'agent-video-editor', 'CC0'],
  'whoosh-short': ['slash', -8, 'agent-video-editor', 'CC0'],
  'mb-swipe': ['slash', -8, 'motionboard (Kenney)', 'CC0'],
  'send-whoosh-up': ['slash', -10, 'agent-video-editor', 'CC0'],
  'whoosh-soft': ['cut', -14, 'agent-video-editor', 'CC0'],
  'whoosh-medium-1s': ['cut', -14, 'agent-video-editor', 'CC0'],
  'slide-1': ['cut', -15, 'agent-video-editor', 'CC0'],
  'click-mouse': ['click', -8, 'agent-video-editor (Kenney)', 'CC0'],
  'click-sharp': ['click', -9, 'agent-video-editor (Kenney)', 'CC0'],
  'mb-click-1': ['click', -8, 'motionboard (Kenney)', 'CC0'],
  'mb-click-2': ['click', -8, 'motionboard (Kenney)', 'CC0'],
  'mb-soft-1': ['tick', -14, 'motionboard (Kenney)', 'CC0'],
  'mb-select': ['tick', -13, 'motionboard (Kenney)', 'CC0'],
  'tick-soft': ['tick', -14, 'agent-video-editor', 'CC0'],
  'riser-short-2s': ['riser', -10, 'agent-video-editor (generated)', 'CC0'],
  'reverse-cymbal-2s': ['riser', -9, 'agent-video-editor (generated)', 'CC0'],
  'riser-medium-4s': ['riser', -10, 'agent-video-editor (generated)', 'CC0'],
  'swell-soft-3s': ['swell', -12, 'agent-video-editor (generated)', 'CC0'],
  'downlifter-2s': ['downlifter', -12, 'agent-video-editor (generated)', 'CC0'],
  'glitch-soft-1': ['glitch', -12, 'agent-video-editor (generated)', 'CC0'],
  'glitch-soft-2': ['glitch', -12, 'agent-video-editor (generated)', 'CC0'],
  'px-glitch-2': ['glitch', -14, 'Pixabay', 'Pixabay Content License'],
  'px-impact-bass-1': ['boom', -6, 'Pixabay', 'Pixabay Content License'],
  'px-impact-bass-2': ['boom', -6, 'Pixabay', 'Pixabay Content License'],
}

const measure = (file) => {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
  const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  let peak = 0
  let at = 0
  for (let i = 0; i < pcm.length; i++) {
    const v = Math.abs(pcm[i])
    if (v > peak) [peak, at] = [v, i]
  }
  return { duration: +(pcm.length / 48000).toFixed(3), peakAt: +(at / 48000).toFixed(3), peakDb: +(20 * Math.log10(peak || 1e-9)).toFixed(1) }
}

const sounds = []
for (const file of fs.readdirSync(DIR).sort()) {
  const stem = file.replace(/\.(wav|ogg|mp3)$/, '')
  if (!ROLES[stem]) continue
  const [role, gainDb, source, licence] = ROLES[stem]
  sounds.push({ id: stem, file, role, gainDb, ...measure(path.join(DIR, file)), source, licence })
}
fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify({ sounds }, null, 1))
const byRole = Object.groupBy(sounds, (s) => s.role)
for (const [role, list] of Object.entries(byRole)) console.log(`${role.padEnd(10)} ${list.map((s) => `${s.id}(${s.duration}s, peak ${s.peakAt}s)`).join('  ')}`)
