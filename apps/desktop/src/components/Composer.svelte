<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "../lib/store.svelte.ts";
  import { isTauri } from "../lib/pi.ts";
  import { pickFiles, toBase64 } from "../lib/os.ts";
  import { browser } from "../lib/browser.svelte.ts";
  import type { Rec } from "../lib/pi.ts";
  import Ink from "./Ink.svelte";

  let { compact = false }: { compact?: boolean } = $props();
  const paneTarget = $derived(browser.visible ? "Show sessions" : "Show lesson and pages");
  const answering = $derived(store.dialogs.some(d => d.ask && !d.held)); // an open question: the message box is secondary

  const model = $derived(store.state.model ? `${store.state.model.provider}/${store.state.model.id}` : "");
  const LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"];

  let box: HTMLTextAreaElement | undefined = $state();
  let images = $state<{ data: string; mimeType: string; url: string }[]>([]);
  let files = $state<string[]>([]);
  let hover = $state(false);
  let sel = $state(0);
  let inking = $state(false);

  // Files stay where they are: the message carries their paths and Sage reads them with its own tools.
  const message = () => [store.draft.trim(), ...files.map(f => `[attached file: ${f}]`)].filter(Boolean).join("\n");
  // The app's own commands sit next to Sage's and your extensions'. Prefix matches first, then any match in the name.
  const APP: Rec[] = [{ name: "new", description: "Start a new session", app: () => store.newSession() }, { name: "settings", description: "Open settings", app: () => { store.view = "settings"; } }];
  const slash = $derived.by(() => {
    if (!/^\/\S*$/.test(store.draft)) return [];
    const q = store.draft.slice(1).toLowerCase(), all = [...store.commands, ...APP];
    return [...all.filter(c => c.name.toLowerCase().startsWith(q)), ...all.filter(c => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q))];
  });
  const hint = (c: Rec) => (c.description ?? "").split(/:\s*\/\S+/)[0];

  async function send() {
    const local = APP.find(c => store.draft.trim() === `/${c.name}`);
    if (local) { store.draft = ""; return local.app(); }
    const text = message();
    if (!text && !images.length) return;
    const imgs = images.map(({ data, mimeType }) => ({ data, mimeType }));
    store.draft = ""; files = []; images = [];
    await store.send(text, imgs);
  }
  function keys(e: KeyboardEvent) {
    if (slash.length && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); store.draft = ""; return; }
    if (slash.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : slash.length - 1)) % slash.length; queueMicrotask(() => document.querySelector(".slash button.on")?.scrollIntoView({ block: "nearest" })); return; }
    if (slash.length && e.key === "Tab") { e.preventDefault(); store.draft = `/${slash[sel]!.name} `; return; }
    if (e.key === "Enter" && !e.shiftKey && store.prefs.enterSends && !e.isComposing) {
      e.preventDefault();
      if (slash.length && store.draft !== `/${slash[sel]!.name}`) store.draft = `/${slash[sel]!.name}`;
      void send();
    }
  }
  async function addBlob(b: Blob) {
    if (!b.type.startsWith("image/")) return;
    images.push({ data: await toBase64(b), mimeType: b.type, url: URL.createObjectURL(b) });
  }
  function paste(e: ClipboardEvent) {
    const imgs = [...(e.clipboardData?.items ?? [])].filter(i => i.type.startsWith("image/")).map(i => i.getAsFile()).filter((f): f is File => !!f);
    if (imgs.length) { e.preventDefault(); imgs.forEach(addBlob); }
  }
  function drop(e: DragEvent) { // browser dev only; the desktop app gets real paths from Tauri below
    e.preventDefault(); hover = false;
    [...(e.dataTransfer?.files ?? [])].forEach(addBlob);
  }
  $effect(() => { void store.draft; sel = 0; if (box) { box.style.height = "auto"; box.style.height = `${Math.min(box.scrollHeight, 260)}px`; } });

  onMount(() => {
    if (!isTauri()) return;
    let un: (() => void) | undefined;
    void import("@tauri-apps/api/webview").then(async ({ getCurrentWebview }) => {
      // Tauri reports every drop in the window; one over the Sources list (LessonPanel) adds sources instead of attaching.
      // One over a question card (Dock) attaches to that answer.
      const zone = (p: { x: number; y: number }) => document.elementFromPoint(p.x / devicePixelRatio, p.y / devicePixelRatio)?.closest("[data-drop]");
      un = await getCurrentWebview().onDragDropEvent(e => {
        const t = e.payload.type, z = t !== "leave" ? zone(e.payload.position) : null, src = z?.getAttribute("data-drop") === "sources";
        store.dropSources = src && t !== "drop"; hover = t !== "leave" && t !== "drop" && !z;
        if (t === "drop" && z?.getAttribute("data-drop") === "answer") z.dispatchEvent(new CustomEvent("sagedrop", { detail: e.payload.paths }));
        else if (t === "drop" && src) void store.addSources(e.payload.paths);
        else if (t === "drop") files.push(...e.payload.paths.filter(p => !files.includes(p)));
      });
    });
    return () => un?.();
  });
</script>

<div class="composer card" class:hover class:answering role="group" aria-label="Message Sage" ondragover={e => { e.preventDefault(); hover = true; }} ondragleave={() => (hover = false)} ondrop={drop}>
  {#if slash.length}
    <ul class="slash" role="listbox" aria-label="Commands">
      {#each slash as c, i (c.name)}<li role="option" aria-selected={i === sel}><button class="quiet" class:on={i === sel} onmouseenter={() => (sel = i)} onclick={() => { store.draft = `/${c.name}`; void send(); }}><code>/{c.name}</code><span class="small muted">{hint(c)}</span></button></li>{/each}
      <li class="tiny muted keys" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Tab</kbd> complete · <kbd>Enter</kbd> run · <kbd>Esc</kbd> close</li>
    </ul>
  {/if}
  {#if images.length || files.length}
    <div class="row chips">
      {#each images as img, i}<span class="pic"><button class="chip" title="Show full size" onclick={() => (store.preview = img.url)}><img src={img.url} alt="Pasted" /></button><button class="quiet x" title="Remove" aria-label="Remove image" onclick={() => images.splice(i, 1)}>✕</button></span>{/each}
      {#each files as f, i}<button class="chip tiny" title="Remove {f}" onclick={() => files.splice(i, 1)}>{f.split(/[\\/]/).pop()} ✕</button>{/each}
    </div>
  {/if}
  {#if inking}<Ink onattach={png => void addBlob(png)} onclose={() => { inking = false; box?.focus(); }} />{/if}
  <textarea bind:this={box} bind:value={store.draft} rows={answering ? 1 : 2} onkeydown={keys} onpaste={paste} aria-label="Message"
    placeholder={store.dialogs.some(d => d.ask) ? "Ask Sage anything before you answer…" : store.busy ? "Add a note while Sage works (it reads it before its next step)…" : "Ask a question, or name a topic to learn"}></textarea>
  <div class="row tools" class:compact>
    <button class="quiet small icon" title="Attach files (or drag them in; paste images with Ctrl+V)" aria-label="Attach files" onclick={async () => files.push(...await pickFiles())}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8-8a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3" /></svg></button>
    <button class="quiet small icon" title="Handwrite your working (pen, finger or mouse)" aria-label="Handwriting pad" aria-pressed={inking} onclick={() => (inking = !inking)}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></svg></button>
    {#if store.models.length}
      <select class="pill" aria-label="Model" value={model} onfocus={() => store.loadModels()} onchange={e => { const [p, ...id] = e.currentTarget.value.split("/"); void store.setModel(p!, id.join("/")); }}>
        {#if !model}<option value="">Pick a model</option>{/if}
        {#each store.models as m}<option value="{m.provider}/{m.id}">{m.name ?? m.id}</option>{/each}
      </select>
      <select class="pill" aria-label="Thinking level" value={store.state.thinkingLevel} onchange={e => store.setThinking(e.currentTarget.value)}>
        {#each LEVELS as l}<option value={l}>think {l}</option>{/each}
      </select>
    {/if}
    {#if store.cost > 0}<span class="tiny muted" title="Estimated API cost of this session">${store.cost.toFixed(2)}</span>{/if}
    <span class="spacer"></span>
    {#if compact}
      <button id="pane-switch" class="small pane-switch" title={paneTarget + " (Ctrl+\\)"} onclick={() => (browser.visible = !browser.visible)}>{paneTarget}</button>
    {:else}
    <button id="pane-switch" class="quiet small icon" title="Lesson and pages (Ctrl+\)" aria-label="Lesson and pages" aria-pressed={browser.visible} onclick={() => (browser.visible = !browser.visible)}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M14 4.5v15" /></svg></button>
    {/if}
    {#if store.busy}<button class="small" onclick={() => store.stop()} title="Stop (Esc)">Stop</button>{/if}
    <button class="primary send" disabled={!store.draft.trim() && !images.length && !files.length} onclick={send} title="Send (Enter)" aria-label="Send">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  </div>
</div>

<style>
  .send { width: 2.15rem; height: 2.15rem; padding: 0; justify-content: center; border-radius: 50%; }
  .send:disabled { opacity: .25; }
  .icon { width: 2rem; height: 2rem; justify-content: center; padding: 0; border-radius: var(--r); color: var(--muted); }
  .icon:hover:not(:disabled) { color: var(--ink); }
  .icon[aria-pressed="true"] { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
  /* The message box: a sheet of paper on the desk. Focus inks its edge and gives it a printer's offset shadow. */
  .composer { padding: .85rem .9rem .6rem 1rem; background: var(--surface); border-color: var(--line); display: grid; gap: .35rem; position: relative; border-radius: .7rem; transition: border-color .15s, box-shadow .15s; }
  .composer.hover { border-color: var(--accent); border-style: dashed; background: var(--accent-soft); }
  textarea { border: none; padding: .2rem 0; background: transparent; resize: none; min-height: 3rem; outline: none; font-size: 1.02em; }
  textarea:focus, textarea:focus-visible { outline: none; box-shadow: none; }
  /* Typing only lifts the paper a little: no ring, no hard ink edge. */
  .composer:focus-within { border-color: color-mix(in srgb, var(--ink) 22%, var(--line)); box-shadow: 0 2px 10px color-mix(in srgb, var(--ink) 7%, transparent); }
  .chips { gap: .35rem; }
  .pill { width: auto; max-width: 13rem; padding: .15rem .5rem; font: 500 .76rem var(--display); letter-spacing: .02em; border-radius: var(--r); border-color: transparent; background: transparent; color: var(--muted); cursor: pointer; }
  .pill:hover, .pill:focus { color: var(--ink); border-color: transparent; background-color: color-mix(in srgb, var(--ink) 6%, transparent); }
  /* A narrow chat squeezes the model pickers; the box never grows past its column. */
  .pill { min-width: 0; flex: 0 1 auto; }
  .composer { min-width: 0; grid-template-columns: minmax(0, 1fr); }
  .composer > .row { gap: .25rem; flex-wrap: nowrap; }
  .composer > .tools.compact { flex-wrap: wrap; }
  /* An open question gets the height on a short window: the message box stays, one line high. */
  @media (max-height: 700px) {
    .composer.answering { padding: .45rem .7rem .35rem .8rem; gap: .15rem; }
    .composer.answering textarea { min-height: 1.7rem; }
    .composer.answering .pill { display: none; } /* model and thinking pickers come back when the question closes */
  }
  .pane-switch { white-space: normal; text-align: left; }
  .chip { padding: .15rem .4rem; font-weight: 500; }
  .chip img { height: 2.5rem; border-radius: .2rem; }
  .pic { position: relative; display: inline-flex; }
  .pic .chip { cursor: zoom-in; }
  .pic .x { position: absolute; top: -.45rem; right: -.45rem; width: 1.2rem; height: 1.2rem; padding: 0; justify-content: center; border-radius: 50%; font-size: .65rem; background: var(--ink); color: var(--surface); opacity: 0; transition: opacity .12s; }
  .pic:hover .x, .pic .x:focus-visible { opacity: 1; }
  .slash { position: absolute; bottom: 100%; left: 0; right: 0; margin: 0 0 .6rem; padding: .35rem; list-style: none; background: var(--surface); border: 1px solid var(--ink); border-radius: var(--r); box-shadow: var(--lift); max-height: 18rem; overflow-y: auto; overflow-x: hidden; z-index: 5; animation: up .12s ease-out; }
  @keyframes up { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
  .slash button { width: 100%; justify-content: flex-start; gap: .8rem; padding: .35rem .55rem; border-radius: .2rem; text-align: left; font-weight: 500; }
  .slash button span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .slash code { flex-shrink: 0; min-width: 7.5rem; color: var(--accent); font-weight: 600; }
  .slash .keys { padding: .3rem .55rem .1rem; border-top: 1px solid var(--line); margin-top: .25rem; }
  .slash button.on { background: var(--accent-soft); box-shadow: inset 3px 0 0 var(--accent); }
</style>
