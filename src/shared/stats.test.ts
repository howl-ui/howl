import { describe, expect, it } from 'vitest'
import type { NowPlaying } from './now-playing'
import {
  count,
  emptyStats,
  hear,
  isLate,
  listeningWords,
  readStats,
  summarise,
  writeStats
} from './stats'
import type { Hearing } from './stats'

const track = (change: Partial<NowPlaying> = {}): NowPlaying => ({
  title: 'Song',
  artist: 'Artist',
  url: 'https://soundcloud.com/a/song',
  artwork: '',
  elapsed: 0,
  duration: 200,
  playing: true,
  liked: false,
  ...change
})

/** Now-playing once a second, as SoundCloud's clock sends it. */
function listen(from: Hearing, song: NowPlaying, seconds: number, start: number) {
  let hearing = from
  let heard = 0
  let plays = 0
  for (let s = 0; s <= seconds; s++) {
    const next = hear(hearing, { ...song, elapsed: song.elapsed + s }, start + s * 1000)
    hearing = next.hearing
    heard += next.seconds
    if (next.play) plays++
  }
  return { hearing, heard, plays, end: start + seconds * 1000 }
}

describe('what counts as heard', () => {
  it('adds the seconds a song plays, and one play after thirty of them', () => {
    const short = listen(null, track(), 29, 0)
    expect(short).toMatchObject({ heard: 29, plays: 0 })
    expect(listen(null, track(), 120, 0)).toMatchObject({ heard: 120, plays: 1 })
  })

  it('takes half of a song shorter than a minute as a play', () => {
    expect(listen(null, track({ duration: 20 }), 9, 0).plays).toBe(0)
    expect(listen(null, track({ duration: 20 }), 11, 0).plays).toBe(1)
  })

  it('counts nothing while paused, and no more than a moment for a gap', () => {
    const paused = listen(null, track({ playing: false }), 60, 0)
    expect(paused).toMatchObject({ heard: 0, plays: 0 })
    // The computer slept for an hour with the song on.
    const { hearing } = hear(null, track(), 0)
    expect(hear(hearing, track({ elapsed: 1 }), 3_600_000).seconds).toBe(5)
  })

  it('gives the last seconds to the song that was playing, and starts the next from nothing', () => {
    const first = listen(null, track(), 40, 0)
    const next = hear(first.hearing, track({ url: 'https://soundcloud.com/a/two' }), 41_000)
    expect(next.seconds).toBe(1)
    expect(next.hearing).toMatchObject({ heard: 0, counted: false })
  })

  it('counts a repeat as another play, but not a jump along the song', () => {
    const first = listen(null, track(), 60, 0)
    const again = listen(first.hearing, track({ elapsed: 0 }), 40, first.end + 1000)
    expect(again.plays).toBe(1)
    const jumped = listen(first.hearing, track({ elapsed: 150 }), 40, first.end + 1000)
    expect(jumped.plays).toBe(0)
  })
})

describe('what the page shows', () => {
  const stats = emptyStats()
  const night = new Date(2026, 11, 23, 23, 30)
  const noon = new Date(2026, 10, 2, 12)
  const lastYear = new Date(2025, 5, 1, 12)
  const two = track({ url: 'https://soundcloud.com/b/two', title: 'Two', artist: 'ARTIST' })
  count(stats, track(), 100, true, night)
  count(stats, two, 300, true, noon)
  count(stats, track(), 1000, true, lastYear)

  it('keeps the month, the year and all time apart', () => {
    const now = new Date(2026, 11, 24)
    expect(summarise(stats, 'month', now)).toMatchObject({ seconds: 100, plays: 1, songs: 1 })
    expect(summarise(stats, 'year', now)).toMatchObject({ seconds: 400, plays: 2, songs: 2 })
    expect(summarise(stats, 'all', now)).toMatchObject({ seconds: 1400, plays: 3, songs: 2 })
  })

  it('ranks by time heard, with one artist however the name is typed', () => {
    const view = summarise(stats, 'year', night)
    expect(view.topSongs.map((song) => song.title)).toEqual(['Two', 'Song'])
    expect(view.topArtists).toEqual([{ name: 'Artist', seconds: 400, plays: 2 }])
  })

  it('says what was heard late at night, by the clock here', () => {
    expect(summarise(stats, 'year', night).late).toMatchObject({
      seconds: 100,
      song: { title: 'Song' }
    })
    expect(summarise(stats, 'year', night).hours[23]).toBe(100)
    expect([22, 23, 0, 4, 5].map(isLate)).toEqual([false, true, true, true, false])
  })

  it('comes back from its file as it was', () => {
    const back = readStats(JSON.parse(JSON.stringify(writeStats(stats))))
    expect(back).toEqual(stats)
  })

  it('reads whatever is left of a broken file', () => {
    for (const raw of [null, 3, [], { songs: 'x', months: { a: 1 } }, { since: 5 }]) {
      expect(readStats(raw)).toEqual(emptyStats())
    }
    const bent = readStats({
      since: '2026-12-01',
      songs: [['k', 'Song', 'A', ''], ['no title']],
      months: [
        [
          '2026-12',
          {
            hours: [1, -4, 'x'],
            songs: [
              ['k', 5, 1, NaN],
              ['gone', 9]
            ]
          }
        ],
        ['../x', {}]
      ]
    })
    expect(bent.since).toBe('2026-12-01')
    expect(bent.months.size).toBe(1)
    expect(bent.months.get('2026-12')?.hours.slice(0, 3)).toEqual([1, 0, 0])
    expect([...(bent.months.get('2026-12')?.songs ?? [])]).toEqual([
      ['k', { seconds: 5, plays: 1, late: 0 }]
    ])
  })
})

it('says how long in words', () => {
  expect(listeningWords(20)).toBe('Less than a minute')
  expect(listeningWords(60)).toBe('1 min')
  expect(listeningWords(3600)).toBe('1 hr')
  expect(listeningWords(45_600)).toBe('12 hr 40 min')
})
