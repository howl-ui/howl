import { describe, expect, it } from 'vitest'
import {
  fadeLevel,
  loopClock,
  loopWait,
  markLoop,
  nextLoopMark,
  readPlayerNow,
  readSleepChoice,
  trackEnd
} from './listening'

describe('the loop', () => {
  it('goes A, B, off, and takes a B that is too early as a new A', () => {
    const a = markLoop(null, 'a', 10)
    expect(a).toEqual({ a: 10, b: null })
    expect(nextLoopMark(a)).toBe('b')
    const both = markLoop(a, 'b', 14.5)
    expect(both).toEqual({ a: 10, b: 14.5 })
    expect(nextLoopMark(both)).toBe('off')
    expect(markLoop(both, 'off', 12)).toBeNull()
    expect(nextLoopMark(null)).toBe('a')
    expect(markLoop(a, 'b', 10.4)).toEqual({ a: 10.4, b: null })
    expect(markLoop(a, 'b', 3)).toEqual({ a: 3, b: null })
  })

  it('knows how long until B at any speed', () => {
    const now = { time: 10, rate: 2, paused: false }
    expect(loopWait(14, now)).toBe(2000)
    expect(loopWait(9, now)).toBe(0)
    expect(loopWait(14, { ...now, paused: true })).toBeNull()
  })

  it('believes only a real answer from the player', () => {
    expect(readPlayerNow({ time: 1, rate: 1, paused: false })).not.toBeNull()
    expect(readPlayerNow({ time: NaN, rate: 1, paused: false })).toBeNull()
    expect(readPlayerNow({ time: 1, rate: 0, paused: false })).toBeNull()
    expect(readPlayerNow(null)).toBeNull()
  })

  it('prints its marks to a tenth', () => {
    expect(loopClock(65.27)).toBe('1:05.2')
    expect(loopClock(0)).toBe('0:00.0')
  })
})

describe('the sleep timer', () => {
  it('takes only what the panel offers', () => {
    expect(readSleepChoice(30)).toBe(30)
    expect(readSleepChoice('track')).toBe('track')
    expect(readSleepChoice('30')).toBeNull()
    expect(readSleepChoice(1)).toBeNull()
  })

  it('ends just before the song does, at the speed it plays', () => {
    expect(trackEnd(0, { elapsed: 40, duration: 100 }, 1)).toBe(58_800)
    expect(trackEnd(0, { elapsed: 40, duration: 100 }, 2)).toBe(28_800)
    expect(trackEnd(0, { elapsed: 100, duration: 100 }, 1)).toBe(0)
    expect(trackEnd(0, { elapsed: 5, duration: 0 }, 1)).toBeNull()
  })

  it('fades from as loud as it was to nothing', () => {
    expect(fadeLevel(20_000, 20_000)).toBe(1)
    expect(fadeLevel(0, 20_000)).toBe(0)
    expect(fadeLevel(10_000, 20_000)).toBeCloseTo(0.25)
  })
})
