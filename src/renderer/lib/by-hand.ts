/** When each animation we took over began, so two callers moving the same one agree on its time. */
const began = new WeakMap<Animation, number>()

/** Hold every endless animation and put it where it would be at `now`. */
export function moveAnimations(animations: readonly Animation[], now: number): void {
  for (const animation of animations) {
    // A menu fading in runs once, and by itself.
    if (animation.effect?.getComputedTiming().iterations !== Infinity) continue
    let from = began.get(animation)
    if (from === undefined) {
      const at = animation.currentTime
      from = now - (typeof at === 'number' ? at : 0)
      began.set(animation, from)
      animation.pause()
    }
    animation.currentTime = now - from
  }
}

/**
 * Move the endless CSS animations in `within` by a timer, `fps` times a second. Chromium runs an
 * animation at the screen's own rate even when `steps()` changes it twice a second: on a 239 Hz
 * screen the mini player and the pill took a third of a processor core that way, minimized
 * (measured 2026-12-23). For small things only: each move draws them again on the page's thread.
 * Returns the stop.
 */
export function moveByHand(within: Document | Element, fps: number): () => void {
  let timer: ReturnType<typeof setTimeout>
  const move = (): void => {
    timer = setTimeout(move, 1000 / fps)
    if (document.hidden) return
    moveAnimations(
      within instanceof Document
        ? within.getAnimations()
        : within.getAnimations({ subtree: true }),
      performance.now()
    )
  }
  move()
  return () => {
    clearTimeout(timer)
  }
}
