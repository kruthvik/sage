<script lang="ts">
  let { family, a = $bindable(), b = $bindable() }: { family: "linear" | "quadratic"; a: number; b: number } = $props();
  const W = 360, H = 180, PAD = 22, LIMIT = 4;
  const xs = Array.from({ length: 73 }, (_, i) => -LIMIT + 2 * LIMIT * i / 72);
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const points = $derived(xs.map(x => ({ x, y: a * (family === "linear" ? x : x * x) + b })));
  const extent = $derived(Math.max(4, ...points.map(p => Math.ceil(Math.abs(p.y)))));
  const line = $derived(points.map(p => `${PAD + (p.x + LIMIT) * (W - 2 * PAD) / (2 * LIMIT)},${H / 2 - p.y * (H / 2 - PAD) / extent}`).join(" "));
  const atTwo = $derived(a * (family === "linear" ? 2 : 4) + b);
</script>

<div class="plot" data-tts-skip>
  <div class="equation">y = {format.format(a)}{family === "linear" ? "x" : "x²"} {b < 0 ? "−" : "+"} {format.format(Math.abs(b))}</div>
  <svg viewBox="0 0 {W} {H}" aria-hidden="true">
    <path class="axes" d="M{PAD} {H / 2}H{W - PAD}M{W / 2} {PAD}V{H - PAD}" />
    <text x={W - PAD + 5} y={H / 2 + 4}>x</text>
    <text x={W / 2 + 6} y={PAD - 6}>y</text>
    <polyline points={line} />
  </svg>
  <div class="inputs">
    <label><span>{family === "linear" ? "Slope" : "Curvature"} <strong>{format.format(a)}</strong></span><input type="range" min="-10" max="10" step="0.1" bind:value={a} /></label>
    <label><span>Vertical intercept <strong>{format.format(b)}</strong></span><input type="range" min="-10" max="10" step="0.1" bind:value={b} /></label>
  </div>
  <p role="status">At x = 0, y = {format.format(b)}. At x = 2, y = {format.format(atTwo)}. The vertical scale adjusts to fit the curve.</p>
</div>

<style>
  .plot { display: grid; gap: .65rem; margin-block: .65rem; }
  .equation { font: 600 .95rem var(--display); }
  svg { width: 100%; max-width: 36rem; background: var(--paper); border: 1px solid var(--line); border-radius: var(--r); }
  .axes { stroke: var(--muted); stroke-width: 1; fill: none; }
  svg text { font: 12px var(--font); fill: var(--ink); }
  polyline { fill: none; stroke: var(--accent); stroke-width: 2.5; stroke-linecap: round; }
  .inputs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: .7rem; }
  label { display: grid; gap: .25rem; }
  label span { display: flex; justify-content: space-between; gap: .4rem; }
  input { min-width: 0; width: 100%; accent-color: var(--accent); }
  p { margin: 0; font-size: .87rem; color: var(--ink); }
</style>
