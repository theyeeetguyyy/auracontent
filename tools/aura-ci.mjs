// node tools/aura-ci.mjs <stems dir> <out dir> [--directions cosmic-gold,ember-chrome] [--until 22] [--size 720p] [--drop 6.857]
// AURA driven by an agent on a CI runner: the live app (aura.winnn.me) in headless Chrome with software WebGL, the
// app's own MCP server (served by the site at /agents/aura-mcp.mjs), the stems imported, the whole video drafted in
// each art direction AURA ships, measured (look, critique) and exported 9:16. For machines with no local AURA checkout:
// the free tier, so 720p with the free mark. Writes <out>/<direction>.mp4, a screenshot and a log for each.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const args = process.argv.slice(2)
const opt = (n, f) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : f)
const [stemsDir, outDir] = args
if (!stemsDir || !outDir) throw new Error('usage: node tools/aura-ci.mjs <stems dir> <out dir>')
const SITE = process.env.AURA_SITE ?? 'https://aura.winnn.me'
const SERVER = process.env.AURA_MCP ?? path.resolve('aura-mcp.mjs')
const CHROME = process.env.AURA_CHROME ?? '/usr/bin/google-chrome'
const PORT = 28761
const directions = opt('directions', 'cosmic-gold,ember-chrome').split(',')
const until = Number(opt('until', 22))
fs.mkdirSync(outDir, { recursive: true })
const logFile = path.join(outDir, 'session.log')
const log = (s) => (fs.appendFileSync(logFile, s + '\n'), console.log(s.length > 400 ? s.slice(0, 400) + ' …' : s))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const mcp = spawn(process.execPath, [SERVER, '--serve', '--port', String(PORT)], { stdio: ['ignore', 'ignore', 'pipe'] })
let serverLog = ''
mcp.stderr.on('data', (d) => (serverLog += d))
const browser = await chromium.launch({
  headless: true,
  executablePath: CHROME,
  args: [
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
    '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars',
    // a public page reaching the agent bridge on 127.0.0.1 (Chrome's local network access checks)
    '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights',
  ],
})
const context = await browser.newContext({ viewport: { width: 1600, height: 900 } })
await context.addInitScript((p) => {
  try {
    localStorage.setItem('aura.tour.seen', '1')
    localStorage.setItem('aura.preferences.v1', JSON.stringify({ startup: 'empty-project', projectsAtLaunch: false, agents: true, agentPort: p, defaultCamera: 'scene' }))
  } catch {}
}, PORT)
// Chrome's software H.264 encoder (OpenH264, on a machine with no GPU) may take Baseline only; the app asks for High.
// Ask for the same level in Baseline on this render machine; the picture and the free mark are unchanged.
await context.addInitScript(() => {
  const VE = globalThis.VideoEncoder
  if (!VE) return
  const fix = (c) => (c && typeof c.codec === 'string' && /^avc1\.(64|4d)/i.test(c.codec) ? { ...c, codec: `avc1.4200${c.codec.slice(-2)}` } : c)
  const supported = VE.isConfigSupported.bind(VE)
  VE.isConfigSupported = (c) => supported(fix(c))
  const configure = VE.prototype.configure
  VE.prototype.configure = function (c) { return configure.call(this, fix(c)) }
  // Chrome on Linux has no AAC encoder, and the export always asks for one. The reel takes its sound from the track
  // itself (tools/cut-ci.mjs), so here the export's audio encoder takes the samples and writes nothing.
  globalThis.AudioEncoder = class {
    constructor() { this.state = 'unconfigured'; this.encodeQueueSize = 0 }
    static isConfigSupported(config) { return Promise.resolve({ supported: true, config }) }
    configure() { this.state = 'configured' }
    encode(data) { try { data.close() } catch {} }
    flush() { return Promise.resolve() }
    reset() { this.state = 'unconfigured' }
    close() { this.state = 'closed' }
    addEventListener() {}
    removeEventListener() {}
  }
})
const page = await context.newPage()
page.on('pageerror', (e) => log(`pageerror: ${String(e).slice(0, 300)}`))
page.on('console', (m) => m.type() === 'error' && log(`console: ${m.text().slice(0, 300)}`))
let client
try {
  await page.goto(`${SITE}/?agent=${PORT}`, { waitUntil: 'load', timeout: 120000 })
  await page.waitForSelector('canvas', { timeout: 120000 })
  log(`gl: ${await page.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); const d = c?.getExtension('WEBGL_debug_renderer_info'); return c ? c.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : c.RENDERER) : 'no webgl2' })}`)
  log(`encoders: ${JSON.stringify(await page.evaluate(async () => {
    const out = {}
    for (const codec of ['avc1.640028', 'avc1.420028', 'avc1.42E01F', 'vp09.00.40.08', 'av01.0.08M.08']) {
      try { out[codec] = (await VideoEncoder.isConfigSupported({ codec, width: 720, height: 1280, bitrate: 8e6, framerate: 30 })).supported } catch (e) { out[codec] = String(e) }
    }
    return out
  }))}`)
  for (let i = 0; i < 300 && !/AURA Studio connected/.test(serverLog); i++) await sleep(200)
  if (!/AURA Studio connected/.test(serverLog)) throw new Error(`the tab never connected:\n${serverLog}`)
  client = new Client({ name: 'auracontent-ci', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`)))
  const call = async (tool, a = {}) => {
    const t0 = Date.now()
    const r = await client.callTool({ name: tool, arguments: a }, undefined, { timeout: 7200000, resetTimeoutOnProgress: true, onprogress: (p) => console.log(`  ${tool} ${p.progress}${p.total ? `/${p.total}` : ''} ${((Date.now() - t0) / 1000).toFixed(0)} s`) })
    const text = r.content.map((c) => c.text ?? '').join('\n')
    log(`== ${tool} ${JSON.stringify(a).slice(0, 200)} (${((Date.now() - t0) / 1000).toFixed(1)} s)${r.isError ? ' [ERROR]' : ''}\n${text}`)
    if (r.isError) throw new Error(`${tool}: ${text.slice(0, 400)}`)
    return text
  }
  const stems = fs.readdirSync(stemsDir).filter((f) => f.endsWith('.wav') && f !== 'mix.wav')
  for (const f of stems) await call('import_audio', { path: path.resolve(stemsDir, f), name: f.replace(/\.wav$/, '') })
  await call('build', { ops: [{ op: 'set', on: 'project', values: { name: 'study-140', aspect: '9:16' } }] })
  await call('song')
  await call('guide', { topic: 'process' }).catch(() => {})
  for (const dir of directions) {
    try {
      const draft = await call('build', { ops: [{ op: 'draft', what: dir }] })
      if (opt('drop')) await call('build', { ops: [onTheDrop(draft, Number(opt('drop')))] })
      await call('look', { at: 'sections' }).catch(() => {})
      await call('critique').catch(() => {})
      await page.screenshot({ path: path.join(outDir, `${dir}.png`) })
      await call('export_video', { path: path.resolve(outDir, `${dir}.mp4`), aspect: '9:16', size: opt('size', '720p'), fps: 30, quality: 'high', from: 0, until })
    } catch (e) {
      log(`! ${dir}: ${e.message}`)
      await page.screenshot({ path: path.join(outDir, `${dir}-failed.png`) }).catch(() => {})
    }
  }
} finally {
  await page.screenshot({ path: path.join(outDir, 'last.png') }).catch(() => {})
  fs.writeFileSync(path.join(outDir, 'server.log'), serverLog)
  await client?.close().catch(() => {})
  await browser.close().catch(() => {})
  mcp.kill()
}

/** AURA guesses the downbeat from where the low end lands, and a half-time trap clap on beat 3 can win that guess, so
 *  its sections start half a bar late (D-214's estimate). The track's maker knows where the drop is: move every
 *  section the draft placed by the same amount, so the drop state arrives on the drop, with the draft's own transition. */
function onTheDrop(draft, drop) {
  const clockSec = (m, s) => Number(m) * 60 + Number(s)
  const sections = [...draft.matchAll(/b\d+ (\d+):(\d+\.\d+)–(\d+):(\d+\.\d+) (\w+) → "([^"]+)"[^\n]*?(?:in by ([a-z-]+))?$/gm)]
    .map((m) => ({ from: clockSec(m[1], m[2]), until: clockSec(m[3], m[4]), kind: m[5], state: m[6], transition: m[7] }))
  const at = sections.find((x) => x.kind === 'drop') ?? sections[1]
  if (!at) throw new Error(`no sections in the draft:\n${draft}`)
  const shift = drop - at.from
  return {
    op: 'timeline',
    replace: true,
    place: sections.map((x, i) => ({
      state: x.state,
      from: i === 0 ? 0 : Math.max(0, x.from + shift),
      until: i === sections.length - 1 ? x.until : x.until + shift,
      ...(x.transition ? { transition: x.transition } : {}),
    })),
  }
}
