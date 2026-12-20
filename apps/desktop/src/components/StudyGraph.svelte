<script lang="ts">
  // A graph widget: up to five curves y = f(x, params), sliders, moving points. The y window is fixed from the start
  // values (or given), so moving a slider shows the curve change instead of the axes.
  import StudyParams from "./StudyParams.svelte";
  import { fit, runs, safe, ticks } from "../lib/study-graph.ts";
  import { md } from "../lib/md.ts";
  type Graph = { curves: { y: string; label?: string }[]; x: number[]; y?: number[]; params?: { name: string; label?: string; min: number; max: number; value: number; animate?: boolean }[]; points?: { x: string; y: string; label?: string }[] };
  let { w, values = $bindable() }: { w: Graph; values: Record<string, number> } = $props();

  const W = 560, H = 320, L = 44, R = 14, T = 14, B = 30;
  const uid = $props.id();
  const COLORS = ["var(--accent)", "#e0795f", "#3d9a6f", "#8e6cc6", "#c99a12"];
  const names = $derived((w.params ?? []).map(p => p.name));
  const fns = $derived(w.curves.map(c => safe(c.y, ["x", ...names])));
  const pts = $derived((w.points ?? []).map(p => ({ x: safe(p.x, names), y: safe(p.y, names), label: p.label })));
  const x0 = $derived(w.x[0]!), x1 = $derived(w.x[1]!);
  const start = $derived(Object.fromEntries((w.params ?? []).map(p => [p.name, p.value])));
  const yw = $derived.by((): [number, number] => {
    if (w.y) return [w.y[0]!, w.y[1]!];
    const ys = fns.flatMap(f => Array.from({ length: 161 }, (_, i) => f({ ...start, x: x0 + (x1 - x0) * i / 160 })));
    return fit([...ys, ...pts.map(p => p.y(start))]);
  });
  const sx = (x: number) => L + (x - x0) / (x1 - x0) * (W - L - R);
  const sy = (y: number) => T + (yw[1] - y) / (yw[1] - yw[0]) * (H - T - B);
  const lines = $derived(fns.map(f => runs(x => f({ ...values, x }), x0, x1, yw[0], yw[1]).map(r => r.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(" "))));
  const dots = $derived(pts.map(p => ({ x: p.x(values), y: p.y(values), label: p.label })).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  const xt = $derived(ticks(x0, x1)), yt = $derived(ticks(yw[0], yw[1], 5));
  const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
  const axisX = $derived(Math.min(Math.max(0, yw[0]), yw[1])), axisY = $derived(Math.min(Math.max(0, x0), x1));
  const describe = $derived(w.curves.map(c => c.label ?? `y = ${c.y}`).join("; "));
</script>

<div class="graph" data-tts-skip>
  {#if w.curves.length > 1 || w.curves[0]?.label}
    <ul class="legend">{#each w.curves as c, i}<li><i style="background:{COLORS[i]}"></i>{@html md(c.label ?? `$y = ${c.y}$`, true)}</li>{/each}</ul>
  {/if}
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Graph: {describe}">
    <defs><clipPath id="plot-{uid}"><rect x={L} y={T} width={W - L - R} height={H - T - B} /></clipPath></defs>
    {#each xt as t}<line class="grid" x1={sx(t)} x2={sx(t)} y1={T} y2={H - B} /><text class="tick" x={sx(t)} y={H - B + 16} text-anchor="middle">{fmt.format(t)}</text>{/each}
    {#each yt as t}<line class="grid" x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} /><text class="tick" x={L - 6} y={sy(t) + 4} text-anchor="end">{fmt.format(t)}</text>{/each}
    <line class="axis" x1={L} x2={W - R} y1={sy(axisX)} y2={sy(axisX)} />
    <line class="axis" x1={sx(axisY)} x2={sx(axisY)} y1={T} y2={H - B} />
    <g clip-path="url(#plot-{uid})">
      {#each lines as segs, i}{#each segs as s}<polyline points={s} style="stroke:{COLORS[i]}" />{/each}{/each}
      {#each dots as d}<circle cx={sx(d.x)} cy={sy(d.y)} r="5.5" /><text class="dot" x={sx(d.x) + 8} y={sy(d.y) - 8}>{d.label ?? `(${fmt.format(d.x)}, ${fmt.format(d.y)})`}</text>{/each}
    </g>
  </svg>
  <StudyParams params={w.params ?? []} bind:values />
</div>

<style>
  .graph { display: grid; gap: .6rem; margin-block: .65rem; }
  svg { width: 100%; height: auto; background: var(--paper); border: 1px solid var(--line); border-radius: calc(var(--r) * 1.3); touch-action: pan-y; }
  .grid { stroke: var(--line); stroke-width: .6; opacity: .7; }
  .axis { stroke: var(--muted); stroke-width: 1.1; }
  .tick { font: 11px var(--font); fill: var(--muted); font-variant-numeric: tabular-nums; }
  polyline { fill: none; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
  circle { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
  .dot { font: 600 12px var(--font); fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 3px; }
  .legend { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .3rem 1rem; font-size: .88rem; }
  .legend li { display: flex; align-items: center; gap: .4rem; }
  .legend i { width: 1.1rem; height: .22rem; border-radius: 2px; }
</style>
