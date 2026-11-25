// Rasterizes the SVG icons in public/icons to the PNGs the web manifest and iOS need.
// sharp isn't a dependency of this repo; point SHARP at any installed copy, e.g.
//   SHARP=../../../the-runs/node_modules/sharp node scripts/make-icons.cjs
const path = require('node:path')
const sharp = require(process.env.SHARP ? path.resolve(process.env.SHARP) : 'sharp')
const dir = path.join(__dirname, '../public/icons')
const jobs = [
  ['icon.svg', 'icon-192.png', 192],
  ['icon.svg', 'icon-512.png', 512],
  ['icon-maskable.svg', 'icon-maskable-512.png', 512],
  ['icon-maskable.svg', 'apple-touch-icon.png', 180], // iOS rounds the corners itself
]
Promise.all(
  jobs.map(([src, out, size]) =>
    sharp(path.join(dir, src), { density: 72 * (size / 64) * 1.2 }).resize(size, size).png().toFile(path.join(dir, out)),
  ),
).then(() => console.log(`wrote ${jobs.map((j) => j[1]).join(', ')}`))
