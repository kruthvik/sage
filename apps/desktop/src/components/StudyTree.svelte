<script lang="ts">
  // A decision tree for look-alikes (ser or estar, which principle, which method). show: the whole tree to read.
  // walk: take a new case down it, choosing the branch at each question. blank: refill the hidden nodes from memory.
  // Graded (in a question card), the choices are not corrected: the path or the filled tree leaves as text for the grader.
  import { mix } from "../../../sage/practice.ts";
  import { hiddenNodes, nodeOf, treeAnswer, walked, type Tree } from "../../../sage/widget-practice.ts";
  import Md from "./Md.svelte";

  type S = { mode?: string; picks?: string[]; slots?: Record<string, string>; checked?: boolean; miss?: string };
  let { w, s = $bindable({} as S), graded = false, text = $bindable(""), started = $bindable(false) }: { w: Tree; s?: S; graded?: boolean; text?: string; started?: boolean } = $props();
  if (!s.picks) { s.picks = []; s.slots = {}; }
  const mode = $derived(s.mode ?? w.mode);
  const hidden = $derived(mode === "blank" ? hiddenNodes(w) : new Set<string>());
  // What a hidden node can be: the words of the hidden nodes of its own kind (a question or an outcome), mixed.
  const bank = (leaf: boolean) => mix(w.id, [...new Set(w.nodes.filter(n => hidden.has(n.id) && !n.options === leaf).map(n => n.text))]);
  const path = $derived(walked(w, s.picks!));
  const here = $derived(path.at(-1)!);
  $effect(() => {
    const walking = mode === "walk";
    text = mode === "show" ? "" : treeAnswer({ ...w, mode } as Tree, s.picks!, s.slots!);
    started = walking ? s.picks!.length > 0 : mode === "blank" && Object.values(s.slots!).some(v => v?.trim());
  });
  function pick(label: string) {
    if (!graded && label !== w.case?.path[s.picks!.length]) { s.miss = label; return; }
    s.miss = undefined; s.picks!.push(label);
  }
  const done = $derived(mode === "walk" && !here.options);
</script>

{#snippet branch(id: string, label: string)}
  {@const n = nodeOf(w, id)}
  <li>
    {#if label}<span class="lbl">{label}</span>{/if}
    {#if hidden.has(id)}
      <select bind:value={s.slots![id]} class:ok={s.checked && s.slots![id] === n.text} class:bad={s.checked && s.slots![id] !== n.text} aria-label="{n.options ? 'Question' : 'Outcome'} after {label || 'the start'}">
        <option value="">{n.options ? "Question…" : "Outcome…"}</option>
        {#each bank(!n.options) as b}<option>{b}</option>{/each}
      </select>
      {#if s.checked && s.slots![id] !== n.text}<span class="key"><Md text={n.text} inline /></span>{/if}
    {:else}<span class="node" class:leaf={!n.options}><Md text={n.text} inline /></span>{/if}
    {#if n.options}<ul>{#each n.options as o}{@render branch(o.to, o.label)}{/each}</ul>{/if}
  </li>
{/snippet}

<div class="tree">
  {#if mode === "walk"}
    <p class="case"><span class="tiny muted">The case</span><Md text={w.case?.text ?? ""} inline /></p>
    <ol class="trail">
      {#each path as n, i}
        <li><span class="q"><Md text={n.text} inline /></span>{#if s.picks![i] && i < path.length - 1}<span class="lbl">{s.picks![i]}</span>{/if}</li>
      {/each}
    </ol>
    {#if !done}
      <div class="opts" role="group" aria-label="Choose a branch">{#each here.options ?? [] as o}<button type="button" class="small" onclick={() => pick(o.label)}>{o.label}</button>{/each}</div>
      {#if s.miss}<p class="bad" role="status">Not “{s.miss}”. Read the case again and look at what this question asks.</p>{/if}
    {:else if !graded}<p class="good" role="status">That is the right path.</p>{/if}
    <div class="row">
      <button type="button" class="quiet small" disabled={!s.picks!.length} onclick={() => { s.picks!.pop(); s.miss = undefined; }}>Undo</button>
      {#if done && !graded}<button type="button" class="small primary" onclick={() => { s.mode = "blank"; s.checked = false; }}>Now fill the tree from memory</button>{/if}
    </div>
  {:else}
    <ul class="outline">{@render branch(w.nodes[0]!.id, "")}</ul>
    {#if mode === "blank" && !graded}
      <div class="row">
        <button type="button" class="small" onclick={() => (s.checked = true)}>Check</button>
        <button type="button" class="quiet small" onclick={() => { s.slots = {}; s.checked = false; }}>Clear</button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .tree { display: grid; gap: .6rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  .outline ul { margin-left: .9rem; padding-left: 1rem; border-left: 2px solid var(--line); }
  .outline li { margin: .4rem 0; }
  .node { display: inline-block; padding: .25rem .6rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); }
  .node.leaf { background: var(--accent-soft); border-color: transparent; font-weight: 600; }
  .lbl { display: inline-block; margin-right: .4rem; padding: .05rem .5rem; border-radius: 999px; font: 500 .75rem var(--mono); background: var(--raised); color: var(--muted); }
  select { max-width: 100%; }
  select.ok { background: var(--ok-soft); }
  select.bad { background: var(--block-soft); }
  .key { margin-left: .4rem; font-size: .85rem; color: var(--ok); }
  .case { margin: 0; padding: .5rem .75rem; border-left: 3px solid var(--accent); background: var(--surface); display: grid; gap: .1rem; }
  .trail { margin: 0; padding-left: 1.2rem; display: grid; gap: .3rem; }
  .q { font-weight: 500; margin-right: .5rem; }
  .opts, .row { display: flex; gap: .4rem; flex-wrap: wrap; }
  .good { color: var(--ok); margin: 0; }
  p.bad { color: var(--block); margin: 0; }
</style>
