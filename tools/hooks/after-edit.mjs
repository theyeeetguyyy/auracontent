// PostToolUse hook (Write|Edit): a reel.md that was just edited is validated at once, so a bad directive, a look
// that is not in the bank or an unclosed *hit* is caught before a build. Exit 2 hands the problems to the agent.
import { spawnSync } from 'node:child_process'
import path from 'node:path'

let input = ''
process.stdin.on('data', (d) => (input += d))
process.stdin.on('end', () => {
  let file = ''
  try {
    file = String(JSON.parse(input)?.tool_input?.file_path ?? '').replace(/\\/g, '/')
  } catch {
    process.exit(0)
  }
  const m = file.match(/\/reels\/([a-z0-9-]+)\/reel\.md$/)
  if (!m) process.exit(0)
  const kit = path.resolve(import.meta.dirname, '..', '..')
  const res = spawnSync(process.execPath, [path.join(kit, 'tools', 'reel.mjs'), 'validate', m[1]], { encoding: 'utf8' })
  if (res.status !== 0) {
    process.stderr.write(`reel.md has problems:\n${res.stdout}${res.stderr}`)
    process.exit(2)
  }
  process.exit(0)
})
