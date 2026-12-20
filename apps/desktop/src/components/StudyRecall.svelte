<script lang="ts">
  // A comparison table to complete from memory: cells are hidden and the learner types them. A higher level hides more
  // (everything a lower level hid, and more). Graded (in a question card), the cells are not checked here: the table
  // leaves as text for the grader. Also fits a statement or trial balance: number cells match with or without $ and commas.
  import { hiddenCells, recallAnswer, same, type Recall } from "../../../sage/widget-practice.ts";
  import Md from "./Md.svelte";

  type S = { level?: number; cells?: Record<string, string>; checked?: boolean };
  let { w, s = $bindable({} as S), graded = false, text = $bindable(""), started = $bindable(false) }: { w: Recall; s?: S; graded?: boolean; text?: string; started?: boolean } = $props();
  if (!s.cells) s.cells = {};
  const level = $derived(s.level ?? w.level ?? 1);
  const hidden = $derived(hiddenCells(w, level));
  $effect(() => { text = recallAnswer(w, hidden, s.cells!); started = [...hidden].some(k => s.cells![k]?.trim()); });
  const right = (k: string, c: string) => s.checked && same(s.cells![k] ?? "", c);
  const total = $derived(hidden.size), correct = $derived([...hidden].filter(k => { const [i, j] = k.split(",").map(Number); return same(s.cells![k] ?? "", w.rows[i!]![j!]!); }).length);
  function more() { s.level = Math.min(level + 1, 3); s.checked = false; }
</script>

<div class="recall">
  <div class="wrap">
    <table>
      <thead><tr>{#each w.columns as c}<th scope="col"><Md text={c} inline /></th>{/each}</tr></thead>
      <tbody>
        {#each w.rows as r, i}
          <tr>
            {#each r as c, j}
              {@const k = `${i},${j}`}
              {#if j === 0}<th scope="row"><Md text={c} inline /></th>
              {:else if hidden.has(k)}
                <td class:ok={right(k, c)} class:bad={s.checked && !right(k, c)}>
                  <input bind:value={s.cells![k]} aria-label="{r[0]}, {w.columns[j]}" autocomplete="off" />
                  {#if s.checked && !right(k, c)}<span class="key"><Md text={c.split("|")[0]!} inline /></span>{/if}
                </td>
              {:else}<td><Md text={c} inline /></td>{/if}
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#if !graded}
    <div class="row">
      <button type="button" class="small" onclick={() => (s.checked = true)}>Check</button>
      {#if s.checked}<span class="tiny muted" role="status">{correct} of {total} right</span>{/if}
      {#if level < 3}<button type="button" class="quiet small" onclick={more}>Hide more</button>{/if}
      <button type="button" class="quiet small" onclick={() => { s.cells = {}; s.checked = false; }}>Clear</button>
    </div>
  {/if}
</div>

<style>
  .recall { display: grid; gap: .6rem; }
  .wrap { overflow-x: auto; }
  table { border-collapse: collapse; min-width: 100%; background: var(--surface); }
  th, td { border: 1px solid var(--line); padding: .3rem .5rem; text-align: left; vertical-align: top; }
  thead th { background: var(--accent-soft); font-weight: 600; }
  tbody th { font-weight: 500; background: var(--paper); }
  td input { width: 100%; min-width: 7rem; border: none; border-bottom: 1px dashed var(--muted); background: transparent; padding: .2rem; }
  td:focus-within { outline: 2px solid var(--accent); outline-offset: -2px; }
  td.ok { background: var(--ok-soft); }
  td.bad { background: var(--block-soft); }
  .key { display: block; font-size: .85rem; color: var(--ok); }
  .row { display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
</style>
