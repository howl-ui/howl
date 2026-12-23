import { contrast, cssColour, fromHsl, luminance, toHsl } from './showcase'
import type { Rgb } from './showcase'

/**
 * "Colours from the cover art" (CLAUDE.md §25): what the playing track's artwork makes of Howl's
 * red. One colour goes in (`artworkColour`), and out come an accent that can be seen on every
 * surface of ours, and blood of the same hue. Pure, so it is tested.
 */
export type CoverColours = {
  /** Buttons, switches, the focus ring, what has played. */
  readonly accent: string
  /** The blood drawn in WebGL, at its brightest (lib/blood.ts). */
  readonly blood: Rgb
  /** The CSS filter that turns the red blood pictures into that colour (shared/atmosphere.ts). */
  readonly bloodFilter: string
}

/** The blood as it is drawn in the pictures and by default. */
export const BLOOD_RED: Rgb = { r: 255, g: 8, b: 13 }
/** Less colour than this and a sleeve is black and white: it keeps Howl's red. */
const LEAST_CHROMA = 0.12

const WHITE: Rgb = { r: 255, g: 255, b: 255 }
/**
 * White marks sit on the accent, and the accent sits on white in light mode and on near-black in
 * dark. At 3.5:1 against white it has 3:1 or better in all three places.
 */
const ACCENT_ON_WHITE = 3.5

/** Null for a sleeve with hardly any colour, which leaves everything red. */
export function coverColours(colour: Rgb): CoverColours | null {
  const { r, g, b } = colour
  if ((Math.max(r, g, b) - Math.min(r, g, b)) / 255 < LEAST_CHROMA) return null
  const { h, s } = toHsl(colour)

  let light = 0.7
  let accent = fromHsl(h, Math.max(0.6, s), light)
  while (contrast(WHITE, accent) < ACCENT_ON_WHITE) {
    light -= 0.01
    accent = fromHsl(h, Math.max(0.6, s), light)
  }

  // Blood is vivid whatever the sleeve; a blue is lifted, or it would be lost on a dark page.
  light = 0.5
  let blood = fromHsl(h, Math.max(0.8, s), light)
  while (luminance(blood) < 0.26 && light < 0.8) {
    light += 0.01
    blood = fromHsl(h, Math.max(0.8, s), light)
  }
  return { accent: cssColour(accent), blood, bloodFilter: filterFor(blood) }
}

/** The darkest thing in a blood picture is about half its brightest, and that is what is matched. */
const half = ({ r, g, b }: Rgb): Rgb => ({ r: r / 2, g: g / 2, b: b / 2 })

/**
 * CSS has no "make it this colour" filter, only turning, saturating and brightening, each cut off
 * at 0 and 255. So every turn is tried and the closest kept: a few hundred sums, once per song.
 */
function filterFor(target: Rgb): string {
  const from = half(BLOOD_RED)
  const to = half(target)
  let best = { error: Infinity, css: 'none' }
  for (let turn = 0; turn < 360; turn += 2) {
    const turned = hueRotate(from, turn)
    for (const saturation of [0.6, 0.8, 1]) {
      const mixed = saturate(turned, saturation)
      const top = Math.max(mixed.r, mixed.g, mixed.b)
      const brightness = Math.min(3, Math.max(to.r, to.g, to.b) / Math.max(1, top))
      const error =
        Math.abs(mixed.r * brightness - to.r) +
        Math.abs(mixed.g * brightness - to.g) +
        Math.abs(mixed.b * brightness - to.b)
      if (error < best.error) {
        best = {
          error,
          css: `hue-rotate(${turn}deg) saturate(${saturation}) brightness(${brightness.toFixed(2)})`
        }
      }
    }
  }
  return best.css
}

const cut = (value: number): number => Math.min(255, Math.max(0, value))

/** The browser's own sums for `hue-rotate()` and `saturate()` (Filter Effects, feColorMatrix). */
export function hueRotate({ r, g, b }: Rgb, degrees: number): Rgb {
  const c = Math.cos((degrees * Math.PI) / 180)
  const s = Math.sin((degrees * Math.PI) / 180)
  return {
    r: cut(
      r * (0.213 + c * 0.787 - s * 0.213) +
        g * (0.715 - c * 0.715 - s * 0.715) +
        b * (0.072 - c * 0.072 + s * 0.928)
    ),
    g: cut(
      r * (0.213 - c * 0.213 + s * 0.143) +
        g * (0.715 + c * 0.285 + s * 0.14) +
        b * (0.072 - c * 0.072 - s * 0.283)
    ),
    b: cut(
      r * (0.213 - c * 0.213 - s * 0.787) +
        g * (0.715 - c * 0.715 + s * 0.715) +
        b * (0.072 + c * 0.928 + s * 0.072)
    )
  }
}

export function saturate({ r, g, b }: Rgb, amount: number): Rgb {
  const grey = (0.213 * r + 0.715 * g + 0.072 * b) * (1 - amount)
  return { r: cut(grey + r * amount), g: cut(grey + g * amount), b: cut(grey + b * amount) }
}

/**
 * For our own views, on top of any theme's accent. Not in a contrast theme, where every colour is
 * the system's.
 */
export function coverChromeCss(colours: CoverColours | null): string {
  if (!colours) return ''
  return `@media (forced-colors: none) { html:root { --bsc-accent: ${colours.accent}; --bsc-focus: ${colours.accent}; --bsc-blood-filter: ${colours.bloodFilter}; } }`
}

/** A colour reported by the view that read the artwork, or null for none (or for nonsense). */
export function readRgb(raw: unknown): Rgb | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { r, g, b } = raw as Record<string, unknown>
  const channel = (value: unknown): value is number =>
    typeof value === 'number' && value >= 0 && value <= 255
  return channel(r) && channel(g) && channel(b) ? { r, g, b } : null
}
