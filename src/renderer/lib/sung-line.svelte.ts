import { lyricClock } from '@shared/lyric-clock'
import type { LyricsState } from '@shared/lyrics'
import type { NowPlaying } from '@shared/now-playing'

/**
 * The line being sung, for the mini player and the pill: main's lyrics, and a clock that follows the
 * song (CLAUDE.md §18). Empty before the first line, between lines, and without timed lyrics.
 */
export function sungLine(): {
  /** Whether the song playing has timed lyrics. */
  readonly timed: boolean
  readonly text: string
  /** Every now-playing reading goes here. */
  follow: (track: NowPlaying | null) => void
  /** Listen to main; the answer stops it. */
  start: () => () => void
} {
  let track = $state<NowPlaying | null>(null)
  let lyrics = $state<LyricsState>({ state: 'idle' })
  let current = $state(-1)
  const clock = lyricClock((index) => {
    current = index
  })

  // Only this track's lyrics: for a moment after a skip the service still holds the last one's.
  const lines = $derived(
    lyrics.state === 'synced' &&
      lyrics.track.title === track?.title &&
      lyrics.track.artist === track.artist
      ? lyrics.lines
      : null
  )

  function show(next: LyricsState): void {
    lyrics = next
    if (next.state === 'synced') clock.setLines(next.lines, next.offset)
    else clock.setLines(null, 0)
  }

  return {
    get timed() {
      return lines !== null
    },
    get text() {
      return lines?.[current]?.text ?? ''
    },
    follow(next) {
      track = next
      clock.setReading(next)
    },
    start() {
      const stop = window.bsc.onLyrics((next) => {
        show(next)
      })
      // Null while the setting is off.
      void window.bsc.getLyrics().then((next) => {
        if (next as unknown) show(next)
      })
      return () => {
        stop()
        clock.stop()
      }
    }
  }
}
