// node takes/probe.mjs [--look actual-crazy] — map the live interface for take scripts: page tabs, the buttons and
// labelled regions on each page (with their boxes in CSS px), the export tool's options, and a screenshot of each
// page at take size into takes/probe/. Run it again whenever the interface changes and a take stops finding a target.
import fs from 'node:fs'
import path from 'node:path'
import { KIT, cleanChrome, openProject, openSession, setPro } from './aura.mjs'

const args = process.argv.slice(2)
const lookId = args.includes('--look') ? args[args.indexOf('--look') + 1] : null
const OUT = path.join(KIT, 'takes', 'probe')
fs.mkdirSync(OUT, { recursive: true })
const s = await openSession()
try {
  const tools = await s.client.listTools()
  const exp = tools.tools.find((t) => t.name === 'export_video')
  console.log('export_video input:', JSON.stringify(exp?.inputSchema?.properties ?? {}, null, 0).slice(0, 1600))
  await setPro(s)
  if (lookId) {
    const bank = JSON.parse(fs.readFileSync(path.join(KIT, 'looks', 'bank.json'), 'utf8'))
    const look = bank.looks.find((l) => l.id === lookId)
    const bed = path.join(KIT, 'sound', 'beds', 'tungsten__v01-drop-loop')
    console.log('opened:', await openProject(s, { aura: look.aura, bed, stems: look.stems }))
  }
  const tabs = await s.page.$$eval('[id^="tab-"]', (els) => els.map((e) => `${e.id} "${e.textContent.trim()}"`))
  console.log('tabs:', tabs.join(' · '))
  for (const id of ['media-stems', 'scene-shapes', 'look', 'routing', 'timeline']) {
    const tab = await s.page.$(`#tab-${id}`)
    if (!tab) continue
    await tab.click()
    await s.page.waitForTimeout(1500)
    await cleanChrome(s.page)
    await s.page.screenshot({ path: path.join(OUT, `${id}.jpg`), type: 'jpeg', quality: 80 })
    const items = await s.page.$$eval('button, [role="button"], aside[aria-label], [aria-label]', (els) =>
      els
        .map((e) => {
          const b = e.getBoundingClientRect()
          const label = e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent.trim().replace(/\s+/g, ' ')
          return b.width > 0 && b.height > 0 && label ? `${e.tagName.toLowerCase()} "${label.slice(0, 40)}" @${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}` : null
        })
        .filter(Boolean),
    )
    fs.writeFileSync(path.join(OUT, `${id}.txt`), items.join('\n'))
    console.log(`${id}: ${items.length} targets → takes/probe/${id}.txt`)
  }
  if (s.errors.length) console.log('page errors:', [...new Set(s.errors)].slice(0, 5).join('\n'))
} finally {
  await s.close()
}
