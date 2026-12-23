// The blood's pictures (resources/art/blood-*.png), for the stylesheets in src/shared/atmosphere.ts.
//
//   node scripts/build-blood.mjs
//
// Drawn as a liquid rather than as shapes: every drip and drop is one distance field, melted into
// its neighbours, given a rounded surface and lit from the top left. The live blood
// (src/renderer/lib/blood.ts) lights its own in the same way, so the two look like one liquid.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'

const ART = join(import.meta.dirname, '../resources/art')
/** Pixels per CSS pixel, for sharp screens. */
const SCALE = 2

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** The nearer of two surfaces, melted together where they are within `k` of each other. */
const melt = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k)
  return mix(b, a, h) - k * h * (1 - h)
}
function random(seed) {
  let state = seed
  return () => (state = (state * 48271) % 2147483647) / 2147483647
}

/** A drip hanging from the top: wide where it leaves the edge, a thin neck, a heavy end. */
function drip(x, y, d) {
  const along = clamp(y / d.length)
  const wander = Math.sin(along * 3 + d.phase) * d.width * 0.18 * along
  const flare = 1.15 * Math.exp(-Math.max(0, y) / (d.width * 1.5))
  const radius = d.width * (0.34 + flare + 0.62 * smooth(0.6, 1, along))
  return Math.hypot(x - d.x - wander, y - clamp(y, 0, d.length)) - radius
}

/** Paint a tile, `wide` × `tall` CSS pixels, from a distance (negative inside the blood). */
function paint(file, wide, tall, distance, { depth, fade = () => 1, shadow = 0.34 }) {
  const width = wide * SCALE
  const height = tall * SCALE
  const field = new Float32Array((width + 2) * (height + 2))
  for (let py = 0; py < height + 2; py++)
    for (let px = 0; px < width + 2; px++)
      field[py * (width + 2) + px] = distance((px - 0.5) / SCALE, (py - 0.5) / SCALE)
  const surface = (d) => {
    const t = clamp(-d / depth)
    return Math.sqrt(1 - (1 - t) * (1 - t)) * depth
  }
  const light = unit([-0.45, -0.72, 0.75])
  const half = unit([light[0], light[1], light[2] + 1])
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y + 1) * (width + 2) + x + 1
      const d = field[i]
      const slopeX = ((surface(field[i + 1]) - surface(field[i - 1])) * SCALE) / 2
      const slopeY =
        ((surface(field[i + width + 2]) - surface(field[i - width - 2])) * SCALE) / 2
      const n = unit([-slopeX, -slopeY, 1])
      const thick = surface(d) / depth
      const lit = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2])
      const shine = Math.max(0, n[0] * half[0] + n[1] * half[1] + n[2] * half[2])
      // A small white spark where it is wettest, and a wide sheen the colour of the blood itself.
      const glint = [0.3, 0.05, 0.05].map((c) => shine ** 60 * 0.8 + shine ** 9 * c)
      // Thin blood lets light through and is bright; thick blood is nearly black.
      const body = [mix(0.66, 0.34, thick), mix(0.02, 0.004, thick), mix(0.035, 0.014, thick)]
      const colour = body.map((c, i) => clamp(c * (0.35 + 0.85 * lit) + glint[i]))
      const inside = clamp(0.5 - d * SCALE)
      const under = shadow * Math.exp(-Math.max(0, d) / 2.2) * (1 - inside)
      const alpha = (inside + under) * fade(x / SCALE, y / SCALE)
      const at = y * (width * 4 + 1) + 1 + x * 4
      const share = inside / Math.max(1e-6, inside + under)
      for (let c = 0; c < 3; c++) raw[at + c] = Math.round((colour[c] * 255 * share) / 5) * 5
      raw[at + 3] = Math.round((alpha * 255) / 5) * 5
    }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header(width, height)),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
  writeFileSync(join(ART, file), png)
  console.log(file, `${width}x${height}`, `${Math.round(png.length / 1024)} KB`)
}

function unit(v) {
  const length = Math.hypot(...v)
  return v.map((c) => c / length)
}
function header(width, height) {
  const data = Buffer.alloc(13)
  data.writeUInt32BE(width, 0)
  data.writeUInt32BE(height, 4)
  data.set([8, 6, 0, 0, 0], 8)
  return data
}
function chunk(kind, data) {
  const out = Buffer.alloc(data.length + 12)
  out.writeUInt32BE(data.length, 0)
  out.write(kind, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc(out.subarray(4, data.length + 8)), data.length + 8)
  return out
}
function crc(bytes) {
  let value = ~0
  for (const byte of bytes) {
    value ^= byte
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  }
  return ~value >>> 0
}

// ── The drips: uneven, in clusters, most of them short ───────────────────────────────────────
const WIDE = 720
const next = random(90210)
const drips = []
for (let x = 14; x < WIDE - 14;) {
  const long = next() ** 2.6
  drips.push({
    x,
    width: 2.4 + next() * 2 + long * 3.4,
    length: 7 + long * 62 + next() * 7,
    phase: next() * 6
  })
  x += 9 + next() ** 1.7 * 44
}
const film = (x) =>
  2.6 +
  1.1 * Math.sin((x / WIDE) * Math.PI * 2 * 5) +
  0.8 * Math.sin((x / WIDE) * Math.PI * 2 * 11 + 1)
paint(
  'blood-drips.png',
  WIDE,
  92,
  (x, y) => {
    let d = y - film(x)
    for (const one of drips)
      for (const turn of [-WIDE, 0, WIDE])
        if (Math.abs(x - one.x - turn) < 34) d = melt(d, drip(x - turn, y, one), 5)
    return d
  },
  { depth: 4.2 }
)

// ── Falling drops: still ones, and the same drops smeared by their fall ──────────────────────
const falling = [
  { x: 190, y: 74, r: 3 },
  { x: 497, y: 58, r: 2.3 },
  { x: 803, y: 80, r: 3.4 },
  { x: 1217, y: 66, r: 2.6 }
]
const near = (x, y, tail) =>
  falling.reduce((best, { x: cx, y: cy, r }) => {
    if (Math.abs(x - cx) > 20) return best
    const up = clamp((cy - y) / tail)
    return Math.min(best, Math.hypot(x - cx, y - clamp(y, cy - tail, cy)) - r * (1 - up * 0.92))
  }, 99)
paint('blood-drops.png', WIDE * 2, 92, (x, y) => near(x, y, 7), { depth: 2.6, shadow: 0.2 })
paint('blood-drops-blurred.png', WIDE * 2, 92, (x, y) => near(x, y, 46), {
  depth: 2.6,
  shadow: 0,
  fade: (x, y) => {
    const drop = falling.find((one) => Math.abs(one.x - x) < 20)
    return drop ? clamp(1 - (drop.y - y) / 50) ** 1.6 * 0.92 : 0
  }
})
