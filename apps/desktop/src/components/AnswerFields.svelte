<script lang="ts">
  // The inputs a question asks for (apps/sage/answer-fields.ts): one numbered part per field, each with the input
  // that fits it. values[i] holds the part's text (a point: one entry per coordinate).
  import type { AnswerField } from "../../../sage/answer-fields.ts";
  import { md } from "../lib/md.ts";
  import MathInput from "./MathInput.svelte";
  let { fields, values = $bindable() }: { fields: AnswerField[]; values: string[][] } = $props();
  const AXES = ["x", "y", "z"];
</script>

<ol class="parts">
  {#each fields as f, i}
    {@const v = values[i]!}
    <li class="part">
      <span class="n" class:done={v.some(x => x?.trim())} aria-hidden="true">{v.some(x => x?.trim()) ? "✓" : i + 1}</span>
      <div class="body">
        <div class="label" id="part-{i}">{@html md(f.label, true)}</div>
        {#if f.type === "long"}
          <textarea rows="3" bind:value={v[0]} aria-labelledby="part-{i}" placeholder="Your answer"></textarea>
        {:else if f.type === "choice"}
          <div class="choices" role="radiogroup" aria-labelledby="part-{i}">
            {#each f.options ?? [] as o}
              <button type="button" class="choice" role="radio" aria-checked={v[0] === o} onclick={() => (v[0] = v[0] === o ? "" : o)}>{@html md(o, true)}</button>
            {/each}
          </div>
        {:else if f.type === "table"}
          {@const cols = f.columns ?? []}
          <!-- Given cells are text; empty cells are inputs. Values are one entry per cell, row by row. -->
          <div class="grid-wrap">
            <table class="grid" aria-labelledby="part-{i}">
              <thead><tr>{#each cols as c}<th scope="col">{@html md(c, true)}</th>{/each}</tr></thead>
              <tbody>
                {#each f.rows ?? [] as row, r}
                  <tr>{#each row as c, k}
                    {#if c.trim()}<td class="given">{@html md(c, true)}</td>
                    {:else if f.columnOptions?.[k]?.length}
                      <td><select bind:value={v[r * cols.length + k]} aria-label="{cols[k] || `Column ${k + 1}`}, row {r + 1}" class:empty={!v[r * cols.length + k]}>
                        <option value={undefined}>Select…</option>
                        {#each f.columnOptions[k]! as o}<option value={o}>{o}</option>{/each}
                      </select></td>
                    {:else}<td><input size="6" bind:value={v[r * cols.length + k]} aria-label="{cols[k] || `Column ${k + 1}`}, row {r + 1}" spellcheck="false" /></td>{/if}
                  {/each}</tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else if f.type === "math"}
          <div class="line">
            {#if f.prefix}<span class="pre">{@html md(f.prefix, true)}</span>{/if}
            <MathInput bind:value={v[0]} labelledby="part-{i}" />
            {#if f.unit}<span class="unit">{f.unit}</span>{/if}
          </div>
        {:else}
          <div class="line">
            {#if f.prefix}<span class="pre">{@html md(f.prefix, true)}</span>{/if}
            {#if f.type === "point"}
              <span class="paren" aria-hidden="true">(</span>
              {#each { length: f.coords ?? 3 } as _, k}
                <input class="coord" inputmode="decimal" bind:value={v[k]} aria-label="{AXES[k]} coordinate" placeholder={AXES[k]} />{#if k < (f.coords ?? 3) - 1}<span class="comma" aria-hidden="true">,</span>{/if}
              {/each}
              <span class="paren" aria-hidden="true">)</span>
            {:else}
              <input class:num={f.type === "number"} inputmode={f.type === "number" ? "decimal" : undefined} bind:value={v[0]} aria-labelledby="part-{i}"
                placeholder={f.type === "number" ? "0" : "Your answer"} spellcheck={f.type === "short"} />
            {/if}
            {#if f.unit}<span class="unit">{f.unit}</span>{/if}
          </div>
        {/if}
      </div>
    </li>
  {/each}
</ol>

<style>
  .parts { list-style: none; margin: 0; padding: 0; display: grid; gap: .55rem; }
  .part { display: flex; gap: .85rem; align-items: flex-start; padding: .85rem 1rem; border: 1px solid color-mix(in srgb, var(--ink) 7%, transparent); border-radius: calc(var(--r) * 1.5); background: color-mix(in srgb, var(--ink) 3%, var(--surface)); transition: border-color .15s; }
  .part:focus-within { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .n { flex: none; display: grid; place-items: center; width: 1.65rem; height: 1.65rem; margin-top: .05rem; border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--accent) 60%, var(--line)); color: var(--ink); font-weight: 600; font-size: .78rem; transition: background .15s; }
  .n.done { background: var(--accent); border-color: var(--accent); color: var(--on-primary, var(--surface)); }
  .body { flex: 1; min-width: 0; display: grid; gap: .5rem; }
  .label { line-height: 1.55; font-weight: 500; }
  .line { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem; }
  .pre, .unit, .paren, .comma { color: var(--ink); font-size: 1.05rem; }
  .unit { color: var(--muted); font-size: .95rem; }
  .paren { font-size: 1.5rem; font-weight: 300; line-height: 1; color: var(--muted); }
  .comma { margin-left: -.2rem; color: var(--muted); }
  input { min-width: 0; padding: .55rem .7rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--paper, var(--surface)); color: var(--ink); font-size: 1rem; }
  input:focus, textarea:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
  input.num { width: 8rem; font-variant-numeric: tabular-nums; }
  input.coord { width: 4.5rem; text-align: center; font-variant-numeric: tabular-nums; }
  .line input:not(.num):not(.coord) { flex: 1; min-width: 12rem; }
  textarea { width: 100%; border: 1px solid var(--line); border-radius: var(--r); background: var(--paper, var(--surface)); padding: .55rem .65rem; }
  /* A fill-in grid: given cells read as printed text, blank cells are flat inputs that light up on focus. */
  .grid-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--r-md, .75rem); }
  .grid { border-collapse: collapse; width: 100%; font-size: .9rem; }
  .grid th { padding: .45rem .6rem; text-align: left; font: 500 .72rem/1.3 var(--mono); color: var(--muted); background: var(--raised); border-bottom: 1px solid var(--line); }
  .grid td { padding: 0; border-top: 1px solid var(--line); border-left: 1px solid var(--line); min-width: 6rem; }
  .grid :is(th, td):first-child { border-left: 0; }
  .grid tbody tr:first-child td { border-top: 0; }
  .grid td.given { padding: .45rem .6rem; color: var(--ink); white-space: nowrap; }
  .grid td.given :global(p) { margin: 0; }
  .grid td input { width: 100%; min-width: 0; border: 0; border-radius: 0; padding: .45rem .6rem; background: color-mix(in srgb, var(--accent) 4%, transparent); font-variant-numeric: tabular-nums; }
  .grid td input:focus, .grid td select:focus { box-shadow: inset 0 0 0 2px var(--accent); background: var(--paper, var(--surface)); }
  .grid td select { width: 100%; min-width: 11rem; border: 0; border-radius: 0; padding: .45rem .6rem; background-color: color-mix(in srgb, var(--accent) 4%, transparent); color: var(--ink); font-size: .9rem; cursor: pointer; }
  .grid td select.empty { color: var(--muted); }
  .grid td select:focus { outline: none; }
  .choices { display: flex; flex-wrap: wrap; gap: .4rem; }
  .choice { min-width: 3rem; padding: .45rem 1rem; border-radius: 999px; border: 1px solid var(--line); background: var(--paper, var(--surface)); color: var(--ink); font-weight: 500; }
  .choice:hover { border-color: color-mix(in srgb, var(--ink) 35%, var(--line)); }
  .choice[aria-checked="true"] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 32%, var(--surface)); box-shadow: 0 0 0 1px var(--accent); }
</style>
