<script lang="ts">
  // The "order" activity inline (apps/sage/study-widgets.ts): moving items is local; only Submit sends an answer.
  import Md from "./Md.svelte";
  let { items = $bindable(), label }: { items: string[]; label: string } = $props();
  let list: HTMLOListElement | undefined = $state();
  function move(i: number, by: number, e: Event) {
    const j = i + by;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j]!, items[i]!];
    // Keep the focus on the moved item's same button, so repeated presses keep moving it.
    const which = (e.currentTarget as HTMLElement).dataset.dir;
    queueMicrotask(() => list?.querySelector<HTMLButtonElement>(`li:nth-child(${j + 1}) button[data-dir="${which}"]`)?.focus());
  }
</script>

<ol class="order" bind:this={list} aria-label={label}>
  {#each items as item, i (item)}
    <li>
      <span class="n" aria-hidden="true">{i + 1}</span>
      <span class="item"><Md text={item} inline /></span>
      <button type="button" class="quiet small" data-dir="up" aria-label="Move “{item}” up" disabled={i === 0} onclick={e => move(i, -1, e)}>↑</button>
      <button type="button" class="quiet small" data-dir="down" aria-label="Move “{item}” down" disabled={i === items.length - 1} onclick={e => move(i, 1, e)}>↓</button>
    </li>
  {/each}
</ol>

<style>
  .order { list-style: none; margin: .65rem 0 0; padding: 0; display: grid; gap: .35rem; }
  li { display: flex; align-items: center; gap: .5rem; padding: .35rem .5rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--paper); }
  .n { flex: none; width: 1.5rem; text-align: center; font: 600 .85rem var(--display); color: var(--muted); }
  .item { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  button { flex: none; width: 2rem; justify-content: center; padding: .2rem 0; }
</style>
