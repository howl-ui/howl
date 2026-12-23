import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as CoverColourModule from './cover-colour'

let cover: typeof CoverColourModule
const heard = vi.fn()
const BLUE = { r: 30, g: 80, b: 210 }
const GREEN = { r: 20, g: 170, b: 60 }

beforeEach(async () => {
  vi.resetModules()
  heard.mockClear()
  cover = await import('./cover-colour')
  cover.onCoverColoursChange(heard)
  cover.setCoverColours(true)
})

describe('which cover’s colours are in force', () => {
  it('goes from one song’s straight to the next’s, with no red between', () => {
    cover.noteCoverArtwork('one')
    cover.reportCoverColour('one', BLUE)
    const blue = cover.getCoverColours()
    expect(blue).not.toBeNull()
    // A page load says nothing is playing for a moment; then another song.
    cover.noteCoverArtwork(null)
    cover.noteCoverArtwork('two')
    expect(cover.getCoverColours()).toBe(blue)
    cover.reportCoverColour('two', GREEN)
    expect(heard).toHaveBeenCalledTimes(2)
    expect(cover.getCoverColours()?.accent).not.toBe(blue?.accent)
  })

  it('ignores an answer about a song already skipped', () => {
    cover.noteCoverArtwork('one')
    cover.noteCoverArtwork('two')
    cover.reportCoverColour('one', BLUE)
    expect(cover.getCoverColours()).toBeNull()
  })

  it('is red again for a song with no artwork, or one that cannot be read', () => {
    cover.noteCoverArtwork('one')
    cover.reportCoverColour('one', BLUE)
    cover.noteCoverArtwork('')
    expect(cover.getCoverColours()).toBeNull()
    cover.noteCoverArtwork('two')
    cover.reportCoverColour('two', BLUE)
    cover.noteCoverArtwork('three')
    cover.reportCoverColour('three', null)
    expect(cover.getCoverColours()).toBeNull()
  })

  it('locks to red at once, and back to the song playing', () => {
    cover.noteCoverArtwork('one')
    cover.reportCoverColour('one', BLUE)
    cover.setCoverColours(false)
    expect(heard).toHaveBeenLastCalledWith(null)
    cover.setCoverColours(true)
    expect(cover.getCoverColours()).not.toBeNull()
  })
})
