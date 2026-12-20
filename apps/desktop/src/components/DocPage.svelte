<script lang="ts">
  // A Markdown file in the app's own reader: theme, fonts and maths as in chat, with the same tools as the PDF reader.
  import { mount, tick, unmount } from "svelte";
  import { mermaidMap } from "../../../sage/study-widgets.ts";
  import StudyWidget from "./StudyWidget.svelte";
  import type { Tab } from "../lib/browser.svelte.ts";
  import { openPath } from "../lib/os.ts";
  import { isTauri } from "../lib/pi.ts";
  import Md from "./Md.svelte";

  let { tab, shown }: { tab: Tab; shown: boolean } = $props();
  let body = $state<string | null>(null), failed = $state(false);
  let zoom = $state(100), query = $state(""), searchNote = $state("");
  let paper = $state<HTMLDivElement>();
  let headings = $state<HTMLElement[]>([]), matches = $state.raw<Range[]>([]), current = $state(-1);

  // Also plain text (kept as written) and pictures: sources live outside the asset protocol's scope.
  const ext = $derived(tab.file?.split(".").pop()?.toLowerCase() ?? "");
  const picture = $derived(/^(png|jpe?g|gif|webp|svg)$/.test(ext));
  let img = $state("");
  $effect(() => {
    const file = tab.file, src = tab.src, pic = picture, svg = ext === "svg";
    // The app reads files through its guarded command (as PdfPage does): the asset URL is not fetchable from the page.
    const read = isTauri() && file
      ? import("@tauri-apps/api/core").then(core => core.invoke<ArrayBuffer>("read_study_file", { path: file }))
      : fetch(src).then(r => (r.ok ? r.arrayBuffer() : Promise.reject()));
    let url = "";
    read.then(b => {
      if (pic) { url = img = URL.createObjectURL(new Blob([b], svg ? { type: "image/svg+xml" } : {})); body = ""; }
      else body = new TextDecoder().decode(b);
    }, () => (failed = true));
    return () => { if (url) URL.revokeObjectURL(url); };
  });
  // Contents list comes from the rendered headings, so it always matches what is on the page.
  $effect(() => {
    if (body === null || !paper) return;
    const root = paper;
    void tick().then(() => (headings = [...root.querySelectorAll<HTMLElement>(".prose h1, .prose h2, .prose h3")]));
  });
  // Mermaid diagrams (mind maps, flowcharts) in a resource are drawn as concept maps, not shown as code.
  $effect(() => {
    if (body === null || !paper) return;
    const root = paper, mounted: ReturnType<typeof mount>[] = [];
    void tick().then(() => root.querySelectorAll<HTMLElement>("pre > code.language-mermaid").forEach((code, i) => {
      const descriptor = mermaidMap(`doc-map-${i}`, "Diagram", code.textContent ?? "");
      if (!descriptor) return;
      const host = document.createElement("div"); host.className = "doc-map";
      code.parentElement!.replaceWith(host);
      mounted.push(mount(StudyWidget, { target: host, props: { descriptor } }));
    }));
    return () => mounted.forEach(m => void unmount(m));
  });
  $effect(() => () => { CSS.highlights?.delete("doc-find"); CSS.highlights?.delete("doc-find-current"); });

  function find() {
    const term = query.trim().toLocaleLowerCase();
    matches = []; current = -1;
    CSS.highlights?.delete("doc-find"); CSS.highlights?.delete("doc-find-current");
    if (!term || !paper) { searchNote = ""; return; }
    const walk = document.createTreeWalker(paper.querySelector(".prose") ?? paper, NodeFilter.SHOW_TEXT), found: Range[] = [];
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const text = node.textContent?.toLocaleLowerCase() ?? "";
      for (let at = text.indexOf(term); at >= 0; at = text.indexOf(term, at + term.length)) {
        const range = new Range(); range.setStart(node, at); range.setEnd(node, at + term.length); found.push(range);
      }
    }
    matches = found;
    if (CSS.highlights && matches.length) CSS.highlights.set("doc-find", new Highlight(...matches));
    searchNote = matches.length ? "" : "No matches.";
    if (matches.length) step(1);
  }
  function step(by: number) {
    if (!matches.length) return;
    current = (current + by + matches.length) % matches.length;
    const range = matches[current]!;
    CSS.highlights?.set("doc-find-current", new Highlight(range));
    range.startContainer.parentElement?.scrollIntoView({ block: "center" });
  }
</script>

<section class="doc" hidden={!shown} aria-label="Markdown reader">
  <!-- One toolbar row: find on the left, then sections, zoom and the external app. -->
  <div class="controls">
    {#if body !== null && !failed && !picture}
      <form class="find" onsubmit={e => { e.preventDefault(); if (matches.length && current >= 0) step(1); else find(); }}>
        <input type="search" aria-label="Search document" placeholder="Find in page" bind:value={query} oninput={() => { matches = []; current = -1; }} />
        {#if matches.length}
          <button type="button" class="quiet" onclick={() => step(-1)} aria-label="Previous match">↑</button>
          <button type="button" class="quiet" onclick={() => step(1)} aria-label="Next match">↓</button>
        {/if}
        <span role="status" class="tiny">{matches.length ? `${current + 1} of ${matches.length}` : searchNote}</span>
      </form>
    {/if}
    {#if headings.length}<select aria-label="Jump to section" onchange={e => { headings[Number(e.currentTarget.value)]?.scrollIntoView({ block: "start" }); e.currentTarget.value = ""; }}>
      <option value="">Sections…</option>
      {#each headings as h, i}<option value={i}>{h.tagName === "H3" ? " " : ""}{h.textContent}</option>{/each}
    </select>{/if}
    <select aria-label="Zoom" bind:value={zoom}>
      {#each [75, 90, 100, 115, 130, 150] as percent}<option value={percent}>{percent}%</option>{/each}
    </select>
    <button type="button" class="quiet" title="Open file externally" onclick={() => tab.file && openPath(tab.file)}>Open externally</button>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to an independently scrolling document) -->
  <div class="paper" bind:this={paper} role="region" aria-label="Document" tabindex="0" style:font-size="{zoom}%">
    {#if failed}<p role="status">Sage could not read this file. You can try opening the file externally.</p>
    {:else if body === null}<p role="status">Loading…</p>
    {:else if picture}<img class="pic" src={img} alt={tab.title} />
    {:else if ext === "txt"}<pre class="prose plain">{body}</pre>
    {:else}<Md text={body} />{/if}
  </div>
</section>

<style>
  .doc { display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; color: var(--ink); }
  .doc[hidden] { display: none; }
  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; padding: .4rem .65rem; border-bottom: 1px solid var(--line); font-size: .82rem; }
  .find { display: flex; flex: 1 1 12rem; align-items: center; gap: .3rem; min-width: 0; }
  .find input { flex: 1; min-width: 0; }
  .controls button, .controls select { padding: .25rem .5rem; font-size: inherit; }
  .controls select { max-width: 14rem; }
  .paper { flex: 1; min-height: 0; overflow-y: auto; padding: 1.2rem 1rem 2.5rem; background: color-mix(in srgb, var(--ink) 4%, var(--paper)); }
  /* The resource sits on a sheet, like a printed handout. */
  .doc :global(.prose) { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 2rem 2.4rem 2.4rem; box-shadow: 0 1px 3px color-mix(in srgb, var(--ink) 8%, transparent); }
  .doc :global(.doc-map) { margin: 1rem 0; }
  /* A study resource reads like a designed handout: a measured column, a title with its subtitle, marked sections. */
  .doc :global(.prose) { max-width: 46rem; margin: 0 auto; line-height: 1.65; }
  .doc :global(.prose > h1:first-child) { font-size: 1.9em; line-height: 1.15; margin: .2rem 0 .3rem; color: var(--accent); }
  .doc :global(.prose > h1:first-child + p) { color: var(--muted); margin-top: 0; }
  .doc :global(.prose h2) { margin-top: 1.8rem; padding-bottom: .35rem; border-bottom: 1px dotted var(--line); }
  .doc :global(.prose tbody tr:nth-child(even)) { background: color-mix(in srgb, var(--ink) 4%, transparent); }
  .pic { display: block; max-width: 100%; margin: 0 auto; }
  .plain { white-space: pre-wrap; font: inherit; }
  :global(::highlight(doc-find)) { background: color-mix(in srgb, var(--accent) 25%, transparent); }
  :global(::highlight(doc-find-current)) { background: var(--accent); color: var(--paper); }
</style>
