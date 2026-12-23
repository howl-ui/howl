<script lang="ts">
  import { onMount } from 'svelte'
  import { FX_NEUTRAL, FX_PRESETS, matchingPreset, quickPresets } from '@shared/fx'
  import type { FxPreset, FxState, FxView } from '@shared/fx'
  import FxSlider from '../fx/FxSlider.svelte'

  /*
   * The bass card: what pointing at Bass & FX on the player bar brings (CLAUDE.md §24). The bass
   * slider, and a few presets under it; the button itself opens the whole Sound panel. Main opens
   * and closes it by where the pointer is, so it says when the pointer comes and goes.
   */

  /** As in the Sound panel: how long after a change of ours main's copy may still be older. */
  const SETTLE_MS = 300

  let fx = $state<FxState>({ ...FX_NEUTRAL })
  let saved = $state<FxPreset[]>([])
  let ready = $state(false)
  let changedAt = -SETTLE_MS

  const presets = $derived(quickPresets(saved))
  const selected = $derived(matchingPreset(fx, [...FX_PRESETS, ...saved]))

  onMount(() => {
    // Subscribe first, then read, so no change can slip between the two.
    const stop = window.bsc.onFx((view) => {
      show(view)
    })
    void window.bsc.getFx().then((view) => {
      show(view)
      ready = true
    })
    const page = document.documentElement
    const enter = (): void => {
      window.bsc.pointAtBass(true)
    }
    // A dragged slider keeps the pointer past the card's edge; the card waits for it to be let go.
    const leave = (event: PointerEvent): void => {
      if (event.buttons === 0) window.bsc.pointAtBass(false)
    }
    const letGo = (): void => {
      if (!page.matches(':hover')) window.bsc.pointAtBass(false)
    }
    page.addEventListener('pointerenter', enter)
    page.addEventListener('pointerleave', leave)
    window.addEventListener('pointerup', letGo)
    return () => {
      stop()
      page.removeEventListener('pointerenter', enter)
      page.removeEventListener('pointerleave', leave)
      window.removeEventListener('pointerup', letGo)
    }
  })

  function show(view: FxView): void {
    saved = view.saved
    if (performance.now() - changedAt > SETTLE_MS) fx = view.state
  }

  function setBass(bass: number): void {
    changedAt = performance.now()
    fx = { ...fx, on: true, bass }
    window.bsc.setFx({ bass })
  }

  function choose(preset: FxPreset): void {
    changedAt = -SETTLE_MS
    window.bsc.applyFxPreset(preset.id)
  }
</script>

<section class="card" data-bsc-bass-card aria-label="Bass">
  {#if ready}
    <!-- Switched off, no bass is heard, whatever the slider was left at. -->
    <FxSlider name="bass" value={fx.on ? fx.bass : 0} onchange={setBass} />
    <div class="chips" role="group" aria-label="Presets">
      {#each presets as preset (preset.id)}
        <button
          type="button"
          class="chip"
          title={preset.name}
          aria-pressed={fx.on && selected === preset.id}
          data-bsc-sound-preset
          onclick={() => choose(preset)}
        >
          {preset.name}
        </button>
      {/each}
    </div>
  {/if}
</section>

<style>
  :global(html),
  :global(body) {
    height: 100%;
    background: transparent;
    overflow: hidden;
  }

  .card {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 14px 14px;
    border: 1px solid var(--bsc-border);
    border-radius: var(--bsc-radius-large);
    background: var(--bsc-bg-primary);
    color: var(--bsc-text-primary);
    user-select: none;
  }

  /* Two rows, whatever the user called their presets. */
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 62px;
    overflow: hidden;
  }

  .chip {
    max-width: 124px;
    height: 28px;
    padding: 0 11px;
    border: 1px solid var(--bsc-border);
    border-radius: 14px;
    background: transparent;
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
    cursor: default;
  }

  .chip:hover {
    background: var(--bsc-bg-hover);
  }

  .chip[aria-pressed='true'] {
    border-color: var(--bsc-accent);
    color: var(--bsc-accent);
    font-weight: 600;
  }

  .chip:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }
</style>
