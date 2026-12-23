import { describe, expect, it, vi } from 'vitest'
import { moveAnimations } from './by-hand'

function animation(iterations: number, currentTime: number | null = 0) {
  const pause = vi.fn()
  const effect = { getComputedTiming: () => ({ iterations }) }
  return Object.assign({ effect, currentTime, pause } as unknown as Animation, {
    paused: pause
  })
}

describe('moveAnimations', () => {
  it('holds an endless animation and moves it on by the time that passed', () => {
    const snore = animation(Infinity, 200)
    moveAnimations([snore], 1000)
    expect(snore.paused).toHaveBeenCalledTimes(1)
    expect(snore.currentTime).toBe(200)
    moveAnimations([snore], 1083)
    expect(snore.currentTime).toBe(283)
    expect(snore.paused).toHaveBeenCalledTimes(1)
  })

  it('does not move it twice as fast when two callers move it', () => {
    const shake = animation(Infinity)
    moveAnimations([shake], 1000)
    moveAnimations([shake], 1050)
    moveAnimations([shake], 1050)
    expect(shake.currentTime).toBe(50)
  })

  it('starts one that has no time yet from its beginning', () => {
    const fresh = animation(Infinity, null)
    moveAnimations([fresh], 5000)
    expect(fresh.currentTime).toBe(0)
  })

  it('leaves an animation that runs once alone', () => {
    const fade = animation(1, 40)
    moveAnimations([fade], 1000)
    expect(fade.paused).not.toHaveBeenCalled()
    expect(fade.currentTime).toBe(40)
  })
})
