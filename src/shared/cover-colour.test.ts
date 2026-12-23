import { describe, expect, it } from 'vitest'
import {
  BLOOD_RED,
  coverChromeCss,
  coverColours,
  hueRotate,
  readRgb,
  saturate
} from './cover-colour'
import { contrast, fromHsl, toHsl } from './showcase'
import type { Rgb } from './showcase'

const HUES = Array.from({ length: 36 }, (_, i) => i / 36)
const rgb = (css: string): Rgb => {
  const [r = 0, g = 0, b = 0] = (css.match(/\d+/g) ?? []).map(Number)
  return { r, g, b }
}
const hex = (value: string): Rgb => ({
  r: parseInt(value.slice(1, 3), 16),
  g: parseInt(value.slice(3, 5), 16),
  b: parseInt(value.slice(5, 7), 16)
})
/** How far apart two hues are, round the wheel. */
const apart = (a: number, b: number): number => {
  const d = Math.abs(a - b)
  return Math.min(d, 1 - d)
}

describe('colours from the cover art', () => {
  it('gives an accent that shows on every surface of ours, with white marks on it', () => {
    for (const hue of HUES) {
      for (const [s, l] of [
        [0.4, 0.2],
        [0.5, 0.5],
        [1, 0.85]
      ] as const) {
        const colours = coverColours(fromHsl(hue, s, l))
        if (!colours) throw new Error(`no colour for hue ${hue}`)
        const accent = rgb(colours.accent)
        for (const surface of [
          '#ffffff',
          '#f2f2f2',
          '#121212',
          '#1c1c1c',
          '#0e1112',
          '#171b1d'
        ])
          expect(contrast(accent, hex(surface)), `${hue} on ${surface}`).toBeGreaterThanOrEqual(
            3
          )
        expect(apart(toHsl(accent).h, hue)).toBeLessThan(0.02)
      }
    }
  })

  it('leaves a black and white sleeve red', () => {
    expect(coverColours({ r: 20, g: 20, b: 20 })).toBeNull()
    expect(coverColours({ r: 200, g: 196, b: 190 })).toBeNull()
  })

  it('turns the red blood pictures into the same hue as the blood it draws', () => {
    for (const hue of HUES) {
      const colours = coverColours(fromHsl(hue, 0.9, 0.5))
      if (!colours) throw new Error('no colour')
      const [turn = 0, saturation = 1, brightness = 1] = (
        colours.bloodFilter.match(/[\d.]+/g) ?? []
      ).map(Number)
      const half = { r: BLOOD_RED.r / 2, g: BLOOD_RED.g / 2, b: BLOOD_RED.b / 2 }
      const mixed = saturate(hueRotate(half, turn), saturation)
      const drawn = {
        r: mixed.r * brightness,
        g: mixed.g * brightness,
        b: mixed.b * brightness
      }
      // A pure blue is the furthest a CSS filter can miss by: a little towards violet.
      expect(apart(toHsl(drawn).h, toHsl(colours.blood).h), `${hue}`).toBeLessThan(0.07)
    }
  })

  it('writes nothing into our views while the colours are locked to red', () => {
    expect(coverChromeCss(null)).toBe('')
    expect(coverChromeCss(coverColours({ r: 20, g: 90, b: 200 }))).toContain(
      '--bsc-accent: rgb('
    )
  })

  it('takes only a colour from the view that reads the artwork', () => {
    expect(readRgb({ r: 1, g: 2.5, b: 255, more: 'x' })).toEqual({ r: 1, g: 2.5, b: 255 })
    for (const bad of [null, undefined, 'red', {}, { r: 1, g: 2 }, { r: -1, g: 0, b: 0 }])
      expect(readRgb(bad)).toBeNull()
    expect(readRgb({ r: Number.NaN, g: 0, b: 0 })).toBeNull()
  })
})
