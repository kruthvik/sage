<script lang="ts">
  // How sure the learner is: a meter from "A guess" to "Certain" (0-100 %, starts in the middle), sent with the answer
  // as "[confidence: 70%]" (apps/sage/activities.ts CONFIDENCE). Sure-but-wrong answers point the tutor at a misconception.
  let { value = $bindable(80), label = "How sure are you?" }: { value?: number; label?: string } = $props();
  const uid = $props.id();
  const word = $derived(value < 25 ? "A guess" : value < 50 ? "Unsure" : value < 80 ? "Fairly sure" : "Certain");
  // The track is one gradient, red (a guess) → amber → blue (certain); the thumb takes the colour under it.
  const hue = $derived(value < 50 ? `color-mix(in oklab, var(--sun) ${value * 2}%, var(--block))` : `color-mix(in oklab, var(--accent) ${(value - 50) * 2}%, var(--sun))`);
</script>

<div class="sure" style="--p: {value}%; --c: {hue}">
  <div class="head">
    <span class="tiny muted" id="sure-{uid}">{label}</span>
    <span class="val"><b>{value}%</b> {word}</span>
  </div>
  <input type="range" min="0" max="100" step="5" bind:value aria-labelledby="sure-{uid}" aria-valuetext="{value}%, {word}" />
  <div class="scale tiny muted" aria-hidden="true"><span>A guess</span><span>Unsure</span><span>Fairly sure</span><span>Certain</span></div>
</div>

<style>
  .sure { display: grid; gap: .3rem; min-width: min(100%, 17rem); flex: 1; max-width: 24rem; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: .5rem; }
  .val { font-size: .82rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .val b { color: var(--c); font-weight: 650; transition: color .15s; }
  input { -webkit-appearance: none; appearance: none; width: 100%; height: 1.2rem; margin: 0; background: transparent; cursor: pointer; }
  /* The whole gradient is always there; past the thumb it is dimmed, so the scale reads at a glance. */
  input::-webkit-slider-runnable-track { height: .45rem; border-radius: 999px; background: linear-gradient(90deg, transparent var(--p), color-mix(in srgb, var(--paper) 72%, transparent) var(--p)), var(--grad); }
  input::-moz-range-track { height: .45rem; border-radius: 999px; background: var(--grad); opacity: .35; }
  input::-moz-range-progress { height: .45rem; border-radius: 999px; background: var(--c); }
  .sure { --grad: linear-gradient(90deg, var(--block), var(--sun) 50%, var(--accent)); }
  input::-webkit-slider-thumb { -webkit-appearance: none; width: 1.1rem; height: 1.1rem; margin-top: -.33rem; border-radius: 50%; background: var(--surface); border: 2.5px solid var(--c); box-shadow: 0 0 0 4px color-mix(in srgb, var(--c) 18%, transparent), 0 1px 4px rgb(0 0 0 / .35); transition: transform .15s var(--ease), box-shadow .15s; }
  input::-moz-range-thumb { width: 1rem; height: 1rem; border-radius: 50%; background: var(--surface); border: 2.5px solid var(--c); box-shadow: 0 1px 4px rgb(0 0 0 / .35); }
  input:hover::-webkit-slider-thumb, input:focus-visible::-webkit-slider-thumb { transform: scale(1.15); }
  input:focus-visible { outline: none; }
  input:focus-visible::-webkit-slider-runnable-track { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent); }
  .scale { display: flex; justify-content: space-between; font-size: .68rem; opacity: .8; }
</style>
