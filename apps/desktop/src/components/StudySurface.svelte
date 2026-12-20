<script lang="ts">
  // A 3D surface z = f(x, y): drag (or the arrow keys) to turn it, sliders for its parameters. With traces, a point
  // (a, b) shows the slices y = b and x = a, their tangent lines and the partial derivatives there.
  import StudyParams from "./StudyParams.svelte";
  import { fit, project, safe } from "../lib/study-graph.ts";
  type Surface = { z: string; x: number[]; y: number[]; traces?: boolean; params?: { name: string; label?: string; min: number; max: number; value: number; animate?: boolean }[] };
  let { w, values = $bindable(), yaw = $bindable(), tilt = $bindable(), a = $bindable(), b = $bindable() }:
    { w: Surface; values: Record<string, number>; yaw: number; tilt: number; a: number; b: number } = $props();

  const N = 26, W = 560, H = 380, S = 150;
  const f = $derived(safe(w.z, ["x", "y", ...(w.params ?? []).map(p => p.name)]));
  const [x0, x1] = $derived([w.x[0]!, w.x[1]!]), [y0, y1] = $derived([w.y[0]!, w.y[1]!]);
  const start = $derived(Object.fromEntries((w.params ?? []).map(p => [p.name, p.value])));
  const grid = (n: number, lo: number, hi: number) => Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n);
  // The height scale is fixed from the start values, so a slider visibly lifts or bends the surface.
  const zw = $derived(fit(grid(N, x0, x1).flatMap(x => grid(N, y0, y1).map(y => f({ ...start, x, y })))));
  const at = (x: number, y: number) => f({ ...values, x, y });
  const P = (x: number, y: number, z: number) => {
    const [u, v, d] = project((x - x0) / (x1 - x0) * 2 - 1, (y - y0) / (y1 - y0) * 2 - 1, ((z - zw[0]) / (zw[1] - zw[0]) * 2 - 1) * .75, yaw, tilt);
    return { X: W / 2 + u * S, Y: H / 2 - v * S, d };
  };
  const pt = (p: { X: number; Y: number }) => `${p.X.toFixed(1)},${p.Y.toFixed(1)}`;
  const quads = $derived.by(() => {
    const xs = grid(N, x0, x1), ys = grid(N, y0, y1);
    const z = xs.map(x => ys.map(y => at(x, y)));
    const out: { pts: string; d: number; h: number }[] = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const;
      const zs = c.map(([p, q]) => z[p]![q]!);
      if (!zs.every(Number.isFinite)) continue;
      const clamp = (v: number) => Math.min(Math.max(v, zw[0] - (zw[1] - zw[0])), zw[1] + (zw[1] - zw[0]));
      const ps = c.map(([p, q], k) => P(xs[p]!, ys[q]!, clamp(zs[k]!)));
      const h = (zs.reduce((s, v) => s + v, 0) / 4 - zw[0]) / (zw[1] - zw[0]);
      out.push({ pts: ps.map(pt).join(" "), d: ps.reduce((s, p) => s + p.d, 0) / 4, h: Math.min(Math.max(h, 0), 1) });
    }
    return out.sort((p, q) => q.d - p.d); // far first: nearer faces paint over them
  });
  const fill = (h: number) => `hsl(${230 - 200 * h} 72% ${48 + 14 * h}%)`;
  // The box floor and axis names, for a sense of direction.
  const floor = $derived([P(x0, y0, zw[0]), P(x1, y0, zw[0]), P(x1, y1, zw[0]), P(x0, y1, zw[0])]);
  const labels = $derived([{ t: "x", p: P(x1 + (x1 - x0) * .08, y0, zw[0]) }, { t: "y", p: P(x0, y1 + (y1 - y0) * .08, zw[0]) }, { t: "z", p: P(x0, y0, zw[1] + (zw[1] - zw[0]) * .1) }]);

  // Traces: slices through (a, b) and their tangent slopes (central differences).
  const hx = $derived((x1 - x0) * 1e-4), hy = $derived((y1 - y0) * 1e-4);
  const fab = $derived(at(a, b));
  const fx = $derived((at(a + hx, b) - at(a - hx, b)) / (2 * hx)), fy = $derived((at(a, b + hy) - at(a, b - hy)) / (2 * hy));
  const sliceX = $derived(grid(60, x0, x1).map(x => ({ x, z: at(x, b) })).filter(p => Number.isFinite(p.z)).map(p => pt(P(p.x, b, p.z))).join(" "));
  const sliceY = $derived(grid(60, y0, y1).map(y => ({ y, z: at(a, y) })).filter(p => Number.isFinite(p.z)).map(p => pt(P(a, p.y, p.z))).join(" "));
  const Lx = $derived((x1 - x0) * .22), Ly = $derived((y1 - y0) * .22);
  const tanX = $derived([P(a - Lx, b, fab - fx * Lx), P(a + Lx, b, fab + fx * Lx)]);
  const tanY = $derived([P(a, b - Ly, fab - fy * Ly), P(a, b + Ly, fab + fy * Ly)]);
  const dot = $derived(P(a, b, fab));
  const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

  let drag: { x: number; y: number } | null = null;
  const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; (e.currentTarget as Element).setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    yaw = ((yaw + (e.clientX - drag.x) * .6 + 540) % 360) - 180;
    tilt = Math.min(85, Math.max(-10, tilt + (e.clientY - drag.y) * .4));
    drag = { x: e.clientX, y: e.clientY };
  };
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
    if (!d) return;
    e.preventDefault();
    yaw = ((yaw + d[0]! + 540) % 360) - 180; tilt = Math.min(85, Math.max(-10, tilt + d[1]!));
  };
</script>

<div class="surface" data-tts-skip>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (the view turns with drag and the arrow keys) -->
  <svg viewBox="0 0 {W} {H}" role="img" tabindex="0" aria-label="3D surface z = {w.z}. Drag or use the arrow keys to turn it."
    onpointerdown={down} onpointermove={move} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)} onkeydown={keys}>
    <polygon class="floor" points={floor.map(pt).join(" ")} />
    {#each quads as q}<polygon points={q.pts} style="fill:{fill(q.h)}" />{/each}
    {#if w.traces && Number.isFinite(fab)}
      <polyline class="tr x" points={sliceX} /><polyline class="tr y" points={sliceY} />
      <line class="tan x" x1={tanX[0]!.X} y1={tanX[0]!.Y} x2={tanX[1]!.X} y2={tanX[1]!.Y} />
      <line class="tan y" x1={tanY[0]!.X} y1={tanY[0]!.Y} x2={tanY[1]!.X} y2={tanY[1]!.Y} />
      <circle cx={dot.X} cy={dot.Y} r="5.5" />
    {/if}
    {#each labels as l}<text x={l.p.X} y={l.p.Y}>{l.t}</text>{/each}
  </svg>
  <p class="hint tiny muted">Drag to turn · z from {fmt.format(zw[0])} to {fmt.format(zw[1])}</p>
  {#if w.traces}
    <div class="traces">
      <label><span><i class="sw x"></i>a (x of the point) <strong>{fmt.format(a)}</strong></span><input type="range" min={x0} max={x1} step={(x1 - x0) / 200} bind:value={a} /></label>
      <label><span><i class="sw y"></i>b (y of the point) <strong>{fmt.format(b)}</strong></span><input type="range" min={y0} max={y1} step={(y1 - y0) / 200} bind:value={b} /></label>
    </div>
    <p class="readout" role="status">At ({fmt.format(a)}, {fmt.format(b)}): f = {fmt.format(fab)} · <span class="x">∂f/∂x ≈ {fmt.format(fx)}</span> (slope along the x-slice) · <span class="y">∂f/∂y ≈ {fmt.format(fy)}</span> (slope along the y-slice)</p>
  {/if}
  <StudyParams params={w.params ?? []} bind:values />
</div>

<style>
  .surface { display: grid; gap: .55rem; margin-block: .65rem; }
  svg { width: 100%; height: auto; background: var(--paper); border: 1px solid var(--line); border-radius: calc(var(--r) * 1.3); cursor: grab; touch-action: none; user-select: none; }
  svg:active { cursor: grabbing; }
  svg:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  polygon { stroke: rgb(0 0 0 / .22); stroke-width: .5; stroke-linejoin: round; }
  .floor { fill: color-mix(in srgb, var(--ink) 5%, transparent); stroke: var(--line); stroke-dasharray: 4 3; }
  text { font: 600 13px var(--font); fill: var(--muted); }
  .tr { fill: none; stroke-width: 3; stroke-linecap: round; }
  .tan { stroke-width: 2.5; stroke-dasharray: 6 4; }
  .x { stroke: #e0795f; color: #e0795f; } .y { stroke: #3d9a6f; color: #3d9a6f; }
  circle { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
  .hint { margin: 0; }
  .traces { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: .6rem .9rem; }
  .traces label { display: grid; gap: .2rem; font-size: .86rem; color: var(--muted); }
  .traces span { display: flex; align-items: center; gap: .35rem; }
  .traces strong { margin-left: auto; color: var(--ink); font-variant-numeric: tabular-nums; }
  .sw { width: .9rem; height: .22rem; border-radius: 2px; } .sw.x { background: #e0795f; } .sw.y { background: #3d9a6f; }
  .traces input { width: 100%; min-width: 0; accent-color: var(--accent); }
  .readout { margin: 0; font-size: .9rem; font-variant-numeric: tabular-nums; }
  .readout span { font-weight: 600; }
</style>
