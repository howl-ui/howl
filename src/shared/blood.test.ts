import { describe, expect, it } from 'vitest'
import { bloodMoves, DROPS, moveBlood, newBlood } from './blood'
import { VISUAL_BANDS } from './visualizer'

const FRAME = 1 / 60
const quiet = Array.from({ length: VISUAL_BANDS }, () => 0)
const kick = quiet.map((_, band) => (band >= 3 && band <= 14 ? 0.95 : 0.1))
const certain = (): number => 0

/** The longest reach near the middle, where the bass is. */
const reach = (blood: ReturnType<typeof newBlood>): number =>
  Math.max(...blood.strands.filter((s) => Math.abs(s.x - 0.5) < 0.2).map((s) => s.at))

const run = (blood: ReturnType<typeof newBlood>, bands: number[] | null, frames: number) => {
  for (let i = 0; i < frames; i++) moveBlood(blood, bands, FRAME, certain)
}

describe('the blood on the bass', () => {
  it('hangs still in silence, and stops costing anything', () => {
    const blood = newBlood(false)
    run(blood, null, 240)
    expect(bloodMoves(blood)).toBe(false)
    expect(reach(blood)).toBeGreaterThan(0.02)
  })

  it('is thrown by a kick, tears drops off, and comes back', () => {
    for (const rising of [false, true]) {
      const blood = newBlood(rising)
      run(blood, quiet, 240)
      const rest = reach(blood)
      run(blood, kick, 8)
      expect(blood.kick).toBeGreaterThan(0.2)
      expect(blood.drops.length).toBeGreaterThan(0)
      expect(reach(blood)).toBeGreaterThan(rest * 1.5)
      run(blood, null, 400)
      expect(bloodMoves(blood)).toBe(false)
      expect(reach(blood)).toBeCloseTo(rest, 2)
    }
  })

  it('hears one kick once, however long the bass holds', () => {
    const blood = newBlood(true)
    run(blood, quiet, 120)
    run(blood, kick, 90)
    expect(blood.kick).toBeLessThan(0.05)
  })

  it('stays within what the shader has room for, and finite, over a long loud song', () => {
    const blood = newBlood(true)
    for (let beat = 0; beat < 400; beat++) {
      run(blood, kick, 6)
      run(blood, quiet, 14)
      expect(blood.drops.length).toBeLessThanOrEqual(DROPS)
    }
    // A frame after the computer slept must not fling anything out of the room.
    moveBlood(blood, kick, 3600, certain)
    for (const strand of blood.strands) {
      expect(Number.isFinite(strand.at)).toBe(true)
      expect(strand.at).toBeLessThan(2)
    }
  })
})
