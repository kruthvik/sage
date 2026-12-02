<script lang="ts">
  import { sliceRadius, solidPaths, type Solid } from "../lib/study-solid.ts";
  let { solid, radius, slice = $bindable(), yaw = $bindable(), tilt = $bindable() }: {
    solid: Solid; radius: number; slice: number; yaw: number; tilt: number;
  } = $props();
  const paths = $derived(solidPaths(solid, slice, yaw, tilt));
  const r = $derived(radius * sliceRadius(solid, slice));
  const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
</script>

<div class="solid" data-tts-skip>
  <svg viewBox="0 0 360 200" aria-hidden="true">
    {#each paths.rings as ring}<polygon class="wire" points={ring} />{/each}
    {#each paths.meridians as line}<polyline class="wire" points={line} />{/each}
    <polygon class="cut" points={paths.section} />
  </svg>
  <div class="controls">
    <label>Slice height <input type="range" min="-1" max="1" step="0.05" bind:value={slice} /></label>
    <label>Rotate <input type="range" min="-180" max="180" step="5" bind:value={yaw} /></label>
    <label>Tilt <input type="range" min="-75" max="75" step="5" bind:value={tilt} /></label>
  </div>
  <p role="status">{solid} at height {fmt.format(slice * radius)}: slice radius {fmt.format(r)} units; area {fmt.format(Math.PI * r * r)} square units.</p>
</div>

<style>
  .solid { display: grid; gap: .65rem; margin-block: .65rem; }
  svg { width: 100%; max-width: 36rem; background: var(--paper); border: 1px solid var(--line); border-radius: var(--r); }
  .wire { fill: none; stroke: var(--muted); stroke-width: .8; opacity: .65; }
  .cut { fill: var(--accent-soft); fill-opacity: .75; stroke: var(--accent); stroke-width: 2; }
  .controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); gap: .7rem; }
  label { display: grid; gap: .25rem; }
  input { min-width: 0; width: 100%; accent-color: var(--accent); }
  p { margin: 0; font-size: .87rem; color: var(--ink); }
</style>
