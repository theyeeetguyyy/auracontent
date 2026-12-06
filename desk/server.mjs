// node desk/server.mjs [--port 7800] — the Reel Desk: Voice Lab (sliders on the reel voice, heard instantly),
// Script (the reel.md, per-line playback, build) and Reel (render, watch, open the HyperFrames studio).
// Starts the voice engine once (the speech model stays loaded) and proxies it under /api/voice/*.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const KIT = path.resolve(import.meta.dirname, '..')
const PORT = Number(process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : 7800)
const VOICE_PORT = 7811
const HF = path.join(KIT, 'node_modules', '.bin', process.platform === 'win32' ? 'hyperframes.cmd' : 'hyperframes')

const voice = spawn('uv', ['run', '--no-sync', 'engine.py', 'serve', '--port', String(VOICE_PORT)], { cwd: path.join(KIT, 'voice'), stdio: ['ignore', 'pipe', 'pipe'] })
voice.stdout.on('data', (d) => process.stdout.write(`[voice] ${d}`))
voice.stderr.on('data', (d) => {
  const line = String(d)
  if (!/warn|Warning|WeightNorm|dropout|torch\.nn/i.test(line)) process.stderr.write(`[voice] ${line}`)
})
const studios = new Map() // slug → { url, child }
const jobs = new Map() // slug → { log, done, code }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.png': 'image/png' }
const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}
const body = (req) => new Promise((resolve) => {
  let data = ''
  req.on('data', (c) => (data += c))
  req.on('end', () => resolve(data))
})
const slugOk = (s) => /^[a-z0-9-]+$/.test(s)

/** Serve a file, with byte ranges (a <video> seeks by range). */
function sendFile(req, res, file) {
  if (!fs.existsSync(file)) return json(res, 404, { error: 'not found' })
  const stat = fs.statSync(file)
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream'
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/)
  if (range) {
    const start = range[1] ? Number(range[1]) : 0
    const end = range[2] ? Number(range[2]) : stat.size - 1
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 })
    return fs.createReadStream(file, { start, end }).pipe(res)
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' })
  fs.createReadStream(file).pipe(res)
}

/** Run a tools/reel.mjs stage for a reel in the background; its log is polled. */
function job(slug, args) {
  const state = { log: '', done: false, code: null }
  jobs.set(slug, state)
  const child = spawn(process.execPath, [path.join(KIT, 'tools', 'reel.mjs'), ...args], { cwd: KIT, env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1' } })
  const add = (d) => (state.log = (state.log + String(d)).split('\n').filter((l) => !/^\[hyperframes\] (check|render): (craft|samples|frame)/.test(l)).slice(-400).join('\n'))
  child.stdout.on('data', add)
  child.stderr.on('data', add)
  child.on('close', (code) => Object.assign(state, { done: true, code }))
}

async function proxyVoice(req, res, sub) {
  try {
    const r = await fetch(`http://127.0.0.1:${VOICE_PORT}${sub}`, { method: req.method, headers: { 'Content-Type': 'application/json' }, body: ['POST', 'PUT'].includes(req.method) ? await body(req) : undefined })
    const buf = Buffer.from(await r.arrayBuffer())
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') ?? 'application/octet-stream' })
    res.end(buf)
  } catch {
    json(res, 503, { error: 'the voice engine is starting — try again in a few seconds' })
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const p = decodeURIComponent(url.pathname)
  try {
    if (p.startsWith('/api/voice/')) return proxyVoice(req, res, p.slice('/api/voice'.length))
    if (p === '/api/reels') return json(res, 200, { reels: fs.readdirSync(path.join(KIT, 'reels')).filter((d) => fs.existsSync(path.join(KIT, 'reels', d, 'reel.md'))) })
    if (p === '/api/styles') return json(res, 200, { styles: Object.keys(JSON.parse(fs.readFileSync(path.join(KIT, 'templates', 'styles.json'), 'utf8')).styles) })
    const m = p.match(/^\/api\/reels\/([^/]+)(\/[a-z]+)?$/)
    if (m) {
      const [, slug, action] = m
      if (!slugOk(slug)) return json(res, 400, { error: 'bad reel name' })
      const dir = path.join(KIT, 'reels', slug)
      if (!action && req.method === 'GET') {
        const timing = path.join(dir, 'timing.json')
        const renders = fs.existsSync(path.join(dir, 'renders')) ? fs.readdirSync(path.join(dir, 'renders')).filter((f) => f.endsWith('.mp4')).map((f) => ({ file: f, at: fs.statSync(path.join(dir, 'renders', f)).mtimeMs })).sort((a, b) => b.at - a.at) : []
        return json(res, 200, { slug, script: fs.readFileSync(path.join(dir, 'reel.md'), 'utf8'), timing: fs.existsSync(timing) ? JSON.parse(fs.readFileSync(timing, 'utf8')) : null, renders, studio: studios.get(slug)?.url ?? null, job: jobs.get(slug) ?? null })
      }
      if (!action && req.method === 'PUT') {
        fs.writeFileSync(path.join(dir, 'reel.md'), await body(req))
        return json(res, 200, { saved: true })
      }
      if (action === '/build' && req.method === 'POST') return job(slug, ['build', slug]), json(res, 200, { started: true })
      if (action === '/render' && req.method === 'POST') return job(slug, ['render', slug, '--quality', url.searchParams.get('quality') ?? 'draft']), json(res, 200, { started: true })
      if (action === '/compare' && req.method === 'POST') {
        const styles = (url.searchParams.get('styles') ?? 'wide,brutal,glitch').split(',').filter((s) => /^[a-z0-9-]+$/.test(s))
        const state = { log: '', done: false, code: null }
        jobs.set(slug, state)
        const child = spawn(process.execPath, [path.join(KIT, 'tools', 'compare.mjs'), slug, ...styles], { cwd: KIT })
        child.stdout.on('data', (d) => (state.log += d))
        child.stderr.on('data', (d) => (state.log += d))
        child.on('close', (code) => Object.assign(state, { done: true, code }))
        return json(res, 200, { started: true })
      }
      if (action === '/job') return json(res, 200, jobs.get(slug) ?? { log: '', done: true, code: null })
      if (action === '/studio' && req.method === 'POST') {
        if (!studios.has(slug)) {
          const child = spawn(HF, ['preview'], { cwd: path.join(dir, 'project'), shell: true, env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1' } })
          const entry = { url: null, child }
          studios.set(slug, entry)
          child.stdout.on('data', (d) => {
            const found = String(d).match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+[^\s]*/)
            if (found && !entry.url) entry.url = found[0]
          })
        }
        for (let i = 0; i < 60 && !studios.get(slug).url; i++) await new Promise((r) => setTimeout(r, 250))
        return json(res, 200, { url: studios.get(slug).url })
      }
    }
    const render = p.match(/^\/reels\/([a-z0-9-]+)\/renders\/([^/]+\.mp4)$/)
    if (render) return sendFile(req, res, path.join(KIT, 'reels', render[1], 'renders', render[2]))
    if (p.startsWith('/fonts/')) return sendFile(req, res, path.join(KIT, 'node_modules', '@fontsource-variable', p.slice(7)))
    const file = path.join(KIT, 'desk', p === '/' ? 'index.html' : p)
    if (!file.startsWith(path.join(KIT, 'desk'))) return json(res, 403, { error: 'no' })
    return sendFile(req, res, file)
  } catch (e) {
    json(res, 500, { error: String(e.message ?? e) })
  }
})

server.listen(PORT, '127.0.0.1', () => console.log(`Reel Desk → http://127.0.0.1:${PORT}`))
const stop = () => {
  voice.kill()
  for (const s of studios.values()) s.child.kill()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
