import { app } from 'electron'
import { fadeLevel, SLEEP_FADE_MS, trackEnd } from '@shared/listening'
import type { Sleep, SleepChoice } from '@shared/listening'
import type { NowPlaying } from '@shared/now-playing'
import { getNowPlaying, onNowPlayingChange } from './now-playing'
import { getVolume, pressPlayback, setVolume } from './playback'

/**
 * The sleep timer (CLAUDE.md §24): after so long, or at the end of the song, the music goes down and
 * SoundCloud is paused. The fade is our own volume in the system mixer and the pause is a media key
 * (main/playback.ts), so nothing in SoundCloud's page is touched. The volume is put back once it
 * is quiet: Windows remembers it for the app, and tomorrow must not start in silence.
 */

const STEP_MS = 400
/** How long SoundCloud has to go quiet before the volume comes back up. */
const QUIET_MS = 900

let sleep: Sleep = null
/** How fast the song runs, so its end is known. Set by main/fx.ts. */
let rate = 1
let timer: ReturnType<typeof setTimeout> | null = null
/** The volume to put back, while a fade has it down. */
let before: number | null = null
const listeners = new Set<() => void>()

export function startSleepTimer(): void {
  onNowPlayingChange(notice)
  app.on('before-quit', () => {
    setSleep(null)
  })
}

export function getSleep(): Sleep {
  return sleep
}

export function onSleepChange(listener: () => void): void {
  listeners.add(listener)
}

export function setSleepRate(next: number): void {
  rate = next
  notice(getNowPlaying())
}

/** Start it, change it, or with null stop it, the volume back where it was. */
export function setSleep(choice: SleepChoice | null): void {
  stopTimer()
  putBack()
  if (choice === null) {
    if (sleep) change(null)
    return
  }
  if (choice === 'track') {
    change({ choice, endsAt: null })
    notice(getNowPlaying())
  } else {
    change({ choice, endsAt: Date.now() + choice * 60_000 })
    wait()
  }
}

/** At the end of the song: its clock says when that is, again and again, since it can be sought. */
function notice(playing: NowPlaying | null): void {
  if (sleep?.choice !== 'track' || before !== null) return
  stopTimer()
  const endsAt = playing?.playing ? trackEnd(Date.now(), playing, rate) : null
  // The panel shows a time to the minute, so a second's difference is not news to it.
  const moved = Math.abs((endsAt ?? 0) - (sleep.endsAt ?? 0)) > 2_000
  if (moved) change({ choice: 'track', endsAt })
  else sleep = { choice: 'track', endsAt }
  if (endsAt !== null) wait()
}

function wait(): void {
  if (!sleep || sleep.endsAt === null) return
  const length = sleep.choice === 'track' ? SLEEP_FADE_MS.track : SLEEP_FADE_MS.minutes
  timer = setTimeout(() => void fade(length), Math.max(0, sleep.endsAt - length - Date.now()))
}

async function fade(length: number): Promise<void> {
  const mine = sleep
  const now = await getVolume()
  if (sleep !== mine || !mine || mine.endsAt === null) return
  const endsAt = mine.endsAt
  // Muted is quiet already, and setting a volume would unmute it.
  if (now && !now.muted) before = now.level
  const step = (): void => {
    const left = endsAt - Date.now()
    if (left <= 0) {
      finish()
      return
    }
    if (before !== null) void setVolume(before * fadeLevel(left, length))
    timer = setTimeout(step, Math.min(STEP_MS, left))
  }
  step()
}

function finish(): void {
  // Its key plays as well as pauses, so only when something plays.
  if (getNowPlaying()?.playing) pressPlayback('playPause')
  change(null)
  timer = setTimeout(putBack, QUIET_MS)
}

function putBack(): void {
  if (before === null) return
  void setVolume(before)
  before = null
}

function stopTimer(): void {
  if (timer) clearTimeout(timer)
  timer = null
}

function change(next: Sleep): void {
  sleep = next
  for (const listener of listeners) listener()
}
