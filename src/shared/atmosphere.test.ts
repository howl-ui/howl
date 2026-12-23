import { describe, expect, it } from 'vitest'
import { chromeAtmosphereCss, pageAtmosphereCss, WEATHERS } from './atmosphere'
import type { Atmosphere } from './atmosphere'

const none: Atmosphere = { blood: false, weather: 'off', amount: 'light', motionBlur: true }
const falling = WEATHERS.filter((weather) => weather !== 'off')
const all = falling.map((weather): Atmosphere => ({
  blood: true,
  weather,
  amount: 'heavy',
  motionBlur: true
}))
const VIEWS = ['header', 'settings', 'menu', 'status', 'lyrics', 'sound', 'rail'] as const

describe('the atmosphere’s stylesheets', () => {
  it('are empty while everything is off, so nothing is added to SoundCloud’s page', () => {
    expect(pageAtmosphereCss(none)).toBe('')
    for (const view of VIEWS) expect(chromeAtmosphereCss(none, view)).toBe('')
  })

  it('never take a click: every layer lets the pointer through', () => {
    for (const air of all) {
      for (const css of [
        pageAtmosphereCss(air),
        ...VIEWS.map((v) => chromeAtmosphereCss(air, v))
      ]) {
        const layers = css.match(/::(before|after) \{/g)?.length ?? 0
        expect(css.match(/pointer-events: none !important/g)?.length ?? 0).toBe(layers)
      }
    }
  })

  it('load nothing from anywhere', () => {
    for (const air of all) {
      const css = pageAtmosphereCss(air)
      const urls = [...css.matchAll(/url\("([^"]+)"\)/g)]
      expect(urls.length, air.weather).toBeGreaterThanOrEqual(4)
      for (const [, url = ''] of urls) expect(url).toMatch(/^data:image\/(svg\+xml|png)[,;]/)
      expect(css.replace(/base64,[^"]*/g, ''), air.weather).not.toMatch(/NaN|undefined/)
    }
  })

  it('move only what the compositor can move alone', () => {
    for (const air of all) {
      const frames = pageAtmosphereCss(air).split('@keyframes').slice(1)
      expect(frames.length).toBeGreaterThanOrEqual(4)
      for (const frame of frames) {
        // Up to the next selector: a keyframe's own rules start with a percentage.
        const [block = ''] = frame.split(/\nhtml/)
        const moved = [...block.matchAll(/([a-z-]+): /g)].map((m) => m[1])
        const allowed = ['transform', 'opacity', 'animation-timing-function']
        expect(moved.length).toBeGreaterThan(0)
        expect(moved.filter((p) => !allowed.includes(p ?? ''))).toEqual([])
      }
    }
  })

  it('leave the page’s own `body::before` to the Background', () => {
    for (const air of all) expect(pageAtmosphereCss(air)).not.toMatch(/body::(before|after)/)
  })

  it('hold more when it is heavy, and look different with the motion blur', () => {
    for (const weather of falling) {
      const css = (change: Partial<Atmosphere>) =>
        pageAtmosphereCss({ ...none, weather, ...change })
      expect(css({ amount: 'heavy' }), weather).not.toBe(css({ amount: 'light' }))
      // Fog has no edges for a blur to soften.
      if (weather !== 'fog') expect(css({}), weather).not.toBe(css({ motionBlur: false }))
    }
    const blood = (motionBlur: boolean) =>
      pageAtmosphereCss({ ...none, blood: true, motionBlur })
    expect(blood(true)).not.toBe(blood(false))
  })
})
