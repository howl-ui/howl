import type { WebContents } from 'electron'
import { NORMAL_SPEED } from '@shared/fx'
import type { FxSpeed } from '@shared/fx'
import { isDev } from './env'
import { attachPlayer, callPlayer, detachPlayer, forgetElements, letGoOfPlayer } from './player'

/**
 * Playback speed (CLAUDE.md §24): it has to change SoundCloud's own player, since a live capture of
 * its sound cannot run ahead of it (§21). main/player.ts reaches that player, and one call sets
 * `playbackRate` on it, as the speed menu of a video player does.
 *
 * Never while the speed is normal and always was: a listener who does not use it has a page nobody
 * touched. Otherwise on a change, and again when something starts playing, because a new track may
 * be a new element. Back at 1x, the player is put back as it was and left alone.
 *
 * Measured in this Electron (2026-12-22): 1.5x played at 1.48x, 0.75x at 0.77x.
 */

/** What the panel needs to know. `waiting` is normal: nothing has played since the page loaded. */
export type SpeedStatus = 'off' | 'waiting' | 'on' | 'failed'

/** A new element is made a moment after the track changes, so look again after these. */
const LOOK_AGAIN_MS = [300, 1_500]
/**
 * Runs once in the page, on the list of elements, and leaves nothing behind. The default rate is
 * set too: an element goes back to it when it is given a new track.
 */
const SET_RATE = `function (rate, keepPitch) {
  let set = 0
  for (const media of this) {
    try {
      media.preservesPitch = keepPitch
      media.defaultPlaybackRate = rate
      media.playbackRate = rate
      set++
    } catch {}
  }
  return set
}`

let wanted: FxSpeed = NORMAL_SPEED
/** Whether this document's player was given another speed, so 1x has something to put back. */
let changed = false
let dirty = false
let working = false
let lookTimers: ReturnType<typeof setTimeout>[] = []
let status: SpeedStatus = 'off'
const listeners = new Set<(status: SpeedStatus) => void>()

/** A window exists: its SoundCloud view is where the player is. */
export function attachSpeed(contents: WebContents): void {
  attachPlayer(contents)
  contents.on('media-started-playing', lookAgain)
  // A new document's player is at normal speed.
  const forget = (): void => {
    changed = false
    if (wanted.rate !== 1) setStatus('waiting')
  }
  contents.on('did-navigate', forget)
  contents.on('render-process-gone', forget)
}

export function detachSpeed(): void {
  stopLooking()
  detachPlayer()
  changed = false
}

export function setSpeed(speed: FxSpeed): void {
  if (speed.rate === wanted.rate && speed.keepPitch === wanted.keepPitch) return
  wanted = speed
  apply()
}

/** Another track, or the same one started: there may be a new element to set. */
export function lookAgain(): void {
  if (wanted.rate === 1 && !changed) return
  stopLooking()
  const look = (): void => {
    forgetElements()
    apply()
  }
  look()
  lookTimers = LOOK_AGAIN_MS.map((ms) => setTimeout(look, ms))
}

export function getSpeedStatus(): SpeedStatus {
  return status
}

export function onSpeedStatusChange(listener: (status: SpeedStatus) => void): void {
  listeners.add(listener)
}

/** One change at a time, always ending on the newest: a dragged slider asks dozens of times. */
function apply(): void {
  dirty = true
  if (!working) void work()
}

async function work(): Promise<void> {
  working = true
  while (dirty) {
    dirty = false
    await setOnce()
  }
  working = false
}

async function setOnce(): Promise<void> {
  const speed = wanted
  if (speed.rate === 1 && !changed) {
    setStatus('off')
    return
  }
  try {
    const answer = await callPlayer(SET_RATE, [speed.rate, speed.keepPitch])
    if (answer === null) return
    const set = typeof answer === 'number' && answer > 0
    if (speed.rate === 1) {
      changed = false
      letGoOfPlayer()
      setStatus('off')
    } else {
      if (set) changed = true
      setStatus(set ? 'on' : 'waiting')
    }
  } catch (error) {
    // A page load in the middle of it also lands here; the new page's player asks again.
    if (isDev) console.warn('[speed] could not set the speed:', error)
    setStatus(speed.rate === 1 ? 'off' : 'failed')
  }
}

function stopLooking(): void {
  for (const timer of lookTimers) clearTimeout(timer)
  lookTimers = []
}

function setStatus(next: SpeedStatus): void {
  if (next === status) return
  status = next
  if (isDev) console.log(`[speed] ${next}${next === 'on' ? ` at ${wanted.rate}x` : ''}`)
  for (const listener of listeners) listener(next)
}
