/**
 * The Sound panel's loop and sleep timer (CLAUDE.md §24): what each holds, what may be asked of
 * them, and their arithmetic. Pure and tested; main/loop.ts and main/sleep-timer.ts do the work.
 */

/** The part being repeated, in seconds. B is null while only A is set; the whole is null while off. */
export type Loop = { readonly a: number; readonly b: number | null } | null

export const LOOP_MARKS = ['a', 'b', 'off'] as const
export type LoopMark = (typeof LOOP_MARKS)[number]

export function isLoopMark(value: unknown): value is LoopMark {
  return LOOP_MARKS.some((mark) => mark === value)
}

/** Shorter than this and a loop is a stutter, and the page would be asked several times a second. */
export const LOOP_MIN_S = 1

/**
 * A mark set at `time`. B before A, or too close after it, is taken as a new A: that is what
 * someone who went back to try again means.
 */
export function markLoop(loop: Loop, mark: LoopMark, time: number): Loop {
  if (mark === 'off') return null
  if (mark === 'a' || !loop || time - loop.a < LOOP_MIN_S) return { a: time, b: null }
  return { a: loop.a, b: time }
}

/** One key for all three: A, then B, then off again. */
export function nextLoopMark(loop: Loop): LoopMark {
  if (!loop) return 'a'
  return loop.b === null ? 'b' : 'off'
}

/** Where the player is, as asked of it. */
export type PlayerNow = { time: number; rate: number; paused: boolean }

export function readPlayerNow(raw: unknown): PlayerNow | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { time, rate, paused } = raw as Record<string, unknown>
  if (typeof time !== 'number' || !Number.isFinite(time) || time < 0) return null
  if (typeof rate !== 'number' || !(rate > 0) || typeof paused !== 'boolean') return null
  return { time, rate, paused }
}

/** How long until B, in milliseconds. 0 when it is there or past it; null while paused. */
export function loopWait(b: number, now: PlayerNow): number | null {
  if (now.paused) return null
  return Math.max(0, ((b - now.time) / now.rate) * 1000)
}

/*
 * ── The sleep timer ───────────────────────────────────────────────────────────────────────
 */

/** Minutes, or the end of the song that is playing. */
export const SLEEP_CHOICES = [15, 30, 45, 60, 90, 'track'] as const
export type SleepChoice = (typeof SLEEP_CHOICES)[number]

export function readSleepChoice(value: unknown): SleepChoice | null {
  return SLEEP_CHOICES.find((choice) => choice === value) ?? null
}

/** The choice made and when the music stops (ms since 1970), or null while off. */
export type Sleep = { readonly choice: SleepChoice; readonly endsAt: number | null } | null

/** The music goes down over this long before it stops: minutes give it longer than a song's end. */
export const SLEEP_FADE_MS = { minutes: 20_000, track: 6_000 } as const

/** A song is stopped this long before its end, or the next one would already have started. */
const BEFORE_THE_END_MS = 1_200

/** When the song stops at this speed, from now. Null when its length is not known. */
export function trackEnd(
  now: number,
  track: { elapsed: number; duration: number },
  rate: number
): number | null {
  if (track.duration <= 0) return null
  const left = ((track.duration - track.elapsed) / rate) * 1000
  return now + Math.max(0, left - BEFORE_THE_END_MS)
}

/** How loud, 0 to 1 of where it was, `left` ms before the end of a fade `length` ms long. */
export function fadeLevel(left: number, length: number): number {
  const share = Math.min(1, Math.max(0, left / length))
  // Loudness is heard on a curve: a straight line down sounds like nothing, then a sudden drop.
  return share * share
}

/** 1:05, and with tenths while setting a loop would need them. */
export function loopClock(seconds: number): string {
  const tenths = Math.floor(seconds * 10)
  const whole = Math.floor(tenths / 10)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}.${tenths % 10}`
}
