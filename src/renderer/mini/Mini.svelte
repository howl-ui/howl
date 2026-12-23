<script lang="ts">
  import { onMount } from 'svelte'
  import type { Pose } from '@shared/dance'
  import type { NowPlaying } from '@shared/now-playing'
  import { watchDance } from '../lib/dancer'
  import Howler from '../lib/Howler.svelte'
  import { howlVolume } from '../lib/howl-volume.svelte'
  import { sungLine } from '../lib/sung-line.svelte'
  import { wheelSteps } from '../lib/wheel-steps'
  import { windowDrag } from '../lib/window-drag'

  /*
   * The mini player: the cover of what is playing, as a small card of its own while Howl's window is
   * minimized (main/mini-player.ts, CLAUDE.md §26). On it, over the cover's darkened foot: the
   * title, the line being sung (the artist between lines, and where there are no timed lyrics), the
   * progress, and play and skip through the system's media controls. Pointing at it brings Howl's
   * volume and the two window buttons; scrolling on it turns the volume.
   */

  let track = $state<NowPlaying | null>(null)
  let brokenArtwork = $state('')
  let pose = $state<Pose | null>(null)
  const sung = sungLine()
  const sound = howlVolume()
  const volume = $derived(sound.level)
  const turnVolume = wheelSteps((by) => {
    sound.turn(by)
  })

  const howling = $derived(track?.playing === true)
  const artwork = $derived(track && track.artwork !== brokenArtwork ? track.artwork : '')
  const progress = $derived(track?.duration ? (track.elapsed / track.duration) * 100 : 0)

  onMount(() => {
    const stopLyrics = sung.start()
    const stopDance = watchDance((next) => {
      pose = next
    })
    const stop = window.bsc.onNowPlaying((next) => {
      // The mixer has our sound only once something has played, and other things can turn it too.
      if (volume === null || next?.playing !== track?.playing) void sound.read()
      track = next
      sung.follow(next)
    })
    void window.bsc.getNowPlaying().then((now) => {
      track = now
      sung.follow(now)
    })
    void sound.read()
    return () => {
      stop()
      stopLyrics()
      stopDance()
    }
  })

  const drag = windowDrag(() => window.bsc.miniAction('open'))
</script>

{#snippet button(label: string, path: string, onclick: () => void)}
  <button type="button" title={label} aria-label={label} {onclick}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
  </button>
{/snippet}

<section class="mini" data-bsc-mini aria-label="Mini player" onwheel={turnVolume}>
  <button class="art" type="button" aria-label="Open Howl" {...drag}>
    {#if artwork}
      <img src={artwork} alt="" draggable="false" onerror={() => (brokenArtwork = artwork)} />
    {:else}
      <Howler {howling} {pose} size={104} small />
    {/if}
  </button>

  <div class="top">
    <label
      class="volume"
      title={volume === null ? 'Volume can be set once something plays' : 'Volume'}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 10v4h3l5 4V6l-5 4zM16 9q2 3 0 6" />
      </svg>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        aria-label="Volume"
        disabled={volume === null}
        value={volume ?? 0}
        style:--bsc-range-fill="{volume ?? 0}%"
        oninput={(e) => void sound.set(e.currentTarget.valueAsNumber)}
      />
    </label>
    {@render button(
      'Open Howl',
      'M9 15 19 5m-7 0h7v7M10 5H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3',
      () => window.bsc.miniAction('open')
    )}
    {@render button('Close the mini player', 'M7 7l10 10M17 7 7 17', () =>
      window.bsc.miniAction('close')
    )}
  </div>

  <div class="foot">
    <p class="title">{track?.title ?? 'Nothing is playing'}</p>
    {#if sung.text}
      <p class="line" data-bsc-mini-lyric>{sung.text}</p>
    {:else}
      <p class="artist">{track?.artist ?? ''}</p>
    {/if}
    <div class="progress" aria-hidden="true"><span style:width="{progress}%"></span></div>
    <div class="controls">
      {@render button('Previous track', 'M18.5 6v12L9 12zM5.5 6v12', () =>
        window.bsc.pressPlayback('previous')
      )}
      {@render button(
        howling ? 'Pause' : 'Play',
        howling
          ? 'M7.5 5h1.6a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H7.5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM14.9 5h1.6a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-1.6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z'
          : 'M8 5.5v13L19 12z',
        () => window.bsc.pressPlayback('playPause')
      )}
      {@render button('Next track', 'M5.5 6v12l9.5-6zM18.5 6v12', () =>
        window.bsc.pressPlayback('next')
      )}
    </div>
  </div>
</section>

<style>
  :global(html),
  :global(body) {
    height: 100%;
    background: transparent;
    overflow: hidden;
  }

  /*
   * The window is see-through, so these corners are its corners. What stands on the cover is light
   * on dark in every theme, since the cover under it is darkened: 4.5:1 even on a white one.
   */
  .mini {
    --bsc-text-primary: #fff;
    --bsc-text-secondary: rgb(255 255 255 / 82%);
    --bsc-bg-hover: rgb(255 255 255 / 22%);
    --bsc-focus: #fff;

    position: fixed;
    inset: 0;
    border-radius: 18px;
    background: var(--bsc-bg-primary);
    color: #fff;
    overflow: hidden;
    user-select: none;
  }

  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: #fff;
    cursor: default;
  }

  button:hover {
    background: var(--bsc-bg-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  .art,
  .art:hover {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    background: transparent;
  }

  .art :global([data-bsc-howler]) {
    margin-bottom: 64px;
  }

  .art img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* Drags and presses go through to the cover, except on what is there to press. */
  .foot,
  .top {
    position: absolute;
    right: 0;
    left: 0;
    pointer-events: none;
  }

  .foot button,
  .top button,
  .volume {
    pointer-events: auto;
  }

  .foot {
    bottom: 0;
    padding: 38px 14px 6px;
    background: linear-gradient(transparent, rgb(0 0 0 / 62%) 38px, rgb(0 0 0 / 88%));
  }

  p {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-size: 14px;
    font-weight: 700;
    line-height: 18px;
  }

  .artist {
    min-height: 16px;
    font-size: 12px;
    line-height: 16px;
    color: var(--bsc-text-secondary);
  }

  /* The line being sung: three rows of it fit, which is nearly every line there is. */
  .line {
    display: -webkit-box;
    font-size: 13px;
    font-weight: 500;
    line-height: 16px;
    white-space: normal;
    text-wrap: balance;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .progress {
    height: 3px;
    margin-top: 7px;
    border-radius: 2px;
    background: rgb(255 255 255 / 32%);
    overflow: hidden;
  }

  .progress span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: #fff;
  }

  .controls {
    display: flex;
    justify-content: center;
    gap: 14px;
    margin-top: 3px;
  }

  svg {
    width: 19px;
    height: 19px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* There while it is pointed at, or a key has moved onto it. */
  .top {
    top: 0;
    display: flex;
    align-items: center;
    padding: 6px 6px 22px 12px;
    background: linear-gradient(rgb(0 0 0 / 72%), transparent);
    opacity: 0;
    transition: opacity 120ms;
  }

  .mini:hover .top,
  .mini:has(:focus-visible) .top {
    opacity: 1;
  }

  .top button {
    width: 28px;
    height: 28px;
  }

  .top svg {
    width: 15px;
    height: 15px;
  }

  .volume {
    display: flex;
    flex: 1;
    min-width: 0;
    align-items: center;
    gap: 7px;
    margin-right: 6px;
  }

  .volume svg {
    flex: none;
  }

  .volume input {
    flex: 1;
    min-width: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .top {
      transition: none;
    }
  }
</style>
