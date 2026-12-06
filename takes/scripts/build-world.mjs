// Step 2 · Build your world — one of the owner's projects (any Look Bank look: --look <id>) on the reel's bed, every
// object hidden; the cursor brings them back one by one with the outliner's own Show buttons while the transport
// plays, so the world assembles itself and is already moving to the music. Works on any project: the objects are
// read from its outliner.
const SCENE = 'aside[aria-label="Scene"]'

export default {
  name: 'Tungsten',
  look: 'actual-crazy',
  page: 'scene-shapes',
  async setup(rec) {
    // every object the owner left visible, in outliner order
    rec.objects = await rec.page.locator(SCENE).evaluate((el) =>
      [...el.querySelectorAll('button[aria-label^="Hide "]')].map((b) => b.getAttribute('aria-label').slice(5)),
    )
    for (const name of rec.objects) await rec.page.getByRole('button', { name: `Hide ${name}`, exact: true }).first().click({ force: true })
    await rec.page.mouse.move(1300, 700)
  },
  async steps(rec, { drop }) {
    rec.play(drop)
    await rec.focus({ x: 0, y: 20, w: 800, h: 640 }, 1.15)
    await rec.hold(0.25)
    // the biggest pieces first reads best: bring back up to seven, quicker as it goes
    const order = [...rec.objects].slice(0, 7)
    for (const [i, name] of order.entries()) {
      await rec.move({ role: 'button', text: `Show ${name}` }, { sec: i === 0 ? 0.45 : 0.22 })
      await rec.click()
      await rec.wait(i === 0 ? 0.2 : 0.15)
    }
    // anything left comes back at once, so the finished world is the owner's whole state
    for (const name of rec.objects.slice(7)) await rec.page.getByRole('button', { name: `Show ${name}`, exact: true }).first().click({ force: true })
    await rec.focus({ x: 261, y: 36, w: 698, h: 620 }, 1.4)
    await rec.wait(1.6)
  },
}
