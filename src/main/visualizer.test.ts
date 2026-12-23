import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_VISUALIZER } from '@shared/visualizer'

/**
 * main/visualizer.ts: which look each place draws, and what the engine is asked for. Electron and
 * the engine are faked: the GPU's answer, the system's reduced motion, and `setAudioVisual`.
 */

const mocks = vi.hoisted(() => ({
  webgl: 'enabled',
  reducedMotion: false,
  setAudioVisual: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getGPUFeatureStatus: () => ({ webgl: mocks.webgl }) },
  systemPreferences: {
    getAnimationSettings: () => ({ prefersReducedMotion: mocks.reducedMotion })
  }
}))
vi.mock('./audio', () => ({ setAudioVisual: mocks.setAudioVisual }))

const visualizer = await import('./visualizer')
const config = (given: Partial<typeof NO_VISUALIZER>) => ({ ...NO_VISUALIZER, ...given })
/** What the engine was last asked: [listening, sending the channels]. */
const lastAsked = () => mocks.setAudioVisual.mock.calls.at(-1)

beforeEach(() => {
  visualizer.resetVisualizerForTests()
  mocks.webgl = 'enabled'
  mocks.reducedMotion = false
  mocks.setAudioVisual.mockClear()
})

describe('the Visualizer in main', () => {
  it('listens only while a place with a look is on screen', () => {
    visualizer.setVisualizer('visualizer', config({ showcase: 'bars', view: 'wave' }))
    expect(lastAsked()).toEqual([false, false])
    visualizer.setVisualPlaceShown('showcase', true)
    expect(lastAsked()).toEqual([true, false])
    visualizer.setVisualPlaceShown('showcase', false)
    expect(lastAsked()).toEqual([false, false])
  })

  it('asks the engine for the channels while MilkDrop is on screen, and only then', () => {
    visualizer.setVisualizer('visualizer', config({ showcase: 'milkdrop', strip: 'bars' }))
    visualizer.setVisualPlaceShown('strip', true)
    expect(lastAsked()).toEqual([true, false])
    visualizer.setVisualPlaceShown('strip', false)
    visualizer.setVisualPlaceShown('showcase', true)
    expect(lastAsked()).toEqual([true, true])
  })

  it('follows the look the view of its own draws, until it closes', () => {
    visualizer.setVisualizer('visualizer', config({ view: 'bars' }))
    visualizer.setVisualPlaceShown('view', true)
    expect(lastAsked()).toEqual([true, false])
    // Its switch, or the arrow keys, moved it to MilkDrop.
    visualizer.setVisualViewLook('milkdrop')
    expect(lastAsked()).toEqual([true, true])
    // Closed: the next one opens on the plugin's look.
    visualizer.setVisualViewLook(null)
    expect(lastAsked()).toEqual([true, false])
  })

  it('draws Bars for MilkDrop without WebGL on the graphics card, and says so', () => {
    mocks.webgl = 'unavailable_software'
    visualizer.setVisualizer('visualizer', config({ showcase: 'milkdrop', view: 'milkdrop' }))
    expect(visualizer.milkdropPossible()).toBe(false)
    expect(visualizer.getVisualizer()).toEqual(config({ showcase: 'bars', view: 'bars' }))
    visualizer.setVisualPlaceShown('showcase', true)
    expect(lastAsked()).toEqual([true, false])
    mocks.webgl = 'enabled_force'
    expect(visualizer.milkdropPossible()).toBe(true)
  })

  it('takes when MilkDrop changes preset from the first plugin by id', () => {
    visualizer.setVisualizer('zeta', config({ view: 'milkdrop', presets: 'still' }))
    expect(visualizer.getVisualizer().presets).toBe('still')
    visualizer.setVisualizer('alpha', config({ strip: 'bars', presets: 'track' }))
    expect(visualizer.getVisualizer()).toEqual(
      config({ strip: 'bars', view: 'milkdrop', presets: 'track' })
    )
  })

  it('fills the places no plugin asked for with the blood, when it moves with the bass', () => {
    visualizer.setBloodBeat(true, false)
    expect(visualizer.getVisualizer()).toEqual(
      config({ showcase: 'blood', strip: 'blood', view: 'blood', motionBlur: false })
    )
    visualizer.setVisualizer('visualizer', config({ strip: 'bars' }))
    expect(visualizer.getVisualizer()).toMatchObject({ showcase: 'blood', strip: 'bars' })
    visualizer.setVisualPlaceShown('showcase', true)
    expect(lastAsked()).toEqual([true, false])
    visualizer.setBloodBeat(false, false)
    expect(lastAsked()).toEqual([false, false])
  })

  it('keeps the blood under reduced motion, since it was asked for by name', () => {
    mocks.reducedMotion = true
    visualizer.setVisualizer('visualizer', config({ showcase: 'bars', view: 'wave' }))
    visualizer.setBloodBeat(true, true)
    expect(visualizer.getVisualizer()).toEqual(
      config({ showcase: 'blood', strip: 'blood', view: 'blood' })
    )
  })

  it('looks again once the graphics card is known, which it is not at startup', () => {
    mocks.webgl = 'disabled_off'
    visualizer.setBloodBeat(true, true)
    const heard = vi.fn()
    visualizer.onVisualizerChange(heard)
    visualizer.refreshVisualizer()
    expect(heard).not.toHaveBeenCalled()
    mocks.webgl = 'enabled'
    visualizer.refreshVisualizer()
    visualizer.refreshVisualizer()
    expect(heard).toHaveBeenCalledTimes(1)
    expect(heard).toHaveBeenLastCalledWith(expect.objectContaining({ strip: 'blood' }))
  })

  it('draws no blood without WebGL on the graphics card', () => {
    mocks.webgl = 'unavailable_software'
    visualizer.setBloodBeat(true, true)
    expect(visualizer.getVisualizer()).toEqual(NO_VISUALIZER)
  })

  it('draws nothing at all under reduced motion', () => {
    mocks.reducedMotion = true
    visualizer.setVisualizer('visualizer', config({ showcase: 'milkdrop' }))
    expect(visualizer.getVisualizer()).toEqual(NO_VISUALIZER)
    visualizer.setVisualPlaceShown('showcase', true)
    expect(lastAsked()).toEqual([false, false])
  })
})

describe('the character moving to the beat', () => {
  it('has the engine listen while it is on the rail with a song loaded, and only then', () => {
    visualizer.setCharacterBeat(true)
    expect(visualizer.characterDances()).toBe(false)
    visualizer.setCharacterShown(true)
    expect(visualizer.characterDances()).toBe(true)
    expect(lastAsked()).toEqual([true, false])
    visualizer.setCharacterShown(false)
    expect(lastAsked()).toEqual([false, false])
    visualizer.setCharacterShown(true)
    visualizer.setCharacterBeat(false)
    expect(lastAsked()).toEqual([false, false])
  })

  it('stops with the window', () => {
    visualizer.setCharacterBeat(true)
    visualizer.setCharacterShown(true)
    visualizer.forgetVisualPlaces()
    expect(lastAsked()).toEqual([false, false])
  })
})

it('tells the views the blood’s colour, whatever a plugin asked for', () => {
  const heard = vi.fn()
  visualizer.onVisualizerChange(heard)
  const blue = { r: 40, g: 60, b: 255 }
  visualizer.setBloodColour(blue)
  expect(heard).toHaveBeenLastCalledWith(expect.objectContaining({ bloodColour: blue }))
  visualizer.setBloodColour(null)
  expect(visualizer.getVisualizer().bloodColour).toBeNull()
})
