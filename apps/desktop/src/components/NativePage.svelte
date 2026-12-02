<script lang="ts">
  // A web page in the side pane as a native child webview (Tauri), placed over this box. Most sites refuse to load in
  // an iframe (X-Frame-Options / frame-ancestors); a webview is a real browser tab. It has no app permissions: the
  // capability file grants only the main app WebView. Native navigation reports back to the source tab.
  import { onMount } from "svelte";
  import { browser, controlSource, type NativePageLoad, type NativePageState, type Tab } from "../lib/browser.svelte.ts";

  let { tab, shown }: { tab: Tab; shown: boolean } = $props();
  let box: HTMLDivElement;
  let view: import("@tauri-apps/api/webview").Webview | undefined;
  let failed = $state(false);

  async function place() {
    if (!view || !box) return;
    const { LogicalPosition, LogicalSize } = await import("@tauri-apps/api/dpi");
    const r = box.getBoundingClientRect();
    await view.setPosition(new LogicalPosition(Math.round(r.left), Math.round(r.top)));
    await view.setSize(new LogicalSize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height))));
  }

  onMount(() => {
    let gone = false;
    let unlisten: (() => void)[] = [];

    const ro = new ResizeObserver(() => void place());
    (async () => {
      const { Webview } = await import("@tauri-apps/api/webview");
      if (gone) return;
      const { x, y, width, height } = box.getBoundingClientRect();
      const label = `page-${tab.id}-${crypto.randomUUID()}`;
      await controlSource(label, { type: "create", x, y, width, height });
      const w = await Webview.getByLabel(label);
      if (!w) throw new Error("Source WebView is unavailable");
      if (gone) { await w.close(); return; }
      view = w;
      if (!shown) await w.hide();
      const { listen } = await import("@tauri-apps/api/event");
      unlisten = await Promise.all([
        listen<NativePageState>("source-reader-state", e => { if (e.payload.label === w.label) browser.nativeState(e.payload); }),
        listen<NativePageLoad>("source-reader-load", e => { if (e.payload.label === w.label) browser.nativeLoad(e.payload); }),
      ]);
      if (gone) { unlisten.forEach(stop => stop()); return; }
      tab.native = w.label;
      tab.canGoBack = tab.canGoForward = false;
      await controlSource(w.label, { type: "attach", url: tab.src });
      ro.observe(box);
      void place();
    })().catch(() => { if (!gone) { failed = true; tab.load = "failed"; void view?.hide(); } });
    const onResize = () => void place();
    window.addEventListener("resize", onResize);
    return () => {
      gone = true;
      unlisten.forEach(stop => stop());
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      if (tab.native === view?.label) { tab.native = undefined; tab.canGoBack = tab.canGoForward = false; }
      void view?.close();
    };
  });

  $effect(() => { const s = shown; if (view) void (s ? view.show().then(place) : view.hide()); });
</script>

<div class="native" bind:this={box} hidden={!shown}>
  {#if failed}<p class="muted small pad">This page could not open here. Use “Open in browser” above.</p>{/if}
</div>

<style>
  .native { flex: 1; min-height: 0; background: var(--surface); }
  .pad { padding: 1rem; }
</style>
