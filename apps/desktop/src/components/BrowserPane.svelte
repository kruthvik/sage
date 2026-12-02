<script lang="ts">
  import { onMount, tick } from "svelte";
  import { browser, type Tab } from "../lib/browser.svelte.ts";
  import { store } from "../lib/store.svelte.ts";
  import LessonPanel from "./LessonPanel.svelte";
  import NativePage from "./NativePage.svelte";
  import DocPage from "./DocPage.svelte";
  import PdfPage from "./PdfPage.svelte";
  import { isTauri } from "../lib/pi.ts";
  import { openUrl } from "../lib/os.ts";
  const native = isTauri();

  const frames: Record<number, HTMLIFrameElement> = $state({});
  let address = $state("");
  let tablist: HTMLDivElement | undefined = $state();
  $effect(() => { address = browser.current?.url ?? ""; });
  $effect(() => {
    const id = browser.active;
    void tick().then(() => {
      tablist?.querySelector(`#source-tab-${id}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  });
  function tabKeys(e: KeyboardEvent) {
    if (!tablist || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 :
      (at + (e.key === "ArrowLeft" ? -1 : 1) + tabs.length) % tabs.length;
    tabs[next]?.focus();
  }

  // Activity pages call sage.submit(text). The page IS the question: its Submit sends the answer straight to Sage
  // (graded at once), with no second step in an answer box. Only frames this pane owns are listened to.
  onMount(() => {
    const onMessage = (e: MessageEvent) => {
      const tab = browser.tabs.find(t => frames[t.id]?.contentWindow === e.source);
      if (!tab) return;
      if (e.data?.sage === "theme?") { // an activity page takes the app's look (apps/sage/lesson.ts SUBMIT_HELPER)
        const css = getComputedStyle(document.documentElement);
        const vars = Object.fromEntries(["--paper", "--surface", "--ink", "--muted", "--line", "--accent", "--accent-soft", "--primary", "--on-primary", "--font", "--display", "--mono"].map(k => [k, css.getPropertyValue(k).trim()]).filter(([, v]) => v));
        (e.source as Window | null)?.postMessage({ sage: "theme", vars, dark: matchMedia("(prefers-color-scheme: dark)").matches && document.documentElement.dataset.theme !== "light" }, "*");
        return;
      }
      if (e.data?.sage !== "submit" || typeof e.data.text !== "string") return;
      const text = e.data.text.slice(0, 20_000);
      const d = store.dialogs.find(x => x.ask) ?? store.dialogs[0];
      if (d?.title.startsWith("Sage form\n")) { store.toast("Finish the question set first: the page's answer was not used."); return; }
      if (d?.page && d.method === "editor") { store.answer(d, { value: text }); store.toast("Answer sent. Sage is grading it."); }
      else if (d && (d.method === "editor" || d.method === "input")) { d.prefill = text; d.held = false; }
      else { store.draft = `${store.draft ? `${store.draft}\n` : ""}[from "${tab.title}"] ${text}`; store.toast("Your answer from the page is in the message box."); }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  const go = (tab: Tab) => { if (address.trim()) void store.run(browser.navigate(tab, address)); };
  const control = (tab: Tab, type: "back" | "forward" | "reload") => void store.run(browser.control(tab, type));
  function newTab() { void browser.open({ title: "New tab", url: "https://duckduckgo.com/" }); }
  async function closeTab(id: number) {
    browser.close(id);
    await tick();
    tablist?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
  }
</script>

<aside class="pane" aria-label="Lesson and sources">
  <header class="reader-header">
    <h2>{browser.expanded ? "Source reader" : "Lesson and sources"}</h2>
    {#if browser.current}
      <button id="source-expand" type="button" class="small quiet" onclick={() => (browser.expanded = !browser.expanded)}>{browser.expanded ? "Back to lesson" : "Expand reader"}</button>
    {/if}
  </header>
  <div class="tabbar">
    <div class="tablist" bind:this={tablist} role="tablist" tabindex="-1" aria-label="Lesson and source tabs" onkeydown={tabKeys}>
      <button type="button" role="tab" id="source-tab-lesson" aria-controls="source-body" tabindex={browser.active === "lesson" ? 0 : -1} aria-selected={browser.active === "lesson"} onclick={() => (browser.active = "lesson")}>Lesson</button>
      {#each browser.tabs as t (t.id)}
        <button type="button" role="tab" id="source-tab-{t.id}" aria-controls="source-body" tabindex={browser.active === t.id ? 0 : -1} aria-selected={browser.active === t.id} title={t.title} onclick={() => (browser.active = t.id)}>{t.title}</button>
      {/each}
    </div>
    <div class="tab-actions">
      {#if browser.current}
        <button class="quiet glyph" type="button" title="Close current tab" aria-label="Close current tab" onclick={() => browser.current && void closeTab(browser.current.id)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10m0-10L5 15" /></svg>
        </button>
      {/if}
      <button class="quiet glyph" type="button" title="New tab" aria-label="New tab" onclick={newTab}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
      </button>
    </div>
  </div>

  {#if browser.current}
    {@const t = browser.current}
    <form class="bar row" onsubmit={e => { e.preventDefault(); go(t); }}>
      {#if native && !t.file}
        <button type="button" class="quiet glyph" title="Go back" aria-label="Go back" disabled={!t.canGoBack} onclick={() => control(t, "back")}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg></button>
        <button type="button" class="quiet glyph" title="Go forward" aria-label="Go forward" disabled={!t.canGoForward} onclick={() => control(t, "forward")}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg></button>
      {/if}
      <button type="button" class="quiet glyph" title="Reload" aria-label="Reload" onclick={() => control(t, "reload")}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 9a6 6 0 1 0-.8 4M16 4v5h-5" /></svg></button>
      <input bind:value={address} aria-label="Address or search" placeholder="Address or search" />
      <button type="button" class="quiet small" title="Tell Sage you are looking at this page" onclick={() => (store.draft = `${store.draft}${store.draft ? " " : ""}(I'm looking at ${t.file ? `"${t.title}"` : t.url}) `)}>Ask Sage</button>
      {#if !t.file}<button type="button" class="quiet small" onclick={() => openUrl(t.popupUrl ?? t.requestedUrl ?? t.url)}>Open in browser</button>{/if}
    </form>
    {#if t.load === "loading" || t.load === "failed" || t.popupUrl}
      <div class="page-status" role="status">
        {#if t.popupUrl}
          This page requested a new window. <button type="button" class="quiet small" onclick={() => { t.popupUrl = undefined; }}>Dismiss</button>
        {:else if t.load === "failed"}
          This page did not load. <button type="button" class="quiet small" onclick={() => control(t, "reload")}>Retry</button>
        {:else}
          Loading page…
        {/if}
      </div>
    {/if}
  {/if}

  <div class="body" id="source-body" role="tabpanel" aria-labelledby="source-tab-{browser.active}">
    {#if browser.active === "lesson"}<LessonPanel />{/if}
    {#each browser.tabs.filter(t => browser.live.includes(t.id)) as t (t.id)}
      {#key t.rev}
        {#if native && !t.file}
          <NativePage tab={t} shown={browser.visible && browser.active === t.id && !store.verdict && !store.preview && !store.widgetOpen && store.view === "chat"} />
        {:else if /\.pdf$/i.test(t.file ?? "")}
          <PdfPage tab={t} shown={browser.active === t.id} />
        {:else if t.file?.endsWith(".md")}
          <DocPage tab={t} shown={browser.active === t.id} />
        {:else}
        <!-- Pages from Sage run without the app's origin (no allow-same-origin): they can show and submit, nothing else.
             Web pages keep their own origin so sites work; that origin is never the app's. -->
        <iframe bind:this={frames[t.id]} title={t.title} src={t.src} hidden={browser.active !== t.id}
          sandbox={t.file ? "allow-scripts allow-forms allow-modals allow-popups allow-downloads" : "allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-same-origin"}
          allow="fullscreen; clipboard-write; autoplay"></iframe>
        {/if}
      {/key}
    {/each}
  </div>
</aside>

<style>
  .pane { border-left: 1px solid var(--line); background: var(--surface); display: flex; flex-direction: column; min-height: 0; min-width: 0; }
  .reader-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .35rem .65rem; padding: .55rem .75rem; }
  .reader-header h2 { font: 600 1rem var(--display); margin: 0; }
  .tabbar, .tablist, .tab-actions { display: flex; align-items: center; gap: .2rem; }
  .tabbar { padding: .2rem .5rem .35rem; border-bottom: 1px solid var(--line); }
  .tablist { flex: 1; min-width: 0; overflow-x: auto; }
  .tablist > button { display: block; flex: none; max-width: 12rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: .32rem .6rem; font-size: .83rem; color: var(--muted); background: transparent; border-color: transparent; }
  .tablist > button[aria-selected="true"] { color: var(--ink); background: var(--paper); border-color: var(--line); font-weight: 700; }
  .tablist > button:focus-visible { outline-offset: -3px; }
  .tab-actions { flex: none; }
  .glyph { padding: .3rem; min-width: 1.8rem; min-height: 1.8rem; justify-content: center; }
  .glyph svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round; }
  .bar { padding: .4rem .5rem; gap: .3rem; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
  .page-status { padding: .35rem .75rem; color: var(--muted); border-bottom: 1px solid var(--line); font-size: .85rem; }
  .bar input { flex: 1 1 7rem; min-width: 0; padding: .28rem .65rem; font-size: .85rem; border-radius: var(--r); background: var(--paper); }
  .body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; overflow-x: hidden; }
  .body :global(aside.lesson) { border-left: none; flex: 1; }
  iframe { flex: 1; width: 100%; border: none; background: #fff; }
</style>
