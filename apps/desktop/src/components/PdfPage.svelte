<script lang="ts">
  import type { PDFDocumentProxy } from "pdfjs-dist";
  import type { Tab } from "../lib/browser.svelte.ts";
  import { isTauri } from "../lib/pi.ts";
  import { openPath } from "../lib/os.ts";
  import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
  import "pdfjs-dist/web/pdf_viewer.css";

  let { tab, shown }: { tab: Tab; shown: boolean } = $props();
  let pdf = $state.raw<PDFDocumentProxy>();
  let page = $state(1), zoom = $state(100), query = $state("");
  let failed = $state(false), searching = $state(false);
  let result = $state<number[] | null>(null), searchNote = $state("");
  let canvas = $state<HTMLCanvasElement>();
  let text = $state<HTMLDivElement>();
  let pdfjs: typeof import("pdfjs-dist");
  let searchId = 0;
  // Sage opened this source at a page (open_source): go there once the document is loaded.
  $effect(() => { const want = tab.page; if (want && pdf) page = Math.min(Math.max(1, want), pdf.numPages); });

  $effect(() => {
    const file = tab.file, src = tab.src;
    let disposed = false;
    let loading: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    async function open() {
      pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = worker;
      const bytes = isTauri()
        ? await (await import("@tauri-apps/api/core")).invoke<ArrayBuffer>("read_study_file", { path: file })
        : await fetch(src).then(r => { if (!r.ok) throw new Error("PDF unavailable"); return r.arrayBuffer(); });
      if (disposed) return;
      loading = pdfjs.getDocument({ data: new Uint8Array(bytes) });
      const doc = await loading.promise;
      if (!disposed) pdf = doc;
    }
    void open().catch(() => { if (!disposed) failed = true; });
    return () => { disposed = true; searchId++; void loading?.destroy(); };
  });

  $effect(() => {
    const doc = pdf, target = canvas, layer = text, index = page, scale = zoom / 100;
    if (!doc || !target || !layer) return;
    let disposed = false;
    let rendering: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | undefined;
    let selectable: InstanceType<typeof import("pdfjs-dist").TextLayer> | undefined;
    void doc.getPage(index).then(async current => {
      if (disposed) return;
      const viewport = current.getViewport({ scale });
      const ratio = Math.min(devicePixelRatio, 2, 4096 / Math.max(viewport.width, viewport.height));
      target.width = Math.ceil(viewport.width * ratio);
      target.height = Math.ceil(viewport.height * ratio);
      target.style.width = `${viewport.width}px`;
      target.style.height = `${viewport.height}px`;
      layer.replaceChildren();
      layer.style.setProperty("--scale-factor", String(scale));
      layer.style.setProperty("--total-scale-factor", String(scale));
      rendering = current.render({ canvas: target, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      selectable = new pdfjs.TextLayer({ container: layer, viewport, textContentSource: current.streamTextContent() });
      await Promise.all([rendering.promise, selectable.render()]);
    }).catch(() => { if (!disposed) failed = true; });
    return () => { disposed = true; rendering?.cancel(); selectable?.cancel(); };
  });

  async function find() {
    const doc = pdf, term = query.trim().toLocaleLowerCase();
    const id = ++searchId;
    if (!doc || !term) { result = null; searchNote = ""; searching = false; return; }
    searching = true;
    result = null;
    searchNote = "Searching PDF…";
    try {
      let hasText = false;
      const found: number[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const content = await (await doc.getPage(i)).getTextContent();
        if (id !== searchId) return;
        const value = content.items.map(item => "str" in item ? item.str : "").join(" ").trim();
        if (value) hasText = true;
        if (value.toLocaleLowerCase().includes(term)) found.push(i);
      }
      result = found;
      if (found[0]) page = found[0];
      searchNote = found.length ? `Matches on ${found.length} ${found.length === 1 ? "page" : "pages"}.` : hasText ? "No matches." : "This PDF has no searchable text.";
    } catch { if (id === searchId) searchNote = "This PDF could not be searched."; }
    finally { if (id === searchId) searching = false; }
  }
</script>

<section class="pdf" hidden={!shown} aria-label="PDF reader">
  <div class="controls">
    {#if pdf && !failed}
      <button type="button" disabled={page === 1} onclick={() => page--}>Previous page</button>
      <span aria-live="polite">Page {page} of {pdf.numPages}</span>
      <button type="button" disabled={page >= pdf.numPages} onclick={() => page++}>Next page</button>
      <label>Zoom <select bind:value={zoom}>
        {#each [50, 75, 100, 125, 150, 200] as percent}<option value={percent}>{percent}%</option>{/each}
      </select></label>
    {/if}
    <button type="button" onclick={() => tab.file && openPath(tab.file)}>Open file externally</button>
  </div>
  {#if failed}
    <p role="status">Sage could not preview this PDF. You can try opening the file externally.</p>
  {:else if !pdf}
    <p role="status">Loading PDF…</p>
  {:else}
    <form class="controls" onsubmit={e => { e.preventDefault(); void find(); }}>
      <input type="search" aria-label="Search PDF" placeholder="Search PDF" bind:value={query} />
      <button type="submit" disabled={searching}>Find</button>
      {#if result?.length}<label>Match page <select value={result.includes(page) ? page : ""} onchange={e => { const value = Number(e.currentTarget.value); if (value) page = value; }}>
        <option value="">Select page</option>
        {#each result as match}<option value={match}>{match}</option>{/each}
      </select></label>{/if}
      <span role="status">{searchNote}</span>
    </form>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to an independently scrolling document) -->
    <div class="paper" role="region" aria-label="PDF page" tabindex="0">
      <div class="sheet"><canvas bind:this={canvas} aria-hidden="true"></canvas><div class="textLayer" bind:this={text}></div></div>
    </div>
  {/if}
</section>

<style>
  .pdf { display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; color: var(--ink); }
  .pdf[hidden] { display: none; }
  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; padding: .5rem .65rem; border-bottom: 1px solid var(--line); font-size: .84rem; }
  .controls input { flex: 1 1 9rem; min-width: 0; }
  .controls button, .controls select { padding: .25rem .5rem; font-size: inherit; }
  .paper { overflow: auto; flex: 1; min-height: 0; padding: .75rem; background: var(--paper); }
  .sheet { width: max-content; position: relative; margin-inline: auto; background: white; }
  canvas { display: block; }
  p { padding: .75rem; }
</style>
