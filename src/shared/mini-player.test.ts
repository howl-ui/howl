import { describe, expect, it } from 'vitest'
import {
  dotColumns,
  dotPeaks,
  isMiniAction,
  MINI_SIZE,
  PILL_LYRICS_WIDTH,
  PILL_SIZE,
  pillAt,
  pillDots,
  pillHome,
  placeMini,
  placePill,
  readMiniMove,
  readSeek
} from './mini-player'

const home = { x: 0, y: 0, width: 1920, height: 1040 }
const second = { x: 1920, y: 0, width: 1280, height: 984 }

describe('where the mini player opens', () => {
  it('starts in the bottom right corner, above the taskbar', () => {
    const box = placeMini(undefined, undefined, [home], home)
    expect(box).toEqual({
      x: 1920 - MINI_SIZE.width - 16,
      y: 1040 - MINI_SIZE.height - 16,
      ...MINI_SIZE
    })
  })

  it('goes back to where it was left, on whichever screen that is', () => {
    expect(placeMini(2000, 300, [home, second], home)).toMatchObject({ x: 2000, y: 300 })
  })

  it('never opens where it cannot be seen: that screen is gone, or it hung over an edge', () => {
    const corner = placeMini(undefined, undefined, [home], home)
    expect(placeMini(2000, 300, [home], home)).toEqual(corner)
    expect(placeMini(1800, 300, [home], home)).toEqual(corner)
    expect(placeMini('12', null, [home], home)).toEqual(corner)
  })
})

describe('the pill', () => {
  const home = { x: 1920, y: 0, width: 1600, height: 860 }

  it('starts in the middle of the top of the screen Howl is on', () => {
    expect(placePill(undefined, undefined, [home], home)).toEqual({
      x: 1920 + (1600 - PILL_SIZE.width) / 2,
      y: 8,
      ...PILL_SIZE
    })
  })

  it('comes back where it was left, unless that screen is gone', () => {
    expect(placePill(2000, 300, [home], home)).toEqual({ x: 2000, y: 300, ...PILL_SIZE })
    expect(placePill(10, 300, [home], home).y).toBe(8)
  })

  it('fills each column of dots from the bottom, by its own part of the sound', () => {
    const full = [1, 1, 1, 1]
    expect(pillDots(dotColumns(new Array(64).fill(0)), full)).toEqual(new Array(8).fill(0))
    expect(pillDots(dotColumns(new Array(64).fill(1)), full)).toEqual(new Array(8).fill(1))
    const bass = Array.from({ length: 64 }, (_, band) => (band < 10 ? 0.75 : 0))
    expect(pillDots(dotColumns(bass), full)).toEqual([0.5, 0, 0, 0, 1, 0, 0, 0])
    // Fewer bands than expected read as silence, never as NaN.
    expect(pillDots(dotColumns([]), dotPeaks([0, 0, 0, 0], []))).toEqual(new Array(8).fill(0))
  })

  it('lights a quiet song as fully as a loud one, but not near silence', () => {
    const quiet = [0.3, 0.3, 0.3, 0.3]
    expect(pillDots(quiet, dotPeaks(quiet, []))).toEqual(new Array(8).fill(1))
    const hush = [0.02, 0.02, 0.02, 0.02]
    expect(Math.max(...pillDots(hush, dotPeaks(hush, [])))).toBeLessThan(0.25)
    // A loud moment is forgotten within a few seconds, at about 30 frames a second.
    let peaks = dotPeaks([1, 1, 1, 1], [])
    for (let frame = 0; frame < 90; frame++) peaks = dotPeaks(quiet, peaks)
    expect(peaks).toEqual(quiet)
  })

  it('grows from its middle for lyrics, stays on the screen, and goes back to its place', () => {
    const wide = PILL_LYRICS_WIDTH
    const middle = placePill(undefined, undefined, [home], home)
    const grown = pillAt(middle, wide, home)
    expect(grown.x + wide / 2).toBe(middle.x + PILL_SIZE.width / 2)
    expect(pillHome(grown, wide)).toEqual({ x: middle.x, y: middle.y })
    expect(pillAt({ x: 1920, y: 8 }, wide, home).x).toBe(1920)
    expect(pillAt({ x: 1920 + 1600 - 248, y: 8 }, wide, home).x).toBe(1920 + 1600 - wide)
    expect(pillAt(middle, PILL_SIZE.width, home)).toEqual(middle)
  })
})

it('takes a drag only in whole pixels, and only so far', () => {
  expect(readMiniMove(-12, 7)).toEqual({ x: -12, y: 7 })
  for (const [x, y] of [
    [0.5, 1],
    [NaN, 1],
    ['3', 1],
    [1, undefined],
    [50_000, 0]
  ]) {
    expect(readMiniMove(x, y)).toBeNull()
  }
})

it('goes along the song only to a moment inside it', () => {
  expect(readSeek(60, 200)).toBe(60)
  // The very end would stop the player there rather than go on to the next song.
  expect(readSeek(200, 200)).toBe(199)
  for (const bad of [-1, NaN, Infinity, '60', undefined]) expect(readSeek(bad, 200)).toBeNull()
  expect(readSeek(10, 0)).toBeNull()
})

it('takes only the two things the mini player may ask of its window', () => {
  expect(isMiniAction('open')).toBe(true)
  expect(isMiniAction('close')).toBe(true)
  expect(isMiniAction('quit')).toBe(false)
  expect(isMiniAction(undefined)).toBe(false)
})
