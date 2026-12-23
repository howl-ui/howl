/**
 * The wheel as steps: 1 for each notch up, -1 for each down. A touchpad sends dozens of small moves
 * where a mouse sends one, so they are added up to a notch first.
 */
const NOTCH = 60

export function wheelSteps(step: (by: 1 | -1) => void): (event: WheelEvent) => void {
  let turned = 0
  return (event) => {
    // Turned back: what was left over from the other way does not count against it.
    if (Math.sign(event.deltaY) !== Math.sign(turned)) turned = 0
    turned += event.deltaY
    if (Math.abs(turned) < NOTCH) return
    step(turned < 0 ? 1 : -1)
    turned = 0
  }
}
