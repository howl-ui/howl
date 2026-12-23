import { loopWait, markLoop, nextLoopMark } from '@shared/listening'
import type { Loop, LoopMark, PlayerNow } from '@shared/listening'
import { trackKey } from '@shared/now-playing'
import type { NowPlaying } from '@shared/now-playing'
import { getNowPlaying, onNowPlayingChange } from './now-playing'
import { askPlayer, forgetElements } from './player'

/**
 * Repeating a part of a song, from A to B (CLAUDE.md §24).
 *
 * The system's media controls cannot seek in SoundCloud, which registers no handler for it (§8), so
 * the jump back is `currentTime` on its own player, reached as speed is (main/player.ts). Between
 * jumps nothing runs in the page: the player is asked once where it is, and one timer here waits
 * for B. SoundCloud's clock, which main hears every second anyway, says when that plan no longer
 * holds: paused, sought, stalled or sped up.
 */

/** The jump takes about this long to be made, so it starts this much before B. */
const LEAD_MS = 30
/** SoundCloud's clock is whole seconds and a moment late; further off than this, something moved. */
const DRIFT_S = 1.8

let loop: Loop = null
let track = ''
let problem = false
/** Where the player was when it was last asked, and when that was. */
let asked: (PlayerNow & { at: number }) | null = null
let timer: ReturnType<typeof setTimeout> | null = null
/** Raised by every new plan, so an answer to an older question is dropped. */
let plan = 0
const listeners = new Set<() => void>()

export function startLoop(): void {
  onNowPlayingChange(notice)
}

export function getLoop(): Loop {
  return loop
}

/** True after the player could not be reached: the marks are not what they seem. */
export function loopFailed(): boolean {
  return problem
}

export function onLoopChange(listener: () => void): void {
  listeners.add(listener)
}

/** Set A, set B, or stop, at the very moment playing now. */
export async function setLoopMark(mark: LoopMark): Promise<void> {
  const playing = getNowPlaying()
  if (mark === 'off') {
    clear()
    return
  }
  if (!playing) return
  const now = await askPlayer(-1)
  if (!now) {
    fail()
    return
  }
  problem = false
  track = trackKey(playing)
  loop = markLoop(loop, mark, now.time)
  tell()
  if (loop?.b !== null) await follow(now)
}

/** The one shortcut: A, then B, then off. */
export function pressLoopKey(): void {
  void setLoopMark(nextLoopMark(loop))
}

/** The speed changed, so B comes sooner or later than planned. */
export function replanLoop(): void {
  if (loop && loop.b !== null) void follow(null)
}

function notice(playing: NowPlaying | null): void {
  if (!loop) return
  if (!playing || trackKey(playing) !== track) {
    clear()
    return
  }
  if (loop.b === null) return
  if (asked && playing.playing === !asked.paused) {
    if (asked.paused) return
    const expected = asked.time + ((Date.now() - asked.at) / 1000) * asked.rate
    if (Math.abs(playing.elapsed - expected) < DRIFT_S) return
  }
  // Another song's player, perhaps, on the same track: look for it again.
  forgetElements()
  void follow(null)
}

/** Ask where the player is, jump back if it is at B, and wait for the next time it will be. */
async function follow(known: PlayerNow | null): Promise<void> {
  const mine = ++plan
  if (timer) clearTimeout(timer)
  timer = null
  let now = known ?? (await askPlayer(-1))
  if (mine !== plan || !loop || loop.b === null) return
  if (now && (loopWait(loop.b, now) ?? Infinity) <= LEAD_MS * 2) {
    now = await askPlayer(loop.a)
    if (mine !== plan) return
  }
  asked = now ? { ...now, at: Date.now() } : null
  if (!now) {
    fail()
    return
  }
  const wait = loopWait(loop.b, now)
  if (wait !== null) timer = setTimeout(() => void follow(null), Math.max(0, wait - LEAD_MS))
}

/** The player cannot be reached. A loop that says it is on and is not would be worse than none. */
function fail(): void {
  clear()
  problem = true
  tell()
}

function clear(): void {
  plan++
  if (timer) clearTimeout(timer)
  timer = null
  asked = null
  if (!loop && !problem) return
  loop = null
  problem = false
  tell()
}

function tell(): void {
  for (const listener of listeners) listener()
}
