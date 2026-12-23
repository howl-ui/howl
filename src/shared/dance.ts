import { bassOf, hearKick } from './blood'
import { VISUAL_BANDS } from './visualizer'

/**
 * How the character moves to the music (CLAUDE.md §27). Pure, so it is tested; lib/dancer.ts feeds
 * it what the audio engine hears and lib/Howler.svelte draws the pose.
 *
 * It listens for the same kicks that throw the blood. Hard kicks, close together, are heavy music
 * and it headbangs: every kick throws the head down, to one side then the other. Soft or rare ones
 * are a slow song, and it sways from side to side in time with them instead.
 */
export type Pose = {
  /** Degrees to lean, to the right when positive. */
  readonly turn: number
  /** How far the head is down: 0 upright, 1 at the bottom of a headbang. */
  readonly down: number
  /** How wide the mouth is open, 0 to 1. */
  readonly mouth: number
}

export type Dance = {
  bass: number
  wait: number
  /** How heavy the music is, from 0: it grows with every kick and fades between them. */
  heavy: number
  /** Seconds since the last kick, and what lies between two of them. */
  since: number
  beat: number
  /** The head on its neck: a spring that kicks push down. */
  head: number
  speed: number
  side: 1 | -1
  sway: number
  mouth: number
}

export function newDance(): Dance {
  return {
    bass: 0,
    wait: 0,
    heavy: 0,
    since: 0,
    beat: 0.8,
    head: 0,
    speed: 0,
    side: 1,
    sway: 0,
    mouth: 0
  }
}

/** About 300 Hz to 3 kHz: where voices are, and so what the mouth follows. */
const VOICE_BANDS = [Math.round(VISUAL_BANDS * 0.37), Math.round(VISUAL_BANDS * 0.73)] as const
const BANG_DEGREES = 11
const SWAY_DEGREES = 8

function voiceOf(bands: ArrayLike<number> | null): number {
  if (!bands) return 0
  const [from, to] = VOICE_BANDS
  let sum = 0
  for (let i = from; i <= to; i++) sum += bands[i] ?? 0
  return sum / (to - from + 1)
}

/** Move on by `dt` seconds. `bands` is null while nothing is heard. */
export function moveDance(dance: Dance, bands: ArrayLike<number> | null, dt: number): Pose {
  const step = Math.min(0.05, Math.max(0, dt))
  const force = hearKick(dance, bands, step)
  dance.since += step
  dance.heavy *= Math.exp(-step / 1.6)
  if (force > 0) {
    // A gap longer than two seconds is a break in the music, not its beat.
    if (dance.since < 2) dance.beat += (dance.since - dance.beat) * 0.25
    dance.since = 0
    // How far the bass stands out from the voices, not how loud it is: levels are decibels, so
    // that is the same wherever the volume slider is.
    const weight = Math.min(1, Math.max(0.3, 0.3 + (bassOf(bands) - voiceOf(bands)) * 2))
    dance.heavy = Math.min(1.2, dance.heavy + force * weight * 0.4)
    dance.side = dance.side === 1 ? -1 : 1
  }

  // From a sway to a headbang by degrees, so a chorus grows into it.
  const hard = Math.min(1, Math.max(0, (dance.heavy - 0.65) / 0.35))
  if (force > 0) dance.speed += force * hard * 26
  // Quick down, a little slower up, and never thrown back further than it stands.
  dance.speed += (-dance.head * 150 - dance.speed * 13) * step
  dance.head = Math.min(1, Math.max(-0.15, dance.head + dance.speed * step))

  // One side per beat, however fast it is: never quicker than a head sways.
  let side = Math.max(0.2, dance.beat)
  while (side < 0.7) side *= 2
  dance.sway = (dance.sway + (step * Math.PI) / side) % (Math.PI * 2)

  const open = Math.min(1, voiceOf(bands) * 1.5 + dance.head * 0.4)
  dance.mouth += (open - dance.mouth) * (1 - Math.exp(-step / 0.07))

  return {
    turn:
      Math.sin(dance.sway) * SWAY_DEGREES * (1 - hard) + dance.head * dance.side * BANG_DEGREES,
    down: Math.max(0, dance.head),
    mouth: Math.max(0, dance.mouth)
  }
}
