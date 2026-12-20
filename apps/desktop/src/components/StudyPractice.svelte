<script lang="ts">
  // An activity drawn inside its question card (apps/sage/practice.ts): match, order, sort, fill the gaps, a table to
  // complete, points to place on axes. Its work leaves as one text (text), in the format the grader already reads.
  import { practiceAnswer, practiceStarted, type Practice, type PracticeState } from "../../../sage/practice.ts";
  import { untrack } from "svelte";
  import StudyOrder from "./StudyOrder.svelte";
  import Md from "./Md.svelte";

  let { p, text = $bindable(""), started = $bindable(false) }: { p: Practice; text?: string; started?: boolean } = $props();
  // The card keys this component by activity, so the start state reads p once.
  const s = $state<PracticeState>({ picks: [], order: untrack(() => (p.template === "order" ? [...p.items] : [])), cells: [], points: [] });
  $effect(() => { text = practiceAnswer(p, s); started = practiceStarted(p, s); });

  // Plot: a fixed 520 × 340 canvas in plot units; a click places a point, rounded to the grid's precision.
  const W = 520, H = 340, M = 40;
  const ax = $derived(p.template === "plot" ? p : null);
  const X = (x: number) => ax ? M + (x - ax.xmin) / (ax.xmax - ax.xmin) * (W - 2 * M) : 0;
  const Y = (y: number) => ax ? H - M - (y - ax.ymin) / (ax.ymax - ax.ymin) * (H - 2 * M) : 0;
  const ticks = (a: number, b: number) => Array.from({ length: 11 }, (_, i) => +(a + i * (b - a) / 10).toPrecision(4));
  function place(e: MouseEvent) {
    if (!ax) return;
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = (e.clientX - r.left) * W / r.width, py = (e.clientY - r.top) * H / r.height;
    if (px < M || px > W - M || py < M || py > H - M) return;
    const round = (v: number, span: number) => +v.toFixed(Math.max(0, 2 - Math.floor(Math.log10(span))));
    s.points.push([round(ax.xmin + (px - M) / (W - 2 * M) * (ax.xmax - ax.xmin), ax.xmax - ax.xmin), round(ax.ymin + (H - M - py) / (H - 2 * M) * (ax.ymax - ax.ymin), ax.ymax - ax.ymin)]);
  }
</script>

<div class="practice">
  {#if p.template === "match" || p.template === "sort"}
    {@const rows = p.template === "match" ? p.left : p.items}
    {@const opts = p.template === "match" ? p.right : p.categories}
    <ul class="pairs" aria-label={p.template === "match" ? "Match each item" : "Sort each item"}>
      {#each rows as row, i (row)}
        <li>
          <span class="item"><Md text={row} inline /></span>
          <span class="arrow" aria-hidden="true">→</span>
          <select bind:value={s.picks[i]} aria-label="{p.template === 'match' ? 'Match for' : 'Category of'} “{row}”" class:empty={!s.picks[i]}>
            <option value="">{p.template === "match" ? "Choose…" : "Category…"}</option>
            {#each opts as o (o)}<option>{o}</option>{/each}
          </select>
        </li>
      {/each}
    </ul>
  {:else if p.template === "order"}
    <StudyOrder bind:items={s.order} label="Items to order" />
  {:else if p.template === "cloze"}
    <p class="cloze">
      {#each p.parts as part, i}<Md text={part} inline />{#if i < p.parts.length - 1}<input bind:value={s.picks[i]} size="12" aria-label="Gap {i + 1}" />{/if}{/each}
    </p>
  {:else if p.template === "table"}
    <div class="grid-wrap">
      <table>
        <thead><tr>{#each p.columns as c}<th scope="col"><Md text={c} inline /></th>{/each}</tr></thead>
        <tbody>
          {#each p.rows as r, i}
            <tr><th scope="row"><Md text={r} inline /></th>
              {#each p.columns.slice(1) as c, j}<td><input bind:value={() => s.cells[i]?.[j] ?? "", v => { (s.cells[i] ??= [])[j] = v; }} aria-label="{r}, {c}" /></td>{/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if ax}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (the points are also listed and can be undone) -->
    <svg class="plot" viewBox="0 0 {W} {H}" role="img" aria-label="Axes: {ax.xlabel} from {ax.xmin} to {ax.xmax}, {ax.ylabel} from {ax.ymin} to {ax.ymax}. Click to place a point." onclick={place}>
      {#each ticks(ax.xmin, ax.xmax) as t}<line class="grid" x1={X(t)} x2={X(t)} y1={M} y2={H - M} /><text x={X(t)} y={H - M + 16} text-anchor="middle">{t}</text>{/each}
      {#each ticks(ax.ymin, ax.ymax) as t}<line class="grid" x1={M} x2={W - M} y1={Y(t)} y2={Y(t)} /><text x={M - 6} y={Y(t) + 4} text-anchor="end">{t}</text>{/each}
      <text class="axis" x={W - M} y={H - 6} text-anchor="end">{ax.xlabel}</text>
      <text class="axis" x={M} y={M - 12}>{ax.ylabel}</text>
      {#if s.points.length > 1}<polyline points={s.points.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ")} />{/if}
      {#each s.points as [x, y]}<circle cx={X(x)} cy={Y(y)} r="5" />{/each}
    </svg>
    <div class="row">
      <button type="button" class="quiet small" disabled={!s.points.length} onclick={() => s.points.pop()}>Undo point</button>
      <button type="button" class="quiet small" disabled={!s.points.length} onclick={() => (s.points = [])}>Clear</button>
      <span class="tiny muted" aria-live="polite">{s.points.map(([x, y]) => `(${x}, ${y})`).join("  ")}</span>
    </div>
  {/if}
</div>

<style>
  .practice { display: grid; gap: .5rem; }
  .pairs { list-style: none; margin: 0; padding: 0; display: grid; gap: .4rem; }
  .pairs li { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(9rem, 14rem); align-items: center; gap: .6rem; padding: .4rem .5rem .4rem .75rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--paper); }
  .item { overflow-wrap: anywhere; line-height: 1.45; }
  .arrow { color: var(--muted); }
  select { width: 100%; }
  select.empty { color: var(--muted); }
  @media (max-width: 34rem) { .pairs li { grid-template-columns: 1fr; } .arrow { display: none; } }
  .cloze { margin: 0; line-height: 2.4; font-size: 1.02rem; }
  .cloze input { margin: 0 .25rem; padding: .15rem .45rem; width: auto; min-width: 6rem; }
  .grid-wrap { overflow-x: auto; }
  table { border-collapse: collapse; min-width: 100%; }
  th, td { border: 1px solid var(--line); padding: .3rem .45rem; text-align: left; }
  thead th { background: var(--accent-soft); font-weight: 600; }
  tbody th { font-weight: 500; background: var(--paper); }
  td input { width: 100%; min-width: 6rem; border: none; background: transparent; padding: .2rem; }
  td:focus-within { outline: 2px solid var(--accent); outline-offset: -2px; }
  .plot { width: 100%; max-width: 34rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--paper); cursor: crosshair; }
  .plot .grid { stroke: var(--line); }
  .plot text { font: 11px var(--mono); fill: var(--muted); }
  .plot .axis { fill: var(--ink); font-weight: 600; }
  .plot polyline { fill: none; stroke: var(--accent); stroke-width: 2; }
  .plot circle { fill: var(--accent); }
  .row { display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
</style>
