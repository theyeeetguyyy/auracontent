// reel.md — the one file a person (or the agent) writes. Front matter, then one `# beat` heading per beat:
//
//   # hook [knockout: feedback-trail]
//   How to make *audio-reactive* visuals.
//
// Directives sit on the heading in brackets: [key] or [key: a | b]. The lines under it are what the voice says.
// Inside a line: *hit*  ~strike~  ^stutter  | short pause  || long pause.

export function parseReel(text) {
  const src = text.replace(/\r\n/g, '\n')
  const meta = {}
  let body = src
  const fm = src.match(/^---\n([\s\S]*?)\n---\n?/)
  if (fm) {
    for (const line of fm[1].split('\n')) {
      const i = line.indexOf(':')
      if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
    }
    body = src.slice(fm[0].length)
  }
  const beats = []
  let current = null
  let inComment = false
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('<!--')) inComment = !line.includes('-->')
    if (inComment || line.startsWith('<!--')) {
      if (line.includes('-->')) inComment = false
      continue
    }
    if (line.startsWith('# ')) {
      const head = line.slice(2)
      const id = head.split(/[\s[]/)[0]
      const directives = {}
      for (const d of head.matchAll(/\[([a-z-]+)(?::\s*([^\]]*))?\]/g)) directives[d[1]] = d[2] === undefined ? [] : d[2].split('|').map((s) => s.trim())
      current = { id, directives, text: '' }
      beats.push(current)
    } else if (line && current) current.text = current.text ? `${current.text} ${line}` : line
  }
  const ids = new Set()
  for (const b of beats) {
    if (!/^[a-z0-9-]+$/.test(b.id)) throw new Error(`beat id "${b.id}" must be lowercase letters, digits and dashes`)
    if (ids.has(b.id)) throw new Error(`two beats are called "${b.id}"`)
    ids.add(b.id)
  }
  return { meta, beats }
}

/** The words of a line as the picture sees them, in order, with their marks. Pause marks attach to the word before. */
export function tokens(line) {
  const out = []
  const re = /\|\||\||\*([^*]+)\*|~([^~]+)~|(\^?[^\s|*~]+)/g
  for (const m of line.matchAll(re)) {
    if (m[0] === '|' || m[0] === '||') {
      if (out.length) out.at(-1).pause = (out.at(-1).pause ?? 0) + (m[0] === '|' ? 1 : 2)
      continue
    }
    const span = m[1] ?? m[2] ?? m[3]
    // Bare punctuation after a marked word ("~Blender~.") belongs to that word, never to the next phrase.
    if (m[3] !== undefined && /^[.,!?;:…]+$/.test(span) && out.length) {
      out.at(-1).text += span
      continue
    }
    const hit = m[1] !== undefined
    const strike = m[2] !== undefined
    for (const w of span.split(/\s+/).filter(Boolean)) {
      const stutter = w.startsWith('^')
      out.push({ text: stutter ? w.slice(1) : w, hit, strike, stutter })
    }
  }
  return out
}

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '')

/** Give every script word the time the voice said it. Kokoro's tokens can split or join words differently from the
 *  script ("TouchDesigner" vs "Touch Designer"), so both sides may merge up to three neighbours to match; a word that
 *  still has no match is placed between its neighbours. */
export function align(words, spoken) {
  const out = words.map((w) => ({ ...w, start: null, end: null }))
  let i = 0
  let j = 0
  while (i < out.length && j < spoken.length) {
    const a = norm(out[i].text)
    let matched = false
    for (let k = 0; k < 3 && j + k < spoken.length && !matched; k++) {
      const joined = spoken.slice(j, j + k + 1).map((s) => norm(s.text)).join('')
      if (joined === a) {
        out[i].start = spoken[j].start
        out[i].end = spoken[j + k].end
        i++
        j += k + 1
        matched = true
      }
    }
    if (matched) continue
    for (let k = 1; k < 3 && i + k < out.length && !matched; k++) {
      const joined = out.slice(i, i + k + 1).map((w) => norm(w.text)).join('')
      if (joined === norm(spoken[j].text)) {
        const span = spoken[j].end - spoken[j].start
        for (let n = 0; n <= k; n++) {
          out[i + n].start = spoken[j].start + (span * n) / (k + 1)
          out[i + n].end = spoken[j].start + (span * (n + 1)) / (k + 1)
        }
        i += k + 1
        j++
        matched = true
      }
    }
    if (matched) continue
    // No match either way: take the spoken word's time and move on (keeps the two lists in step).
    out[i].start = spoken[j].start
    out[i].end = spoken[j].end
    i++
    j++
  }
  for (let n = 0; n < out.length; n++) {
    if (out[n].start !== null) continue
    const prev = out.slice(0, n).findLast((w) => w.end !== null)
    const next = out.slice(n + 1).find((w) => w.start !== null)
    const a = prev ? prev.end : 0
    const b = next ? next.start : a + 0.3
    out[n].start = a
    out[n].end = Math.max(a + 0.05, b)
  }
  return out
}
