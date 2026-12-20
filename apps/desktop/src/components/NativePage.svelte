<script lang="ts">
  // A web page in the side pane as a native child webview (Tauri), placed over this box. Most sites refuse to load in
  // an iframe (X-Frame-Options / frame-ancestors); a webview is a real browser tab. It has no app permissions: the
  // capability file grants only the main app WebView. Native navigation reports back to the source tab.
  import { onMount } from "svelte";
  import { browser, controlSource, type NativePageLoad, type NativePageState, type Tab } from "../lib/browser.svelte.ts";
  import { zoomLevel } from "../lib/zoom.ts";

  let { tab, shown }: { tab: Tab; shown: boolean } = $props();
  let box: HTMLDivElement;
  let view: import("@tauri-apps/api/webview").Webview | undefined;
  let failed = $state(false);
  let sync: (() => void) | undefined;

  $effect(() => { void shown; sync?.(); });

  onMount(() => {
    let gone = false;
    let unlisten: (() => void)[] = [];

    const onLayout = () => sync?.();
    const ro = new ResizeObserver(onLayout);
    (async () => {
      const [{ Webview }, { LogicalPosition, LogicalSize }] = await Promise.all([
        import("@tauri-apps/api/webview"), import("@tauri-apps/api/dpi"),
      ]);
      if (gone) return;
      const label = `page-${tab.id}-${crypto.randomUUID()}`;
      await controlSource(label, { type: "create", x: -1, y: -1, width: 1, height: 1 });
      const w = await Webview.getByLabel(label);
      if (!w) throw new Error("Source WebView is unavailable");
      if (gone) { await w.close(); return; }
      view = w;
      await w.hide();
      const { listen } = await import("@tauri-apps/api/event");
      unlisten = await Promise.all([
        listen<NativePageState>("source-reader-state", e => { if (e.payload.label === w.label) browser.nativeState(e.payload); }),
        listen<NativePageLoad>("source-reader-load", e => { if (e.payload.label === w.label) browser.nativeLoad(e.payload); }),
      ]);
      if (gone) { unlisten.forEach(stop => stop()); return; }
      tab.native = w.label;
      tab.canGoBack = tab.canGoForward = false;
      await controlSource(w.label, { type: "attach", url: tab.src });
      if (tab.zoom && tab.zoom !== 1) await controlSource(w.label, { type: "zoom", scale: tab.zoom }); // a reloaded tab keeps its zoom
      let pending = false, running = false;
      sync = async () => {
        pending = true;
        if (running) return;
        running = true;
        try {
          while (pending && !gone) {
            pending = false;
            const r = box.getBoundingClientRect(), z = zoomLevel(); // the app's zoom: CSS px → the window's logical px
            if (!shown || !r.width || !r.height) { await w.hide(); continue; }
            await w.setPosition(new LogicalPosition(Math.round(r.left * z), Math.round(r.top * z)));
            await w.setSize(new LogicalSize(Math.round(r.width * z), Math.round(r.height * z)));
            if (shown && !pending && !gone) await w.show();
          }
        } catch {
          if (!gone) { failed = true; tab.load = "failed"; void w.hide(); }
        } finally { running = false; }
      };
      ro.observe(box);
      sync();
    })().catch(() => { if (!gone) { failed = true; tab.load = "failed"; void view?.hide(); } });
    window.addEventListener("resize", onLayout);
    window.addEventListener("animationend", onLayout); // the pane slides in: its box moves without a resize
    return () => {
      gone = true;
      unlisten.forEach(stop => stop());
      ro.disconnect();
      window.removeEventListener("resize", onLayout);
      window.removeEventListener("animationend", onLayout);
      if (tab.native === view?.label) { tab.native = undefined; tab.canGoBack = tab.canGoForward = false; }
      void view?.close();
    };
  });

</script>

<div class="native" bind:this={box} hidden={!shown}>
  {#if failed}<p class="muted small pad">This page could not open here. Use “Open in browser” above.</p>{/if}
</div>

<style>
  .native { flex: 1; min-height: 0; background: var(--surface); }
  .pad { padding: 1rem; }
</style>
