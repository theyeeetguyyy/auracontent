// Step 1 · Import your stems — an empty project; four stem files ride in under the cursor, the drop zone lights,
// they drop, the app decodes and analyses them for real and the arrangement fills in.
import path from 'node:path'

const ZONE = '[aria-label="Import audio stems"]'

export default {
  name: 'Tungsten',
  page: 'media-stems',
  async steps(rec, { bed, cues, drop }) {
    const stems = cues.stems // the bed's own stem files, whatever the track
    await rec.focus(ZONE, 1.35)
    await rec.hold(0.3)
    rec.carry(stems.slice(0, 4).map((x) => `${x}.wav`))
    await rec.move(ZONE, { sec: 0.7, dx: 0.5, dy: 0.45 })
    await rec.dragOver(ZONE)
    await rec.wait(0.3)
    await rec.drop(ZONE, stems.map((x) => path.join(bed, 'stems', `${x}.wav`)))
    rec.mark('drop')
    await rec.wait(0.5)
    rec.play(drop)
    await rec.wait(0.4)
    await rec.focus({ x: 60, y: 50, w: 1000, h: 560 }, 1.15)
    await rec.wait(1.4)
  },
}
