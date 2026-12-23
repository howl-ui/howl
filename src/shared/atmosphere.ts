import dripsImage from '../../resources/art/blood-drips.png?inline'
import dropsImage from '../../resources/art/blood-drops.png?inline'
import blurredDropsImage from '../../resources/art/blood-drops-blurred.png?inline'
import type { ChromeView } from './themes'

/**
 * Blood drips and weather: decorations the user switches on (Settings → Themes), drawn over any
 * theme on SoundCloud's page and on our own panels.
 *
 * Only CSS, so SoundCloud's page gets no element and no script for it (CLAUDE.md §7): each layer is
 * a pseudo-element with `pointer-events: none`, so nothing under it stops being clickable. Each
 * picture is a small tile in a `data:` address, and all that moves is `transform` and `opacity`,
 * which the compositor animates without drawing the page again. Everything moves in `steps`, a
 * fixed number a second: at the screen's own rate this slow drift took a third of a processor
 * core (heavy snow, measured 2026-12-22).
 *
 * Motion blur is in the pictures: what falls fast is drawn smeared along its fall, by an SVG blur
 * the browser runs once per tile, or for the blood by scripts/build-blood.mjs.
 *
 * They move even where the system asks for reduced motion. Elsewhere the app honours that, but
 * snow that does not fall is not the thing that was switched on; the settings say so.
 */
export const WEATHERS = ['off', 'snow', 'rain', 'fog', 'embers', 'petals', 'bats'] as const
export type Weather = (typeof WEATHERS)[number]
export type WeatherAmount = 'light' | 'heavy'
export type Atmosphere = {
  readonly blood: boolean
  readonly weather: Weather
  readonly amount: WeatherAmount
  readonly motionBlur: boolean
}

const FPS = 30
/** Timing for one stretch between two keyframes, `seconds` long. */
const stepped = (seconds: number, fps = FPS): string =>
  `steps(${Math.max(1, Math.round(seconds * fps))})`

const dataUri = (svg: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`

/*
 * ── Blood ─────────────────────────────────────────────────────────────────────────────────
 */

/** The pictures' sizes in CSS pixels (scripts/build-blood.mjs). */
const TILE = 720
const DEEP = 92

/** Drips hanging from an edge: `edge` is where the layer's top sits, `scale` how big they are. */
function bloodOn(
  selector: string,
  edge: string,
  scale: number,
  { motionBlur }: Atmosphere,
  layer = 2
): string {
  const drops = motionBlur ? blurredDropsImage : dropsImage
  const shared = `content: '' !important; display: block !important; position: absolute !important;
  top: ${edge} !important; left: 0 !important; right: 0 !important; bottom: auto !important;
  width: auto !important; height: ${DEEP * scale}px !important; margin: 0 !important;
  pointer-events: none !important; -webkit-app-region: no-drag; z-index: ${layer} !important;
  filter: var(--bsc-blood-filter, none) !important; transition: filter 1s !important;`
  return `${selector}::after { ${shared}
  background: url("${dripsImage}") 0 0 / ${TILE * scale}px ${DEEP * scale}px repeat-x !important;
  transform-origin: top; animation: bsc-ooze 9s infinite !important; }
${selector}::before { ${shared}
  background: url("${drops}") 0 0 / ${TILE * 2 * scale}px ${DEEP * scale}px repeat-x !important;
  animation: bsc-drop 6s infinite !important; }`
}

/** It swells slowly, lets go, and creeps back: heavy and sticky, never a steady to and fro. */
const BLOOD_MOTION = `@keyframes bsc-ooze {
  0% { transform: scaleY(0.8); animation-timing-function: ${stepped(5)}; }
  56% { transform: scaleY(1.02); animation-timing-function: ${stepped(0.6)}; }
  62% { transform: scaleY(0.93); animation-timing-function: ${stepped(3.4)}; }
  100% { transform: scaleY(0.8); }
}
@keyframes bsc-drop {
  0% { transform: translateY(-30px); opacity: 0; animation-timing-function: steps(1); }
  60% { transform: translateY(-14px); opacity: 0; animation-timing-function: ${stepped(0.4)}; }
  67% { transform: translateY(-8px); opacity: 1; animation-timing-function: ${stepped(0.4)}; }
  74% { transform: translateY(26px); opacity: 1; animation-timing-function: ${stepped(0.4)}; }
  81% { transform: translateY(120px); opacity: 1; animation-timing-function: ${stepped(0.4)}; }
  88% { transform: translateY(290px); opacity: 0; animation-timing-function: steps(1); }
  100% { transform: translateY(290px); opacity: 0; }
}`

/*
 * ── Weather ───────────────────────────────────────────────────────────────────────────────
 */

/** A fixed sequence, so a tile is the same every time it is made. */
function sequence(seed: number): (from: number, to: number) => number {
  let state = seed
  return (from, to) => {
    state = (state * 48271) % 2147483647
    return from + (state / 2147483647) * (to - from)
  }
}

/** A tile, smeared by `blur` ([across, down] in pixels) when there is one. */
function tile(
  width: number,
  height: number,
  body: string,
  defs = '',
  blur: readonly [number, number] | null = null
): string {
  const filter = blur
    ? `<filter id="m" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><feGaussianBlur stdDeviation="${blur[0]} ${blur[1]}"/></filter>`
    : ''
  return dataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs}${filter}</defs><g${blur ? ' filter="url(#m)"' : ''}>${body}</g></svg>`
  )
}

type Sheet = {
  image: string
  width: number
  height: number
  /** Its keyframes, already stepped. */
  frames: string
  seconds: number
  /** How far it reaches past the window, so its moving never shows an edge. */
  inset: string
  /** A second animation over the first (the bats' wings). */
  extra?: string
}
type Sheets = readonly [Sheet, Sheet]

/** One sheet of weather over the whole view. It moves by whole tiles, so it never jumps. */
function sheet(pseudo: 'before' | 'after', of: Sheet): string {
  return `html::${pseudo} { content: '' !important; display: block !important; position: fixed !important;
  inset: ${of.inset} !important; z-index: 2147483000 !important;
  pointer-events: none !important; background: ${of.image} 0 0 / ${of.width}px ${of.height}px !important;
  animation: bsc-air-${pseudo} ${of.seconds}s infinite${of.extra ? `, ${of.extra}` : ''} !important; }
@keyframes bsc-air-${pseudo} { ${of.frames} }`
}

/** Falling (or rising) by one tile while swaying to either side. */
function drifting(tall: number, sway: number, seconds: number, way: 1 | -1 = 1): string {
  const turn = stepped(seconds / 4)
  const at = (part: number, side: number): string =>
    `${part * 100}% { transform: translate(${side * sway}px, ${way * tall * part}px); animation-timing-function: ${turn}; }`
  return [at(0, 0), at(0.25, 1), at(0.5, 0), at(0.75, -1), at(1, 0)].join(' ')
}

/** Straight along, by one tile. */
const sliding = (from: string, to: string, seconds: number, fps = FPS): string =>
  `0% { transform: ${from}; animation-timing-function: ${stepped(seconds, fps)}; } 100% { transform: ${to}; }`

const times = (count: number, draw: () => string): string =>
  Array.from({ length: count }, draw).join('')

function snowSheets(many: number, blur: boolean): Sheets {
  const make = (
    size: number,
    count: number,
    smallest: number,
    largest: number,
    seconds: number
  ): Sheet => {
    const next = sequence(count * 7919 + size)
    const flakes = times(count * many, () => {
      const r = next(smallest, largest)
      const x = next(r + 8, size - r - 8).toFixed(1)
      const y = next(r + 12, size - r - 12).toFixed(1)
      const tall = (blur ? r * 1.5 : r).toFixed(1)
      return `<ellipse cx="${x}" cy="${y}" rx="${r.toFixed(1)}" ry="${tall}" fill-opacity="${next(0.5, 0.98).toFixed(2)}"/>`
    })
    return {
      // The faint outline is what shows on a light page, where white alone would not.
      image: tile(
        size,
        size,
        `<g fill="#fff" stroke="#5a6e82" stroke-opacity=".22">${flakes}</g>`,
        '',
        blur ? [0.3, largest * 0.55] : null
      ),
      width: size,
      height: size,
      frames: drifting(size, 14, seconds),
      seconds,
      inset: `-${size}px -40px 0 -40px`
    }
  }
  return [make(420, 9, 0.8, 1.6, 24), make(520, 6, 1.6, 3.2, 16)]
}

function rainSheets(many: number, blur: boolean): Sheets {
  const make = (tall: number, count: number, long: number, seconds: number): Sheet => {
    const wide = 460
    const next = sequence(count * 6151 + tall)
    const streaks = times(count * many, () => {
      const length = next(0.6, 1) * (blur ? long * 2.1 : long)
      const x = next(4, wide - 4).toFixed(1)
      const y = next(2, tall - length - 2).toFixed(1)
      const strength = (next(0.35, 0.8) * (blur ? 0.8 : 1)).toFixed(2)
      return `<rect x="${x}" y="${y}" width="${blur ? 1.5 : 1.1}" height="${length.toFixed(1)}" fill="url(#r)" fill-opacity="${strength}"/>`
    })
    return {
      image: tile(
        wide,
        tall,
        streaks,
        '<linearGradient id="r" x2="0" y2="1"><stop stop-color="#9fb8cc" stop-opacity="0"/><stop offset=".8" stop-color="#b9cfe0"/><stop offset="1" stop-color="#e6f0f8"/></linearGradient>',
        blur ? [0.35, 0] : null
      ),
      width: wide,
      height: tall,
      frames: sliding('rotate(8deg)', `rotate(8deg) translateY(${tall}px)`, seconds),
      seconds,
      inset: `-${tall + 200}px -20% -200px -20%`
    }
  }
  return [make(640, 22, 26, 1), make(760, 15, 44, 0.8)]
}

/** Fog has no edges for a motion blur to soften, so it is the same with and without. */
function fogSheets(many: number): Sheets {
  const make = (wide: number, count: number, seconds: number, leftwards: boolean): Sheet => {
    const next = sequence(count * 4177 + wide)
    const tall = 900
    const banks = times(count, () => {
      const x = next(0, wide)
      const y = next(tall * 0.15, tall)
      const rx = next(240, 460)
      const ry = next(90, 210)
      const thick = (next(0.1, 0.2) * (many > 1 ? 1.7 : 1)).toFixed(2)
      // Again a tile to either side, so a bank crossing the edge goes on in the next one.
      return [-wide, 0, wide]
        .map(
          (turn) =>
            `<ellipse cx="${(x + turn).toFixed(0)}" cy="${y.toFixed(0)}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}" fill="url(#f)" fill-opacity="${thick}"/>`
        )
        .join('')
    })
    const left = `translateX(-${wide}px)`
    const home = 'translateX(0)'
    return {
      image: tile(
        wide,
        tall,
        banks,
        '<radialGradient id="f"><stop stop-color="#c3ced6"/><stop offset=".55" stop-color="#c3ced6" stop-opacity=".45"/><stop offset="1" stop-color="#c3ced6" stop-opacity="0"/></radialGradient>'
      ),
      width: wide,
      height: tall,
      frames: leftwards ? sliding(home, left, seconds, 12) : sliding(left, home, seconds, 12),
      seconds,
      inset: `0 -${wide}px 0 0`
    }
  }
  return [make(1500, 9, 110, false), make(1900, 8, 75, true)]
}

function emberSheets(many: number, blur: boolean): Sheets {
  const make = (
    size: number,
    count: number,
    smallest: number,
    largest: number,
    seconds: number
  ): Sheet => {
    const next = sequence(count * 3571 + size)
    const embers = times(count * many, () => {
      const r = next(smallest, largest)
      const x = next(24, size - 24).toFixed(1)
      const y = next(30, size - 30).toFixed(1)
      const long = blur ? r * next(1.8, 3) : r
      const glow = `rx="${(r * 4).toFixed(1)}" ry="${(long * 4).toFixed(1)}" fill="url(#e)" fill-opacity=".5"`
      const core = `rx="${r.toFixed(1)}" ry="${long.toFixed(1)}" fill="#ffd08a" fill-opacity="${next(0.6, 1).toFixed(2)}"`
      return `<ellipse cx="${x}" cy="${y}" ${glow}/><ellipse cx="${x}" cy="${y}" ${core}/>`
    })
    return {
      image: tile(
        size,
        size,
        embers,
        '<radialGradient id="e"><stop stop-color="#ff8a2b"/><stop offset=".4" stop-color="#ff4b12" stop-opacity=".35"/><stop offset="1" stop-color="#ff2a00" stop-opacity="0"/></radialGradient>',
        blur ? [0.2, 1] : null
      ),
      width: size,
      height: size,
      frames: drifting(size, 26, seconds, -1),
      seconds,
      inset: `0 -60px -${size}px -60px`
    }
  }
  return [make(460, 7, 0.6, 1.2, 17), make(600, 6, 1.1, 2, 10)]
}

function petalSheets(many: number, blur: boolean): Sheets {
  const make = (
    size: number,
    count: number,
    smallest: number,
    largest: number,
    seconds: number
  ): Sheet => {
    const next = sequence(count * 5407 + size)
    const petals = times(count * many, () => {
      const place = `translate(${next(26, size - 26).toFixed(1)} ${next(26, size - 26).toFixed(1)}) rotate(${next(0, 360).toFixed(0)})`
      // Seen from its edge as often as from its face, as a tumbling petal is.
      const grow = next(smallest, largest)
      const face = `scale(${grow.toFixed(2)} ${(grow * next(0.35, 1)).toFixed(2)})`
      return `<g transform="${place} ${face}" fill-opacity="${next(0.65, 0.95).toFixed(2)}"><path fill="url(#p)" d="M0 9C-7 4 -7 -5 -2.4 -9L0 -6.4L2.4 -9C7 -5 7 4 0 9Z"/><path stroke="#b9476a" stroke-opacity=".35" stroke-width=".6" fill="none" d="M0 8C-.6 3 -.4 -2 0 -5"/></g>`
    })
    return {
      image: tile(
        size,
        size,
        petals,
        '<linearGradient id="p" x2="0" y2="1"><stop stop-color="#ffd9e4"/><stop offset="1" stop-color="#e77f9f"/></linearGradient>',
        blur ? [0.5, 1.1] : null
      ),
      width: size,
      height: size,
      frames: drifting(size, 46, seconds),
      seconds,
      inset: `-${size}px -80px 0 -80px`
    }
  }
  return [make(480, 5, 0.55, 0.85, 22), make(620, 5, 0.9, 1.4, 14)]
}

const WINGS_UP =
  'M0 -3L-1.6 -6.5L-2.6 -3C-5 -6 -8 -14 -16 -18C-14.5 -13 -16 -9 -17.5 -6C-13 -7 -11 -4 -10 -.5C-8 -2 -5 0 -4 4C-2 3 -1 5 0 9C1 5 2 3 4 4C5 0 8 -2 10 -.5C11 -4 13 -7 17.5 -6C16 -9 14.5 -13 16 -18C8 -14 5 -6 2.6 -3L1.6 -6.5Z'
const WINGS_DOWN =
  'M0 -3L-1.6 -6.5L-2.6 -3C-7 -6 -14 -4 -20 5C-16 4 -14.5 7 -14 10.5C-12 7 -9 6 -7.5 8.5C-6.5 5 -5 4 -4 5C-2 3 -1 5 0 9C1 5 2 3 4 5C5 4 6.5 5 7.5 8.5C9 6 12 7 14 10.5C14.5 7 16 4 20 5C14 -4 7 -6 2.6 -3L1.6 -6.5Z'
const WING_BEATS = `@keyframes bsc-wings-up { 0% { opacity: 1; } 50% { opacity: 0; } 100% { opacity: 0; } }
@keyframes bsc-wings-down { 0% { opacity: 0; } 50% { opacity: 1; } 100% { opacity: 1; } }`

/** The same bats twice, wings up and wings down, shown in turn while both sheets fly along. */
function batSheets(many: number, blur: boolean): Sheets {
  const width = 1100
  const height = 720
  const seconds = 15
  const make = (wings: string, pose: 'up' | 'down'): Sheet => {
    const next = sequence(8887)
    const bats = times(4 * many, () => {
      const place = `translate(${next(40, width - 40).toFixed(0)} ${next(40, height - 40).toFixed(0)})`
      const size = next(0.7, 2).toFixed(2)
      return `<path transform="${place} rotate(${next(-16, 16).toFixed(0)}) scale(${size})" d="${wings}"/>`
    })
    const turn = stepped(seconds / 2)
    return {
      image: tile(
        width,
        height,
        // Lit from behind, or they vanish on a dark page.
        `<g fill="#1b090c" stroke="#a83242" stroke-opacity=".8" stroke-width=".6">${bats}</g>`,
        '',
        blur ? [1, 0.2] : null
      ),
      width,
      height,
      frames: `0% { transform: translate(0, 0); animation-timing-function: ${turn}; } 50% { transform: translate(${width / 2}px, -26px); animation-timing-function: ${turn}; } 100% { transform: translate(${width}px, 0); }`,
      seconds,
      inset: `-40px 0 -40px -${width}px`,
      extra: `bsc-wings-${pose} 0.26s steps(1) infinite`
    }
  }
  return [make(WINGS_UP, 'up'), make(WINGS_DOWN, 'down')]
}

const SHEETS: Record<Exclude<Weather, 'off'>, (many: number, blur: boolean) => Sheets> = {
  snow: snowSheets,
  rain: rainSheets,
  fog: fogSheets,
  embers: emberSheets,
  petals: petalSheets,
  bats: batSheets
}

function weatherCss({ weather, amount, motionBlur }: Atmosphere): string {
  if (weather === 'off') return ''
  const [back, front] = SHEETS[weather](amount === 'heavy' ? 3 : 1, motionBlur)
  const css = `${sheet('before', back)}\n${sheet('after', front)}`
  return weather === 'bats' ? `${WING_BEATS}\n${css}` : css
}

/** For SoundCloud's page: blood hangs from its header, weather falls over everything. */
export function pageAtmosphereCss(air: Atmosphere): string {
  const drips = bloodOn('html body #app header.header', '100%', 0.8, air)
  return [air.blood ? `${BLOOD_MOTION}\n${drips}` : '', weatherCss(air)]
    .filter(Boolean)
    .join('\n')
}

/** For one of our own views. The bar is too short for either, and the menu for weather. */
export function chromeAtmosphereCss(air: Atmosphere, kind: ChromeView): string {
  const drips: Partial<Record<ChromeView, string>> = {
    // At layer -1 inside an isolated panel: over its background, behind its words and controls.
    settings: `html [data-bsc-settings-panel], html [data-bsc-onboarding] { isolation: isolate; }
${bloodOn('html :is([data-bsc-settings-panel], [data-bsc-onboarding])', '0', 0.8, air, -1)}`,
    sound: `html [data-bsc-sound] { isolation: isolate; }
html [data-bsc-sound-header] { position: relative; }
${bloodOn('html [data-bsc-sound-header]', '100%', 0.55, air, -1)}`,
    lyrics: `html [data-bsc-lyrics] { isolation: isolate; }
html [data-bsc-lyrics-header] { position: relative; }
${bloodOn('html [data-bsc-lyrics-header]', '100%', 0.55, air, -1)}`,
    menu: `html [data-bsc-drips] { display: block !important; }
${bloodOn('html [data-bsc-drips]', '0', 0.6, air)}`
  }
  const outside = kind === 'settings' || kind === 'sound' || kind === 'lyrics'
  return [
    air.blood && drips[kind] ? `${BLOOD_MOTION}\n${drips[kind]}` : '',
    outside ? weatherCss(air) : '',
    // So little of the sky fits on the pill that a light fall would hardly ever cross it.
    kind === 'pill' ? weatherCss({ ...air, amount: 'heavy' }) : ''
  ]
    .filter(Boolean)
    .join('\n')
}
