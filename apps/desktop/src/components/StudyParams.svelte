<script lang="ts">
  // The sliders of a graph or surface widget. An "animate" slider gets Play: it sweeps min → max in about 6 s and loops,
  // so a time parameter turns the demo into a simulation. Playing stops when the widget leaves the page.
  import { onDestroy } from "svelte";
  import Md from "./Md.svelte";
  type Param = { name: string; label?: string; min: number; max: number; value: number; animate?: boolean };
  let { params, values = $bindable() }: { params: Param[]; values: Record<string, number> } = $props();
  const uid = $props.id(); // the label names its slider, not the Play button that comes first in it
  const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const step = (p: Param) => (p.max - p.min) / 200;
  let playing = $state<string | null>(null), frame = 0, last = 0;
  function tickFrame(now: number) {
    const p = params.find(q => q.name === playing);
    if (!p) return;
    const dt = last ? Math.min(now - last, 100) : 0; last = now;
    let v = (values[p.name] ?? p.min) + (p.max - p.min) * dt / 6000;
    if (v > p.max) v = p.min;
    values[p.name] = v;
    frame = requestAnimationFrame(tickFrame);
  }
  function toggle(p: Param) {
    cancelAnimationFrame(frame); last = 0;
    if (playing === p.name) { playing = null; return; }
    playing = p.name;
    if (document.documentElement.hasAttribute("data-reduced-motion")) { playing = null; values[p.name] = p.max; return; }
    frame = requestAnimationFrame(tickFrame);
  }
  onDestroy(() => cancelAnimationFrame(frame));
</script>

{#if params.length}
  <div class="params">
    {#each params as p (p.name)}
      <label for="{uid}-{p.name}">
        <span class="head"><span><Md text={p.label ?? p.name} inline /></span><strong>{p.name} = {fmt.format(values[p.name] ?? p.value)}</strong></span>
        <span class="line">
          {#if p.animate}<button type="button" class="quiet tiny play" aria-pressed={playing === p.name} aria-label="{playing === p.name ? 'Pause' : 'Play'} {p.label ?? p.name}" onclick={() => toggle(p)}>{playing === p.name ? "❚❚" : "▶"}</button>{/if}
          <input id="{uid}-{p.name}" type="range" min={p.min} max={p.max} step={step(p)} bind:value={values[p.name]} oninput={() => { if (playing === p.name) toggle(p); }} />
        </span>
      </label>
    {/each}
  </div>
{/if}

<style>
  .params { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: .6rem .9rem; }
  label { display: grid; gap: .2rem; font-size: .86rem; }
  .head { display: flex; justify-content: space-between; gap: .4rem; color: var(--muted); }
  .head strong { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
  .line { display: flex; align-items: center; gap: .35rem; }
  input { flex: 1; min-width: 0; width: 100%; accent-color: var(--accent); }
  .play { width: 1.8rem; height: 1.8rem; padding: 0; justify-content: center; border-radius: 50%; border: 1px solid var(--line); font-size: .7rem; }
</style>
