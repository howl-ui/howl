import { join } from 'node:path'
import { app, clipboard } from 'electron'
import {
  clampFx,
  freeName,
  FX_NEUTRAL,
  FX_PRESETS,
  fxPitch,
  fxSound,
  fxSpeed,
  matchingPreset,
  MAX_SONGS,
  readFxState,
  readPresetTitle,
  readSavedPresets,
  readShared,
  readSongSounds,
  savePreset,
  stepSpeed,
  writeShared
} from '@shared/fx'
import type { FxPreset, FxState, FxView, SongSounds } from '@shared/fx'
import { trackKey } from '@shared/now-playing'
import type { NowPlaying } from '@shared/now-playing'
import { getAudioStatus, onAudioStatusChange, setAudioFx } from './audio'
import { readRecord, writeJson } from './json-file'
import { getLoop, loopFailed, onLoopChange, replanLoop, startLoop } from './loop'
import { onNowPlayingChange } from './now-playing'
import { setPresenceSpeed } from './presence'
import { getSleep, onSleepChange, setSleepRate, startSleepTimer } from './sleep-timer'
import { getSpeedStatus, lookAgain, onSpeedStatusChange, setSpeed } from './speed'

/**
 * The Sound panel's state (CLAUDE.md §24): the one copy of every slider and the user's own
 * presets, kept in `<userData>/fx.json` so the sound is the same after a restart. Speed goes to
 * SoundCloud's player (main/speed.ts), everything else to the audio engine (main/audio.ts).
 *
 * A song can have a sound of its own: while it is loaded the panel shows and changes that one, and
 * the sound for everything else waits, untouched, for the next song.
 */

/** A dragged slider changes dozens of times a second; the file only needs where it stopped. */
const SAVE_DELAY_MS = 400

/** What is heard now: the loaded song's own sound, or the one for everything else. */
let state: FxState = FX_NEUTRAL
let everywhere: FxState = FX_NEUTRAL
let songs: SongSounds = new Map()
let song: { key: string; title: string } | null = null
let saved: FxPreset[] = []
let safeMode = false
let saveTimer: ReturnType<typeof setTimeout> | null = null
/** The track last seen, so a clock tick is not taken for a new one. */
let playing = ''

type Listener = (view: FxView) => void
const listeners = new Set<Listener>()

function file(): string {
  return join(app.getPath('userData'), 'fx.json')
}

/** Once, at startup, after the audio engine. Safe mode plays SoundCloud's own sound. */
export function startFx(options: { safeMode: boolean }): void {
  safeMode = options.safeMode
  const stored = readRecord(file())
  everywhere = readFxState(stored['state'])
  state = everywhere
  songs = readSongSounds(stored['songs'])
  saved = readSavedPresets(stored['presets'])

  onAudioStatusChange(tell)
  onSpeedStatusChange(tell)
  onLoopChange(tell)
  onSleepChange(tell)
  startLoop()
  startSleepTimer()
  onNowPlayingChange((track) => {
    // The song's sound first, so the player found below is given the right speed at once.
    noticeSong(track)
    const now = track?.playing ? trackKey(track) : ''
    if (now === playing) return
    playing = now
    if (now) lookAgain()
  })
  app.on('will-quit', saveNow)
  apply()
}

export function getFxView(): FxView {
  return {
    state,
    saved,
    problem: problem(),
    song: song && { title: song.title, remembered: songs.has(song.key) },
    loop: getLoop(),
    sleep: getSleep()
  }
}

function noticeSong(track: NowPlaying | null): void {
  const key = track ? trackKey(track) : null
  if (key === (song?.key ?? null)) return
  song = track && key ? { key, title: track.title } : null
  const next = (key && songs.get(key)) || everywhere
  const same = JSON.stringify(next) === JSON.stringify(state)
  state = next
  if (!same) apply()
  tell()
}

/** Keep this sound for the loaded song and nothing else, or forget it and go back. */
export function rememberForSong(on: boolean): void {
  if (!song || on === songs.has(song.key)) return
  if (on) {
    songs.set(song.key, state)
    const [oldest] = songs.keys()
    if (songs.size > MAX_SONGS && oldest !== undefined) songs.delete(oldest)
  } else {
    songs.delete(song.key)
    state = everywhere
    apply()
  }
  saveSoon()
  tell()
}

/** The sound now as a code a friend can paste, put on the clipboard as well. */
export function shareFx(): string {
  const id = matchingPreset(state, [...FX_PRESETS, ...saved])
  const name = [...FX_PRESETS, ...saved].find((one) => one.id === id)?.name
  const text = writeShared(name ?? 'Shared sound', state)
  const code = `HOWL-${Buffer.from(text, 'utf8').toString('base64url')}`
  clipboard.writeText(code)
  return code
}

/** Save and play the sound in a pasted code, words around it or not. Answers why not, or ''. */
export function redeemFx(pasted: unknown): string {
  const [, code] = (typeof pasted === 'string' ? pasted : '').match(/HOWL-([\w-]+)/i) ?? []
  const shared = code ? readShared(Buffer.from(code, 'base64url').toString('utf8')) : null
  if (!shared) return 'That isn’t a whole Howl code. Copy it again, all of it.'
  const next = savePreset(saved, freeName(saved, shared.name), shared.state)
  if (!next) return 'You have as many presets as it keeps. Remove one first.'
  saved = next
  saveSoon()
  update({ ...shared.state, on: true })
  tell()
  return ''
}

export function onFxChange(listener: Listener): void {
  listeners.add(listener)
}

/** Sliders and switches, from the panel. Moving a slider while switched off switches it on. */
export function changeFx(change: Partial<FxState>): void {
  update({ ...state, on: true, ...change })
}

export function applyFxPreset(id: string): void {
  const preset = [...FX_PRESETS, ...saved].find((one) => one.id === id)
  if (preset) update({ ...preset.state, on: true })
}

/** Keep the current sound under a name. Answers why not, or ''. */
export function saveFxPreset(rawName: unknown): string {
  const name = readPresetTitle(rawName)
  if (!name) return 'Give it a name first.'
  const next = savePreset(saved, name, state)
  if (!next) return 'That’s as many as it keeps. Remove one first.'
  saved = next
  saveSoon()
  tell()
  return ''
}

export function removeFxPreset(id: string): void {
  saved = saved.filter((one) => one.id !== id)
  saveSoon()
  tell()
}

/** The whole panel on or off, to compare with SoundCloud's own sound. */
export function toggleFx(): void {
  update({ ...state, on: !state.on })
}

export function nudgeSpeed(by: 1 | -1): void {
  // Switched off, the speed heard is 1x, whatever the slider was left at.
  update({ ...state, on: true, speed: stepSpeed(state.on ? state.speed : 1, by) })
}

/** The wheel on the player bar's button: a decibel up or down. */
export function nudgeBass(by: 1 | -1): void {
  update({ ...state, on: true, bass: clampFx('bass', (state.on ? state.bass : 0) + by) })
}

function update(next: FxState): void {
  if (JSON.stringify(next) === JSON.stringify(state)) return
  state = next
  if (song && songs.has(song.key)) songs.set(song.key, next)
  else everywhere = next
  apply()
  saveSoon()
  tell()
}

function apply(): void {
  setAudioFx(fxSound(state), fxPitch(state))
  const speed = fxSpeed(safeMode ? FX_NEUTRAL : state)
  setSpeed(speed)
  setPresenceSpeed(speed.rate)
  setSleepRate(speed.rate)
  replanLoop()
}

/** One sentence when something asked for is not happening. */
function problem(): string {
  if (loopFailed()) {
    return 'Couldn’t reach SoundCloud’s player, so nothing is looping. Play something, then try again.'
  }
  const audio = getAudioStatus()
  const shaped = fxSound(state) !== null || fxPitch(state) !== 0
  if (shaped && audio.state === 'stopped') return audio.message
  if (fxSpeed(state).rate === 1) return ''
  if (safeMode) return 'Speed is off in safe mode.'
  return getSpeedStatus() === 'failed'
    ? 'Couldn’t reach SoundCloud’s player, so the speed hasn’t changed. Try reloading SoundCloud.'
    : ''
}

function tell(): void {
  const view = getFxView()
  for (const listener of listeners) listener(view)
}

function saveSoon(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(saveNow, SAVE_DELAY_MS)
}

function saveNow(): void {
  if (!saveTimer) return
  clearTimeout(saveTimer)
  saveTimer = null
  try {
    writeJson(file(), { state: everywhere, presets: saved, songs: [...songs] })
  } catch (error) {
    console.error('[fx] could not save the sound:', error)
  }
}
