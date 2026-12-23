import { moveDance, newDance } from '@shared/dance'
import type { Pose } from '@shared/dance'

/** No frame for this long means nothing is heard, and the character goes back to its own shake. */
const SILENT_AFTER_MS = 400

/**
 * The character's pose for every frame main sends a view that shows it (about 30 a second), then
 * null once they stop. Returns the unsubscribe.
 */
export function watchDance(onPose: (pose: Pose | null) => void): () => void {
  let dance = newDance()
  let last = 0
  let silent: ReturnType<typeof setTimeout> | null = null
  const stop = window.bsc.onVisualFrame((frame) => {
    const now = performance.now()
    onPose(moveDance(dance, frame.bands, (now - last) / 1000))
    last = now
    if (silent) clearTimeout(silent)
    silent = setTimeout(() => {
      dance = newDance()
      onPose(null)
    }, SILENT_AFTER_MS)
  })
  return () => {
    stop()
    if (silent) clearTimeout(silent)
  }
}
