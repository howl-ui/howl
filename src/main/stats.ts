import { join } from 'node:path'
import { app } from 'electron'
import { count, emptyStats, hear, readStats, summarise, writeStats } from '@shared/stats'
import type { Hearing, Stats, StatsPeriod, StatsView } from '@shared/stats'
import { readJson, writeJson } from './json-file'
import { onNowPlayingChange } from './now-playing'

/**
 * "Your stats" (CLAUDE.md §28): counts what is heard from the now-playing clock, in
 * `<userData>/stats.json`. It never leaves this computer, and nothing is asked of SoundCloud.
 */

/** Lost at most, if the app is killed: a write a second would wear the disk for nothing. */
const SAVE_EVERY_MS = 60_000

let stats: Stats = emptyStats()
let hearing: Hearing = null
let counting = true
let saveTimer: NodeJS.Timeout | null = null

const file = (): string => join(app.getPath('userData'), 'stats.json')

/** Once, at startup. */
export function startStats(): void {
  stats = readStats(readJson(file()))
  onNowPlayingChange((track) => {
    const now = Date.now()
    const heard = hear(hearing, track, now)
    const before = hearing?.track
    hearing = heard.hearing
    if (!counting || !before || (heard.seconds === 0 && !heard.play)) return
    count(stats, before, heard.seconds, heard.play, new Date(now))
    saveTimer ??= setTimeout(save, SAVE_EVERY_MS)
  })
  app.on('will-quit', () => {
    if (saveTimer) save()
  })
}

/** "Keep count of what I play". What was counted stays until it is cleared. */
export function setCounting(on: boolean): void {
  counting = on
}

export function getStats(period: StatsPeriod): StatsView {
  return summarise(stats, period, new Date())
}

/** Forget everything counted. Answers whether the file is really empty now. */
export function clearStats(): boolean {
  stats = emptyStats()
  return save()
}

function save(): boolean {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  try {
    writeJson(file(), writeStats(stats))
    return true
  } catch (error) {
    console.error('[stats] could not save:', error)
    return false
  }
}
