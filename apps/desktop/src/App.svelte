<script lang="ts">
  import { tick } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { store } from "./lib/store.svelte.ts";
  import Sidebar from "./components/Sidebar.svelte";
  import Chat from "./components/Chat.svelte";
  import BrowserPane from "./components/BrowserPane.svelte";
  import { browser } from "./lib/browser.svelte.ts";
  import Settings from "./components/Settings.svelte";
  import ContextMenu from "./components/ContextMenu.svelte";
  import Verdict from "./components/Verdict.svelte";
  import { nav } from "./lib/nav.svelte.ts";
  import TitleBar from "./components/TitleBar.svelte";
  import { win } from "./lib/win.svelte.ts";
  import { isTauri } from "./lib/pi.ts";
  import { telemetry, usageConsent, watchTelemetry } from "./lib/telemetry.svelte.ts";

  $effect(() => {
    if (!usageConsent.enabled) return;
    telemetry.enable(true, performance.now());
    const stop = watchTelemetry(() => store.view === "chat" && store.status.state === "ready" && !document.hidden && document.hasFocus());
    return () => { stop(); telemetry.enable(false, performance.now()); };
  });

  let resumeFocus: HTMLElement | null = null;
  let inSettings = false;
  $effect.pre(() => {
    const opened = store.view === "settings";
    if (opened === inSettings) return;
    inSettings = opened;
    if (opened) resumeFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void tick().then(() => {
      if (opened !== inSettings) return;
      if (opened) document.getElementById("settings-title")?.focus();
      else {
        const target = resumeFocus?.getClientRects().length && resumeFocus !== document.body
          ? resumeFocus : document.querySelector<HTMLElement>('textarea[aria-label="Message"]');
        target?.focus();
        resumeFocus = null;
      }
    });
  });

  function openPreview(dialog: HTMLDialogElement) { dialog.showModal(); }
  function closePreview(dialog: HTMLDialogElement) {
    dialog.close();
    store.preview = null;
  }

  nav.track();
  void win.watch();

  // Drag handles on the pane edges. Widths live in prefs (px); double-click resets one.
  const compact = new MediaQuery("(max-width: 1000px)");
  const panel = $derived(browser.visible && store.view === "chat");
  const expanded = $derived(panel && browser.expanded);
  const sessions = $derived(!expanded && (compact.current && store.view === "chat" ? !panel : !store.prefs.sideHidden));
  // One width you set by dragging, unless you chose "wider for web pages" in Settings (then web tabs keep their own width).
  const wide = $derived(store.prefs.paneWidthPerTab && browser.active !== "lesson");
  const side = $derived(sessions ? store.prefs.sideW : 0);
  const pane = $derived(wide ? store.prefs.browserW : store.prefs.lessonW);
  function drag(which: "side" | "pane") {
    return (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent) => {
        if (which === "side") store.prefs.sideW = Math.round(Math.min(420, Math.max(180, m.clientX)));
        else {
          const w = Math.round(Math.min(window.innerWidth - side - 340, Math.max(240, window.innerWidth - m.clientX)));
          if (wide) store.prefs.browserW = w; else store.prefs.lessonW = w;
        }
      };
      const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); store.savePrefs(); };
      el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
    };
  }
  function reset(which: "side" | "pane") {
    if (which === "side") store.prefs.sideW = 248; else if (wide) store.prefs.browserW = 640; else store.prefs.lessonW = 304;
    store.savePrefs();
  }

  function keys(e: KeyboardEvent) {
    if (e.defaultPrevented || store.preview || store.widgetOpen) return;
    if (expanded && (e.key === "Escape" || ((e.ctrlKey || e.metaKey) && e.key === "\\"))) {
      e.preventDefault();
      browser.expanded = false;
      void tick().then(() => document.getElementById("source-expand")?.focus());
      return;
    }
    if (nav.key(e)) return;
    if (e.key === "F11" && isTauri()) { e.preventDefault(); void win.toggleFull(); return; }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === "n") { e.preventDefault(); void store.newSession(); }
    else if (mod && e.key === ",") { e.preventDefault(); store.view = store.view === "settings" ? "chat" : "settings"; }
    else if (mod && e.key.toLowerCase() === "k") { // command bar: the message box with the command list open
      e.preventDefault(); store.view = "chat"; if (!store.draft.startsWith("/")) store.draft = "/";
      setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus());
    }
    else if (mod && e.key === "\\") {
      e.preventDefault();
      const insidePane = document.activeElement?.closest("aside.side, aside.pane");
      browser.visible = !browser.visible;
      if (insidePane && store.view === "chat") void tick().then(() => {
        if (!insidePane.getClientRects().length) document.getElementById("pane-switch")?.focus();
      });
    }
    else if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); store.prefs.sideHidden = !store.prefs.sideHidden; store.savePrefs(); }
    else if (e.key === "Escape" && store.busy && !store.dialogs.length) { e.preventDefault(); void store.stop(); }
  }
</script>

<svelte:window onkeydown={keys} onmousedown={e => nav.mouse(e)} onmouseup={e => nav.mouse(e)} onwheel={e => nav.wheel(e)} />

<div class="frame">
{#if isTauri()}<TitleBar />{/if}
<div class="shell" class:nopanel={!panel} class:noside={!sessions} class:reader-expanded={expanded} style="--side-w:{side}px; --pane-w:{pane}px">
  {#if sessions}<Sidebar />{/if}
  <main hidden={expanded}>

    {#if store.status.state === "exited"}
      <div class="banner" role="alert">
        <strong>Sage stopped.</strong> Your lessons and sessions are saved.
        <button class="primary" onclick={() => store.pi.restart()}>Restart Sage</button>
        {#if store.status.log}<details><summary>Log</summary><pre>{store.status.log}</pre></details>{/if}
      </div>
    {/if}
    <!-- The chat and the side pane stay mounted under Settings: a waiting question, a half-typed answer and open
         activity pages are kept as they are. -->
    {#if store.view === "settings"}<Settings />{/if}
    <div class="keep" class:gone={store.view !== "chat"}><Chat compact={compact.current} /></div>
  </main>
  <div class="keep" class:gone={!panel}><BrowserPane /></div>
  {#if sessions}<div class="handle" style="left:{side}px" role="separator" aria-orientation="vertical" aria-label="Resize the sidebar" title="Drag to resize · double-click to reset" onpointerdown={drag("side")} ondblclick={() => reset("side")}></div>{/if}
  {#if panel && !expanded}<div class="handle right" role="separator" aria-orientation="vertical" aria-label="Resize the side panel" title="Drag to resize · double-click to reset" onpointerdown={drag("pane")} ondblclick={() => reset("pane")}></div>{/if}
  {#if !sessions && !expanded && !(compact.current && store.view === "chat")}<button class="show-side quiet" title="Show the sidebar (Ctrl+B)" aria-label="Show the sidebar" onclick={() => { store.prefs.sideHidden = false; store.savePrefs(); }}>☰</button>{/if}
</div>
</div>

{#if nav.swipe}<div class="swipe" class:fwd={nav.swipe.dir > 0} class:go={nav.swipe.p >= 1} style="--p:{nav.swipe.p}" aria-hidden="true">{nav.swipe.dir < 0 ? "←" : "→"}</div>{/if}

<ContextMenu />
<Verdict />

{#if store.preview}
  <dialog class="lightbox" aria-label="Image preview" use:openPreview
    oncancel={e => { e.preventDefault(); closePreview(e.currentTarget); }}
    onpointerdown={e => { if (e.target === e.currentTarget) closePreview(e.currentTarget); }}>
    <img src={store.preview} alt="Preview" />
    <button class="quiet close" aria-label="Close preview" title="Close (Esc)" onclick={e => closePreview(e.currentTarget.closest("dialog")!)}>✕</button>
  </dialog>
{/if}

<div class="toasts" aria-live="polite">
  {#each store.toasts as t (t.id)}<div class="toast {t.kind}"><span class="sr-only">{t.kind}:</span>{t.text}</div>{/each}
</div>

<style>
  .shell { --pane-size: min(var(--pane-w), calc(100% - var(--side-w) - 20rem)); position: relative; display: grid; grid-template-columns: var(--side-w) minmax(20rem, 1fr) var(--pane-size); flex: 1; min-height: 0; }
  .frame { display: flex; flex-direction: column; height: 100%; }
  .shell.nopanel { grid-template-columns: var(--side-w) minmax(0, 1fr); }
  .shell.noside { grid-template-columns: minmax(20rem, 1fr) var(--pane-size); }
  .shell.noside.nopanel { grid-template-columns: minmax(0, 1fr); }
  .handle { position: absolute; top: 0; bottom: 0; width: 9px; transform: translateX(-50%); cursor: col-resize; z-index: 20; touch-action: none; }
  .handle::after { content: ""; position: absolute; top: 0; bottom: 0; left: 4px; width: 1px; background: transparent; transition: background .15s; }
  .handle.right { right: var(--pane-size); transform: translateX(50%); }
  .handle:hover::after, .handle:active::after { background: var(--ink); width: 2px; }
  .show-side { position: absolute; top: .5rem; left: .5rem; z-index: 21; font-size: 1.1rem; padding: .2rem .55rem; color: var(--muted); }
  main { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  main[hidden] { display: none; }
  .shell.reader-expanded { grid-template-columns: minmax(0, 1fr); }
  .keep { display: contents; } .keep.gone { display: none; }
  .banner { margin: .75rem; padding: .75rem 1rem; border: 1px solid var(--block); border-left-width: 4px; background: var(--block-soft); border-radius: var(--r); display: flex; gap: .75rem; align-items: center; flex-wrap: wrap; }
  .banner pre { max-height: 12rem; overflow: auto; font-size: .75rem; white-space: pre-wrap; }
  /* The touchpad swipe arrow: slides in from the edge as you swipe; filled once letting go would navigate. */
  .swipe { position: fixed; top: 50%; left: 0; z-index: 60; width: 2.6rem; height: 2.6rem; border-radius: 50%; display: grid; place-items: center; font-weight: 700; pointer-events: none;
    background: var(--surface); color: var(--ink); border: 1.5px solid var(--ink); opacity: var(--p); transform: translate(calc(-100% + var(--p) * 140%), -50%); }
  .swipe.fwd { left: auto; right: 0; transform: translate(calc(100% - var(--p) * 140%), -50%); }
  .swipe.go { background: var(--primary); color: var(--on-primary); }
  .lightbox { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; border: 0; padding: 2.5rem; background: transparent; animation: in .15s ease-out; }
  .lightbox[open] { display: grid; place-items: center; }
  .lightbox::backdrop { background: rgb(0 0 0 / .72); }
  :global([data-reduced-motion]) .lightbox { animation: none; }
  .lightbox img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: var(--r); box-shadow: var(--lift); background: var(--surface); }
  .lightbox .close { position: absolute; top: .8rem; right: .8rem; color: #fff; font-size: 1.1rem; }
  .toasts { position: fixed; right: 1rem; bottom: 1rem; display: grid; gap: .6rem; z-index: 50; max-width: 26rem; }
  .toast { background: var(--surface); border: 1px solid var(--ink); border-left: 5px solid var(--accent); padding: .55rem .85rem; border-radius: var(--r); box-shadow: var(--lift); font-size: .9rem; animation: in .18s ease-out; }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } }
  .toast.warning { border-left-color: var(--sun); } .toast.error { border-left-color: var(--block); }
  @media (max-width: 1000px) {
    .handle { display: none; }
    .shell.nopanel:not(.noside) { grid-template-columns: 13rem minmax(0, 1fr); }
    .shell:not(.nopanel, .reader-expanded) { grid-template-columns: minmax(0, 1fr) clamp(16rem, var(--pane-w), 48%); }
    .shell:not(.nopanel) :global(aside.side), .shell:not(.nopanel) .show-side { display: none; }
  }
</style>
