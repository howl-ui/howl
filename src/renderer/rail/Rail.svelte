<script lang="ts">
  import { onMount } from 'svelte'
  import type { NavState } from '@shared/ipc'
  import type { NowPlaying } from '@shared/now-playing'
  import type { VisualViewState } from '@shared/visualizer'
  import type { DownloadButtonState } from '@shared/downloads'
  import type { FxShown } from '@shared/fx'
  import type { Pose } from '@shared/dance'
  import { coverColour } from '../lib/artwork-room'
  import { watchDance } from '../lib/dancer'
  import Howler from '../lib/Howler.svelte'

  /*
   * The rail: Howl's own controls down the left of the window, and the frame SoundCloud's page
   * sits in as a rounded card (CLAUDE.md §26). This view is the bottom one and covers the whole
   * window, so the frame around the page is simply this view's background, in the theme's colour.
   *
   * The character plays and pauses, and shows which it is. Under it, moving about SoundCloud; then
   * what opens beside or over the page; Settings at the foot.
   */

  let nav = $state<NavState>({ canGoBack: false, canGoForward: false, loading: false })
  let track = $state<NowPlaying | null>(null)
  let lyricsShown = $state(false)
  let sound = $state<FxShown>({ open: false, active: false })
  let visualView = $state<VisualViewState>({ available: false, open: false })
  let download = $state<DownloadButtonState>({ available: false, busy: false })

  let pose = $state<Pose | null>(null)

  const howling = $derived(track?.playing === true)

  /** The rail is always there, so it is the view that reads each cover's colour for all of them. */
  let artwork = ''
  function notePlaying(next: NowPlaying | null): void {
    track = next
    if (!next || next.artwork === artwork) return
    const url = next.artwork
    // Kept when it is empty too, or a song played again after one with no artwork stayed red.
    artwork = url
    if (!url) return
    void coverColour(url).then((colour) => {
      window.bsc.reportCoverColour(url, colour)
    })
  }

  /** Windows hides our pages while another window is over all of ours; main brings the pill then. */
  function noteHidden(): void {
    window.bsc.reportCovered(document.hidden)
  }

  onMount(() => {
    document.addEventListener('visibilitychange', noteHidden)
    const stops = [
      window.bsc.onNavState((state) => {
        nav = state
      }),
      window.bsc.onNowPlaying((next) => {
        notePlaying(next)
      }),
      watchDance((next) => {
        pose = next
      }),
      window.bsc.onLyricsShown((shown) => {
        lyricsShown = shown
      }),
      window.bsc.onFxShown((shown) => {
        sound = shown
      }),
      window.bsc.onVisualViewState((state) => {
        visualView = state
      }),
      window.bsc.onDownloadButton((state) => {
        download = state
      })
    ]
    void window.bsc.getNowPlaying().then((now) => {
      notePlaying(now)
    })
    return () => {
      for (const stop of stops) stop()
      document.removeEventListener('visibilitychange', noteHidden)
    }
  })
</script>

{#snippet button(
  label: string,
  path: string,
  onclick: () => void,
  state: { pressed?: boolean; marked?: boolean; disabled?: boolean } = {}
)}
  <button
    type="button"
    title={label}
    aria-label={label}
    aria-pressed={state.pressed}
    disabled={state.disabled ?? false}
    class:marked={state.marked}
    {onclick}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
  </button>
{/snippet}

<div class="frame" data-bsc-rail>
  <div class="drag" aria-hidden="true"></div>
  <nav class="rail" aria-label="Howl">
    <button
      type="button"
      class="character"
      title={track ? (howling ? 'Pause' : 'Play') : 'Nothing is playing'}
      aria-label={track ? (howling ? 'Pause' : 'Play') : 'Nothing is playing'}
      disabled={!track}
      onclick={() => window.bsc.pressPlayback('playPause')}
    >
      <Howler {howling} {pose} size={46} small />
    </button>

    {@render button('Back', 'M15 5 8 12l7 7', () => window.bsc.back(), {
      disabled: !nav.canGoBack
    })}
    {@render button('Forward', 'm9 5 7 7-7 7', () => window.bsc.forward(), {
      disabled: !nav.canGoForward
    })}
    {#if nav.loading}
      {@render button('Stop loading', 'M7 7l10 10M17 7 7 17', () => window.bsc.stop())}
    {:else}
      {@render button('Reload', 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6', () =>
        window.bsc.reload()
      )}
    {/if}

    <span class="space"></span>

    {#if download.available}
      {@render button(
        download.busy ? 'Downloading…' : 'Download this track',
        'M12 4v11m-5-5 5 5 5-5M5 20h14',
        () => window.bsc.downloadPlaying(),
        { disabled: download.busy }
      )}
    {/if}
    {#if visualView.available}
      {@render button(
        'Visualizer',
        'M5 19v-6m4.7 6V9m4.6 10V5M19 19v-9',
        () => window.bsc.toggleVisualView(),
        { pressed: visualView.open }
      )}
    {/if}
    {@render button(
      sound.active ? 'Sound, effects on' : 'Sound',
      'M6 4v8m0 4v4M12 4v2m0 4v10M18 4v9m0 4v3M4 16h4M10 6h4M16 13h4',
      () => window.bsc.toggleFxPane(),
      { pressed: sound.open, marked: sound.active }
    )}
    {@render button(
      'Lyrics',
      'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4',
      () => window.bsc.toggleLyrics(),
      { pressed: lyricsShown }
    )}
    {@render button(
      'Full screen',
      'M4 9V6a2 2 0 0 1 2-2h3m6 0h3a2 2 0 0 1 2 2v3m0 6v3a2 2 0 0 1-2 2h-3m-6 0H6a2 2 0 0 1-2-2v-3',
      () => window.bsc.openShowcase()
    )}
    {@render button('Your stats', 'M4 20h16M4 15l5-5 4 3 7-8M15 5h5v5', () =>
      window.bsc.openStats()
    )}
    {@render button('Settings', 'M4 7h9m4 0h3M4 17h3m4 0h9M15 4.5v5M9 14.5v5', () =>
      window.bsc.toggleSettings()
    )}
  </nav>
</div>

<style>
  :global(html),
  :global(body) {
    height: 100%;
    overflow: hidden;
  }

  .frame {
    position: fixed;
    inset: 0;
    background: var(--bsc-header-bg);
    user-select: none;
  }

  /* The frame's top edge moves the window, short of the window buttons' corner. */
  .drag {
    position: absolute;
    top: 0;
    left: 0;
    width: calc(100% - 200px);
    height: 8px;
    -webkit-app-region: drag;
  }

  /* As wide as RAIL_WIDTH in main/window.ts. */
  .rail {
    position: absolute;
    top: 8px;
    bottom: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 64px;
    padding: 0 0 12px;
    -webkit-app-region: drag;
  }

  .space {
    flex: 1;
  }

  button {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 14px;
    background: transparent;
    color: var(--bsc-text-secondary);
    cursor: default;
    transition:
      background 120ms,
      color 120ms;
    -webkit-app-region: no-drag;
  }

  .character {
    width: 54px;
    height: 54px;
    margin-bottom: 10px;
    border-radius: 18px;
    color: var(--bsc-text-primary);
  }

  .character:disabled {
    color: var(--bsc-text-secondary);
  }

  button:hover:not(:disabled) {
    background: var(--bsc-bg-hover);
    color: var(--bsc-text-primary);
  }

  button:disabled:not(.character) {
    color: var(--bsc-text-disabled);
  }

  button[aria-pressed='true'] {
    background: var(--bsc-bg-hover);
    color: var(--bsc-accent);
  }

  button:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  /* Effects are on, whether or not the panel is open. */
  .marked::after {
    content: '';
    position: absolute;
    top: 7px;
    right: 7px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--bsc-accent);
  }

  button > svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
