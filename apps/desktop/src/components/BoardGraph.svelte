<script lang="ts">
  // A graph on the whiteboard (apps/sage/board.ts "graph"): curves y = f(x), axes with ticks, labelled points.
  import { fit, runs, safe, ticks } from "../lib/study-graph.ts";
  import type { El } from "../lib/board.ts";
  let { el, colors }: { el: El; colors: Record<string, string> } = $props();
  const W = 400, H = 260, P = 28;
  const [x0, x1] = $derived(el.x ?? [-5, 5]);
  const fns = $derived((el.curves ?? []).map(c => { const f = safe(c.fx, ["x"]); return { ...c, f: (x: number) => f({ x }) }; }));
  // The y window fits the curves and the points.
  const yr = $derived(fit([...fns.flatMap(c => Array.from({ length: 81 }, (_, i) => c.f(x0 + (x1 - x0) * i / 80))), ...(el.points ?? []).map(p => p.y)]));
  const sx = (x: number) => P + (x - x0) / (x1 - x0) * (W - 2 * P);
  const sy = (y: number) => H - P - (y - yr[0]) / (yr[1] - yr[0] || 1) * (H - 2 * P);
  const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`).join("");
  const col = (c?: string) => colors[c ?? "blue"] ?? colors.blue;
</script>

<svg viewBox="0 0 {W} {H}" role="img" aria-label={el.text || (el.curves ?? []).map(c => `y = ${c.fx}`).join(", ")}>
  {#each ticks(x0, x1) as t}<line class="grid" x1={sx(t)} x2={sx(t)} y1={P} y2={H - P} /><text class="tick" x={sx(t)} y={H - P + 14} text-anchor="middle">{+t.toFixed(4)}</text>{/each}
  {#each ticks(yr[0], yr[1], 5) as t}<line class="grid" x1={P} x2={W - P} y1={sy(t)} y2={sy(t)} /><text class="tick" x={P - 4} y={sy(t) + 3} text-anchor="end">{+t.toFixed(4)}</text>{/each}
  {#if x0 < 0 && x1 > 0}<line class="axis" x1={sx(0)} x2={sx(0)} y1={P} y2={H - P} />{/if}
  {#if yr[0] < 0 && yr[1] > 0}<line class="axis" x1={P} x2={W - P} y1={sy(0)} y2={sy(0)} />{/if}
  {#each fns as c, i}
    {#each runs(c.f, x0, x1, yr[0], yr[1]) as r}<path class="curve" d={path(r.filter(([, y]) => y >= yr[0] && y <= yr[1]))} stroke={col(c.color ?? ["blue", "red", "green"][i])} />{/each}
    {#if c.label}<text class="lbl" x={W - P + 2} y={sy(Math.min(yr[1], Math.max(yr[0], c.f(x1)))) } fill={col(c.color ?? ["blue", "red", "green"][i])}>{c.label}</text>{/if}
  {/each}
  {#each el.points ?? [] as p}
    <circle cx={sx(p.x)} cy={sy(p.y)} r="4.5" />
    {#if p.label}<text class="lbl" x={sx(p.x) + 7} y={sy(p.y) - 7}>{p.label}</text>{/if}
  {/each}
</svg>

<style>
  svg { width: 100%; height: auto; display: block; overflow: visible; font-family: var(--font); }
  .grid { stroke: color-mix(in srgb, var(--ink) 8%, transparent); stroke-width: 1; }
  .axis { stroke: color-mix(in srgb, var(--ink) 55%, transparent); stroke-width: 1.4; }
  .tick { font-size: 10px; fill: var(--muted); }
  .curve { fill: none; stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; }
  circle { fill: var(--accent); stroke: var(--paper); stroke-width: 2; }
  .lbl { font-size: 12px; font-weight: 600; fill: var(--ink); }
</style>
