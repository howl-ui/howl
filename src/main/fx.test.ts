import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FX_NEUTRAL } from '@shared/fx'

const mocks = vi.hoisted(() => ({
  folder: '',
  quit: null as (() => void) | null,
  nowPlaying: null as ((track: unknown) => void) | null,
  audio: { state: 'off', message: '' },
  speed: 'off',
  setAudioFx: vi.fn(),
  setSpeed: vi.fn(),
  lookAgain: vi.fn(),
  setPresenceSpeed: vi.fn(),
  copied: ''
}))

vi.mock('electron', () => ({
  clipboard: {
    writeText: (text: string) => {
      mocks.copied = text
    }
  },
  app: {
    getPath: () => mocks.folder,
    on: (_event: string, listener: () => void) => {
      mocks.quit = listener
    }
  }
}))
vi.mock('./audio', () => ({
  setAudioFx: mocks.setAudioFx,
  getAudioStatus: () => mocks.audio,
  onAudioStatusChange: vi.fn()
}))
vi.mock('./speed', () => ({
  setSpeed: mocks.setSpeed,
  lookAgain: mocks.lookAgain,
  getSpeedStatus: () => mocks.speed,
  onSpeedStatusChange: vi.fn()
}))
vi.mock('./loop', () => ({
  getLoop: () => null,
  loopFailed: () => false,
  onLoopChange: vi.fn(),
  replanLoop: vi.fn(),
  startLoop: vi.fn()
}))
vi.mock('./sleep-timer', () => ({
  getSleep: () => null,
  onSleepChange: vi.fn(),
  setSleepRate: vi.fn(),
  startSleepTimer: vi.fn()
}))
vi.mock('./presence', () => ({ setPresenceSpeed: mocks.setPresenceSpeed }))
vi.mock('./now-playing', () => ({
  onNowPlayingChange: (listener: (track: unknown) => void) => {
    mocks.nowPlaying = listener
  }
}))

const file = () => join(mocks.folder, 'fx.json')

async function load(safeMode = false) {
  vi.resetModules()
  const fx = await import('./fx')
  fx.startFx({ safeMode })
  return fx
}

beforeEach(() => {
  mocks.folder = mkdtempSync(join(tmpdir(), 'fx-test-'))
  mocks.audio = { state: 'off', message: '' }
  mocks.speed = 'off'
  vi.clearAllMocks()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the Sound panel’s state', () => {
  it('asks for nothing on a new profile', async () => {
    await load()
    expect(mocks.setAudioFx).toHaveBeenLastCalledWith(null, 0)
    expect(mocks.setSpeed).toHaveBeenLastCalledWith({ rate: 1, keepPitch: true })
  })

  it('sends each part to who can do it, and tells the listeners', async () => {
    const fx = await load()
    const told: number[] = []
    fx.onFxChange((view) => told.push(view.state.speed))
    fx.changeFx({ bass: 6, pitch: 2, speed: 1.5 })
    expect(mocks.setAudioFx).toHaveBeenLastCalledWith(expect.objectContaining({ bass: 6 }), 2)
    expect(mocks.setSpeed).toHaveBeenLastCalledWith({ rate: 1.5, keepPitch: true })
    expect(mocks.setPresenceSpeed).toHaveBeenLastCalledWith(1.5)
    fx.applyFxPreset('nightcore')
    expect(told).toEqual([1.5, 1.25])
  })

  it('goes silent when switched off and comes back as it was', async () => {
    const fx = await load()
    fx.changeFx({ bass: 6 })
    fx.toggleFx()
    expect(mocks.setAudioFx).toHaveBeenLastCalledWith(null, 0)
    fx.toggleFx()
    expect(mocks.setAudioFx).toHaveBeenLastCalledWith(expect.objectContaining({ bass: 6 }), 0)
    // A slider moved while it is off is meant to be heard.
    fx.toggleFx()
    fx.changeFx({ bass: 7 })
    expect(fx.getFxView().state).toMatchObject({ on: true, bass: 7 })
  })

  it('is the same after a restart, presets included', async () => {
    const first = await load()
    first.changeFx({ bass: 6 })
    expect(first.saveFxPreset('Car')).toBe('')
    first.changeFx({ bass: 9 })
    vi.advanceTimersByTime(400)
    const second = await load()
    expect(second.getFxView()).toMatchObject({
      state: { bass: 9 },
      saved: [{ id: 'my-1', name: 'Car', state: { bass: 6 } }]
    })
    second.removeFxPreset('my-1')
    // Quitting before the delay is up still saves.
    mocks.quit?.()
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toMatchObject({ presets: [] })
  })

  it('starts neutral when the file is broken', async () => {
    writeFileSync(file(), '{"state":{"bass":"loud"},"presets":7')
    const fx = await load()
    expect(fx.getFxView()).toEqual({
      state: FX_NEUTRAL,
      saved: [],
      problem: '',
      song: null,
      loop: null,
      sleep: null
    })
  })

  it('gives a song a sound of its own, and every other song the usual one', async () => {
    const first = await load()
    const one = { url: 'one', title: 'One', artist: 'x', playing: true, elapsed: 1 }
    first.changeFx({ bass: 4 })
    mocks.nowPlaying?.(one)
    first.rememberForSong(true)
    first.changeFx({ speed: 0.8 })
    expect(first.getFxView()).toMatchObject({
      state: { bass: 4, speed: 0.8 },
      song: { title: 'One', remembered: true }
    })
    mocks.nowPlaying?.({ ...one, url: 'two', title: 'Two' })
    expect(first.getFxView()).toMatchObject({
      state: { bass: 4, speed: 1 },
      song: { title: 'Two', remembered: false }
    })
    expect(mocks.setSpeed).toHaveBeenLastCalledWith({ rate: 1, keepPitch: true })
    vi.advanceTimersByTime(400)

    const second = await load()
    expect(second.getFxView().state).toMatchObject({ bass: 4, speed: 1 })
    mocks.nowPlaying?.({ ...one, playing: false })
    expect(second.getFxView().state.speed).toBe(0.8)
    second.rememberForSong(false)
    expect(second.getFxView()).toMatchObject({
      state: { bass: 4, speed: 1 },
      song: { remembered: false }
    })
  })

  it('shares a sound as a code, and takes one with words round it', async () => {
    const fx = await load()
    fx.applyFxPreset('slowed')
    const code = fx.shareFx()
    expect(code).toMatch(/^HOWL-[\w-]+$/)
    expect(mocks.copied).toBe(code)
    fx.applyFxPreset('normal')
    expect(fx.redeemFx(`try this: ${code} :)`)).toBe('')
    expect(fx.getFxView()).toMatchObject({
      state: { speed: 0.85, reverb: 35, keepPitch: false },
      saved: [{ name: 'Slowed + reverb' }]
    })
    // Again: another preset, never over the first.
    expect(fx.redeemFx(code)).toBe('')
    expect(fx.getFxView().saved.map((one) => one.name)).toEqual([
      'Slowed + reverb',
      'Slowed + reverb 2'
    ])
    expect(fx.redeemFx(code.slice(0, -4))).toContain('isn’t a whole Howl code')
    expect(fx.redeemFx({})).toContain('isn’t a whole Howl code')
  })

  it('steps the speed from what is heard', async () => {
    const fx = await load()
    fx.nudgeSpeed(1)
    expect(fx.getFxView().state.speed).toBe(1.05)
    fx.toggleFx()
    fx.nudgeSpeed(-1)
    expect(fx.getFxView().state).toMatchObject({ on: true, speed: 0.95 })
  })

  it('turns the bass from what is heard, and stops at its ends', async () => {
    const fx = await load()
    fx.nudgeBass(-1)
    expect(fx.getFxView().state.bass).toBe(0)
    fx.nudgeBass(1)
    fx.nudgeBass(1)
    expect(fx.getFxView().state.bass).toBe(2)
    fx.toggleFx()
    fx.nudgeBass(1)
    expect(fx.getFxView().state).toMatchObject({ on: true, bass: 1 })
  })

  it('looks for the player again on a new track, not on a clock tick', async () => {
    await load()
    const track = { url: 'a', title: 't', artist: 'x', playing: true, elapsed: 1 }
    mocks.nowPlaying?.(track)
    mocks.nowPlaying?.({ ...track, elapsed: 2 })
    expect(mocks.lookAgain).toHaveBeenCalledTimes(1)
    mocks.nowPlaying?.({ ...track, url: 'b' })
    expect(mocks.lookAgain).toHaveBeenCalledTimes(2)
  })

  it('says why something asked for is not happening, and only then', async () => {
    const fx = await load()
    mocks.audio = { state: 'stopped', message: 'No sound reached it.' }
    expect(fx.getFxView().problem).toBe('')
    fx.changeFx({ bass: 6 })
    expect(fx.getFxView().problem).toBe('No sound reached it.')
    mocks.speed = 'failed'
    fx.changeFx({ bass: 0, speed: 1.5 })
    expect(fx.getFxView().problem).toContain('Couldn’t reach SoundCloud’s player')
  })

  it('leaves the speed alone in safe mode, and says so', async () => {
    const fx = await load(true)
    fx.changeFx({ speed: 1.5 })
    expect(mocks.setSpeed).toHaveBeenLastCalledWith({ rate: 1, keepPitch: true })
    expect(fx.getFxView().problem).toContain('safe mode')
  })
})
