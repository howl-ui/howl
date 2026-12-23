import { FX_NEUTRAL, fxPreampDb } from '@shared/fx'
import type { FxSound } from '@shared/fx'

/*
 * The Sound panel's effects as Web Audio nodes (CLAUDE.md §24), one chain, always whole:
 *
 *   input -> trim -> bass, mud cut, treble -> warmth -> mid/side (vocal remover, width)
 *         -> spin -> dry ----------------------------------> sum -> volume -> limiter -> ceiling
 *                 -> echo (a delay feeding itself, darker each time) -> sum
 *                 -> reverb (a room made of noise) -----------> sum
 *
 * Every node is there whatever the sliders say, each set to change nothing when its slider is
 * neutral, so moving a slider is only ever a parameter gliding: no rewiring, no click. The chain
 * itself is only built while something is asked (main.ts).
 *
 * BaseAudioContext, not AudioContext, so the same chain runs in an offline context to be measured.
 */

export type FxChain = {
  readonly input: AudioNode
  readonly output: AudioNode
  /** Glide to new values. */
  set(sound: FxSound): void
}

/** How long a parameter takes to get most of the way, in seconds. */
const GLIDE = 0.02
/** A new room is only made once the size slider has rested: it is up to 6 s of noise, twice. */
const ROOM_SETTLE_MS = 150
const ROOM_FADE_SECONDS = 0.15

/** One turn around the head, in seconds. */
const SPIN_SECONDS = 9

/** The vocal remover keeps the middle below this (kick, bass) and above the other (air, cymbals). */
const VOCAL_LOW_HZ = 150
const VOCAL_HIGH_HZ = 9_000

/*
 * The limiter. Chromium's compressor also turns its output up ("makeup gain"), by 0.6 of what full
 * scale would be turned down: `LIMITER_MAKEUP_DB` takes that back off, so quiet music leaves it at
 * the level it came in.
 */
const LIMITER_THRESHOLD_DB = -1.5
const LIMITER_RATIO = 20
const LIMITER_MAKEUP_DB = 0.6 * (-LIMITER_THRESHOLD_DB - -LIMITER_THRESHOLD_DB / LIMITER_RATIO)

export function createFxChain(context: BaseAudioContext, sound: FxSound): FxChain {
  const gain = (value = 1): GainNode => new GainNode(context, { gain: value })

  // Two channels from here on: a mono track would otherwise reach the splitter below as a left
  // channel with nothing on its right.
  const input = new GainNode(context, { channelCount: 2, channelCountMode: 'explicit' })

  const bass = new BiquadFilterNode(context, { type: 'lowshelf' })
  // A big shelf also lifts the low mids just above it, which is what makes a bass boost muddy.
  const mud = new BiquadFilterNode(context, { type: 'peaking', frequency: 320, Q: 0.9 })
  const treble = new BiquadFilterNode(context, { type: 'highshelf', frequency: 6_000 })

  // Warmth: drive into a soft curve, then the level taken back.
  const drive = gain()
  const curve = new WaveShaperNode(context, { curve: driveCurve(), oversample: '2x' })
  const undrive = gain()

  // Mid and side: what both speakers share, where a lead vocal sits, and what they do not.
  const split = new ChannelSplitterNode(context, { numberOfOutputs: 2 })
  const mid = gain(0.5)
  const side = gain()
  const sideLeft = gain(0.5)
  const sideRight = gain(-0.5)
  const midThrough = gain()
  const midKept = gain(0)
  const low = new BiquadFilterNode(context, {
    type: 'lowpass',
    frequency: VOCAL_LOW_HZ,
    Q: 0
  })
  const high = new BiquadFilterNode(context, {
    type: 'highpass',
    frequency: VOCAL_HIGH_HZ,
    Q: 0
  })
  const midOut = gain()
  const sideFlipped = gain(-1)
  const join = new ChannelMergerNode(context, { numberOfInputs: 2 })

  const panner = new StereoPannerNode(context)
  const turn = new OscillatorNode(context, { frequency: 1 / SPIN_SECONDS })
  const turnDepth = gain(0)

  const dry = gain()
  const sum = gain()

  const echoSend = gain(0)
  const delay = new DelayNode(context, { maxDelayTime: 1 })
  const echoTone = new BiquadFilterNode(context, { type: 'lowpass', frequency: 4_200, Q: 0 })
  const echoAgain = gain(0)

  const reverbSend = gain(0)
  // The room does not need the kick drum: without this, reverb on bass music is a rumble.
  const reverbTone = new BiquadFilterNode(context, { type: 'highpass', frequency: 180, Q: 0 })
  const reverbOut = gain()
  let room: { convolver: ConvolverNode; level: GainNode; seconds: number } | null = null
  let roomTimer: ReturnType<typeof setTimeout> | null = null

  const volume = gain()
  const limiter = new DynamicsCompressorNode(context, {
    threshold: LIMITER_THRESHOLD_DB,
    knee: 0,
    ratio: LIMITER_RATIO,
    attack: 0.002,
    release: 0.15
  })
  // Half in, and the curve drawn over twice the range, so peaks up to 6 dB over still meet a curve.
  const ceilingIn = gain(0.5 * dbToGain(-LIMITER_MAKEUP_DB))
  const ceiling = new WaveShaperNode(context, { curve: ceilingCurve() })

  input.connect(bass).connect(mud).connect(treble)
  treble.connect(drive).connect(curve).connect(undrive)

  undrive.connect(split)
  split.connect(mid, 0)
  split.connect(mid, 1)
  split.connect(sideLeft, 0)
  split.connect(sideRight, 1)
  sideLeft.connect(side)
  sideRight.connect(side)
  mid.connect(midThrough).connect(midOut)
  mid.connect(low).connect(midKept)
  mid.connect(high).connect(midKept)
  midKept.connect(midOut)
  side.connect(sideFlipped)
  midOut.connect(join, 0, 0)
  midOut.connect(join, 0, 1)
  side.connect(join, 0, 0)
  sideFlipped.connect(join, 0, 1)

  join.connect(panner)
  turn.connect(turnDepth).connect(panner.pan)
  turn.start()

  panner.connect(dry).connect(sum)
  panner.connect(echoSend).connect(delay).connect(echoTone).connect(sum)
  echoTone.connect(echoAgain).connect(delay)
  panner.connect(reverbSend).connect(reverbTone)
  reverbOut.connect(sum)

  sum.connect(volume).connect(limiter).connect(ceilingIn).connect(ceiling)

  /** Swap in a room of this length, fading the old one out under it. */
  function makeRoom(seconds: number): void {
    if (room?.seconds === seconds) return
    const convolver = new ConvolverNode(context, { buffer: roomImpulse(context, seconds) })
    const level = gain(room ? 0 : 1)
    reverbTone.connect(convolver).connect(level).connect(reverbOut)
    const old = room
    room = { convolver, level, seconds }
    if (!old) return
    const now = context.currentTime
    level.gain.setTargetAtTime(1, now, ROOM_FADE_SECONDS / 3)
    old.level.gain.setTargetAtTime(0, now, ROOM_FADE_SECONDS / 3)
    setTimeout(() => {
      reverbTone.disconnect(old.convolver)
      old.convolver.disconnect()
      old.level.disconnect()
    }, ROOM_FADE_SECONDS * 4_000)
  }

  function set(next: FxSound, first = false): void {
    const now = context.currentTime
    const to = (param: AudioParam, value: number, glide = GLIDE): void => {
      if (first) param.value = value
      else param.setTargetAtTime(value, now, glide)
    }

    to(input.gain, dbToGain(fxPreampDb(next)))
    to(bass.gain, next.bass)
    to(bass.frequency, next.bassFrequency)
    to(mud.gain, -next.bass * 0.15)
    to(treble.gain, next.treble)

    const { into, out } = driveGains(next.warmth)
    to(drive.gain, into)
    to(undrive.gain, out)

    const cut = next.vocalCut / 100
    to(midThrough.gain, 1 - cut)
    to(midKept.gain, cut)
    to(side.gain, next.width / 100)

    to(turnDepth.gain, (next.spin / 100) * 0.95)

    const echo = next.echo / 100
    to(echoSend.gain, echo * 0.7)
    to(echoAgain.gain, 0.2 + echo * 0.45)
    // Slowly, so dragging it bends the echo's pitch like tape instead of clicking.
    to(delay.delayTime, next.echoTime / 1000, 0.08)

    const reverb = next.reverb / 100
    to(reverbSend.gain, reverb * 1.4)
    to(dry.gain, 1 - reverb * 0.35)
    if (next.reverb > 0) {
      if (!room) makeRoom(next.reverbSize)
      else if (room.seconds !== next.reverbSize) {
        if (roomTimer) clearTimeout(roomTimer)
        roomTimer = setTimeout(() => {
          roomTimer = null
          makeRoom(next.reverbSize)
        }, ROOM_SETTLE_MS)
      }
    }

    to(volume.gain, next.volume / 100)
  }

  set(sound, true)
  return {
    input,
    output: ceiling,
    set: (next) => {
      set(next)
    }
  }
}

/** What the chain is given when it is only there for its shape. */
export const FX_FLAT: FxSound = FX_NEUTRAL

const DRIVE_RANGE = 4

/** tanh over ±DRIVE_RANGE, read by a shaper whose input only spans ±1. */
function driveCurve(): Float32Array<ArrayBuffer> {
  return curveOf(8_193, (x) => Math.tanh(x * DRIVE_RANGE))
}

/**
 * How hard to push into the curve, and how much to take back after. At 0 the push is so small that
 * tanh is a straight line, and the two undo each other. After, the level is matched for sound a
 * third of the way up, about where music sits, so more warmth is thicker rather than louder.
 */
function driveGains(warmth: number): { into: number; out: number } {
  const push = 0.05 + (warmth / 100) * 2.6
  return { into: push / DRIVE_RANGE, out: 0.33 / Math.tanh(push * 0.33) }
}

/** Straight up to 0.85, then bending to 0.98 and never past it. Input is halved before it. */
function ceilingCurve(): Float32Array<ArrayBuffer> {
  const knee = 0.85
  const room = 0.13
  return curveOf(8_193, (x) => {
    const level = Math.abs(x * 2)
    const out = level <= knee ? level : knee + room * Math.tanh((level - knee) / room)
    return Math.sign(x) * out
  })
}

function curveOf(points: number, f: (x: number) => number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) curve[i] = f((i / (points - 1)) * 2 - 1)
  return curve
}

/**
 * A room: noise, different in each ear, dying away to −60 dB over `seconds` and getting duller as
 * it goes, because walls take the treble out of each bounce. A few milliseconds of nothing first,
 * for the walls to be somewhere.
 */
function roomImpulse(context: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = context.sampleRate
  const gap = Math.round(rate * 0.012)
  const length = gap + Math.ceil(rate * seconds)
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: rate })
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    let held = 0
    for (let i = gap; i < length; i++) {
      const through = (i - gap) / (length - gap)
      const dull = 0.25 + 0.6 * through
      held = held * dull + (Math.random() * 2 - 1) * (1 - dull)
      samples[i] = held * 10 ** (-3 * through)
    }
  }
  return buffer
}

function dbToGain(db: number): number {
  return 10 ** (db / 20)
}
