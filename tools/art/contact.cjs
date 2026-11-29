// Builds one contact-sheet PNG per tribe from apps/web/public/art/units for review.
// Usage: SHARP=<path to sharp> node contact.cjs <outDir>
const fs = require('fs')
const path = require('path')
const sharp = require(process.env.SHARP || 'sharp')
const UNITS = require('./units.json')
const SRC = path.resolve(__dirname, '../../apps/web/public/art/units')
const outDir = process.argv[2] || __dirname
const T = 256, LABEL = 22, COLS = 6

;(async () => {
  const tribes = [...new Set(UNITS.map((u) => u.id.slice(0, 2)))]
  for (const tribe of tribes) {
    const units = UNITS.filter((u) => u.id.startsWith(tribe + '-'))
    const rows = Math.ceil(units.length / COLS)
    const W = COLS * T, H = rows * (T + LABEL)
    const layers = []
    for (const [i, u] of units.entries()) {
      const x = (i % COLS) * T, y = Math.floor(i / COLS) * (T + LABEL)
      const f = path.join(SRC, u.id + '.png')
      if (fs.existsSync(f)) {
        layers.push({ input: await sharp(f).resize(T, T, { kernel: 'nearest' }).png().toBuffer(), left: x, top: y })
      }
      const esc = `${u.name} (T${u.tier})`.replace(/&/g, '&amp;').replace(/</g, '&lt;')
      layers.push({
        input: Buffer.from(`<svg width="${T}" height="${LABEL}" xmlns="http://www.w3.org/2000/svg"><text x="4" y="16" font-family="Segoe UI, sans-serif" font-size="14" fill="#eee">${esc}</text></svg>`),
        left: x, top: y + T,
      })
    }
    const out = path.join(outDir, `sheet-${tribe}.png`)
    await sharp({ create: { width: W, height: H, channels: 4, background: '#1b1b1f' } }).composite(layers).png().toFile(out)
    console.log(out)
  }
})()
