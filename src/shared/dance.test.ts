import { describe, expect, it } from 'vitest'
import { moveDance, newDance } from './dance'
import type { Pose } from './dance'
import { VISUAL_BANDS } from './visualizer'

const FPS = 30
/** `seconds` of a kick every `beat` seconds at this level, falling away between them. */
function play(beat: number, level: number, seconds: number, floor = 0.1): Pose[] {
  const dance = newDance()
  return Array.from({ length: seconds * FPS }, (_, frame) => {
    const since = (frame / FPS) % beat
    const bass = Math.max(floor, level * Math.exp(-since * 9))
    const bands = Array.from({ length: VISUAL_BANDS }, (_, i) =>
      i >= 3 && i <= 14 ? bass : 0.2
    )
    return moveDance(dance, bands, 1 / FPS)
  })
}
const deepest = (poses: Pose[]): number => Math.max(...poses.map((pose) => pose.down))
const widest = (poses: Pose[]): number => Math.max(...poses.map((pose) => Math.abs(pose.turn)))

describe('the character moving to the music', () => {
  it('headbangs to heavy bass, down on the beat and up again before the next', () => {
    const settled = play(0.5, 0.95, 10).slice(-5 * FPS)
    expect(deepest(settled)).toBeGreaterThan(0.5)
    expect(Math.min(...settled.map((pose) => pose.down))).toBeLessThan(0.1)
    // To both sides.
    expect(Math.min(...settled.map((pose) => pose.turn))).toBeLessThan(-3)
    expect(Math.max(...settled.map((pose) => pose.turn))).toBeGreaterThan(3)
  })

  it('headbangs as hard with the volume turned down', () => {
    expect(deepest(play(0.5, 0.45, 10, 0).slice(-5 * FPS))).toBeGreaterThan(0.5)
  })

  it('sways to a slow song instead', () => {
    const settled = play(1.6, 0.5, 12).slice(-6 * FPS)
    expect(deepest(settled)).toBeLessThan(0.1)
    expect(widest(settled)).toBeGreaterThan(5)
    // Smoothly: never more than a little between two frames.
    const steps = settled
      .slice(1)
      .map((pose, i) => Math.abs(pose.turn - (settled[i]?.turn ?? 0)))
    expect(Math.max(...steps)).toBeLessThan(2)
  })

  it('stays within what the rail has room for, whatever it hears', () => {
    for (const poses of [play(0.17, 1, 10, 0), play(0.5, 1, 10, 0)]) {
      expect(deepest(poses)).toBeLessThanOrEqual(1)
      expect(widest(poses)).toBeLessThanOrEqual(20)
      expect(poses.every((pose) => pose.mouth >= 0 && pose.mouth <= 1)).toBe(true)
    }
  })

  it('comes to rest upright when the sound stops', () => {
    const dance = newDance()
    const loud = Array.from({ length: VISUAL_BANDS }, () => 0.95)
    for (let i = 0; i < 60; i++) moveDance(dance, i % 15 < 4 ? loud : null, 1 / FPS)
    let pose = moveDance(dance, null, 1 / FPS)
    for (let i = 0; i < 90; i++) pose = moveDance(dance, null, 1 / FPS)
    expect(pose.down).toBeLessThan(0.01)
    expect(pose.mouth).toBeLessThan(0.01)
  })
})
