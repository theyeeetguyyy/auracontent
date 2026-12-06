// Step 3 · Route the music — one of the owner's projects (--look <id>) playing on the reel's bed: select a hero
// object, right-click its Scale, React ▸ Jump on hits ▸ the drum stem — one wire in one undo step — and the camera
// pulls back to the world jumping on every kick. Works on any project: the hero and the drum stem are found by name.
const SCENE = 'aside[aria-label="Scene"]'
const INSPECTOR = 'aside[aria-label="Inspector"]'
const HERO = /cube|knot|torus|sphere|shape|text|mesh|logo|ring|blob|gem|orb|box/i
const DRUMS = /kick|drum|beat|perc|snare|hit/i

export default {
  name: 'Tungsten',
  look: 'actual-crazy',
  page: 'scene-shapes',
  async setup(rec) {
    const names = await rec.page.locator(SCENE).evaluate((el) =>
      [...el.querySelectorAll('button[aria-label^="Hide "]')].map((b) => b.getAttribute('aria-label').slice(5)),
    )
    // the first object whose name says it is a shape and that has a Scale knob; else the first that has one
    const order = [...names.filter((n) => HERO.test(n)), ...names.filter((n) => !HERO.test(n))]
    for (const name of order) {
      await rec.page.locator(SCENE).getByText(name, { exact: true }).first().click()
      await rec.page.waitForTimeout(350)
      if (await rec.page.locator(INSPECTOR).getByText('Scale', { exact: true }).count()) {
        rec.hero = name
        break
      }
    }
    if (!rec.hero) throw new Error('no object in this project has a Scale knob')
    await rec.page.locator(INSPECTOR).getByText('Scale', { exact: true }).first().scrollIntoViewIfNeeded()
    await rec.page.mouse.move(1300, 700)
  },
  async steps(rec, { drop }) {
    rec.play(drop + 1.6)
    await rec.focus({ x: 500, y: 0, w: 780, h: 680 }, 1.15)
    await rec.hold(0.2)
    const scale = { text: 'Scale', in: INSPECTOR }
    await rec.focus(scale, 1.75)
    await rec.move(scale, { sec: 0.55 })
    await rec.click('right')
    await rec.wait(0.35)
    await rec.move({ role: 'menuitem', text: 'Jump on hits' }, { sec: 0.35, dx: 0.3 })
    await rec.wait(0.3)
    // the submenu lists the project's stems: take the drums (by name), else the first stem
    const stems = await rec.page.locator('[role="menu"]').last().evaluate((m) => [...m.querySelectorAll('[role="menuitem"], button, li')].map((e) => e.textContent.trim()).filter(Boolean))
    const drum = stems.find((s) => DRUMS.test(s)) ?? stems[0]
    await rec.move({ text: drum, in: '[role="menu"] >> nth=-1', pick: 'top', exact: false }, { sec: 0.35, dx: 0.3 })
    await rec.click()
    rec.mark('wired')
    await rec.wait(0.3)
    await rec.focus({ x: 261, y: 36, w: 698, h: 620 }, 1.35)
    await rec.wait(2.4)
  },
}
