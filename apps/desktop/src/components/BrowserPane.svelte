<script lang="ts">
  import { onMount } from "svelte";
  import { browser, type Tab } from "../lib/browser.svelte.ts";
  import { store } from "../lib/store.svelte.ts";
  import LessonPanel from "./LessonPanel.svelte";
  import NativePage from "./NativePage.svelte";
  import DocPage from "./DocPage.svelte";
  import { isTauri } from "../lib/pi.ts";
  const native = isTauri();

  const frames: Record<number, HTMLIFrameElement> = $state({});
  let address = $state("");
  let tabs: HTMLDivElement | undefined = $state();
  $effect(() => { address = browser.current?.url ?? ""; });
  $effect(() => {
    if (browser.active !== "lesson") tabs?.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  // Activity pages call sage.submit(text). The answer goes into the open answer box (the learner checks it and
  // sends), or into the message box. Only frames this pane owns are listened to.
  onMount(() => {
    const onMessage = (e: MessageEvent) => {
      const tab = browser.tabs.find(t => frames[t.id]?.contentWindow === e.source);
      if (!tab || e.data?.sage !== "submit" || typeof e.data.text !== "string") return;
      const text = e.data.text.slice(0, 20_000);
      const d = store.dialogs.find(x => x.ask) ?? store.dialogs[0];
      if (d && (d.method === "editor" || d.method === "input")) { d.prefill = text; d.held = false; }
      else { store.draft = `${store.draft ? `${store.draft}\n` : ""}[from "${tab.title}"] ${text}`; store.toast("Your answer from the page is in the message box."); }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  const go = (tab: Tab) => { if (address.trim()) browser.navigate(tab, address); };
  function newTab() { void browser.open({ title: "New tab", url: "https://duckduckgo.com/" }); }
</script>

<aside class="pane" class:wide={browser.active !== "lesson"} aria-label="Lesson and pages">
  <div class="tabbar">
    <div class="tablist" role="tablist" aria-label="Lesson and page tabs">
      <button role="tab" aria-selected={browser.active === "lesson"} class:on={browser.active === "lesson"} onclick={() => (browser.active = "lesson")}>Lesson</button>
      <div class="tabs" bind:this={tabs}>
        {#each browser.tabs as t (t.id)}
          <span class="tab" class:on={browser.active === t.id}>
            <button role="tab" aria-selected={browser.active === t.id} title={t.title} onclick={() => (browser.active = t.id)}>{t.title}</button>
            <button class="x" aria-label="Close {t.title}" onclick={() => browser.close(t.id)}>✕</button>
          </span>
        {/each}
      </div>
    </div>
    <button class="new" title="New tab" aria-label="New tab" onclick={newTab}>+</button>
  </div>

  {#if browser.current}
    {@const t = browser.current}
    <form class="bar row" onsubmit={e => { e.preventDefault(); go(t); }}>
      <button type="button" class="quiet small" title="Reload" aria-label="Reload" onclick={() => t.rev++}>↻</button>
      <input bind:value={address} aria-label="Address or search" placeholder="Address or search" />
      <button type="button" class="quiet small" title="Tell Sage you are looking at this page" onclick={() => (store.draft = `${store.draft}${store.draft ? " " : ""}(I'm looking at ${t.file ? `"${t.title}"` : t.url}) `)}>Ask Sage</button>
      {#if !t.file}<button type="button" class="quiet small" title="Some sites refuse to load inside the app. Open this one in its own window." onclick={() => browser.popOut(t)}>Own window</button>{/if}
    </form>
  {/if}

  <div class="body">
    {#if browser.active === "lesson"}<LessonPanel />{/if}
    {#each browser.tabs.filter(t => browser.live.includes(t.id)) as t (t.id)}
      {#key t.rev}
        {#if native && !t.file}
          <NativePage tab={t} shown={browser.active === t.id && !store.verdict && !store.preview && store.view === "chat"} />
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
  /* Flat tabs on one hairline; the open one is underlined in ink, like a ruled index card. */
  .tabbar, .tablist, .tabs { display: flex; align-items: flex-start; gap: .1rem; }
  .tabbar { padding: .3rem .5rem 0; border-bottom: 1px solid var(--line); flex-shrink: 0; }
  .tablist { flex: 1; min-width: 0; }
  .tabs { min-width: 0; overflow-x: auto; }
  .tabbar button { border: none; border-radius: 0; padding: .4rem .65rem .45rem; font: 500 .8rem var(--display); letter-spacing: .02em; color: var(--muted); background: transparent; white-space: nowrap; }
  .tabbar button:hover:not(:disabled) { color: var(--ink); background: transparent; }
  .tabbar button:focus-visible { outline-offset: -2px; }
  .tablist > button.on, .tab.on > button { color: var(--ink); }
  .tablist > button.on, .tab.on { box-shadow: inset 0 -2px 0 var(--ink); }
  .tab { display: inline-flex; align-items: center; flex: none; max-width: 12rem; }
  .tab button:first-child { display: block; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .tab .x { padding: .4rem .5rem; font-size: .7rem; }
  .tab .x:hover { color: var(--block) !important; }
  .tabbar .new { font-size: 1rem; }
  .bar { padding: .4rem .5rem; gap: .3rem; border-bottom: 1px solid var(--line); }
  .bar input { flex: 1 1 7rem; min-width: 0; padding: .28rem .65rem; font-size: .85rem; border-radius: var(--r); background: var(--paper); }
  .body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; overflow-x: hidden; }
  .body :global(aside.lesson) { border-left: none; flex: 1; }
  iframe { flex: 1; width: 100%; border: none; background: #fff; }
</style>
