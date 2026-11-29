<script lang="ts">
  // A web page in the side pane as a native child webview (Tauri), placed over this box. Most sites refuse to load in
  // an iframe (X-Frame-Options / frame-ancestors); a webview is a real browser tab. It has no app permissions: the
  // capability file grants only the "main" window. shortcut: links clicked inside don't update the address bar.
  import { onMount } from "svelte";
  import type { Tab } from "../lib/browser.svelte.ts";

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
    const ro = new ResizeObserver(() => void place());
    (async () => {
      const [{ Webview }, { getCurrentWindow }] = await Promise.all([import("@tauri-apps/api/webview"), import("@tauri-apps/api/window")]);
      const r = box.getBoundingClientRect();
      const w = new Webview(getCurrentWindow(), `page-${tab.id}-${tab.rev}-${Date.now()}`, {
        url: tab.src, x: Math.round(r.left), y: Math.round(r.top), width: Math.max(1, Math.round(r.width)), height: Math.max(1, Math.round(r.height)),
      });
      w.once("tauri://error", () => (failed = true));
      await new Promise<void>(res => { void w.once("tauri://created", () => res()); setTimeout(res, 3000); });
      if (gone) { void w.close(); return; }
      view = w;
      if (!shown) await w.hide();
      ro.observe(box);
      void place();
    })().catch(() => (failed = true));
    const onResize = () => void place();
    window.addEventListener("resize", onResize);
    return () => { gone = true; ro.disconnect(); window.removeEventListener("resize", onResize); void view?.close(); };
  });

  $effect(() => { const s = shown; if (view) void (s ? view.show().then(place) : view.hide()); });
</script>

<div class="native" bind:this={box} hidden={!shown}>
  {#if failed}<p class="muted small pad">This page could not open here. Use “Own window” above.</p>{/if}
</div>

<style>
  .native { flex: 1; min-height: 0; background: var(--surface); }
  .pad { padding: 1rem; }
</style>
