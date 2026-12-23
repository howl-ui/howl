import { describe, expect, it } from 'vitest'
import {
  FX_CONTROLS,
  FX_KEYS,
  FX_LIMITS,
  FX_NEUTRAL,
  FX_PRESETS,
  clampFx,
  fxActive,
  fxPitch,
  fxPreampDb,
  fxSound,
  fxSpeed,
  fxValueLabel,
  matchingPreset,
  quickPresets,
  readFxChange,
  readFxState,
  readPresetTitle,
  readSavedPresets,
  savePreset,
  stepSpeed,
  freeName,
  readShared,
  writeShared
} from './fx'

describe('reading a state', () => {
  it('is neutral for anything that is not one', () => {
    for (const raw of [null, 3, 'x', [], {}]) expect(readFxState(raw)).toEqual(FX_NEUTRAL)
  })

  it('clamps every number, and refuses what is not a number', () => {
    const read = readFxState({ speed: 9, pitch: -40, bass: NaN, echo: '50', on: 'yes' })
    expect(read).toEqual({ ...FX_NEUTRAL, speed: 2, pitch: -12 })
  })

  it('keeps values on their step without floating-point dust', () => {
    expect(clampFx('speed', 1.15)).toBe(1.15)
    expect(clampFx('speed', 0.8499999)).toBe(0.85)
    expect(clampFx('pitch', 2.3)).toBe(2.5)
  })

  it('takes only the controls a change names', () => {
    expect(readFxChange({ bass: 99, junk: 1 })).toEqual({ bass: 18 })
    expect(readFxChange({ junk: 1 })).toBeNull()
    expect(readFxChange('bass')).toBeNull()
  })
})

describe('what the engine and the player are asked for', () => {
  it('asks for nothing while neutral, so SoundCloud is left alone', () => {
    expect(fxSound(FX_NEUTRAL)).toBeNull()
    expect(fxPitch(FX_NEUTRAL)).toBe(0)
    expect(fxSpeed(FX_NEUTRAL)).toEqual({ rate: 1, keepPitch: true })
    expect(fxActive(FX_NEUTRAL)).toBe(false)
  })

  it('asks for nothing while switched off, whatever the sliders say', () => {
    const off = { ...FX_NEUTRAL, on: false, bass: 12, speed: 1.5, pitch: 3, keepPitch: false }
    expect(fxSound(off)).toBeNull()
    expect(fxPitch(off)).toBe(0)
    expect(fxSpeed(off)).toEqual({ rate: 1, keepPitch: true })
    expect(fxActive(off)).toBe(false)
  })

  it('does not start the engine for a slider that only shapes its neighbour', () => {
    const shaped = { ...FX_NEUTRAL, bassFrequency: 60, reverbSize: 5, echoTime: 100 }
    expect(fxSound(shaped)).toBeNull()
  })

  it('does not start the engine for speed or pitch alone: neither is an effect in the chain', () => {
    const state = { ...FX_NEUTRAL, speed: 1.5, pitch: 2 }
    expect(fxSound(state)).toBeNull()
    expect(fxActive(state)).toBe(true)
  })

  it('takes less off than a bass boost adds, so the boost is heard', () => {
    const sound = fxSound({ ...FX_NEUTRAL, bass: 10 })
    expect(sound && fxPreampDb(sound)).toBe(-3)
  })
})

describe('presets', () => {
  it('are valid states, each different, each with its own id', () => {
    for (const { state } of FX_PRESETS) expect(readFxState(state)).toEqual(state)
    expect(new Set(FX_PRESETS.map((p) => p.id)).size).toBe(FX_PRESETS.length)
    for (const { id, state } of FX_PRESETS) expect(matchingPreset(state, FX_PRESETS)).toBe(id)
  })

  it('all change something, except Normal', () => {
    for (const { id, state } of FX_PRESETS) expect(fxActive(state)).toBe(id !== 'normal')
  })

  it('stop matching once a slider moves, and still match while switched off', () => {
    const bass = FX_PRESETS[1]!.state
    expect(matchingPreset({ ...bass, on: false }, FX_PRESETS)).toBe('bass')
    expect(matchingPreset({ ...bass, treble: 1 }, FX_PRESETS)).toBeNull()
    // The pitch switch changes nothing at normal speed.
    expect(matchingPreset({ ...bass, keepPitch: false }, FX_PRESETS)).toBe('bass')
  })

  it('saves under a name, replaces the same name, and stops when full', () => {
    const one = savePreset([], 'Car', { ...FX_NEUTRAL, bass: 5, on: false })!
    expect(one).toEqual([{ id: 'my-1', name: 'Car', state: { ...FX_NEUTRAL, bass: 5 } }])
    const again = savePreset(one, 'car', { ...FX_NEUTRAL, bass: 9 })!
    expect(again).toHaveLength(1)
    expect(again[0]).toMatchObject({ id: 'my-1', name: 'car', state: { bass: 9 } })

    let many = one
    for (let i = 0; i < FX_LIMITS.maxSaved - 1; i++)
      many = savePreset(many, `P${i}`, FX_NEUTRAL)!
    expect(new Set(many.map((p) => p.id)).size).toBe(FX_LIMITS.maxSaved)
    expect(savePreset(many, 'One more', FX_NEUTRAL)).toBeNull()
  })

  it('reads back what it saved, and drops what is not a preset', () => {
    const saved = savePreset([], 'Car', { ...FX_NEUTRAL, bass: 5 })!
    const stored: unknown = JSON.parse(JSON.stringify(saved))
    expect(readSavedPresets(stored)).toEqual(saved)
    expect(
      readSavedPresets([{ id: 'normal', name: 'x' }, 4, { id: 'my-1', name: ' ' }])
    ).toEqual([])
    expect(readSavedPresets({})).toEqual([])
  })

  it('cleans a name', () => {
    expect(readPresetTitle('  late \n night  ')).toBe('late night')
    expect(readPresetTitle('   ')).toBeNull()
    expect(readPresetTitle('x'.repeat(99))).toHaveLength(FX_LIMITS.maxName)
  })
})

describe('sharing', () => {
  it('carries every control and any name there and back', () => {
    let state = { ...FX_NEUTRAL, keepPitch: false }
    for (const key of FX_KEYS) state = { ...state, [key]: FX_CONTROLS[key].max }
    for (const name of ['Car', 'dröm; 夜 🩸, 1;2'])
      expect(readShared(writeShared(name, state))).toEqual({ name, state })
    expect(readShared(writeShared('Plain', FX_NEUTRAL))?.state).toEqual(FX_NEUTRAL)
  })

  it('refuses what is cut short, altered or something else', () => {
    const text = writeShared('Car', { ...FX_NEUTRAL, bass: 6 })
    expect(readShared(text.slice(0, -1))).toBeNull()
    expect(readShared(text.replace('ba6', 'ba9'))).toBeNull()
    expect(readShared('')).toBeNull()
    expect(readShared('hello')).toBeNull()
  })

  it('finds a free name beside the user’s own', () => {
    const saved = savePreset([], 'Car', FX_NEUTRAL)!
    const names = (own: typeof saved): string[] => quickPresets(own).map((one) => one.name)
    // The bass card has five: Normal, the user's newest, then the built-in ones.
    expect(names([])).toEqual(FX_PRESETS.slice(0, 5).map((one) => one.name))
    const two = savePreset(saved, 'Bus', FX_NEUTRAL)!
    expect(names(two)).toEqual(['Normal', 'Bus', 'Car', 'Bass boost', 'Heavy bass'])
    expect(freeName(saved, 'Bus')).toBe('Bus')
    expect(freeName(saved, 'car')).toBe('car 2')
  })
})

describe('words and steps', () => {
  it('prints every control', () => {
    expect(fxValueLabel('speed', 0.85)).toBe('0.85×')
    expect(fxValueLabel('pitch', -2)).toBe('−2 st')
    expect(fxValueLabel('bass', 8)).toBe('+8 dB')
    for (const key of FX_KEYS) {
      expect(fxValueLabel(key, FX_CONTROLS[key].neutral)).not.toBe('')
    }
  })

  it('steps speed by twentieths, through 1x, and stops at the ends', () => {
    expect(stepSpeed(1, 1)).toBe(1.05)
    expect(stepSpeed(1, -1)).toBe(0.95)
    expect(stepSpeed(1.03, -1)).toBe(1)
    expect(stepSpeed(0.98, 1)).toBe(1)
    expect(stepSpeed(1.15, 1)).toBe(1.2)
    expect(stepSpeed(2, 1)).toBe(2)
    expect(stepSpeed(0.5, -1)).toBe(0.5)
  })
})
