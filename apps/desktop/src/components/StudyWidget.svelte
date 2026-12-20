<script module lang="ts">
  import type { StudyWidget as Widget } from "../../../sage/study-widgets.ts";
  // One state per session and widget ID, shared by the inline and expanded views and kept when the reply re-renders.
  type View = { a: number; b: number; slice: number; yaw: number; tilt: number; solid: boolean; p: Record<string, number>; work: Record<string, any> }; // work: what the learner has done in a practice widget
  const views = new Map<string, View>();
  function viewOf(key: string, w: Widget) {
    const known = views.get(key);
    if (known) return known;
    // a, b: the plot's coefficients, or the surface's trace point (the window's centre to start).
    const mid = (r: number[]) => (r[0]! + r[1]!) / 2;
    const v = $state({ a: w.kind === "plot" ? w.a : w.kind === "surface" ? mid(w.x) : 0, b: w.kind === "plot" ? w.b : w.kind === "surface" ? mid(w.y) : 0,
      slice: 0, yaw: w.kind === "surface" ? -35 : 25, tilt: w.kind === "surface" ? 30 : 25, solid: false, work: {},
      p: Object.fromEntries((w.kind === "graph" || w.kind === "surface" ? w.params ?? [] : []).map(q => [q.name, q.value])) });
    views.set(key, v);
    return v;
  }
</script>

<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import StudyPlot from "./StudyPlot.svelte";
  import StudyGraph from "./StudyGraph.svelte";
  import StudySurface from "./StudySurface.svelte";
  import StudyMap from "./StudyMap.svelte";
  import StudyLedger from "./StudyLedger.svelte";
  import StudyTree from "./StudyTree.svelte";
  import StudyRecall from "./StudyRecall.svelte";
  import StudySteps from "./StudySteps.svelte";
  import StudyCompare from "./StudyCompare.svelte";
  import { PRACTICE_KINDS, readStudyWidget } from "../../../sage/study-widgets.ts";
  import { store } from "../lib/store.svelte.ts";
  import Md from "./Md.svelte";

  // graded: inside a question card, where a practice widget is the answer box: it checks nothing itself and its work leaves as text.
  let { descriptor, fallback = "", graded = false, text = $bindable(""), started = $bindable(false) }: { descriptor: unknown; fallback?: string; graded?: boolean; text?: string; started?: boolean } = $props();
  const widget = $derived(readStudyWidget(descriptor));
  const practice = $derived(!!widget && PRACTICE_KINDS.includes(widget.kind)); // fills the chat column: no Expand
  const view = $derived(widget ? viewOf(`${store.state.sessionId ?? ""}:${widget.id}`, widget) : undefined);
  let SolidView = $state<typeof import("./StudySolid.svelte").default>();
  let loading = $state(false), unavailable = $state(false);
  let dlg: HTMLDialogElement | undefined = $state(), opener: HTMLButtonElement | undefined = $state();
  let expanded = $state(false);

  async function loadSolid() {
    if (view) view.solid = true;
    if (SolidView) return;
    loading = true;
    try { SolidView = (await import("./StudySolid.svelte")).default; }
    catch { unavailable = true; }
    finally { loading = false; }
  }
  $effect(() => { if (view?.solid && !SolidView && !loading && !unavailable) void loadSolid(); });

  async function expand() {
    expanded = true; store.widgetOpen = true; // the source pane's native page hides under the dialog (BrowserPane.svelte)
    await tick();
    dlg?.showModal();
  }
  onDestroy(() => { if (expanded) store.widgetOpen = false; }); // a session switch never leaves shortcuts or the source page blocked
  function closed() {
    expanded = false; store.widgetOpen = false;
    opener?.focus({ preventScroll: true }); // the chat stays where it was
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault(); e.stopPropagation(); // Escape closes only this view, not a source pane or question behind it
    dlg?.close();
  }

</script>

{#snippet body()}
  {#if widget && view}
    {#if widget.kind === "graph"}
      <StudyGraph w={widget} bind:values={view.p} />
    {:else if widget.kind === "surface"}
      <StudySurface w={widget} bind:values={view.p} bind:yaw={view.yaw} bind:tilt={view.tilt} bind:a={view.a} bind:b={view.b} />
    {:else if widget.kind === "map"}
      <StudyMap w={widget} onexpand={expanded ? undefined : expand} />
    {:else if widget.kind === "ledger"}
      <StudyLedger w={widget} bind:s={view.work} {graded} bind:text bind:started />
    {:else if widget.kind === "tree"}
      <StudyTree w={widget} bind:s={view.work} {graded} bind:text bind:started />
    {:else if widget.kind === "recall"}
      <StudyRecall w={widget} bind:s={view.work} {graded} bind:text bind:started />
    {:else if widget.kind === "steps"}
      <StudySteps w={widget} bind:s={view.work} {graded} bind:text bind:started />
    {:else if widget.kind === "compare"}
      <StudyCompare w={widget} bind:s={view.work} />
    {:else if widget.kind === "plot"}
      <StudyPlot family={widget.family} bind:a={view.a} bind:b={view.b} />
    {:else if SolidView && view.solid}
      <SolidView solid={widget.solid} radius={widget.radius} bind:slice={view.slice} bind:yaw={view.yaw} bind:tilt={view.tilt} />
    {:else if unavailable}
      <p role="status">The 3D view is unavailable. Use the explanation above.</p>
    {:else}
      <button type="button" class="small" disabled={loading} onclick={loadSolid}>{loading ? "Loading 3D demo…" : "Open 3D demo"}</button>
    {/if}
  {/if}
{/snippet}

{#if widget}
  <!-- Part of the reply, not a box beside it: a heading like the reply's own, then the live stage. -->
  <figure class="example">
    <figcaption class="top">
      <span><span class="kicker">{graded ? "Your answer" : practice ? "Practice · not graded" : "Activity · not graded"}</span><span class="title">{widget.title}</span></span>
      {#if !practice}<button type="button" class="quiet tiny" bind:this={opener} aria-haspopup="dialog" onclick={expand}>Expand</button>{/if}
    </figcaption>
    {#if widget.summary}<div class="summary"><Md text={widget.summary} inline /></div>{/if}
    <div class="stage">{@render body()}</div>
  </figure>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape closes the dialog) -->
  <dialog class="expanded" bind:this={dlg} aria-label="{widget.title}, expanded" onclose={closed} onkeydown={keys}>
    {#if expanded}
      <div class="top">
        <h2>{widget.title}</h2>
        <button type="button" class="quiet small" onclick={() => dlg?.close()}>Close <kbd>Esc</kbd></button>
      </div>
      {#if widget.summary}<div class="summary"><Md text={widget.summary} inline /></div>{/if}
      {@render body()}
    {/if}
  </dialog>
{:else}
  <p class="widget-note">{fallback || "This interactive example is unavailable. The lesson text is still available."}</p>
{/if}

<style>
  .example { margin: 1.5rem 0 1.25rem; padding: 0; animation: rise .4s var(--ease) both; }
  .summary { margin: .25rem 0 0; color: var(--muted); font-size: .95rem; }
  .top { display: flex; align-items: baseline; gap: .5rem; }
  .top > :first-child { flex: 1; min-width: 0; }
  .kicker { display: block; font: 400 .7rem var(--mono); color: var(--accent); margin-bottom: .15rem; }
  .title, h2 { font: 400 1.35rem/1.2 var(--serif); margin: 0; color: var(--ink); }
  /* The live part sits on the page's dot grid, framed by a hairline, so it reads as part of the lesson. */
  .stage { margin-top: .75rem; padding: .9rem 1rem 1rem; border: 1px solid var(--line); border-radius: var(--r-lg, 1rem);
    background: radial-gradient(circle, var(--dot) 1px, transparent 1.2px) 0 0 / 16px 16px, color-mix(in srgb, var(--surface) 60%, transparent); }
  .stage > :first-child { margin-top: 0; }
  @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
  :global([data-reduced-motion]) .example { animation: none; }
  p { margin: .35rem 0 0; }
  .widget-note { color: var(--muted); }
  button.small:not(.quiet):not(.primary) { margin-top: .65rem; }
  .expanded { width: min(60rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow: auto; padding: 1rem 1.25rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); color: var(--ink); }
  .expanded::backdrop { background: rgb(0 0 0 / .55); }
  .expanded :global(svg) { max-width: none; }
</style>
