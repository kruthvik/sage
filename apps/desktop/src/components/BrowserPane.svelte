<script lang="ts">
  import { wheelSideways } from "../lib/hscroll.ts";
  import { onMount, tick } from "svelte";
  import { pageTheme } from "../lib/themes.ts";
  import { pageReply } from "../lib/page-host.ts";
  import { bookmarked, browser, canBack, canForward, clearHistory, places, toggleBookmark, type Tab } from "../lib/browser.svelte.ts";
  import { store } from "../lib/store.svelte.ts";
  import LessonPanel from "./LessonPanel.svelte";
  import SideChat from "./SideChat.svelte";
  import NativePage from "./NativePage.svelte";
  import DocPage from "./DocPage.svelte";
  import ListenPage from "./ListenPage.svelte";
  import PdfPage from "./PdfPage.svelte";
  import { isTauri } from "../lib/pi.ts";
  import { openUrl } from "../lib/os.ts";
  type Section = typeof browser.section;
  const native = isTauri();
  let lastTab = $state<number>();
  const view = $derived(typeof browser.active === "number" ? "browser" : browser.section);
  $effect(() => { if (typeof browser.active === "number") lastTab = browser.active; });

  function showSection(next: Section) {
    if (next === "browser") {
      const tab = browser.tabs.find(t => t.id === lastTab) ?? browser.tabs.at(-1);
      if (tab) browser.active = tab.id;
    } else browser.active = "lesson";
    browser.section = next;
  }

  // A study page Sage made asks for the app's look (apps/sage/page-kit.ts THEMED); it gets it unless Settings turns it off.
  let pane: HTMLElement | undefined = $state();
  onMount(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== "null") return;
      const frame = [...(pane?.querySelectorAll("iframe") ?? [])].find(f => f.contentWindow === e.source);
      if (e.data?.sage === "katex?" || e.data?.sage === "image?") { // bundled maths and pictures (lib/page-host.ts)
        void pageReply(e.data).then(r => r && frame?.contentWindow?.postMessage(r, "*")).catch(() => {});
      } else if (e.data?.sage === "theme?" && store.prefs.themedPages) frame?.contentWindow?.postMessage(pageTheme(), "*");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  let address = $state("");
  let tablist: HTMLDivElement | undefined = $state();
  let editing = $state(false); // a page that finishes loading must not erase an address the learner is typing
  $effect(() => { const url = browser.current?.url ?? ""; if (!editing) address = url; });
  $effect(() => {
    const id = browser.active;
    void tick().then(() => {
      tablist?.querySelector(`#source-tab-${id}`)?.parentElement?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    });
  });
  function tabKeys(e: KeyboardEvent) {
    if (!tablist || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    let next = (at + (e.key === "ArrowLeft" ? -1 : 1) + tabs.length) % tabs.length;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    tabs[next]?.focus();
  }

  // The pane's views, with what each holds; "browser" is every open page (sources, Sage's pages, the web).
  const VIEWS: { id: Section; label: string; icon: string }[] = [
    { id: "plan", label: "Plan", icon: "M4 5h12M4 10h12M4 15h8" },
    { id: "sources", label: "Sources", icon: "M5 3h7l3 3v11H5zM12 3v3h3" },
    { id: "resources", label: "Resources", icon: "M4 6l6-3 6 3-6 3zM4 10l6 3 6-3M4 14l6 3 6-3" },
    { id: "chat", label: "Side chat", icon: "M4 5h12v8H9l-4 3v-3H4z" },
    { id: "browser", label: "Pages", icon: "M3 5h14v11H3zM3 8h14" },
  ];
  const sideBusy = $derived(store.side?.tabs.some(t => t.busy) ?? false);
  /** What a page is, for its tab icon: a PDF, a document or picture, Sage's own page, or the web. */
  const kindOf = (t: Tab) => /\.pdf$/i.test(t.file ?? "") ? "pdf" : t.file && !/\.html?$/i.test(t.file) ? "doc" : t.file ? "sage" : "web";
  const ICON = { pdf: "M5 3h7l3 3v11H5zM8 11h4M8 14h4", doc: "M5 3h7l3 3v11H5zM8 9h4M8 12h4", sage: "M10 3l1.8 4.2L16 9l-4.2 1.8L10 15l-1.8-4.2L4 9l4.2-1.8z", web: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM3 10h14M10 3c2 2 2 12 0 14M10 3c-2 2-2 12 0 14" };
  const go = (tab: Tab) => { if (address.trim()) void store.run(browser.navigate(tab, address)); };
  const control = (tab: Tab, type: "back" | "forward" | "reload") => void store.run(browser.control(tab, type));
  // Page tools for a web page: find in page, zoom, bookmarks; and the list of bookmarks and history (it covers the page,
  // because a native page always draws over the app).
  let tools = $state(false), placesOpen = $state(false), findText = $state(""), findNote = $state(""), placeFilter = $state("");
  async function find(t: Tab, back = false) {
    if (!findText.trim()) { findNote = ""; return; }
    findNote = await browser.find(t, findText, back) ? "" : "No match";
  }
  const matches = (p: { url: string; title: string }) => !placeFilter.trim() || `${p.title} ${p.url}`.toLowerCase().includes(placeFilter.trim().toLowerCase());
  function openPlace(t: Tab, url: string) { placesOpen = false; void store.run(browser.navigate(t, url)); }
  const when = (at: number) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function newTab() { void browser.open({ title: "New tab", url: "https://duckduckgo.com/" }); }
  async function closeTab(id: number) {
    browser.section = "browser";
    browser.close(id);
    await tick();
    (tablist?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? document.getElementById("source-new-tab"))?.focus();
  }
</script>

<aside class="pane" aria-label="Lesson and sources" bind:this={pane}>
  <header class="reader-header">
    <h2 class="sr-only">{browser.expanded ? "Source reader" : "Lesson and sources"}</h2>
    <div class="reader-views" role="group" aria-label="Study views">
      {#each VIEWS as v (v.id)}
        <button type="button" class="view" aria-pressed={view === v.id} title={v.label} onclick={() => showSection(v.id)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d={v.icon} /></svg>
          <span class="label">{v.label}</span>
          {#if v.id === "browser" && browser.tabs.length}<span class="badge" aria-label="{browser.tabs.length} open">{browser.tabs.length}</span>{/if}
          {#if v.id === "chat" && sideBusy}<span class="dot" aria-label="working"></span>{/if}
        </button>
      {/each}
    </div>
    {#if browser.current}
      <button id="source-expand" type="button" class="quiet glyph" title={browser.expanded ? "Back to lesson" : "Expand reader"} aria-label={browser.expanded ? "Back to lesson" : "Expand reader"} onclick={() => (browser.expanded = !browser.expanded)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d={browser.expanded ? "M8 3v5H3M12 17v-5h5" : "M3 8V3h5M17 12v5h-5"} /></svg>
      </button>
    {/if}
  </header>
  <div class="tabbar" hidden={view !== "browser"}>
    <div class="tablist" bind:this={tablist} role="tablist" tabindex="-1" aria-label="Open pages" onkeydown={tabKeys} onwheel={wheelSideways}>
      {#each browser.tabs as t (t.id)}
        <div class="ptab" class:on={browser.active === t.id}>
          <button type="button" role="tab" id="source-tab-{t.id}" aria-controls="source-body" tabindex={browser.active === t.id ? 0 : -1} aria-selected={browser.active === t.id} title={t.title} onclick={() => (browser.active = t.id)}>
            {#if t.load === "loading"}<span class="spin" aria-hidden="true"></span>{:else}<svg viewBox="0 0 20 20" aria-hidden="true"><path d={ICON[kindOf(t)]} /></svg>{/if}
            <span class="name">{t.title}</span>
          </button>
          <button type="button" class="x" title="Close tab" aria-label="Close {t.title}" onclick={() => void closeTab(t.id)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8" /></svg></button>
        </div>
      {/each}
    </div>
    <button id="source-new-tab" class="quiet glyph" type="button" title="New tab" aria-label="New tab" onclick={newTab}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 5v10M5 10h10" /></svg>
    </button>
  </div>

  {#if browser.current && view === "browser"}
    {@const t = browser.current}
    <form class="bar" onsubmit={e => { e.preventDefault(); go(t); }}>
      <div class="nav" role="group" aria-label="Page navigation">
        {#if native && !t.file}
          <button type="button" class="quiet glyph" title="Go back" aria-label="Go back" disabled={!canBack(t)} onclick={() => control(t, "back")}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg></button>
          <button type="button" class="quiet glyph" title="Go forward" aria-label="Go forward" disabled={!canForward(t)} onclick={() => control(t, "forward")}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg></button>
        {/if}
        <button type="button" class="quiet glyph" title="Reload" aria-label="Reload" onclick={() => control(t, "reload")}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 9a6 6 0 1 0-.8 4M16 4v5h-5" /></svg></button>
      </div>
      <label class="address">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d={t.file ? ICON[kindOf(t)] : "M8.5 3.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 12l4.5 4.5"} /></svg>
        <input bind:value={address} onfocus={e => { editing = true; e.currentTarget.select(); }} onblur={() => { editing = false; address = t.url; }} aria-label="Address or search" placeholder="Search or type an address" />
      </label>
      {#if native && !t.file}
        <button type="button" class="quiet glyph" title="Reader view" aria-label="Reader view" aria-pressed={!!t.reader} onclick={() => void store.run(browser.toggleReader(t))}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4h12v12H4zM7 8h6M7 11h6M7 14h3" /></svg></button>
        <button type="button" class="quiet glyph" title="Add selection to chat" aria-label="Add selection to chat" onmousedown={e => e.preventDefault()} onclick={() => void store.run(browser.quoteInChat(t))}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7h4v3.5c0 2-1 3-3 3.5M11 7h4v3.5c0 2-1 3-3 3.5" /></svg></button>
        <button type="button" class="quiet glyph" title="Add selection or article to sources" aria-label="Add selection or article to sources" onmousedown={e => e.preventDefault()} onclick={() => void store.run(browser.addToSources(t))}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3h7l3 3v11H5zM10 9v5M7.5 11.5h5" /></svg></button>
      {/if}
      <button type="button" class="quiet glyph" title="Ask Sage about this page" aria-label="Ask Sage about this page" onclick={() => (store.draft = `${store.draft}${store.draft ? " " : ""}(I'm looking at ${t.file ? `"${t.title}"` : t.url}) `)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5h12v8H9l-4 3v-3H4z" /></svg></button>
      {#if native && !t.file}<button type="button" class="quiet glyph" title="Find, zoom and bookmarks" aria-label="Find, zoom and bookmarks" aria-expanded={tools} aria-pressed={tools} onclick={() => { tools = !tools; if (!tools) placesOpen = false; }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h.01M10 10h.01M15 10h.01" /></svg></button>{/if}
      {#if !t.file}<button type="button" class="quiet glyph" title="Open in your browser" aria-label="Open in your browser" onclick={() => openUrl(t.popupUrl ?? t.requestedUrl ?? t.url)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11 4h5v5M16 4l-7 7M14 12v4H4V6h4" /></svg></button>{/if}
    </form>
    {#if tools && native && !t.file}
      <div class="tools" role="toolbar" aria-label="Page tools">
        <form class="find" role="search" onsubmit={e => { e.preventDefault(); void find(t); }}>
          <input bind:value={findText} aria-label="Find in page" placeholder="Find in page" oninput={() => (findNote = "")} onkeydown={e => { if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); void find(t, true); } else if (e.key === "Escape") tools = false; }} />
          <button type="button" class="quiet glyph" title="Previous match" aria-label="Previous match" onclick={() => void find(t, true)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 12 5-5 5 5" /></svg></button>
          <button type="submit" class="quiet glyph" title="Next match" aria-label="Next match"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5" /></svg></button>
          {#if findNote}<span class="small muted" role="status">{findNote}</span>{/if}
        </form>
        <div class="zoom" role="group" aria-label="Zoom">
          <button type="button" class="quiet glyph" title="Zoom out" aria-label="Zoom out" onclick={() => void store.run(browser.zoom(t, -1))}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10" /></svg></button>
          <button type="button" class="quiet small pct" title="Reset zoom" aria-label="Zoom {Math.round((t.zoom ?? 1) * 100)}%, reset" onclick={() => void store.run(browser.zoom(t, 0))}>{Math.round((t.zoom ?? 1) * 100)}%</button>
          <button type="button" class="quiet glyph" title="Zoom in" aria-label="Zoom in" onclick={() => void store.run(browser.zoom(t, 1))}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10M10 5v10" /></svg></button>
        </div>
        <button type="button" class="quiet glyph" title={bookmarked(t.url) ? "Remove bookmark" : "Bookmark this page"} aria-label={bookmarked(t.url) ? "Remove bookmark" : "Bookmark this page"} aria-pressed={bookmarked(t.url)} onclick={() => toggleBookmark(t.url, t.title)}><svg viewBox="0 0 20 20" aria-hidden="true" class:filled={bookmarked(t.url)}><path d="M6 3h8v14l-4-3-4 3z" /></svg></button>
        <button type="button" class="quiet small" aria-expanded={placesOpen} onclick={() => (placesOpen = !placesOpen)}>Bookmarks and history</button>
      </div>
    {/if}
    {#if t.load === "failed" || t.popupUrl}
      <div class="page-status" role="status">
        {#if t.popupUrl}
          This page asked to open a new window. <button type="button" class="quiet small" onclick={() => { void browser.open({ url: t.popupUrl }); t.popupUrl = undefined; }}>Open in a new tab</button><button type="button" class="quiet small" onclick={() => openUrl(t.popupUrl!)}>Open in your browser</button><button type="button" class="quiet small" onclick={() => { t.popupUrl = undefined; }}>Dismiss</button>
        {:else}
          This page did not load. <button type="button" class="quiet small" onclick={() => control(t, "reload")}>Try again</button>
        {/if}
      </div>
    {:else if t.load === "loading"}<div class="loading" role="status" aria-label="Loading page"></div>{/if}
  {/if}

  <div class="body" id="source-body" role={browser.current ? "tabpanel" : undefined} aria-labelledby={browser.current ? `source-tab-${browser.current.id}` : undefined}>
    {#if view === "browser" && !browser.current}
      <div class="empty-sources">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14v11H3zM3 8h14" /></svg>
        <h3>No pages open</h3>
        <p class="small muted">Sources you open, pages Sage shows you and web pages appear here as tabs.</p>
        <div class="row"><button type="button" class="small" onclick={newTab}>Search the web</button><button type="button" class="small quiet" onclick={() => showSection("sources")}>Open a source</button></div>
      </div>
    {/if}
    {#if placesOpen && tools && browser.current && !browser.current.file && view === "browser"}
      {@const t = browser.current}
      <section class="places" aria-label="Bookmarks and history">
        <input bind:value={placeFilter} aria-label="Filter bookmarks and history" placeholder="Filter" />
        <h3>Bookmarks</h3>
        {#each places.bookmarks.filter(matches) as p (p.url)}
          <div class="place"><button type="button" class="link" title={p.url} onclick={() => openPlace(t, p.url)}><span>{p.title}</span><small>{p.url}</small></button><button type="button" class="quiet glyph" title="Remove bookmark" aria-label="Remove bookmark {p.title}" onclick={() => toggleBookmark(p.url, p.title)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8" /></svg></button></div>
        {:else}<p class="small muted">{places.bookmarks.length ? "No bookmark matches." : "No bookmarks yet. Use the bookmark button to keep a page."}</p>{/each}
        <h3>History {#if places.history.length}<button type="button" class="quiet small" onclick={clearHistory}>Clear</button>{/if}</h3>
        {#each places.history.filter(matches).slice(0, 100) as p (p.url)}
          <div class="place"><button type="button" class="link" title={p.url} onclick={() => openPlace(t, p.url)}><span>{p.title}</span><small>{when(p.at)} · {p.url}</small></button></div>
        {:else}<p class="small muted">{places.history.length ? "No page matches." : "Pages you visit here show up in this list."}</p>{/each}
      </section>
    {/if}
    {#if browser.current?.reader && view === "browser"}
      {@const a = browser.current.reader}
      <article class="reader" aria-label="Reader view">
        <h3>{a.title}</h3>
        {#if a.byline}<p class="small muted">{a.byline}</p>{/if}
        {#each a.blocks as b}
          {#if /^h[1-6]$/.test(b.tag)}<h4>{b.text}</h4>
          {:else if b.tag === "li"}<p class="li">{b.text}</p>
          {:else if b.tag === "pre"}<pre>{b.text}</pre>
          {:else if b.tag === "blockquote"}<blockquote>{b.text}</blockquote>
          {:else}<p>{b.text}</p>{/if}
        {/each}
      </article>
    {/if}
    <div class="lesson-content" hidden={view === "browser" || view === "chat"}><LessonPanel section={browser.section === "browser" || browser.section === "chat" ? "plan" : browser.section} /></div>
    <!-- Kept mounted: switching views keeps the side chat on the tab you were in. -->
    <div class="chat-view" hidden={view !== "chat"}><SideChat /></div>
    {#each browser.tabs.filter(t => browser.live.includes(t.id)) as t (t.id)}
      {#key t.rev}
        {#if native && !t.file}
          <NativePage tab={t} shown={browser.visible && browser.active === t.id && !t.reader && !(placesOpen && tools) && !store.verdict && !store.preview && !store.widgetOpen && store.view === "chat"} />
        {:else if /\.pdf$/i.test(t.file ?? "")}
          <PdfPage tab={t} shown={browser.active === t.id} />
        {:else if /\.listen\.md$/i.test(t.file ?? "")}
          <ListenPage tab={t} shown={browser.active === t.id} />
        {:else if /\.(md|markdown|txt|png|jpe?g|gif|webp|svg)$/i.test(t.file ?? "")}
          <DocPage tab={t} shown={browser.active === t.id} />
        {:else}
        <!-- Pages from Sage run without the app's origin (no allow-same-origin): they can show and submit, nothing else.
             Web pages keep their own origin so sites work; that origin is never the app's. -->
        <iframe title={t.title} src={t.src} hidden={browser.active !== t.id}
          sandbox={t.file ? "allow-scripts allow-forms allow-modals allow-popups allow-downloads" : "allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-same-origin"}
          allow="fullscreen; clipboard-write; autoplay"></iframe>
        {/if}
      {/key}
    {/each}
  </div>
</aside>

<style>
  /* Attached to the window's right edge, like the sidebar on the left. */
  @keyframes slide { from { opacity: 0; transform: translateX(10px); } }
  .pane { animation: slide .24s var(--ease) both; }
  .pane { border-left: 1px solid var(--line); overflow: hidden; background: var(--side, var(--surface)); display: flex; flex-direction: column; min-height: 0; min-width: 0; container-type: inline-size; }
  svg { width: 1rem; height: 1rem; flex: none; fill: none; stroke: currentColor; stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round; }

  /* Views: one segmented control; icons with labels, icons alone when the pane is narrow. */
  .reader-header { display: flex; align-items: center; gap: .4rem; padding: .65rem .65rem .45rem; }
  .reader-views { display: flex; flex: 1; min-width: 0; gap: .125rem; padding: .2rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--paper); }
  .view { position: relative; flex: 1 1 0; min-width: 0; display: flex; align-items: center; justify-content: center; gap: .3rem; padding: .32rem .3rem; border: 1px solid transparent; border-radius: var(--r); background: none; font-size: .76rem; color: var(--muted); transition: background .12s ease-out, color .12s ease-out; }
  .view .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .view:hover:not(:disabled) { color: var(--ink); }
  .view[aria-pressed="true"] { background: var(--raised); border-color: var(--line); color: var(--ink); font-weight: 600; }
  /* Narrow pane: the open view keeps its name, the others show their icon (the name is in the tooltip). */
  @container (max-width: 420px) { .view:not([aria-pressed="true"]) .label { display: none; } .view { flex: 0 1 2.2rem; } .view[aria-pressed="true"] { flex: 1 1 auto; } .view:not([aria-pressed="true"]) .badge, .view:not([aria-pressed="true"]) .dot { position: absolute; top: -.3rem; right: -.2rem; } }
  .badge { min-width: 1.05rem; height: 1.05rem; padding: 0 .25rem; border-radius: 999px; display: grid; place-items: center; font: 600 .62rem/1 var(--mono); font-variant-numeric: tabular-nums; background: var(--accent-soft); color: var(--ink); }
  .dot { width: .4rem; height: .4rem; border-radius: 50%; background: var(--accent); }
  @media (forced-colors: active) { .view[aria-pressed="true"] { text-decoration: underline double; } }

  /* Page tabs: like a browser's, each with its kind and its own close button. */
  .tabbar { display: flex; align-items: center; gap: .25rem; padding: .15rem .5rem .4rem; border-bottom: 1px solid var(--line); }
  .tablist { flex: 1; min-width: 0; display: flex; gap: .2rem; overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain; }
  /* Tabs shrink like a browser's before the strip has to scroll. */
  .ptab { flex: 0 1 12rem; min-width: 5.5rem; display: flex; align-items: center; max-width: 12rem; border: 1px solid transparent; border-radius: var(--r); transition: background .12s ease-out, border-color .12s ease-out; }
  .ptab:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
  .ptab.on { background: var(--raised); border-color: var(--line); }
  .ptab > button[role="tab"] { min-width: 0; display: flex; align-items: center; gap: .35rem; padding: .3rem .2rem .3rem .55rem; border: 0; background: none; font-size: .8rem; color: var(--muted); }
  .ptab.on > button[role="tab"] { color: var(--ink); font-weight: 600; }
  .ptab > button[role="tab"]:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r); }
  .ptab svg { width: .9rem; height: .9rem; color: var(--accent); }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { flex: none; display: grid; place-items: center; width: 1.4rem; height: 1.4rem; margin-right: .15rem; padding: 0; border: 0; border-radius: 999px; background: none; color: var(--muted); opacity: 0; transition: opacity .12s ease-out; }
  .x svg { width: .8rem; height: .8rem; }
  .ptab:hover .x, .ptab.on .x, .x:focus-visible { opacity: 1; }
  .x:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 8%, transparent); }
  .spin { flex: none; width: .75rem; height: .75rem; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--accent) 30%, transparent); border-top-color: var(--accent); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  :global([data-reduced-motion]) .spin { animation: none; }
  .glyph { flex: none; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; padding: 0; border-radius: 999px; }

  /* The address bar: one row that never wraps; the address takes the room left. */
  .bar { display: flex; align-items: center; gap: .25rem; padding: .4rem .5rem; border-bottom: 1px solid var(--line); }
  .nav { display: flex; gap: .1rem; }
  .address { flex: 1; min-width: 0; display: flex; align-items: center; gap: .4rem; padding: 0 .75rem; height: 2rem; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); color: var(--muted); transition: border-color .12s ease-out; }
  .address:focus-within { border-color: var(--accent); color: var(--ink); }
  .address svg { width: .85rem; height: .85rem; }
  .address input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; background: none; font: 400 .78rem var(--mono); color: var(--ink); outline: none; box-shadow: none; text-overflow: ellipsis; }
  .page-status { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem .5rem; padding: .35rem .75rem; color: var(--muted); border-bottom: 1px solid var(--line); font-size: .85rem; }
  @keyframes load { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
  .loading { position: relative; height: 2px; overflow: hidden; background: color-mix(in srgb, var(--accent) 15%, transparent); }
  .loading::after { content: ""; position: absolute; inset: 0 auto 0 0; width: 40%; background: var(--accent); animation: load 1.1s ease-in-out infinite; }
  :global([data-reduced-motion]) .loading::after { animation: none; width: 100%; opacity: .5; }

  .lesson-content:not([hidden]), .chat-view:not([hidden]) { display: contents; }
  .empty-sources { display: grid; justify-items: center; gap: .35rem; margin: 1.25rem .8rem; padding: 1.75rem 1rem; text-align: center; border: 1px dashed var(--line); border-radius: var(--r-lg); background: color-mix(in srgb, var(--accent) 3%, var(--surface)); }
  .empty-sources > svg { width: 1.6rem; height: 1.6rem; color: var(--accent); }
  .empty-sources h3 { margin: 0; font: 400 1.35rem/1.2 var(--serif); }
  .empty-sources p { margin: 0 0 .4rem; max-width: 22rem; }
  .empty-sources .row { display: flex; flex-wrap: wrap; justify-content: center; gap: .4rem; }
  .reader-header h2 { font: 600 1rem var(--display); margin: 0; }
  .body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; overflow-x: hidden; }
  .body :global(aside.lesson) { border-left: none; flex: 1; }
  .reader { padding: 1rem 1.25rem 2rem; max-width: 42rem; margin: 0 auto; font: 400 1rem/1.65 var(--serif); user-select: text; }
  .reader h3 { margin: 0 0 .25rem; font: 400 1.5rem/1.25 var(--serif); }
  .reader h4 { margin: 1.25rem 0 .25rem; font: 600 1.1rem/1.3 var(--serif); }
  .reader p { margin: .6rem 0; }
  .reader .li { padding-left: 1rem; text-indent: -.7rem; }
  .reader .li::before { content: "• "; color: var(--accent); }
  .reader pre { margin: .6rem 0; padding: .6rem .75rem; overflow-x: auto; border-radius: var(--r); background: var(--paper); font: 400 .82rem/1.5 var(--mono); }
  .reader blockquote { margin: .6rem 0; padding-left: .8rem; border-left: 2px solid var(--line); color: var(--muted); }
  .glyph[aria-pressed="true"] { background: var(--accent-soft); color: var(--ink); }
  .tools { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem .5rem; padding: .3rem .5rem; border-bottom: 1px solid var(--line); }
  .find { flex: 1 1 12rem; min-width: 0; display: flex; align-items: center; gap: .1rem; }
  .find input { flex: 1; min-width: 0; height: 1.8rem; padding: 0 .65rem; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); font-size: .8rem; }
  .zoom { display: flex; align-items: center; }
  .pct { min-width: 3.2rem; font: 500 .74rem var(--mono); font-variant-numeric: tabular-nums; }
  svg.filled path { fill: currentColor; }
  .places { padding: .5rem .75rem 1.5rem; display: grid; gap: .2rem; align-content: start; }
  .places input { height: 2rem; padding: 0 .75rem; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); font-size: .82rem; margin-bottom: .3rem; }
  .places h3 { display: flex; align-items: center; justify-content: space-between; margin: .6rem 0 .15rem; font-size: .72rem; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .place { display: flex; align-items: center; gap: .25rem; border-radius: var(--r); }
  .place:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
  .place .link { flex: 1; min-width: 0; display: grid; gap: .05rem; padding: .35rem .5rem; border: 0; background: none; text-align: left; color: var(--ink); }
  .place .link span, .place .link small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .place .link span { font-size: .84rem; }
  .place .link small { font-size: .72rem; color: var(--muted); }
  iframe { flex: 1; width: 100%; border: none; background: #fff; }
</style>
