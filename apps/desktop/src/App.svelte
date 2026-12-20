<script lang="ts">
  import { tick } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { store } from "./lib/store.svelte.ts";
  import Sidebar from "./components/Sidebar.svelte";
  import WorkspaceNav from "./components/WorkspaceNav.svelte";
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
  import { zoom, restoreZoom } from "./lib/zoom.ts";
  import { focus } from "./lib/focus.svelte.ts";
  import FindBar from "./components/FindBar.svelte";
  import EyeRest from "./components/EyeRest.svelte";
  let finding = $state(false), findBar: { focus: () => void } | undefined = $state();
  restoreZoom();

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
          ? resumeFocus : document.getElementById("workspace-sessions");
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
  let windowWidth = $state(window.innerWidth);
  const settingsOpen = $derived(store.view === "settings");
  const panel = $derived(browser.visible && !settingsOpen);
  const expanded = $derived(panel && browser.expanded);
  let compactSessionsHidden = $state(false);
  // Settings is a page of its own: its section list takes the sidebar's place, the study panel steps aside.
  // Both side columns open would squeeze the chat below a readable width (a journal-entry table, a question card): the
  // sessions list then steps aside while the study panel is open, as in a small window.
  const crowded = $derived(windowWidth - Math.max(260, store.prefs.sideW) - Math.max(300, store.prefs.lessonW) < 600);
  const narrow = $derived(compact.current || crowded);
  const sessions = $derived(!expanded && !settingsOpen && (narrow ? !panel && !compactSessionsHidden : !store.prefs.sideHidden));
  const sessionTitle = $derived(store.state.sessionFile
    ? (store.state.sessionName || store.sessions.find(s => s.path === store.state.sessionFile)?.title || "New session")
    : "No active session");

  function toggleSessions() {
    const reveal = !sessions;
    const wasInside = !!document.activeElement?.closest("#workspace-session-pane");
    if (reveal) { browser.expanded = false; store.view = "chat"; }
    if (narrow) {
      compactSessionsHidden = !reveal;
      if (reveal) browser.visible = false;
    } else {
      store.prefs.sideHidden = !reveal;
      store.savePrefs();
    }
    if (wasInside && !reveal) void tick().then(() => document.getElementById("workspace-sessions")?.focus());
  }
  // The study panel: one toggle. Its own tabs (Plan, Sources, Resources, Chat, Browser) choose what it shows (browser.section).
  function toggleStudy() {
    if (panel) {
      const inside = document.activeElement?.closest("#workspace-study-pane");
      browser.visible = false;
      browser.expanded = false;
      if (inside) void tick().then(() => document.getElementById("workspace-study")?.focus());
      return;
    }
    browser.visible = true;
    store.view = "chat";
  }
  // One width you set by dragging, unless you chose "wider for web pages" in Settings (then web tabs keep their own width).
  const wide = $derived(store.prefs.paneWidthPerTab && browser.active !== "lesson");
  const SIDE = { min: 260, max: 440, reset: 288 }, PANE = { min: 300, reset: 340 };
  const side = $derived(sessions ? Math.min(SIDE.max, Math.max(SIDE.min, store.prefs.sideW)) : 0);
  const pane = $derived(wide ? store.prefs.browserW : Math.max(PANE.min, store.prefs.lessonW));
  function drag(which: "side" | "pane") {
    return (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent) => {
        if (which === "side") store.prefs.sideW = Math.round(Math.min(SIDE.max, Math.max(SIDE.min, m.clientX)));
        else {
          const w = Math.round(Math.min(window.innerWidth - side - 320, Math.max(PANE.min, window.innerWidth - m.clientX)));
          if (wide) store.prefs.browserW = w; else store.prefs.lessonW = w;
        }
      };
      const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); store.savePrefs(); };
      el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
    };
  }
  function reset(which: "side" | "pane") {
    if (which === "side") store.prefs.sideW = SIDE.reset; else if (wide) store.prefs.browserW = 640; else store.prefs.lessonW = PANE.reset;
    store.savePrefs();
  }

  function resizeKey(which: "side" | "pane", e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Home") { reset(which); return; }
    const step = (e.shiftKey ? 40 : 10) * (e.key === "ArrowRight" ? 1 : -1);
    if (which === "side") store.prefs.sideW = Math.max(SIDE.min, Math.min(SIDE.max, side + step));
    else {
      const max = Math.max(PANE.min, windowWidth - side - 320);
      const width = Math.max(PANE.min, Math.min(max, Math.min(pane, max) - step));
      if (wide) store.prefs.browserW = width; else store.prefs.lessonW = width;
    }
    store.savePrefs();
  }

  function keys(e: KeyboardEvent) {
    if (e.defaultPrevented || store.preview || store.widgetOpen) return;
    if (e.key === "Escape") {
      const more = document.querySelector<HTMLDetailsElement>("#workspace-more[open]");
      if (more) {
        e.preventDefault();
        more.open = false;
        more.querySelector("summary")?.focus();
        return;
      }
    }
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
    else if (mod && e.key === "\\") { e.preventDefault(); toggleStudy(); }
    else if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSessions(); }
    // Zoom (Ctrl+= / Ctrl+- / Ctrl+0); the handwriting pad keeps Ctrl+0 for its own view.
    else if (mod && !e.defaultPrevented && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoom(1); }
    else if (mod && !e.defaultPrevented && (e.key === "-" || e.key === "_")) { e.preventDefault(); zoom(-1); }
    else if (mod && !e.defaultPrevented && e.key === "0" && !document.querySelector(".ink")) { e.preventDefault(); zoom(0); }
    else if (mod && !e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); if (finding) findBar?.focus(); else finding = true; }
    else if (mod && !e.shiftKey && e.key.toLowerCase() === "l") { e.preventDefault(); store.view = "chat"; setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus()); }
    else if (mod && e.key === "/") { e.preventDefault(); store.settingsAt = "keys"; store.view = "settings"; }
    else if (mod && e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      const run = (cmd: string) => { e.preventDefault(); if (!store.busy) void store.send(cmd); };
      if (k === "f") { e.preventDefault(); focus.toggle(); }
      else if (k === "p") run("/practice");
      else if (k === "m") run("/map");
      else if (k === "g") run("/report");
      else if (k === "w") { e.preventDefault(); store.prefs.boardView = !store.prefs.boardView; store.savePrefs(); }
      else if (k === "d") { e.preventDefault(); document.querySelector<HTMLButtonElement>(".foot .mode")?.click(); } // Sidebar's light/dark switch
    }
    // Esc stops Sage only from the message box or the bare page. Esc that closes something (a menu, the pen pad, the
    // whiteboard, a dropdown) is not a request to stop the reply: it stopped lessons mid-answer before.
    else if (e.key === "Escape" && store.busy && !store.dialogs.length && !e.defaultPrevented && !document.querySelector(".ink")
      && (e.target === document.body || (e.target as Element | null)?.matches?.('textarea[aria-label="Message"]'))) { e.preventDefault(); void store.stop(); }
  }
</script>

<svelte:window bind:innerWidth={windowWidth} onkeydown={keys} onmousedown={e => nav.mouse(e)} onmouseup={e => nav.mouse(e)} onwheel={e => nav.wheel(e)} />

<div class="frame">
{#if isTauri()}<TitleBar />{/if}
<div class="shell" class:nopanel={!panel} class:noside={!sessions} class:reader-expanded={expanded} class:in-settings={settingsOpen} style="--side-w:{side}px; --pane-w:{pane}px">
  <div id="workspace-session-pane" class="keep" class:gone={!sessions}><Sidebar /></div>
  <main hidden={expanded}>
    {#if finding}<FindBar bind:this={findBar} onclose={() => (finding = false)} />{/if}
    <!-- The header belongs to the chat: Settings has its own heading and a way back. It stays mounted (focus returns to it). -->
    <div class="keep" class:gone={store.view !== "chat"}><WorkspaceNav session={sessionTitle} {sessions} compact={compact.current}
      study={panel}
      {toggleSessions} {toggleStudy} /></div>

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
    {#if store.dropChat && store.view === "chat"}
      <!-- A file drag over the chat (Composer.svelte routes the drop). It never takes the pointer, so drop zones still work. -->
      <div class="dropzone" aria-hidden="true">
        <div><svg viewBox="0 0 24 24"><path d="M12 15V4m-4.5 4.5L12 4l4.5 4.5M4 14v3.5A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V14" /></svg>
          <strong>Drop to attach</strong><span>Images show as previews. Sage reads other files from where they are.</span></div>
      </div>
    {/if}
  </main>
  <div id="workspace-study-pane" class="keep" class:gone={!panel}><BrowserPane /></div>
  {#if sessions}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (focusable ARIA window splitter supports keyboard and pointer resizing) -->
    <div class="handle" style="left:{side}px" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize the sidebar" aria-controls="workspace-session-pane" aria-valuemin={SIDE.min} aria-valuemax={SIDE.max} aria-valuenow={side} aria-valuetext="{side} pixels" title="Drag or use arrow keys to resize · Home resets" onkeydown={e => resizeKey("side", e)} onpointerdown={drag("side")} ondblclick={() => reset("side")}></div>
  {/if}
  {#if panel && !expanded}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (focusable ARIA window splitter supports keyboard and pointer resizing) -->
    <div class="handle right" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize the side panel" aria-controls="workspace-study-pane" aria-valuemin={PANE.min} aria-valuemax={Math.max(PANE.min, windowWidth - side - 320)} aria-valuenow={Math.min(pane, Math.max(PANE.min, windowWidth - side - 320))} aria-valuetext="{Math.min(pane, Math.max(PANE.min, windowWidth - side - 320))} pixels" title="Drag or use arrow keys to resize · Home resets" onkeydown={e => resizeKey("pane", e)} onpointerdown={drag("pane")} ondblclick={() => reset("pane")}></div>
  {/if}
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

<EyeRest />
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
  .handle::after { content: ""; position: absolute; top: 0; bottom: 0; left: 4px; width: 1px; background: transparent; transition: background-color .12s ease-out; }
  .handle.right { right: var(--pane-size); transform: translateX(50%); }
  .handle::after { background: var(--line); }
  .handle:hover::after, .handle:active::after, .handle:focus-visible::after { background: var(--accent); width: 2px; }
  .handle:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  main { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  /* Switching between the chat and Settings: the new view fades in; the panels around it do not move. */
  main > :global(.settings), main > .keep:not(.gone) > :global(*) { animation: view .24s var(--ease); }
  @keyframes view { from { opacity: 0; } }
  /* The studio canvas: a fine 24px dot grid behind the chat. */
  /* The chat sits on the dot grid under a faint accent glow from the top. */
  /* The text column stays plain paper so the dots never sit behind words; they fade in at its edges. */
  main:has(> .keep:not(.gone)) {
    --half: calc(var(--chat-width, 48rem) / 2);
    background-image:
      linear-gradient(90deg, transparent calc(50% - var(--half) - 3rem), var(--paper) calc(50% - var(--half)), var(--paper) calc(50% + var(--half)), transparent calc(50% + var(--half) + 3rem)),
      radial-gradient(circle, var(--dot) 1px, transparent 1.2px);
    background-size: 100% 100%, 24px 24px; background-position: 0 0, 12px 12px; background-repeat: no-repeat, repeat;
  }
  .dropzone { position: absolute; inset: .5rem; z-index: 30; display: grid; place-items: center; pointer-events: none; border: 1.5px dashed var(--accent); border-radius: var(--r-lg);
    background: color-mix(in srgb, var(--paper) 78%, transparent); backdrop-filter: blur(3px); animation: in .24s var(--ease); }
  .dropzone > div { display: grid; justify-items: center; gap: .35rem; text-align: center; padding: 1.5rem 2rem; border-radius: var(--r-lg); background: var(--surface); border: 1px solid var(--line); box-shadow: var(--lift); }
  .dropzone svg { width: 2rem; height: 2rem; fill: none; stroke: var(--accent); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; margin-bottom: .2rem; }
  .dropzone strong { font: 400 1.5rem/1.1 var(--serif); }
  .dropzone span { font-size: .82rem; color: var(--muted); max-width: 18rem; }
  main[hidden] { display: none; }
  .shell.reader-expanded { grid-template-columns: minmax(0, 1fr); }
  .keep { display: contents; } .keep.gone { display: none; }
  .banner { margin: .75rem; padding: .75rem 1rem; border: 1px solid color-mix(in srgb, var(--block) 40%, var(--line)); background: var(--block-soft); border-radius: var(--r-lg); display: flex; gap: .75rem; align-items: center; flex-wrap: wrap; }
  .banner pre { max-height: 12rem; overflow: auto; font-size: .75rem; white-space: pre-wrap; }
  /* The touchpad swipe arrow: slides in from the edge as you swipe; filled once letting go would navigate. */
  .swipe { position: fixed; top: 50%; left: 0; z-index: 60; width: 2.6rem; height: 2.6rem; border-radius: 50%; display: grid; place-items: center; font-weight: 700; pointer-events: none;
    background: var(--surface); color: var(--ink); border: 1px solid var(--line); box-shadow: var(--lift); opacity: var(--p); transform: translate(calc(-100% + var(--p) * 140%), -50%); }
  .swipe.fwd { left: auto; right: 0; transform: translate(calc(100% - var(--p) * 140%), -50%); }
  .swipe.go { background: var(--primary); color: var(--on-primary); }
  .lightbox { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; border: 0; padding: 3rem; background: transparent; animation: in .24s var(--ease); }
  .lightbox[open] { display: grid; place-items: center; }
  .lightbox::backdrop { background: rgb(0 0 0 / .8); backdrop-filter: blur(4px); }
  :global([data-reduced-motion]) .lightbox { animation: none; }
  .lightbox img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: var(--r-lg); box-shadow: var(--lift); background: var(--surface); }
  .lightbox .close { position: absolute; top: 1rem; right: 1rem; width: 2.4rem; height: 2.4rem; padding: 0; justify-content: center; color: #fff; font-size: 1rem; background: rgb(255 255 255 / .1); border-radius: 50%; }
  .toasts { position: fixed; right: 1rem; bottom: 1rem; display: grid; gap: .5rem; z-index: 50; max-width: min(26rem, calc(100vw - 2rem)); }
  .toast { display: flex; gap: .6rem; align-items: baseline; background: var(--surface); border: 1px solid var(--line); padding: .6rem .95rem; border-radius: var(--r-md); box-shadow: var(--lift); font-size: .88rem; animation: in .24s var(--ease); }
  .toast::before { content: ""; flex: none; width: .4rem; height: .4rem; border-radius: 50%; background: var(--accent); transform: translateY(-.1rem); }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } }
  .toast.warning::before { background: var(--sun); } .toast.error::before { background: var(--block); }
  @media (max-width: 1000px) {
    .handle { display: none; }
    .shell.nopanel:not(.noside) { grid-template-columns: 13rem minmax(0, 1fr); }
    .shell:not(.nopanel, .reader-expanded) { grid-template-columns: minmax(0, 1fr) clamp(16rem, var(--pane-w), 48%); }
    .shell:not(.nopanel) :global(aside.side) { display: none; }
  }
</style>
