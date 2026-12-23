import { cleanText, trackKey } from './now-playing'
import type { NowPlaying } from './now-playing'

/**
 * "Your stats" (CLAUDE.md §28): what is counted while a song plays, how it is kept, and what the page
 * shows of it. Pure, so all of it is tested; main/stats.ts holds the one copy and its file.
 */

/** Seconds heard, times played, and the seconds of it that were late at night. */
export type Tally = { seconds: number; plays: number; late: number }
type Song = { title: string; artist: string; artwork: string }
type Month = { hours: number[]; songs: Map<string, Tally> }

export type Stats = {
  /** The day counting began, `2026-12-23`, or '' before anything was heard. */
  since: string
  songs: Map<string, Song>
  /** By month, `2026-12`, so a month and a year can be shown apart. */
  months: Map<string, Month>
}

export function emptyStats(): Stats {
  return { since: '', songs: new Map(), months: new Map() }
}

/*
 * ── Listening ─────────────────────────────────────────────────────────────────────────────
 */

/** Now-playing speaks every second while a song plays; a longer gap was a stall, or sleep. */
const MAX_GAP_S = 5
/** A play is this much of a song, or half of a shorter one. */
const PLAY_S = 30

/** The song being heard now, and how much of this play of it has been. */
export type Hearing = { track: NowPlaying; at: number; heard: number; counted: boolean } | null

/** What to add for the song that was playing until `now`, and what is being heard from here on. */
export function hear(
  before: Hearing,
  track: NowPlaying | null,
  now: number
): { hearing: Hearing; seconds: number; play: boolean } {
  let seconds = 0
  let play = false
  let kept = before
  if (before) {
    const gap = (now - before.at) / 1000
    if (before.track.playing) seconds = Math.min(MAX_GAP_S, Math.max(0, gap))
    const heard = before.heard + seconds
    const enough = Math.min(PLAY_S, before.track.duration / 2 || PLAY_S)
    play = !before.counted && heard >= enough
    kept = { ...before, heard, counted: before.counted || play }
  }
  if (!track) return { hearing: null, seconds, play }
  const same = kept !== null && trackKey(kept.track) === trackKey(track)
  // Repeated, or taken back to its start: another play of it.
  const again = same && track.elapsed < 5 && track.elapsed < kept!.track.elapsed - 5
  const hearing =
    same && !again ? { ...kept!, track, at: now } : { track, at: now, heard: 0, counted: false }
  return { hearing, seconds, play }
}

/** 11 at night to 5 in the morning. */
export function isLate(hour: number): boolean {
  return hour >= 23 || hour < 5
}

const two = (value: number): string => String(value).padStart(2, '0')
const monthOf = (at: Date): string => `${at.getFullYear()}-${two(at.getMonth() + 1)}`

/** Count it, in place: this is called every second. */
export function count(
  stats: Stats,
  track: NowPlaying,
  seconds: number,
  play: boolean,
  at: Date
): void {
  if (!stats.since) stats.since = `${monthOf(at)}-${two(at.getDate())}`
  const key = trackKey(track)
  stats.songs.set(key, { title: track.title, artist: track.artist, artwork: track.artwork })
  let month = stats.months.get(monthOf(at))
  if (!month) {
    month = { hours: Array.from({ length: 24 }, () => 0), songs: new Map() }
    stats.months.set(monthOf(at), month)
  }
  const hour = at.getHours()
  month.hours[hour] = (month.hours[hour] ?? 0) + seconds
  const tally = month.songs.get(key) ?? { seconds: 0, plays: 0, late: 0 }
  tally.seconds += seconds
  if (play) tally.plays++
  if (isLate(hour)) tally.late += seconds
  month.songs.set(key, tally)
}

/*
 * ── The file ──────────────────────────────────────────────────────────────────────────────
 */

/** A month keeps its most heard songs; nobody hears more than this many in one. */
const MAX_MONTH_SONGS = 3000

export function writeStats(stats: Stats): unknown {
  const used = new Set<string>()
  const months = [...stats.months].map(([name, month]) => {
    const songs = [...month.songs]
      .sort(([, a], [, b]) => b.seconds - a.seconds)
      .slice(0, MAX_MONTH_SONGS)
    for (const [key] of songs) used.add(key)
    const rows = songs.map(([key, one]) => [
      key,
      round(one.seconds),
      one.plays,
      round(one.late)
    ])
    return [name, { hours: month.hours.map(round), songs: rows }]
  })
  const songs = [...stats.songs]
    .filter(([key]) => used.has(key))
    .map(([key, song]) => [key, song.title, song.artist, song.artwork])
  return { since: stats.since, songs, months }
}

const round = (seconds: number): number => Math.round(seconds * 10) / 10

/** The file as it was stored, or whatever of it can be read. */
export function readStats(raw: unknown): Stats {
  const stats = emptyStats()
  if (!isRecord(raw)) return stats
  if (typeof raw['since'] === 'string' && /^\d{4}-\d\d-\d\d$/.test(raw['since'])) {
    stats.since = raw['since']
  }
  for (const row of rowsOf(raw['songs'])) {
    const [key, title, artist, artwork] = row
    if (typeof key !== 'string' || !cleanText(title, 300)) continue
    stats.songs.set(key, {
      title: cleanText(title, 300),
      artist: cleanText(artist, 200),
      artwork: typeof artwork === 'string' ? artwork : ''
    })
  }
  for (const [name, value] of rowsOf(raw['months'])) {
    if (typeof name !== 'string' || !/^\d{4}-\d\d$/.test(name) || !isRecord(value)) continue
    const hours: unknown[] = Array.isArray(value['hours']) ? value['hours'] : []
    const songs = new Map<string, Tally>()
    for (const [key, seconds, plays, late] of rowsOf(value['songs'])) {
      if (typeof key !== 'string' || !stats.songs.has(key)) continue
      songs.set(key, { seconds: amount(seconds), plays: amount(plays), late: amount(late) })
    }
    stats.months.set(name, {
      hours: Array.from({ length: 24 }, (_, hour) => amount(hours[hour])),
      songs
    })
  }
  return stats
}

function amount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function rowsOf(value: unknown): unknown[][] {
  return Array.isArray(value) ? value.filter((row): row is unknown[] => Array.isArray(row)) : []
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/*
 * ── What the page shows ───────────────────────────────────────────────────────────────────
 */

export const STATS_PERIODS = ['month', 'year', 'all'] as const
export type StatsPeriod = (typeof STATS_PERIODS)[number]

export function isStatsPeriod(value: unknown): value is StatsPeriod {
  return STATS_PERIODS.some((one) => one === value)
}

export type TopSong = Song & Tally & { key: string }
export type TopArtist = { name: string; seconds: number; plays: number }

export type StatsView = {
  since: string
  seconds: number
  plays: number
  songs: number
  artists: number
  topSongs: TopSong[]
  topArtists: TopArtist[]
  /** Seconds heard in each hour of the day, from midnight. */
  hours: number[]
  /** Late at night: how much, and the song most of it was. */
  late: { seconds: number; song: TopSong | null }
}

const TOP = 10

export function summarise(stats: Stats, period: StatsPeriod, now: Date): StatsView {
  const start =
    period === 'month' ? monthOf(now) : period === 'year' ? `${now.getFullYear()}-` : ''
  const hours = Array.from({ length: 24 }, () => 0)
  const songs = new Map<string, TopSong>()
  const artists = new Map<string, TopArtist>()
  for (const [name, month] of stats.months) {
    if (!name.startsWith(start)) continue
    month.hours.forEach((seconds, hour) => (hours[hour] = (hours[hour] ?? 0) + seconds))
    for (const [key, tally] of month.songs) {
      const song = stats.songs.get(key)
      if (!song) continue
      const all = songs.get(key) ?? { key, ...song, seconds: 0, plays: 0, late: 0 }
      all.seconds += tally.seconds
      all.plays += tally.plays
      all.late += tally.late
      songs.set(key, all)
      if (!song.artist) continue
      const id = song.artist.toLowerCase()
      const artist = artists.get(id) ?? { name: song.artist, seconds: 0, plays: 0 }
      artist.seconds += tally.seconds
      artist.plays += tally.plays
      artists.set(id, artist)
    }
  }
  const all = [...songs.values()].sort((a, b) => b.seconds - a.seconds)
  const latest = all.reduce<TopSong | null>(
    (most, song) => (song.late > (most?.late ?? 0) ? song : most),
    null
  )
  const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0)
  return {
    since: stats.since,
    seconds: sum(hours),
    plays: sum(all.map((song) => song.plays)),
    songs: all.length,
    artists: artists.size,
    topSongs: all.slice(0, TOP),
    topArtists: [...artists.values()].sort((a, b) => b.seconds - a.seconds).slice(0, TOP),
    hours,
    late: { seconds: sum(hours.filter((_, hour) => isLate(hour))), song: latest }
  }
}

/** `12 hr 40 min`, `40 min`, or less than one. */
export function listeningWords(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 1) return 'Less than a minute'
  const hours = Math.floor(minutes / 60)
  const rest = `${minutes % 60} min`
  if (hours === 0) return rest
  return minutes % 60 === 0 ? `${hours} hr` : `${hours} hr ${rest}`
}
