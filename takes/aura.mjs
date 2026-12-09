// One AURA session for reelkit: the real MCP server, a real Chrome tab connected to it (the app on its dev server),
// and helpers to open one of the owner's projects with the reel's own track swapped in — the app's own "Use My
// Stems" path (unpackProject → applyProject → applyStemSwap), so his state reacts to our music exactly as it would
// to his. Grown from marketing/pipeline/aura/session.mjs.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

export const KIT = path.resolve(import.meta.dirname, '..')
export const WORKSPACE = path.resolve(KIT, '..')
export const APP = path.join(WORKSPACE, 'aurav2')
const CHROME = process.env.AURA_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const DEV = process.env.AURA_DEV ?? 'http://localhost:5173'
const sdk = createRequire(path.join(APP, 'package.json'))
const { Client } = await import(pathToFileURL(sdk.resolve('@modelcontextprotocol/sdk/client/index.js')).href)
const { StreamableHTTPClientTransport } = await import(pathToFileURL(sdk.resolve('@modelcontextprotocol/sdk/client/streamableHttp.js')).href)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const slash = (p) => p.replace(/\\/g, '/')

/** In the page: import an app module at the exact URL the app loaded it from (HMR adds ?t=), so it is the same
 *  store instance the app uses; then run `body` with m(path) and sleep(ms). */
const IN_PAGE = async (body) => {
  const url = (p) => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => new URL(n).pathname === p).at(-1) ?? p
  const m = (p) => import(url(p))
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  try {
    const r = await new Function('m', 'sleep', `return (async () => {\n${body}\n})()`)(m, wait)
    return r === undefined ? null : JSON.parse(JSON.stringify(r))
  } catch (e) {
    return { error: String(e && e.stack ? e.stack : e) }
  }
}

/** A tiny static server so the page can fetch our audio and the owner's project (CORS open, loopback only). */
function serve(root) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))
      res.setHeader('Access-Control-Allow-Origin', '*')
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.statusCode = 404
        return res.end()
      }
      res.setHeader('Content-Type', 'application/octet-stream')
      fs.createReadStream(file).pipe(res)
    })
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }))
  })
}

export async function openSession({ width = 1280, height = 720, scale = 2.5, port = 28741, theme = 'dark', log = () => {} } = {}) {
  const mcp = spawn(process.execPath, [path.join(APP, 'mcp', 'dist', 'aura-mcp.mjs'), '--serve', '--port', String(port)], { stdio: ['ignore', 'ignore', 'pipe'] })
  let serverLog = ''
  mcp.stderr.on('data', (d) => (serverLog += d))
  const files = await serve(WORKSPACE)
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'],
  })
  const errors = []
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale })
  await context.addInitScript(
    ({ p, theme }) => {
      try {
        performance.setResourceTimingBufferSize(10000)
        localStorage.setItem('aura.tour.seen', '1')
        localStorage.setItem('aura.preferences.v1', JSON.stringify({ startup: 'empty-project', projectsAtLaunch: false, agents: true, agentPort: p, defaultCamera: 'scene' }))
        localStorage.setItem('app-theme', theme)
        localStorage.setItem('app-accent', 'tungsten')
      } catch {}
    },
    { p: port, theme },
  )
  const page = await context.newPage()
  page.on('pageerror', (err) => errors.push(String(err.stack ?? err).slice(0, 600)))
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text().slice(0, 300)))
  await page.goto(`${DEV}/?agent=${port}`, { waitUntil: 'load', timeout: 90000 })
  await page.waitForSelector('canvas', { timeout: 90000 })
  for (let i = 0; i < 150 && !/AURA Studio connected/.test(serverLog); i++) await sleep(200)
  if (!/AURA Studio connected/.test(serverLog)) throw new Error(`tab never connected:\n${serverLog}`)
  const client = new Client({ name: 'reelkit', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)))
  const call = async (tool, args = {}) => {
    const t0 = Date.now()
    const result = await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 1800000 })
    const text = result.content.map((c) => c.text).join('\n')
    log(`== ${tool} ${JSON.stringify(args).slice(0, 160)} — ${Date.now() - t0} ms${result.isError ? ' [ERROR]' : ''}\n${text}`)
    if (result.isError) throw new Error(`${tool}: ${text.slice(0, 600)}`)
    return text
  }
  const js = async (body) => {
    const r = await page.evaluate(IN_PAGE, body)
    if (r && typeof r === 'object' && 'error' in r && Object.keys(r).length === 1) throw new Error(r.error)
    return r
  }
  const close = async () => {
    await client.close().catch(() => {})
    await browser.close().catch(() => {})
    files.server.close()
    mcp.kill()
  }
  const url = (abs) => `${files.base}/${slash(path.relative(WORKSPACE, abs)).split('/').map(encodeURIComponent).join('/')}`
  return { browser, context, page, client, call, js, close, errors, url, viewport: { width, height, scale } }
}

/** Pro output in this tab: clean frames up to 4K. The tab is ours and renders our own marketing footage. */
export const setPro = (s) =>
  s.js(`
    const { useAccountStore } = await m('/src/store/useAccountStore.ts')
    const { PRO } = await m('/src/services/capabilities.ts')
    useAccountStore.setState({ capabilities: PRO })
    return useAccountStore.getState().capabilities.name`)

/** What never appears in content: the Beat and Groovepad tabs, Sign in and the save status (hidden with
 *  visibility, so nothing in the top bar moves). */
export async function cleanChrome(page) {
  await page.evaluate(() => {
    if (!document.getElementById('content-clean')) {
      const style = Object.assign(document.createElement('style'), { id: 'content-clean', textContent: '#tab-rack, #tab-groovepad { display: none !important; }' })
      document.head.append(style)
    }
    for (const el of document.querySelectorAll('button, span, div')) {
      if (el.children.length > 2) continue
      const text = (el.textContent ?? '').trim()
      if (/^(Sign in|Unsaved|Saved|Saving…|Not saved)$/.test(text)) el.style.visibility = 'hidden'
    }
    // The agent chip and the save state say nothing to a viewer; system toasts (GPU notices) are not the product.
    for (const el of document.querySelectorAll('[aria-label^="Agents:"], [aria-label^="Save project"]')) el.style.visibility = 'hidden'
    for (const el of document.querySelectorAll('div, section')) {
      if (!/^Rendering on/.test((el.textContent ?? '').trim())) continue
      let box = el
      while (box && box !== document.body && getComputedStyle(box).position !== 'fixed') box = box.parentElement
      if (box && box !== document.body) box.style.display = 'none'
    }
  })
}

export const seek = (s, t) => s.js(`const { TransportClock } = await m('/src/engine/time/TransportClock.ts'); TransportClock.setTime(${Number(t)})`)

export const setOutput = (s, w, h) =>
  s.js(`const { useProjectStore } = await m('/src/store/useProjectStore.ts'); useProjectStore.getState().setOutput({ width: ${w}, height: ${h} }); return useProjectStore.getState().project.output`)

/** An empty project with the bed's stems imported through the agent's own import, one clip each, on its tempo. */
export async function loadBed(s, bedDir) {
  const cues = JSON.parse(fs.readFileSync(path.join(bedDir, 'cues.json'), 'utf8'))
  for (const stem of cues.stems) await s.call('import_audio', { path: slash(path.join(bedDir, 'stems', `${stem}.wav`)), name: stem })
  await s.js(`
    const { useAudioStore } = await m('/src/store/useAudioStore.ts')
    const { useProjectStore } = await m('/src/store/useProjectStore.ts')
    const { makeClip } = await m('/src/engine/audio/clips.ts')
    const { MultiTrackRack } = await m('/src/engine/audio/MultiTrackRack.ts')
    const changes = {}
    for (const t of useAudioStore.getState().tracks) changes[t.id] = [makeClip({ start: 0, offset: 0, duration: t.buffer.duration, fadeIn: 0.004, fadeOut: 0.006 })]
    useAudioStore.getState().setClips(changes, 'Arrange')
    useProjectStore.getState().setTempo({ bpm: ${cues.bpm}, offset: ${cues.offset ?? 0}, beatsPerBar: ${cues.beatsPerBar} })
    MultiTrackRack.getInstance().refreshDuration()`)
  for (let i = 0; i < 240; i++) {
    const ready = await s.js(`
      const { useAudioStore } = await m('/src/store/useAudioStore.ts')
      const { AudioFeatures } = await m('/src/engine/audio/AudioFeatures.ts')
      return useAudioStore.getState().tracks.every((t) => !AudioFeatures.needsAnalysis(t.id))`)
    if (ready === true) break
    await sleep(500)
  }
  return cues
}

/** The bed's stems mixed down to one file per owner stem ({"kicksnare": ["Kick","Snare","Hats"], …}), cached.
 *  Parts are named for our own beds (Kick, 808, Lead …); on a song bed each plays the song's stem for that part
 *  (cues.partsMap: its drums, bass, keys), so any of his worlds can play on any track. */
export function submixes(bedDir, mapping, loops = 2) {
  const cues = JSON.parse(fs.readFileSync(path.join(bedDir, 'cues.json'), 'utf8'))
  const n = cues.loop === false ? 1 : loops // a song bed is long enough already, and not a loop
  const real = (parts) => [...new Set(parts.map((p) => (cues.stems.includes(p) ? p : cues.partsMap?.[p])).filter(Boolean))]
  const out = {}
  const dir = path.join(bedDir, 'submix')
  fs.mkdirSync(dir, { recursive: true })
  for (const [owner, wanted] of Object.entries(mapping)) {
    const parts = real(wanted)
    // an empty list is a stem that must stay silent (a layered render: only some of the track is heard)
    if (Array.isArray(wanted) && !wanted.length) {
      const file = path.join(dir, `silence.x${n}.wav`)
      if (!fs.existsSync(file)) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `anullsrc=r=${cues.sampleRate ?? 48000}:cl=stereo`, '-t', String(cues.duration * n), '-c:a', 'pcm_s24le', file])
      out[owner] = file
      continue
    }
    if (!parts.length) continue
    // Looped (our beds are seamless loops), so a render can run past one pass of the track.
    const file = path.join(dir, `${parts.join('+')}.x${n}.wav`)
    if (!fs.existsSync(file)) {
      const inputs = parts.flatMap((p) => ['-stream_loop', String(n - 1), '-i', path.join(bedDir, 'stems', `${p}.wav`)])
      const filter = parts.length > 1 ? ['-filter_complex', `amix=inputs=${parts.length}:normalize=0:duration=longest`] : []
      execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, ...filter, '-c:a', 'pcm_s24le', file])
    }
    out[owner] = file
  }
  return out
}

/** Open the owner's project and put the reel's track under it: each of his stems gets our submix for it (by stem
 *  name), the tempo becomes the bed's, and we wait until every stem is analysed. Returns the stems it swapped. */
export async function openProject(s, { aura, bed, stems }) {
  const auraFile = fs.readdirSync(path.join(WORKSPACE, aura)).find((f) => f.endsWith('.aura'))
  if (!auraFile) throw new Error(`no .aura file in ${aura}`)
  const cues = JSON.parse(fs.readFileSync(path.join(bed, 'cues.json'), 'utf8'))
  const mixes = submixes(bed, stems)
  const urls = Object.fromEntries(Object.entries(mixes).map(([k, v]) => [k, s.url(v)]))
  const swapped = await s.js(`
    const { unpackProject } = await m('/src/engine/project/projectFile.ts')
    const { applyProject } = await m('/src/project/projectBridge.ts')
    const { applyStemSwap } = await m('/src/project/stemSwap.ts')
    const { useAudioStore } = await m('/src/store/useAudioStore.ts')
    const { useProjectStore } = await m('/src/store/useProjectStore.ts')
    const { MultiTrackRack } = await m('/src/engine/audio/MultiTrackRack.ts')
    const bytes = new Uint8Array(await (await fetch(${JSON.stringify(s.url(path.join(WORKSPACE, aura, auraFile)))})).arrayBuffer())
    const { project, message } = await unpackProject(bytes)
    if (!project) throw new Error(message)
    applyProject(project)
    await sleep(600)
    const urls = ${JSON.stringify(urls)}
    const rack = MultiTrackRack.getInstance()
    const map = new Map()
    for (const t of useAudioStore.getState().tracks) {
      const u = urls[t.name]
      if (!u) continue
      const ab = await (await fetch(u)).arrayBuffer()
      const file = new File([ab], t.name + '.wav', { type: 'audio/wav' })
      const buffer = await rack.decodeFile(file)
      map.set(t.id, { key: 'reelkit-' + t.id, name: t.name, buffer, file, origin: 'file' })
    }
    applyStemSwap(map)
    // Each swapped stem becomes one clip over its whole length: his arrangement was cut to his song's length.
    const { makeClip } = await m('/src/engine/audio/clips.ts')
    const changes = {}
    for (const [id, c] of map) changes[id] = [makeClip({ start: 0, offset: 0, duration: c.buffer.duration, fadeIn: 0.004, fadeOut: 0.006 })]
    useAudioStore.getState().setClips(changes, 'Arrange')
    rack.refreshDuration()
    useProjectStore.getState().setTempo({ bpm: ${cues.bpm}, offset: ${cues.offset ?? 0}, beatsPerBar: ${cues.beatsPerBar} })
    return useAudioStore.getState().tracks.map((t) => t.name + (map.has(t.id) ? ' ← ours' : ' (unchanged)'))`)
  for (let i = 0; i < 240; i++) {
    const ready = await s.js(`
      const { useAudioStore } = await m('/src/store/useAudioStore.ts')
      const { AudioFeatures } = await m('/src/engine/audio/AudioFeatures.ts')
      return useAudioStore.getState().tracks.every((t) => !AudioFeatures.needsAnalysis(t.id))`)
    if (ready === true) break
    await sleep(500)
  }
  return swapped
}
