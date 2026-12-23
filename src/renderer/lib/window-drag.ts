/**
 * Dragging a small window of ours by its page (the mini player and the pill). Not with a drag region:
 * Windows keeps the pointer from the page there, and then nothing could appear on pointing. A press
 * that does not move is a click. Spread the result on the button it is dragged by.
 */
export function windowDrag(onClick: () => void) {
  let held: { x: number; y: number } | null = null
  let dragged = false
  const letGo = (): void => {
    held = null
  }
  return {
    onpointerdown(event: PointerEvent & { currentTarget: HTMLElement }): void {
      if (event.button !== 0) return
      held = { x: event.screenX, y: event.screenY }
      dragged = false
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onpointermove(event: PointerEvent): void {
      if (!held) return
      const x = Math.round(event.screenX - held.x)
      const y = Math.round(event.screenY - held.y)
      if ((!dragged && Math.hypot(x, y) < 4) || (x === 0 && y === 0)) return
      dragged = true
      held = { x: held.x + x, y: held.y + y }
      window.bsc.miniMove(x, y)
    },
    onpointerup: letGo,
    onpointercancel: letGo,
    onclick(): void {
      if (!dragged) onClick()
      dragged = false
    }
  }
}
