/**
 * The mini player and the pill (main/mini-player.ts): their sizes, where they go, and what they may
 * ask.
 */

export const MINI_SIZE = { width: 200, height: 200 } as const
export const PILL_SIZE = { width: 248, height: 40 } as const
/** How wide the pill is while the song has timed lyrics: two rows hold nearly every line. */
export const PILL_LYRICS_WIDTH = 360
/** Between it and the edge of the screen it starts in. */
const MARGIN = 16
/** Between the pill and the top of the screen. */
const PILL_MARGIN = 8

type Box = { x: number; y: number; width: number; height: number }
type Size = { readonly width: number; readonly height: number }

/** Where something was last put, while that is still wholly on a screen, else null. */
function kept(x: unknown, y: unknown, size: Size, screens: readonly Box[]): Box | null {
  if (typeof x !== 'number' || typeof y !== 'number') return null
  const seen = screens.some(
    (screen) =>
      x >= screen.x &&
      y >= screen.y &&
      x + size.width <= screen.x + screen.width &&
      y + size.height <= screen.y + screen.height
  )
  return seen ? { x: Math.round(x), y: Math.round(y), ...size } : null
}

/**
 * Where it opens: where it was last put, while that is still wholly on a screen, else the bottom
 * right corner of `home`, just above the taskbar.
 */
export function placeMini(x: unknown, y: unknown, screens: readonly Box[], home: Box): Box {
  return (
    kept(x, y, MINI_SIZE, screens) ?? {
      x: Math.round(home.x + home.width - MINI_SIZE.width - MARGIN),
      y: Math.round(home.y + home.height - MINI_SIZE.height - MARGIN),
      ...MINI_SIZE
    }
  )
}

/** The same for the pill, which starts in the middle of the top of `home`. */
export function placePill(x: unknown, y: unknown, screens: readonly Box[], home: Box): Box {
  return (
    kept(x, y, PILL_SIZE, screens) ?? {
      x: Math.round(home.x + (home.width - PILL_SIZE.width) / 2),
      y: Math.round(home.y + PILL_MARGIN),
      ...PILL_SIZE
    }
  )
}

type At = { readonly x: number; readonly y: number }

/**
 * The pill at a width, from where it stands at its own (`home`): it grows from its middle, and is
 * pushed back onto the screen it is on where that would hang over an edge.
 */
export function pillAt(home: At, width: number, screen: Box): Box {
  const x = home.x - (width - PILL_SIZE.width) / 2
  const last = Math.max(screen.x, screen.x + screen.width - width)
  return { ...PILL_SIZE, width, x: Math.min(last, Math.max(screen.x, x)), y: home.y }
}

/** The way back, once it was dragged at that width. */
export function pillHome(at: At, width: number): { x: number; y: number } {
  return { x: at.x + (width - PILL_SIZE.width) / 2, y: at.y }
}

/** The pill's dots: columns from bass to treble, each this many high. */
export const DOT_ROWS = 2
/** Where each column's bands end, of VISUAL_BANDS: bass, low, middle and high. */
const DOT_COLUMNS = [10, 24, 42, 64] as const

/** A column quieter than this at its loudest is left looking quiet. */
const QUIETEST_PEAK = 0.2
/** What is left of a column's loudest after each frame: about a third is gone in a second. */
const PEAK_KEPT = 0.985

/** How loud each column is, 0 to 1. */
export function dotColumns(bands: ArrayLike<number>): number[] {
  return DOT_COLUMNS.map((end, i) => {
    let loudest = 0
    for (let b = DOT_COLUMNS[i - 1] ?? 0; b < end; b++)
      loudest = Math.max(loudest, bands[b] ?? 0)
    return Math.min(1, loudest)
  })
}

/** The loudest each column has been lately, a little less with every frame. */
export function dotPeaks(columns: readonly number[], before: readonly number[]): number[] {
  return columns.map((level, i) => Math.max(level, (before[i] ?? 0) * PEAK_KEPT, QUIETEST_PEAK))
}

/**
 * How lit each dot is, 0 to 1, the top row first, as they are laid out. A column fills upward, all
 * of it at its own loudest lately: with SoundCloud's volume low, the dots hardly lit (2026-12-23).
 */
export function pillDots(columns: readonly number[], peaks: readonly number[]): number[] {
  const row = (from: number): number[] =>
    columns.map((level, i) =>
      Math.min(1, Math.max(0, (level / (peaks[i] ?? 1)) * DOT_ROWS - from))
    )
  return [...row(1), ...row(0)]
}

/** How far one drag message moves it, in whole pixels, or null for anything else. */
export function readMiniMove(x: unknown, y: unknown): { x: number; y: number } | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null
  const by = { x: x as number, y: y as number }
  return Math.abs(by.x) <= 10_000 && Math.abs(by.y) <= 10_000 ? by : null
}

/** Where the pill's line was let go, in seconds, kept inside the song; null for anything else. */
export function readSeek(value: unknown, duration: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  // Short of the very end: put there, the player can stop without going on to the next song.
  return duration > 1 ? Math.min(value, duration - 1) : null
}

export const MINI_ACTIONS = ['open', 'close'] as const
export type MiniAction = (typeof MINI_ACTIONS)[number]

export function isMiniAction(value: unknown): value is MiniAction {
  return MINI_ACTIONS.some((action) => action === value)
}

/** Where Howl's volume is: 0 to 1, and whether it is muted. Null while it has no sound yet. */
export type VolumeNow = { level: number; muted: boolean } | null
