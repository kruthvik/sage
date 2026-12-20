<script lang="ts">
  // A fill-in-the-blanks passage (apps/sage/forms.ts "blanks"): [[ ]] is a gap to type into, [[a|b|c]] a drop-down.
  let { text, fills = $bindable([]), label }: { text: string; fills?: string[]; label: string } = $props();
  import Md from "./Md.svelte";
  // Even parts are text, odd parts are gap specs.
  const parts = $derived(text.split(/\[\[([^\]]*)\]\]/));
  const gaps = $derived(parts.filter((_, i) => i % 2).map(spec => spec.split("|").map(s => s.trim()).filter(Boolean)));
  $effect(() => { if (fills.length !== gaps.length) fills = gaps.map((_, k) => fills[k] ?? ""); });
</script>

<div class="blanks" role="group" aria-label={label}>
  {#each parts as part, i}
    {#if i % 2 === 0}<span class="t"><Md text={part} inline /></span>
    {:else}
      {@const k = (i - 1) / 2}
      {#if gaps[k]!.length > 1}
        <select bind:value={fills[k]} aria-label="Gap {k + 1}">
          <option value="">choose…</option>
          {#each gaps[k]! as o}<option value={o}>{o}</option>{/each}
        </select>
      {:else}
        <input bind:value={fills[k]} aria-label="Gap {k + 1}" size={Math.max(6, (fills[k] ?? "").length + 1)} />
      {/if}
    {/if}
  {/each}
</div>

<style>
  .blanks { line-height: 2.3; white-space: pre-wrap; }
  input, select { font: inherit; padding: .1rem .4rem; margin: 0 .15rem; border: 0; border-bottom: 2px solid var(--accent); border-radius: 0; background: var(--accent-soft); min-width: 5ch; }
  input:focus, select:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
