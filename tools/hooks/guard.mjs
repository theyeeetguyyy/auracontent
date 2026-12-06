// PreToolUse hook (Write|Edit): the owner's taste is his. An agent never writes the Look Bank, a voice profile or the
// brand — the owner changes those by hand (the Voice Lab saves profiles itself). Exit 2 blocks the edit and tells
// the agent why.
let input = ''
process.stdin.on('data', (d) => (input += d))
process.stdin.on('end', () => {
  let file = ''
  try {
    file = String(JSON.parse(input)?.tool_input?.file_path ?? '').replace(/\\/g, '/')
  } catch {
    process.exit(0)
  }
  const owned = [/\/looks\/bank\.json$/, /\/voice\/profiles\/[^/]+\.json$/, /\/brand\/[^/]+$/]
  if (owned.some((re) => re.test(file))) {
    process.stderr.write(
      `Blocked: ${file} is owner-curated (the Look Bank, a voice profile or the brand). The agent picks from them, never edits them. Ask the owner, or tell him the change to make — voice profiles are tuned by ear in the Reel Desk (node desk/server.mjs).\n`,
    )
    process.exit(2)
  }
  process.exit(0)
})
