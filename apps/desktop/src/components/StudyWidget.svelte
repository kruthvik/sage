<script module lang="ts">
  import type { StudyWidget as Widget } from "../../../sage/study-widgets.ts";
  import { startOrder } from "../../../sage/study-widgets.ts";
  // One state per session and widget ID, shared by the inline and expanded views and kept when the reply re-renders.
  type View = { a: number; b: number; slice: number; yaw: number; tilt: number; solid: boolean; order: string[] };
  const views = new Map<string, View>();
  function viewOf(key: string, w: Widget) {
    const known = views.get(key);
    if (known) return known;
    const v = $state({ a: w.kind === "plot" ? w.a : 0, b: w.kind === "plot" ? w.b : 0, slice: 0, yaw: 25, tilt: 25, solid: false, order: w.kind === "order" ? startOrder(w) : [] });
    views.set(key, v);
    return v;
  }
</script>

<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import StudyPlot from "./StudyPlot.svelte";
  import StudyOrder from "./StudyOrder.svelte";
  import { readStudyWidget, orderAnswer, REVISE } from "../../../sage/study-widgets.ts";
  import { store, type Dialog } from "../lib/store.svelte.ts";

  // ask: the activity question waiting for this widget's answer (an inline activity only).
  let { descriptor, fallback = "", ask }: { descriptor: unknown; fallback?: string; ask?: Dialog } = $props();
  const widget = $derived(readStudyWidget(descriptor));
  const view = $derived(widget ? viewOf(`${store.state.sessionId ?? ""}:${widget.id}`, widget) : undefined);
  let SolidView = $state<typeof import("./StudySolid.svelte").default>();
  let loading = $state(false), unavailable = $state(false);
  let dlg: HTMLDialogElement | undefined = $state(), opener: HTMLButtonElement | undefined = $state();
  let expanded = $state(false);
  let revising = $state(false), change = $state("");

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

  function submit() {
    if (!ask?.tool || !view) return;
    const text = orderAnswer(view.order);
    store.sent[ask.tool] = { text, images: [], files: [] };
    if (expanded) dlg?.close();
    store.answer(ask, { value: text });
  }
  function revise(e: SubmitEvent) {
    e.preventDefault();
    const what = change.trim();
    if (!what || !widget) return;
    if (expanded) dlg?.close();
    if (ask) store.answer(ask, { value: REVISE + what });
    else void store.send(`Change the activity "${widget.title}": ${what}`);
    change = ""; revising = false;
  }
</script>

{#snippet body()}
  {#if widget && view}
    {#if widget.kind === "plot"}
      <StudyPlot family={widget.family} bind:a={view.a} bind:b={view.b} />
    {:else if widget.kind === "order"}
      <StudyOrder bind:items={view.order} label="Items to order" />
    {:else if SolidView && view.solid}
      <SolidView solid={widget.solid} radius={widget.radius} bind:slice={view.slice} bind:yaw={view.yaw} bind:tilt={view.tilt} />
    {:else if unavailable}
      <p role="status">The 3D view is unavailable. Use the explanation above.</p>
    {:else}
      <button type="button" class="small" disabled={loading} onclick={loadSolid}>{loading ? "Loading 3D demo…" : "Open 3D demo"}</button>
    {/if}
  {/if}
{/snippet}

{#snippet actions()}
  {#if widget?.kind === "order"}
    <div class="row">
      {#if ask}<button type="button" class="primary small" onclick={submit}>Submit order</button>
      {:else}<span class="tiny muted">This activity is closed. You can still arrange it.</span>{/if}
      <button type="button" class="quiet small" aria-expanded={revising} onclick={() => (revising = !revising)}>Ask for a change</button>
    </div>
    {#if revising}
      <form class="row" onsubmit={revise}>
        <input bind:value={change} maxlength="500" aria-label="What should change in this activity?" placeholder="For example: harder, fewer steps, about photosynthesis" />
        <button class="small" disabled={!change.trim()}>Send request</button>
      </form>
    {/if}
  {/if}
{/snippet}

{#if widget}
  <figure class="example">
    <figcaption class="top">
      <span class="title">{widget.title}</span>
      <button type="button" class="quiet tiny" bind:this={opener} aria-haspopup="dialog" onclick={expand}>Expand</button>
    </figcaption>
    <p>{widget.summary}</p>
    {@render body()}
    {@render actions()}
  </figure>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape closes the dialog) -->
  <dialog class="expanded" bind:this={dlg} aria-label="{widget.title}, expanded" onclose={closed} onkeydown={keys}>
    {#if expanded}
      <div class="top">
        <h2>{widget.title}</h2>
        <button type="button" class="quiet small" onclick={() => dlg?.close()}>Close <kbd>Esc</kbd></button>
      </div>
      <p>{widget.summary}</p>
      {@render body()}
      {@render actions()}
    {/if}
  </dialog>
{:else}
  <p class="widget-note">{fallback || "This interactive example is unavailable. The lesson text is still available."}</p>
{/if}

<style>
  .example { margin: .85rem 0; padding: .85rem 1rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); }
  .top { display: flex; align-items: center; gap: .5rem; }
  .top > :first-child { flex: 1; min-width: 0; }
  .title, h2 { font: 600 1rem var(--display); margin: 0; }
  p { margin: .35rem 0 0; }
  .widget-note { color: var(--muted); }
  .row { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; margin-top: .65rem; }
  .row input { flex: 1; min-width: 12rem; }
  button.small:not(.quiet):not(.primary) { margin-top: .65rem; }
  .expanded { width: min(60rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow: auto; padding: 1rem 1.25rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); color: var(--ink); }
  .expanded::backdrop { background: rgb(0 0 0 / .55); }
  .expanded :global(svg) { max-width: none; }
</style>
