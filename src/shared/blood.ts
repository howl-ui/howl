import { VISUAL_BANDS } from './visualizer'

/**
 * The Visualizer's "Blood" (CLAUDE.md §22): how it moves. Pure, so it is tested; renderer/lib/blood.ts
 * draws what is here as one liquid.
 *
 * Every strand of blood is a spring: its place in the music (bass in the middle, treble at the
 * sides) sets how far it reaches, and a kick throws all of them, the middle ones most, so they
 * overshoot and settle as something heavy does. A hard enough kick tears drops off their ends.
 *
 * Lengths are in units of the canvas's height, places across it from 0 to 1, times in seconds.
 * Everything points away from the edge the blood is on: down from the top of a room, or up out of
 * the pool above the player (`rising`), where gravity then brings the drops back.
 */

export const STRANDS = 28
export const DROPS = 20

type Strand = {
  x: number
  width: number
  rest: number
  reach: number
  at: number
  speed: number
}
type Drop = { x: number; y: number; vx: number; vy: number; size: number }

export type BloodState = KickEar & {
  readonly rising: boolean
  strands: Strand[]
  drops: Drop[]
  /** How hard the last kick still shakes everything, 1 falling to 0. */
  kick: number
}

/** 40 to 120 Hz: the kick drum and the bass line under it. */
const BASS_BANDS = [3, 14] as const
const KICK_ABOVE = 0.07
const KICK_GAP_S = 0.16

/** Fixed places that look scattered: the same room every time. */
export function newBlood(rising: boolean): BloodState {
  let seed = 7331
  const next = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647
  const strands = Array.from({ length: STRANDS }, (_, i): Strand => {
    const long = next() ** 1.8
    return {
      x: (i + 0.2 + next() * 0.6) / STRANDS,
      width: 0.55 + next() * 0.5 + long * 0.55,
      rest: rising ? 0.05 + long * 0.08 : 0.03 + long * 0.13,
      reach: (rising ? 0.34 : 0.2) + long * (rising ? 0.4 : 0.26),
      at: 0,
      speed: 0
    }
  })
  return { rising, strands, drops: [], bass: 0, wait: 0, kick: 0 }
}

/** The level a strand follows: bass in the middle of the room, treble towards both sides. */
function levelAt(bands: ArrayLike<number>, x: number): number {
  const out = Math.abs(x - 0.5) * 2
  const band = 3 + out * (VISUAL_BANDS * 0.62)
  const low = Math.floor(band)
  const share = band - low
  return (bands[low] ?? 0) * (1 - share) + (bands[low + 1] ?? 0) * share
}

/** What `hearKick` remembers between frames. */
export type KickEar = {
  /** The bass a moment ago, which a kick stands out from. */
  bass: number
  /** Seconds until the next kick can be heard as one. */
  wait: number
}

/** How loud the bass is now, 0 to 1. */
export function bassOf(bands: ArrayLike<number> | null): number {
  let bass = 0
  const [from, to] = BASS_BANDS
  if (bands) for (let i = from; i <= to; i++) bass = Math.max(bass, bands[i] ?? 0)
  return bass
}

/** Listen to one frame, `step` seconds after the last: how hard a kick it is, 0 for none. */
export function hearKick(ear: KickEar, bands: ArrayLike<number> | null, step: number): number {
  const bass = bassOf(bands)
  ear.wait = Math.max(0, ear.wait - step)
  const jump = bass - ear.bass
  const kicked = jump > KICK_ABOVE && bass > 0.35 && ear.wait === 0
  ear.bass += (bass - ear.bass) * (1 - Math.exp(-step / (jump > 0 ? 0.09 : 0.16)))
  if (!kicked) return 0
  ear.wait = KICK_GAP_S
  return Math.min(1, 0.45 + jump * 2.2)
}

/** Move everything on by `dt` seconds. `bands` is null while nothing is heard. */
export function moveBlood(
  blood: BloodState,
  bands: ArrayLike<number> | null,
  dt: number,
  random: () => number = Math.random
): void {
  const step = Math.min(0.05, Math.max(0, dt))
  const force = hearKick(blood, bands, step)
  blood.kick = Math.max(blood.kick * Math.exp(-step / 0.18), force)

  for (const strand of blood.strands) {
    const middle = 1 - Math.abs(strand.x - 0.5) * 1.3
    if (force > 0) strand.speed += force * middle * strand.reach * 7.5
    const level = bands ? levelAt(bands, strand.x) : 0
    const goal = strand.rest + strand.reach * level ** 1.6 * 0.75
    // A stiff spring, loosely damped: one overshoot, then still.
    strand.speed += ((goal - strand.at) * 190 - strand.speed * 13) * step
    strand.at = Math.max(0.005, strand.at + strand.speed * step)

    const tears = force > 0.55 && middle > 0.35 && random() < force * 0.4
    if (tears && blood.drops.length < DROPS) {
      const throwUp = blood.rising ? 1.5 + random() * 1.5 * force : 0.15 + random() * 0.3
      blood.drops.push({
        x: strand.x,
        y: strand.at,
        vx: blood.rising ? (random() - 0.5) * 0.09 : 0,
        vy: throwUp,
        size: 0.4 + random() * 0.55
      })
    }
  }

  const gravity = blood.rising ? -6 : 2.6
  for (const drop of blood.drops) {
    drop.vy += gravity * step
    drop.x += drop.vx * step
    drop.y += drop.vy * step
  }
  blood.drops = blood.drops.filter(
    (drop) => drop.y > -0.1 && drop.y < (blood.rising ? 3 : 1.15)
  )
}

/** Whether anything is still moving, so a silent room costs nothing once it has settled. */
export function bloodMoves(blood: BloodState): boolean {
  return (
    blood.drops.length > 0 ||
    blood.strands.some((s) => Math.abs(s.speed) > 0.002 || Math.abs(s.at - s.rest) > 0.002)
  )
}
