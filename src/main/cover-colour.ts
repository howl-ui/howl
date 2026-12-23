import { coverColours } from '@shared/cover-colour'
import type { CoverColours } from '@shared/cover-colour'
import type { Rgb } from '@shared/showcase'

/**
 * "Colours from the cover art" (CLAUDE.md §25): which colours are in force. The rail, which is
 * always there, reads the artwork's colour (`reportCoverColour`); main never decodes a picture.
 */

let wanted = false
let artwork = ''
let current: CoverColours | null = null
let inForce: CoverColours | null = null
const listeners = new Set<(colours: CoverColours | null) => void>()

/** The colours to draw with now, or null for Howl's red. */
export function getCoverColours(): CoverColours | null {
  return inForce
}

export function onCoverColoursChange(
  listener: (colours: CoverColours | null) => void
): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The setting; off is locked to red. */
export function setCoverColours(on: boolean): void {
  wanted = on
  update()
}

/**
 * The playing track's artwork, or null while nothing is loaded. The last song's colours stay until
 * the new one's are read, so a skip goes from one to the next without a flash of red between.
 */
export function noteCoverArtwork(next: string | null): void {
  if (next === null || next === artwork) return
  artwork = next
  if (next !== '') return
  current = null
  update()
}

/** What the rail read from an artwork; null when it could not. Late answers are ignored. */
export function reportCoverColour(from: string, colour: Rgb | null): void {
  if (from !== artwork) return
  current = colour && coverColours(colour)
  update()
}

function update(): void {
  const next = wanted ? current : null
  if (next?.accent === inForce?.accent && next?.bloodFilter === inForce?.bloodFilter) return
  inForce = next
  for (const listener of listeners) listener(next)
}
