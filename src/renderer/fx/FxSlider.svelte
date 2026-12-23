<script lang="ts">
  import { FX_CONTROLS, fxValueLabel } from '@shared/fx'
  import type { FxKey } from '@shared/fx'

  /*
   * One control: its name, its value, and a slider filled from where it changes nothing, so a cut
   * and a boost read as opposite directions. The value is a button once it has been moved, and
   * puts the control back; so does double-clicking the slider.
   */
  let {
    name,
    value,
    detail = false,
    onchange
  }: {
    name: FxKey
    value: number
    /** Belongs to the slider above it, and is drawn as part of it. */
    detail?: boolean
    onchange: (value: number) => void
  } = $props()

  const control = $derived(FX_CONTROLS[name])
  const text = $derived(fxValueLabel(name, value))
  const at = $derived(percent(value))
  const from = $derived(percent(control.neutral))
  const moved = $derived(value !== control.neutral)

  function percent(of: number): number {
    return ((of - control.min) / (control.max - control.min)) * 100
  }

  function reset(): void {
    onchange(control.neutral)
  }
</script>

<div class="row" class:detail data-bsc-sound-control={name}>
  <label for={name}>{control.label}</label>
  <button
    type="button"
    class="value"
    disabled={!moved}
    title={moved ? `Back to ${fxValueLabel(name, control.neutral)}` : undefined}
    aria-label={`${control.label} is ${text}. Put it back to ${fxValueLabel(name, control.neutral)}`}
    onclick={reset}
  >
    {text}
  </button>
  <input
    id={name}
    type="range"
    min={control.min}
    max={control.max}
    step={control.step}
    {value}
    class:moved
    aria-valuetext={text}
    style:--from="{Math.min(at, from)}%"
    style:--to="{Math.max(at, from)}%"
    oninput={(e) => onchange(e.currentTarget.valueAsNumber)}
    ondblclick={reset}
  />
</div>

<style>
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    row-gap: 4px;
    padding: 6px 0;
  }

  label {
    font-size: 13px;
  }

  .detail {
    padding-left: 14px;
    border-left: 1px solid var(--bsc-border);
  }

  .detail label {
    color: var(--bsc-text-secondary);
  }

  .value {
    margin-right: -6px;
    padding: 1px 6px;
    border: 0;
    border-radius: var(--bsc-radius);
    background: transparent;
    color: var(--bsc-text-primary);
    font: inherit;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    cursor: default;
  }

  .value:disabled {
    color: var(--bsc-text-secondary);
  }

  .value:not(:disabled):hover {
    background: var(--bsc-bg-hover);
  }

  .value:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  input {
    grid-column: 1 / -1;
    width: 100%;
  }

  input::-webkit-slider-runnable-track {
    background: linear-gradient(
      to right,
      var(--bsc-text-disabled) var(--from),
      var(--bsc-accent) var(--from) var(--to),
      var(--bsc-text-disabled) var(--to)
    );
  }

  /* Where it changes nothing, nothing about it is lit. */
  input:not(.moved)::-webkit-slider-thumb {
    background: var(--bsc-text-secondary);
  }

  input:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: 2px;
  }
</style>
