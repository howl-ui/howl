/**
 * The Sound panel's effects (CLAUDE.md §24): what each control is, what a preset is, and what the
 * audio engine and the speed control are told. Pure, so main, the audio view and the panel all
 * agree, and tested.
 *
 * Two different things sit behind one panel. Speed changes SoundCloud's own player
 * (main/speed.ts); everything else shapes the sound after it (main/audio.ts, renderer/audio).
 */

import type { Loop, Sleep } from './listening'

/** Every slider. Adding one is an entry here, its place in the panel, and its node in the engine. */
export const FX_CONTROLS = {
  speed: { label: 'Speed', min: 0.5, max: 2, step: 0.01, neutral: 1 },
  pitch: { label: 'Pitch', min: -12, max: 12, step: 0.5, neutral: 0 },
  bass: { label: 'Bass boost', min: 0, max: 18, step: 0.5, neutral: 0 },
  bassFrequency: { label: 'Bass reach', min: 40, max: 200, step: 5, neutral: 110 },
  treble: { label: 'Treble', min: -12, max: 12, step: 0.5, neutral: 0 },
  warmth: { label: 'Warmth', min: 0, max: 100, step: 1, neutral: 0 },
  reverb: { label: 'Reverb', min: 0, max: 100, step: 1, neutral: 0 },
  reverbSize: { label: 'Room size', min: 0.4, max: 6, step: 0.1, neutral: 2.2 },
  echo: { label: 'Echo', min: 0, max: 100, step: 1, neutral: 0 },
  echoTime: { label: 'Echo time', min: 60, max: 900, step: 10, neutral: 320 },
  spin: { label: '8D spin', min: 0, max: 100, step: 1, neutral: 0 },
  width: { label: 'Stereo width', min: 0, max: 200, step: 5, neutral: 100 },
  vocalCut: { label: 'Vocal remover', min: 0, max: 100, step: 1, neutral: 0 },
  volume: { label: 'Volume boost', min: 50, max: 300, step: 5, neutral: 100 }
} as const satisfies Record<string, FxControl>

export type FxControl = {
  readonly label: string
  readonly min: number
  readonly max: number
  readonly step: number
  /** Where it changes nothing. Double-clicking a slider goes back here. */
  readonly neutral: number
}

export type FxKey = keyof typeof FX_CONTROLS
export const FX_KEYS = Object.keys(FX_CONTROLS) as FxKey[]

/** What the panel holds: every slider, plus the two switches. */
export type FxState = {
  /** Off plays SoundCloud exactly as it is, and keeps every value for turning it back on. */
  on: boolean
  /**
   * Whether the key stays put when the speed changes. Off is a record player: slower is deeper,
   * faster is higher, which is what "slowed" and "nightcore" are.
   */
  keepPitch: boolean
} & Record<FxKey, number>

export const FX_NEUTRAL: FxState = {
  on: true,
  keepPitch: true,
  ...(Object.fromEntries(FX_KEYS.map((key) => [key, FX_CONTROLS[key].neutral])) as Record<
    FxKey,
    number
  >)
}

/** One slider's value made safe: finite, in range, on its step. */
export function clampFx(key: FxKey, value: unknown): number {
  const { min, max, step, neutral } = FX_CONTROLS[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return neutral
  const stepped = min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step
  // Steps like 0.01 leave 1.1500000000000001 behind.
  return Math.round(stepped * 1000) / 1000 || 0
}

/** A whole state from anything: a file someone edited, or a message. Missing values are neutral. */
export function readFxState(raw: unknown): FxState {
  const from = isRecord(raw) ? raw : {}
  const out: FxState = { ...FX_NEUTRAL }
  if (typeof from['on'] === 'boolean') out.on = from['on']
  if (typeof from['keepPitch'] === 'boolean') out.keepPitch = from['keepPitch']
  for (const key of FX_KEYS) out[key] = clampFx(key, from[key])
  return out
}

/** The panel's change to one or more controls. Null when nothing in it is a control. */
export function readFxChange(raw: unknown): Partial<FxState> | null {
  if (!isRecord(raw)) return null
  const out: Partial<FxState> = {}
  if (typeof raw['on'] === 'boolean') out.on = raw['on']
  if (typeof raw['keepPitch'] === 'boolean') out.keepPitch = raw['keepPitch']
  for (const key of FX_KEYS) if (key in raw) out[key] = clampFx(key, raw[key])
  return Object.keys(out).length > 0 ? out : null
}

/*
 * ── Presets ───────────────────────────────────────────────────────────────────────────────
 */

export type FxPreset = { readonly id: string; readonly name: string; readonly state: FxState }

function preset(id: string, name: string, change: Partial<FxState>): FxPreset {
  return { id, name, state: { ...FX_NEUTRAL, ...change } }
}

export const FX_PRESETS: readonly FxPreset[] = [
  preset('normal', 'Normal', {}),
  preset('bass', 'Bass boost', { bass: 8 }),
  preset('heavy-bass', 'Heavy bass', { bass: 14, bassFrequency: 90, warmth: 15 }),
  preset('slowed', 'Slowed + reverb', {
    speed: 0.85,
    keepPitch: false,
    bass: 3,
    reverb: 35,
    reverbSize: 3
  }),
  preset('nightcore', 'Nightcore', { speed: 1.25, keepPitch: false, treble: 2 }),
  preset('daycore', 'Daycore', { speed: 0.8, keepPitch: false, bass: 4 }),
  preset('8d', '8D audio', { spin: 80, reverb: 18, width: 120 }),
  preset('lofi', 'Lo-fi', {
    speed: 0.95,
    keepPitch: false,
    bass: 3,
    treble: -9,
    warmth: 45,
    reverb: 10,
    reverbSize: 1.2
  }),
  preset('hall', 'Concert hall', { reverb: 45, reverbSize: 4.5, width: 130 }),
  preset('karaoke', 'Karaoke', { vocalCut: 100 }),
  preset('loud', 'Loud', { volume: 170, bass: 4, treble: 2 })
]

/** How many presets the bass card has room for. */
const QUICK = 5

/**
 * The presets on the bass card: Normal, to go back; the last ones the user saved, which are the
 * ones they made for themselves; then the built-in ones, bass first.
 */
export function quickPresets(saved: readonly FxPreset[]): FxPreset[] {
  const own = saved.slice(-3).reverse()
  return [...FX_PRESETS.slice(0, 1), ...own, ...FX_PRESETS.slice(1)].slice(0, QUICK)
}

export const FX_LIMITS = { maxSaved: 24, maxName: 32 } as const

/** Which of `presets` the state is exactly, on or off. Null when it has been changed by hand. */
export function matchingPreset(state: FxState, presets: readonly FxPreset[]): string | null {
  const same = (one: FxPreset): boolean =>
    one.state.keepPitch === keepPitchCounts(one.state, state) &&
    FX_KEYS.every((key) => one.state[key] === state[key])
  return presets.find(same)?.id ?? null
}

/** At normal speed the pitch switch changes nothing, so it cannot tell two states apart either. */
function keepPitchCounts(wanted: FxState, state: FxState): boolean {
  return state.speed === 1 ? wanted.keepPitch : state.keepPitch
}

/** A name for a saved preset: one line, trimmed, short. Null when nothing is left. */
export function readPresetTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, FX_LIMITS.maxName).trim()
  return name || null
}

/** The user's presets from the file, dropping anything that is not one. */
export function readSavedPresets(raw: unknown): FxPreset[] {
  if (!Array.isArray(raw)) return []
  const out: FxPreset[] = []
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry['id'] !== 'string') continue
    const id = entry['id']
    const name = readPresetTitle(entry['name'])
    if (!name || !/^my-\d+$/.test(id) || out.some((one) => one.id === id)) continue
    out.push({ id, name, state: { ...readFxState(entry['state']), on: true } })
    if (out.length === FX_LIMITS.maxSaved) break
  }
  return out
}

/**
 * Save the state under a name. A name already used by one of the user's own is replaced, as saving
 * a file again would be. Null when the list is full.
 */
export function savePreset(
  saved: readonly FxPreset[],
  name: string,
  state: FxState
): FxPreset[] | null {
  const mine = { ...state, on: true }
  const at = saved.findIndex((one) => one.name.toLowerCase() === name.toLowerCase())
  if (at !== -1) {
    return saved.map((one, i) => (i === at ? { id: one.id, name, state: mine } : one))
  }
  if (saved.length >= FX_LIMITS.maxSaved) return null
  const next = 1 + Math.max(0, ...saved.map((one) => Number(one.id.slice(3))))
  return [...saved, { id: `my-${next}`, name, state: mine }]
}

/*
 * ── Sharing a sound ───────────────────────────────────────────────────────────────────────
 */

/** Each control's name in a code. Never change or reuse one: old codes must keep their sound. */
const CODE_NAMES: Record<FxKey, string> = {
  speed: 'sp',
  pitch: 'pi',
  bass: 'ba',
  bassFrequency: 'bf',
  treble: 'tr',
  warmth: 'wa',
  reverb: 're',
  reverbSize: 'rs',
  echo: 'ec',
  echoTime: 'et',
  spin: 'sn',
  width: 'wi',
  vocalCut: 'vc',
  volume: 'vo'
}

/**
 * What a code says before main writes it as letters (main/fx.ts): a check, the version, the pitch
 * switch, only the controls that are not neutral, and the name. `k7;1;0;sp0.85,ba3;Slowed`.
 */
export function writeShared(name: string, state: FxState): string {
  const values = FX_KEYS.filter((key) => state[key] !== FX_CONTROLS[key].neutral)
    .map((key) => `${CODE_NAMES[key]}${state[key]}`)
    .join(',')
  const rest = `1;${state.keepPitch ? 1 : 0};${values};${name}`
  return `${checkOf(rest)};${rest}`
}

/** The sound in a code, or null when it is not one, or not all of one. */
export function readShared(text: string): { name: string; state: FxState } | null {
  const [check, version, keepPitch, values, ...title] = text.split(';')
  const rest = text.slice((check?.length ?? 0) + 1)
  if (version !== '1' || values === undefined || check !== checkOf(rest)) return null
  const name = readPresetTitle(title.join(';'))
  if (!name) return null
  const state: FxState = { ...FX_NEUTRAL, keepPitch: keepPitch === '1' }
  for (const value of values.split(',')) {
    const key = FX_KEYS.find((one) => CODE_NAMES[one] === value.slice(0, 2))
    // A control this version does not have yet is left out rather than refusing the whole sound.
    if (key) state[key] = clampFx(key, Number(value.slice(2)))
  }
  return { name, state }
}

/** So a code with its end cut off, or a letter mistyped, is refused instead of sounding wrong. */
function checkOf(text: string): string {
  let sum = 7
  for (const letter of text) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 46_656
  return sum.toString(36)
}

/** A name none of the user's presets has: a friend's "Car" must not replace their own. */
export function freeName(saved: readonly FxPreset[], name: string): string {
  const taken = (one: string): boolean =>
    saved.some((preset) => preset.name.toLowerCase() === one.toLowerCase())
  if (!taken(name)) return name
  for (let n = 2; ; n++) {
    const next = `${name.slice(0, FX_LIMITS.maxName - 4)} ${n}`
    if (!taken(next)) return next
  }
}

/*
 * ── A sound of its own per song ───────────────────────────────────────────────────────────
 */

/** By `trackKey`. The oldest go first once there are too many. */
export type SongSounds = Map<string, FxState>
export const MAX_SONGS = 1_000

export function readSongSounds(raw: unknown): SongSounds {
  const out: SongSounds = new Map()
  if (!Array.isArray(raw)) return out
  for (const entry of raw.slice(-MAX_SONGS)) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !isRecord(entry[1])) continue
    out.set(entry[0], readFxState(entry[1]))
  }
  return out
}

/*
 * ── What the parts are told ───────────────────────────────────────────────────────────────
 */

/** What the audio view shapes: every control but speed and pitch, which go their own ways. */
export type FxSound = Readonly<
  Pick<
    FxState,
    | 'bass'
    | 'bassFrequency'
    | 'treble'
    | 'warmth'
    | 'reverb'
    | 'reverbSize'
    | 'echo'
    | 'echoTime'
    | 'spin'
    | 'width'
    | 'vocalCut'
    | 'volume'
  >
>

/**
 * The sliders that change something by themselves. Bass reach, room size and echo time only say
 * how their neighbour sounds, so moving one alone must not start the engine.
 */
const AUDIBLE: readonly FxKey[] = [
  'bass',
  'treble',
  'warmth',
  'reverb',
  'echo',
  'spin',
  'width',
  'vocalCut',
  'volume'
]

/** The sound to ask the engine for, or null when nothing audible is asked. */
export function fxSound(state: FxState): FxSound | null {
  if (!state.on || AUDIBLE.every((key) => state[key] === FX_CONTROLS[key].neutral)) return null
  const { bass, bassFrequency, treble, warmth, reverb, reverbSize } = state
  const { echo, echoTime, spin, width, vocalCut, volume } = state
  return {
    bass,
    bassFrequency,
    treble,
    warmth,
    reverb,
    reverbSize,
    echo,
    echoTime,
    spin,
    width,
    vocalCut,
    volume
  }
}

export function fxPitch(state: FxState): number {
  return state.on ? state.pitch : 0
}

export type FxSpeed = { readonly rate: number; readonly keepPitch: boolean }

export const NORMAL_SPEED: FxSpeed = { rate: 1, keepPitch: true }

/** At 1x the pitch switch means nothing, so it is the one normal speed whatever the switch says. */
export function fxSpeed(state: FxState): FxSpeed {
  return state.on && state.speed !== 1
    ? { rate: state.speed, keepPitch: state.keepPitch }
    : NORMAL_SPEED
}

/** Whether anything is being changed right now: the player-bar button shows it. */
export function fxActive(state: FxState): boolean {
  return fxSound(state) !== null || fxPitch(state) !== 0 || fxSpeed(state).rate !== 1
}

/**
 * How far to turn down before the boosts, in dB. The Equaliser takes its whole boost off, so it can
 * never be louder; that also makes a bass boost sound like everything else got quieter. Here about
 * a third comes off and the limiter at the end of the chain catches the peaks, so a boost is
 * heard as one.
 */
export function fxPreampDb(sound: FxSound): number {
  return -(sound.bass * 0.3 + Math.max(0, sound.treble) * 0.3)
}

/*
 * ── Words ─────────────────────────────────────────────────────────────────────────────────
 */

/** A slider's value as the panel prints it. */
export function fxValueLabel(key: FxKey, value: number): string {
  const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')
  switch (key) {
    case 'speed':
      return `${value.toFixed(2)}×`
    case 'pitch':
      return `${signed(value)} st`
    case 'bass':
    case 'treble':
      return `${signed(value)} dB`
    case 'bassFrequency':
      return `${value} Hz`
    case 'reverbSize':
      return `${value.toFixed(1)} s`
    case 'echoTime':
      return `${value} ms`
    default:
      return `${value}%`
  }
}

/** Everything the panel shows, in one message. */
export type FxView = {
  state: FxState
  /** The user's own presets; the built-in ones are `FX_PRESETS`. */
  saved: FxPreset[]
  /** One sentence when something asked for is not happening, else ''. */
  problem: string
  /** The track that is loaded, and whether it has a sound of its own. Null when none is. */
  song: { title: string; remembered: boolean } | null
  loop: Loop
  sleep: Sleep
}

/** What the player-bar button shows: pressed while the panel is open, marked while it changes the sound. */
export type FxShown = { open: boolean; active: boolean }

/** The next speed for a shortcut: the next twentieth up or down, so 1x is always on the way. */
export function stepSpeed(current: number, by: 1 | -1): number {
  const at = current * 20
  const next = by === 1 ? Math.floor(at + 1.001) : Math.ceil(at - 1.001)
  return clampFx('speed', next / 20)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
