<script lang="ts">
  import { onMount } from 'svelte'
  import type { NavState, WindowState } from '@shared/ipc'
  import WindowControls from '../lib/WindowControls.svelte'

  let nav = $state<NavState>({ canGoBack: false, canGoForward: false, loading: false })
  let win = $state<WindowState>({ maximized: false, focused: true })

  onMount(() => {
    const offNav = window.bsc.onNavState((s) => {
      nav = s
    })
    const offWin = window.bsc.onWindowState((s) => {
      win = s
    })
    return () => {
      offNav()
      offWin()
    }
  })
</script>

<!--
  The whole strip is a drag region; interactive elements opt back out with
  `-webkit-app-region: no-drag`. This is what replaces v0.7.x's SCI.js, which appended
  <li> elements into SoundCloud's own React-managed `.header__navMenu` and overwrote
  `innerHTML` on three live React nodes.
-->
<header
  data-bsc-header
  data-loading={nav.loading}
  class:macos={window.bsc.platform === 'darwin'}
  class:unfocused={!win.focused}
>
  {#if nav.loading}
    <!-- The page-status wait line, run along this bar's own bottom hairline. -->
    <div class="loading" aria-hidden="true" data-bsc-header-loading><span></span></div>
  {/if}

  <div class="controls" data-bsc-header-controls>
    <!--
      Hands the window to SoundCloud: this bar disappears and the window buttons reappear
      inside SoundCloud's own header. The button to come back sits there.
    -->
    <button
      title="Hide this bar"
      aria-label="Hide the Howl bar"
      onclick={() => window.bsc.toggleMenuBar()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"
        />
      </svg>
    </button>

    <WindowControls maximized={win.maximized} />
  </div>
</header>

<style>
  header {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    height: var(--bsc-header-height);
    padding: 0 2px 0 6px;
    background: var(--bsc-header-bg);
    user-select: none;
    -webkit-app-region: drag;
  }

  header.macos {
    padding-left: 80px;
  }

  header.unfocused {
    color: var(--bsc-text-disabled);
  }

  .controls {
    display: flex;
    align-items: center;
    gap: 2px;
    -webkit-app-region: no-drag;
  }

  .controls {
    margin-left: auto;
  }

  button {
    display: grid;
    place-items: center;
    width: 30px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: inherit;
    cursor: default;
  }

  button:hover {
    background: var(--bsc-bg-hover);
  }

  button:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /*
   * While the page loads, the wait line from the page-status surface (DESIGN.md "Motion") crosses
   * the bar along its bottom hairline: 2px of Muted Ink, never the accent, the same 1.4s and the
   * same curve. The outer span is the bar's width and carries the segment at its left edge, so the
   * crossing is a transform of the whole width rather than a guess at it.
   */
  .loading {
    position: absolute;
    inset: auto 0 -1px;
    height: 2px;
    overflow: hidden;
    pointer-events: none;
  }

  .loading span {
    position: absolute;
    inset: 0;
    animation: cross 1.4s cubic-bezier(0.65, 0, 0.35, 1) infinite;
  }

  .loading span::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 12%;
    background: var(--bsc-text-secondary);
  }

  @keyframes cross {
    from {
      transform: translateX(-12%);
    }
    to {
      transform: translateX(100%);
    }
  }

  /* A still segment would read as a stuck bar; the Stop glyph says it on its own. */
  @media (prefers-reduced-motion: reduce) {
    .loading {
      display: none;
    }
  }
</style>
