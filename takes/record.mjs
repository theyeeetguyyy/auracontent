// node takes/record.mjs <take-id> [--fps 30] — record a take: the real app, driven by takes/scripts/<id>.mjs, captured
// one frame at a time so playback is a true 30 (or 60) fps whatever this machine's speed.
//
// Each frame: the real mouse moves one step along an eased path (so hovers and menus react for real), the app's
// transport steps to that frame's time when the take "plays" (so the viewport shows the exact frame it would export),
// then a screenshot. The camera, the big cursor and the click ripples are NOT burned in: the recorder logs where the
// cursor went, every click and every camera target into take.json, and the reel draws them — so re-framing is a
// re-build, never a re-shoot.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { KIT, cleanChrome, openProject, openSession, seek, setPro } from './aura.mjs'

const args = process.argv.slice(2)
const id = args[0]
if (!id) throw new Error('usage: node takes/record.mjs <take-id> [--look <look-id>] [--bed <bed>] [--fps 30] [--rename "old=New,…"]')
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
const fps = Number(opt('fps', 30))
const script = (await import(pathToFileURL(path.join(KIT, 'takes', 'scripts', `${id}.mjs`)).href)).default
// --look records the same script on another of the owner's projects: takes/recordings/<id>@<look>
const lookArg = opt('look')
if (lookArg && script.look !== undefined) script.look = lookArg
const OUT = path.join(KIT, 'takes', 'recordings', lookArg ? `${id}@${lookArg}` : id)
const FRAMES = path.join(OUT, 'frames')
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(FRAMES, { recursive: true })
const bed = path.join(KIT, 'sound', 'beds', opt('bed', script.bed ?? 'tungsten__v01-drop-loop'))
const cues = JSON.parse(fs.readFileSync(path.join(bed, 'cues.json'), 'utf8'))
// a take plays from where the music is full: the bed's drop (0 on our own beds, which are all drop)
const drop = cues.sections?.find((x) => x.label === 'drop')?.t ?? 0
// --rename: tidy object names for the screen ("skull_model_free_download=Skull") — in this session only, never saved
const renames = (opt('rename') ?? '').split(',').map((p) => p.split('=').map((x) => x.trim())).filter((p) => p.length === 2 && p[0] && p[1])

const s = await openSession({ width: script.viewport?.[0] ?? 1280, height: script.viewport?.[1] ?? 720, scale: script.scale ?? 2.5 })
const { page } = s
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2) // GSAP power2.inOut, so the reel can replay it
const log = { cursor: [], clicks: [], camera: [], marks: {}, carry: null }
const frames = [] // [file, repeat]
let n = 0 // frames captured so far (take time = n / fps)
let cursor = null
let lastBox = null // the box of the last move's target
let transport = null // { from } while the take plays
const t = () => n / fps

async function settle() {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 12)))))
}

async function shoot(repeat = 1) {
  if (transport) await seek(s, transport.from + n / fps)
  await settle()
  await cleanChrome(page)
  const file = path.join(FRAMES, `${String(frames.length).padStart(5, '0')}.jpg`)
  await page.screenshot({ path: file, type: 'jpeg', quality: 90 })
  frames.push([file, repeat])
  n += repeat
}

/** A target: a CSS selector, { text, in, role, pick } like ix.mjs, or { x, y } in CSS px. Returns its box. */
async function box(target) {
  if (target && typeof target === 'object' && 'x' in target && !('text' in target)) return { x: target.x, y: target.y, width: target.w ?? 1, height: target.h ?? 1 }
  let loc
  if (typeof target === 'string') loc = page.locator(target).first()
  else {
    const scope = target.in ? page.locator(target.in) : page
    loc = target.role ? scope.getByRole(target.role, { name: target.text, exact: true }) : scope.getByText(target.text, { exact: target.exact ?? true })
    if (target.pick === 'top') {
      let best = null
      for (const el of await loc.all()) {
        const b = await el.boundingBox()
        if (b && (!best || b.y < best.b.y)) best = { el, b }
      }
      if (best) return best.b
    }
    loc = loc.first()
  }
  const b = await loc.boundingBox({ timeout: 8000 })
  if (!b) throw new Error(`${id}: target not on screen: ${JSON.stringify(target)}`)
  return b
}

const center = (b, dx = 0.5, dy = 0.5) => ({ x: b.x + b.width * dx, y: b.y + b.height * dy })

const rec = {
  s,
  page,
  fps,
  t,
  box,
  /** Frames of a still page (one screenshot, held). While the take plays, frames are live instead. */
  async hold(sec) {
    const count = Math.max(1, Math.round(sec * fps))
    if (transport) for (let i = 0; i < count; i++) await shoot()
    else await shoot(count)
  },
  /** Live frames: the app is animating on its own (a menu opening, a decode finishing). */
  async wait(sec) {
    const count = Math.max(1, Math.round(sec * fps))
    for (let i = 0; i < count; i++) await shoot()
  },
  /** The cursor glides to a target (its centre, or dx/dy inside it) over `sec`, eased, capturing every frame. */
  async move(target, { sec = 0.55, dx = 0.5, dy = 0.5, from } = {}) {
    const isPoint = target && typeof target === 'object' && 'x' in target && !('text' in target) && !('w' in target)
    const b = isPoint ? null : await box(target)
    lastBox = b ? { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) } : null
    const to = isPoint ? target : center(b, dx, dy)
    if (!cursor) cursor = from ?? { x: (script.viewport?.[0] ?? 1280) + 60, y: to.y + 80 }
    const start = { ...cursor }
    const count = Math.max(1, Math.round(sec * fps))
    log.cursor.push({ t0: +t().toFixed(4), t1: +(t() + count / fps).toFixed(4), x0: +start.x.toFixed(1), y0: +start.y.toFixed(1), x1: +to.x.toFixed(1), y1: +to.y.toFixed(1) })
    for (let i = 1; i <= count; i++) {
      const k = ease(i / count)
      cursor = { x: start.x + (to.x - start.x) * k, y: start.y + (to.y - start.y) * k }
      await page.mouse.move(cursor.x, cursor.y)
      await shoot()
    }
  },
  async click(button = 'left') {
    // the box of what the cursor went to, so the reel can outline what was clicked
    log.clicks.push({ t: +t().toFixed(4), x: +cursor.x.toFixed(1), y: +cursor.y.toFixed(1), button, box: lastBox })
    await page.mouse.click(cursor.x, cursor.y, { button })
  },
  /** Point the reel's camera at a target (or a CSS-px rect) from now on, at a zoom (1 = the UI's full height). */
  async focus(target, zoom = 1.6) {
    const b = await box(target)
    log.camera.push({ t: +t().toFixed(4), x: +(b.x + b.width / 2).toFixed(1), y: +(b.y + b.height / 2).toFixed(1), zoom })
  },
  mark(name) {
    log.marks[name] = +t().toFixed(4)
  },
  /** Files carried under the cursor (drawn by the reel) until they are dropped. */
  carry(labels) {
    log.carry = { from: +t().toFixed(4), until: null, labels }
  },
  /** Drop files on a target at the cursor: real drag events with real File objects, so the app imports them. */
  async drop(target, files) {
    const b = await box(target)
    const urls = files.map((f) => ({ url: s.url(f), name: path.basename(f) }))
    await page.evaluate(
      async ({ urls, at }) => {
        const dt = new DataTransfer()
        for (const u of urls) dt.items.add(new File([await (await fetch(u.url)).arrayBuffer()], u.name, { type: 'audio/wav' }))
        const el = document.elementFromPoint(at.x, at.y)
        for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }))
      },
      { urls, at: cursor ?? center(b) },
    )
    if (log.carry) log.carry.until = +t().toFixed(4)
  },
  /** Light the drop zone the way a real drag over it does (dragenter + dragover, no drop). */
  async dragOver(target) {
    const b = await box(target)
    await page.evaluate((at) => {
      const dt = new DataTransfer()
      dt.items.add(new File(['x'], 'x.wav', { type: 'audio/wav' }))
      const el = document.elementFromPoint(at.x, at.y)
      for (const type of ['dragenter', 'dragover']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }))
    }, cursor ?? center(b))
  },
  /** From now on every frame is the transport's own frame: the viewport shows exactly what export would. */
  play(from = 0) {
    transport = { from }
  },
  stop() {
    transport = null
  },
  js: (body) => s.js(body),
}

try {
  await setPro(s)
  const cdp = await page.context().newCDPSession(page)
  if (script.look) {
    const bank = JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'bank.json'), 'utf8'))
    const look = bank.looks.find((l) => l.id === script.look)
    if (!look?.aura) throw new Error(`look ${script.look} has no project`)
    console.log('project:', (await openProject(s, { aura: look.aura, bed, stems: look.stems })).join(', '))
  }
  const title = cues.title ?? script.name
  if (title) await s.call('build', { ops: [{ op: 'set', on: 'project', values: { name: title } }] })
  if (script.page) {
    await page.click(`#tab-${script.page}`)
    await page.waitForTimeout(1200)
  }
  // the transport at the drop first: a project can change state on its timeline (each state its own scene), and the
  // renames and the setup must act on the state the take plays in
  await seek(s, drop)
  await page.waitForTimeout(800)
  for (const [from, to] of renames) await s.call('build', { ops: [{ op: 'set', on: from, values: { name: to } }] }).catch((e) => console.log(`rename ${from}: ${String(e.message).slice(0, 120)}`))
  if (renames.length) await page.waitForTimeout(400)
  if (script.setup) await script.setup(rec, { bed, cues, drop })
  await cleanChrome(page)
  await page.waitForTimeout(600)
  // CSS transitions run at a quarter speed while frames are taken slower than real time, so a menu still opens
  // over several frames instead of snapping.
  await cdp.send('Animation.enable')
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.25 })
  const started = Date.now()
  await script.steps(rec, { bed, cues, drop })
  const actionEnd = t()
  await rec.hold(script.tail ?? 1.5)
  console.log(`${frames.length} shots, ${n} frames (${(n / fps).toFixed(2)} s) in ${((Date.now() - started) / 1000).toFixed(1)} s`)

  // frames → video: each shot held for its frames, constant frame rate
  const list = frames.map(([f, k]) => `file '${f.replace(/\\/g, '/')}'\nduration ${(k / fps).toFixed(6)}`).join('\n') + `\nfile '${frames.at(-1)[0].replace(/\\/g, '/')}'\n`
  fs.writeFileSync(path.join(OUT, 'frames.txt'), list)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(OUT, 'frames.txt'), '-vf', `fps=${fps},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-movflags', '+faststart', path.join(OUT, 'take.mp4')])
  const size = await page.evaluate(() => [innerWidth, innerHeight])
  fs.writeFileSync(
    path.join(OUT, 'take.json'),
    JSON.stringify({ id, look: script.look ?? null, page: script.page ?? null, video: 'take.mp4', fps, duration: +(n / fps).toFixed(4), actionEnd: +actionEnd.toFixed(4), viewport: { w: size[0], h: size[1], scale: s.viewport.scale }, ...log }, null, 1),
  )
  fs.rmSync(FRAMES, { recursive: true, force: true })
  console.log(`→ ${path.join(OUT, 'take.mp4')}`)
  if (s.errors.length) console.log('page errors:', [...new Set(s.errors)].filter((e) => !/WebSocket/.test(e)).slice(0, 4).join('\n'))
} finally {
  await s.close()
}
