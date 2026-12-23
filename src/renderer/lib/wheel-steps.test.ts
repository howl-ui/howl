import { expect, it } from 'vitest'
import { wheelSteps } from './wheel-steps'

function turned(...moves: number[]): number[] {
  const steps: number[] = []
  const wheel = wheelSteps((by) => steps.push(by))
  for (const deltaY of moves) wheel({ deltaY } as WheelEvent)
  return steps
}

it('takes a step for each notch of a mouse wheel, up being more', () => {
  expect(turned(-100, -100, 100)).toEqual([1, 1, -1])
})

it('adds a touchpad’s small moves up to a notch, and forgets them on turning back', () => {
  expect(turned(-20, -20, -20)).toEqual([1])
  expect(turned(-50, 50, 50)).toEqual([-1])
  expect(turned(0, 5)).toEqual([])
})
