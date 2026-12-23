<script lang="ts">
  import { onMount } from 'svelte'
  import { FX_LIMITS, FX_NEUTRAL, FX_PRESETS, fxActive, matchingPreset } from '@shared/fx'
  import type { FxKey, FxPreset, FxState, FxView } from '@shared/fx'
  import { loopClock, nextLoopMark, SLEEP_CHOICES } from '@shared/listening'
  import type { Loop, Sleep, SleepChoice } from '@shared/listening'
  import Switch from '../settings/Switch.svelte'
  import FxSlider from './FxSlider.svelte'

  /*
   * The Sound panel (CLAUDE.md §24), docked at the right of SoundCloud's page like the lyrics.
   *
   * Main holds every value and does the work (src/main/fx.ts); the panel shows them and sends each
   * change. A slider moves here first and main's answer comes back a moment later, so while the
   * user is changing something, only what main alone knows is taken from its answers.
   */

  /** How long after a change of ours main's copy of the sliders may still be an older one. */
  const SETTLE_MS = 300

  let fx = $state<FxState>({ ...FX_NEUTRAL })
  let saved = $state<FxPreset[]>([])
  let problem = $state('')
  let ready = $state(false)
  /** Never yet: 0 would be "just now" to a panel younger than SETTLE_MS, which then showed Normal. */
  let changedAt = -SETTLE_MS

  let song = $state<FxView['song']>(null)
  let loop = $state<Loop>(null)
  let sleep = $state<Sleep>(null)

  let code = $state('')
  let codeNote = $state('')

  let name = $state('')
  let saveError = $state('')

  const selected = $derived(matchingPreset(fx, [...FX_PRESETS, ...saved]))
  const changed = $derived(selected !== 'normal')

  onMount(() => {
    // Subscribe first, then read, so no change can slip between the two.
    const stop = window.bsc.onFx((view) => {
      show(view)
    })
    void window.bsc.getFx().then((view) => {
      show(view)
      ready = true
    })
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') window.bsc.closeFxPane()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      stop()
      window.removeEventListener('keydown', onKey)
    }
  })

  function show(view: FxView): void {
    saved = view.saved
    problem = view.problem
    song = view.song
    loop = view.loop
    sleep = view.sleep
    if (performance.now() - changedAt > SETTLE_MS) fx = view.state
  }

  function change(next: Partial<FxState>): void {
    changedAt = performance.now()
    // As main does: a slider moved while the panel is off is meant to be heard.
    fx = { ...fx, on: true, ...next }
    window.bsc.setFx(next)
  }

  function choose(preset: FxPreset): void {
    changedAt = -SETTLE_MS
    window.bsc.applyFxPreset(preset.id)
  }

  function sleepWords(choice: SleepChoice): string {
    return choice === 'track' ? 'At the end of the song' : `In ${choice} minutes`
  }

  const stopsAt = $derived(
    sleep?.endsAt
      ? new Date(sleep.endsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : ''
  )

  function setSleep(event: Event & { currentTarget: HTMLSelectElement }): void {
    const picked = event.currentTarget.value
    window.bsc.setSleep(SLEEP_CHOICES.find((choice) => String(choice) === picked) ?? null)
  }

  async function share(): Promise<void> {
    await window.bsc.shareFx()
    codeNote = 'Copied. Send it to a friend with Howl.'
  }

  async function redeem(event: SubmitEvent): Promise<void> {
    event.preventDefault()
    changedAt = -SETTLE_MS
    const why = await window.bsc.redeemFx(code)
    codeNote = why || 'Added to your presets, and playing now.'
    if (!why) code = ''
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault()
    saveError = await window.bsc.saveFxPreset(name)
    if (!saveError) name = ''
  }
</script>

{#snippet slider(key: FxKey, detail = false)}
  <FxSlider
    name={key}
    value={fx[key]}
    {detail}
    onchange={(value: number) => change({ [key]: value })}
  />
{/snippet}

{#snippet chip(preset: FxPreset)}
  <button
    type="button"
    class="chip"
    aria-pressed={selected === preset.id}
    data-bsc-sound-preset
    onclick={() => choose(preset)}
  >
    {preset.name}
  </button>
{/snippet}

<section class="pane" data-bsc-sound aria-label="Sound">
  <header data-bsc-sound-header>
    <h1>Sound</h1>
    <Switch
      id="on"
      label="Effects"
      checked={fx.on}
      onchange={(on: boolean) => {
        change({ on })
      }}
    />
    <button
      class="close"
      type="button"
      title="Close (Esc)"
      aria-label="Close the sound panel"
      onclick={() => window.bsc.closeFxPane()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
    </button>
  </header>

  {#if ready}
    <div class="body" class:off={!fx.on} data-bsc-sound-body>
      <p class="problem" role="status">{problem}</p>

      <div class="chips" role="group" aria-label="Presets">
        {#each FX_PRESETS as preset (preset.id)}
          {@render chip(preset)}
        {/each}
      </div>

      {#if saved.length > 0}
        <h2>Your presets</h2>
        <div class="chips" role="group" aria-label="Your presets">
          {#each saved as preset (preset.id)}
            <span class="mine">
              {@render chip(preset)}
              <button
                type="button"
                class="remove"
                title={`Remove ${preset.name}`}
                aria-label={`Remove ${preset.name}`}
                onclick={() => window.bsc.removeFxPreset(preset.id)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"
                  ><path d="M7 7l10 10M17 7 7 17" /></svg
                >
              </button>
            </span>
          {/each}
        </div>
      {/if}

      <div class="toggle song">
        <label for="song">
          Only for this song
          <span>
            {song
              ? `Saves this sound for “${song.title}” and leaves every other song alone.`
              : 'Play a song first, and it can keep a sound of its own.'}
          </span>
        </label>
        <Switch
          id="song"
          checked={song?.remembered ?? false}
          disabled={!song}
          onchange={(on: boolean) => {
            changedAt = -SETTLE_MS
            window.bsc.rememberForSong(on)
          }}
        />
      </div>

      <h2>Speed and pitch</h2>
      {@render slider('speed')}
      <div class="toggle">
        <label for="keepPitch">
          Keep the pitch
          <span>Off plays like a record: slower is deeper, faster is higher.</span>
        </label>
        <Switch
          id="keepPitch"
          checked={fx.keepPitch}
          onchange={(keepPitch: boolean) => {
            change({ keepPitch })
          }}
        />
      </div>
      {@render slider('pitch')}

      <h2>Bass and tone</h2>
      {@render slider('bass')}
      {#if fx.bass > 0}{@render slider('bassFrequency', true)}{/if}
      {@render slider('treble')}
      {@render slider('warmth')}
      {@render slider('volume')}

      <h2>Space</h2>
      {@render slider('reverb')}
      {#if fx.reverb > 0}{@render slider('reverbSize', true)}{/if}
      {@render slider('echo')}
      {#if fx.echo > 0}{@render slider('echoTime', true)}{/if}
      {@render slider('spin')}
      {@render slider('width')}
      {@render slider('vocalCut')}

      <div class="always">
        <h2>Loop a part</h2>
        <div class="row" role="group" aria-label="Loop a part">
          <button
            type="button"
            class="action mark"
            aria-pressed={loop !== null}
            disabled={!song}
            onclick={() => window.bsc.markLoop('a')}
          >
            {loop ? `From ${loopClock(loop.a)}` : 'Start here'}
          </button>
          <button
            type="button"
            class="action mark"
            aria-pressed={loop !== null && loop.b !== null}
            disabled={!loop}
            onclick={() => window.bsc.markLoop('b')}
          >
            {loop && loop.b !== null ? `To ${loopClock(loop.b)}` : 'End here'}
          </button>
          <button
            type="button"
            class="action"
            disabled={!loop}
            onclick={() => window.bsc.markLoop('off')}
          >
            Stop
          </button>
        </div>
        <p class="hint">
          {nextLoopMark(loop) === 'a'
            ? 'Press each at the moment you hear it. Ctrl+L does it in turn.'
            : nextLoopMark(loop) === 'b'
              ? 'Now press End here where the part ends.'
              : 'Repeating until you stop it or the song changes.'}
        </p>

        <h2><label for="sleep">Sleep timer</label></h2>
        <select id="sleep" value={String(sleep?.choice ?? '')} onchange={setSleep}>
          <option value="">Off</option>
          {#each SLEEP_CHOICES as choice (choice)}
            <option value={String(choice)}>{sleepWords(choice)}</option>
          {/each}
        </select>
        <p class="hint">
          {stopsAt
            ? `The music fades out and stops at ${stopsAt}.`
            : 'The music fades out, then stops.'}
        </p>

        <h2>Share a sound</h2>
        <form class="share" onsubmit={redeem}>
          <button class="action" type="button" disabled={!changed} onclick={share}>
            Copy my sound
          </button>
          <input
            type="text"
            placeholder="Paste a code"
            aria-label="A friend’s code"
            spellcheck="false"
            bind:value={code}
            oninput={() => (codeNote = '')}
          />
          <button class="action" type="submit" disabled={!code.trim()}>Add</button>
        </form>
        <p class="hint" role="status">{codeNote}</p>
      </div>
    </div>
  {/if}

  <footer data-bsc-sound-footer>
    <form onsubmit={save}>
      <input
        type="text"
        placeholder="Name this sound"
        aria-label="Name for a new preset"
        maxlength={FX_LIMITS.maxName}
        spellcheck="false"
        bind:value={name}
        oninput={() => (saveError = '')}
      />
      <button
        class="action"
        type="submit"
        disabled={!name.trim() || !fxActive({ ...fx, on: true })}
      >
        Save
      </button>
      <button
        class="action"
        type="button"
        disabled={!changed}
        onclick={() => {
          changedAt = -SETTLE_MS
          window.bsc.applyFxPreset('normal')
        }}
      >
        Reset
      </button>
    </form>
    {#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
  </footer>
</section>

<style>
  .pane {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1fr auto;
    height: 100vh;
    border-left: 1px solid var(--bsc-border);
    background: var(--bsc-bg-primary);
    color: var(--bsc-text-primary);
  }

  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 10px 10px 20px;
    border-bottom: 1px solid var(--bsc-border);
  }

  h1 {
    flex: 1;
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }

  .close {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-secondary);
    cursor: default;
  }

  .close:hover {
    background: var(--bsc-danger);
    color: #fff;
  }

  svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  .body {
    grid-row: 2;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 16px 20px 20px;
  }

  /* Off: every value kept and still adjustable, but plainly not what is heard. */
  .off > :not(.problem, .always) {
    opacity: 0.55;
  }

  .problem {
    margin: 0;
    font-size: 12px;
    line-height: 1.4;
  }

  .problem:not(:empty) {
    margin-bottom: 14px;
    padding: 8px 10px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
  }

  h2 {
    margin: 22px 0 6px;
    font-size: 13px;
    font-weight: 600;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip,
  .action {
    padding: 4px 10px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 13px;
    cursor: default;
  }

  .chip:hover,
  .action:not(:disabled):hover {
    background: var(--bsc-bg-hover);
  }

  .chip[aria-pressed='true'] {
    border-color: var(--bsc-accent);
    box-shadow: inset 0 0 0 1px var(--bsc-accent);
  }

  .mine {
    display: inline-flex;
    max-width: 100%;
  }

  .mine .chip {
    overflow: hidden;
    border-radius: var(--bsc-radius) 0 0 var(--bsc-radius);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .remove {
    display: grid;
    flex: none;
    place-items: center;
    width: 26px;
    padding: 0;
    border: 1px solid var(--bsc-border);
    border-left: 0;
    border-radius: 0 var(--bsc-radius) var(--bsc-radius) 0;
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-secondary);
    cursor: default;
  }

  .remove svg {
    width: 11px;
    height: 11px;
  }

  .remove:hover {
    background: var(--bsc-bg-hover);
    color: var(--bsc-text-primary);
  }

  .song {
    margin-top: 14px;
  }

  .row,
  .share {
    display: flex;
    gap: 6px;
  }

  .mark {
    flex: 1;
    font-variant-numeric: tabular-nums;
  }

  .mark[aria-pressed='true'] {
    border-color: var(--bsc-accent);
    box-shadow: inset 0 0 0 1px var(--bsc-accent);
  }

  .hint {
    margin: 6px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--bsc-text-secondary);
  }

  select {
    width: 100%;
    padding: 6px 8px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 13px;
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 6px 0;
  }

  .toggle label {
    flex: 1;
    font-size: 13px;
  }

  .toggle span {
    display: block;
    margin-top: 2px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--bsc-text-secondary);
  }

  footer {
    grid-row: 3;
    padding: 10px 12px 10px 20px;
    border-top: 1px solid var(--bsc-border);
  }

  form {
    display: flex;
    gap: 6px;
  }

  input[type='text'] {
    flex: 1;
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius);
    background: var(--bsc-bg-secondary);
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 13px;
  }

  input::placeholder {
    color: var(--bsc-text-secondary);
  }

  .action:disabled {
    color: var(--bsc-text-disabled);
  }

  .error {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--bsc-text-secondary);
  }

  button:focus-visible,
  select:focus-visible,
  input[type='text']:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }
</style>
