<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "../lib/store.svelte.ts";
  import { isTauri } from "../lib/pi.ts";
  import { pickFiles, toBase64 } from "../lib/os.ts";
  import { previewFile, readsInApp } from "../lib/browser.svelte.ts";
  import type { Rec } from "../lib/pi.ts";
  import Ink from "./Ink.svelte";
  import { stt } from "../lib/stt.svelte.ts";

  let { compact = false }: { compact?: boolean } = $props();
  const answering = $derived(store.dialogs.some(d => d.ask && !d.held)); // an open question: the message box is secondary

  const model = $derived(store.state.model ? `${store.state.model.provider}/${store.state.model.id}` : "");
  const LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"];

  let box: HTMLTextAreaElement | undefined = $state();
  let images = $state<{ data: string; mimeType: string; url: string; name: string }[]>([]);
  let files = $state<string[]>([]);
  let sel = $state(0);
  let inking = $state(false);

  // Files stay where they are: the message carries their paths and Sage reads them with its own tools.
  // Text selected in the chat (SelectionAsk.svelte) goes first, as a quote the message asks about.
  const message = () => [store.quote && store.draft.trim() ? `> ${store.quote}\n` : "", store.draft.trim(),...files.map(f => `[attached file: ${f}]`)].filter(Boolean).join("\n");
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
    store.draft = ""; store.quote = ""; files = []; images = [];
    box?.focus();
    await store.send(text, imgs);
    refocus();
  }
  // The message box keeps focus: after sending, after Sage replies, and whenever focus falls back to the page.
  // It never takes focus from another field or button (a question card, Settings).
  const refocus = () => queueMicrotask(() => { if (store.view === "chat" && box && (!document.activeElement || document.activeElement === document.body)) box.focus(); });
  $effect(() => { void store.busy; void store.view; void store.dialogs.length; refocus(); });
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape" && stt.state === "recording") { e.preventDefault(); e.stopPropagation(); void stt.stop(false); return; }
    // ↑ in an empty box edits your last message (Message.svelte listens), as in other chat apps.
    if (e.key === "ArrowUp" && !store.draft && !images.length && !files.length) { const b = document.querySelector<HTMLButtonElement>(".editbtn"); if (b) { e.preventDefault(); b.click(); return; } }
    if (e.key === "Escape" && store.quote && !slash.length) { e.preventDefault(); e.stopPropagation(); store.quote = ""; return; }
    if (slash.length && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); store.draft = ""; return; }
    if (slash.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : slash.length - 1)) % slash.length; queueMicrotask(() => document.querySelector(".slash button.on")?.scrollIntoView({ block: "nearest" })); return; }
    if (slash.length && e.key === "Tab") { e.preventDefault(); store.draft = `/${slash[sel]!.name} `; return; }
    if (e.key === "Enter" && !e.shiftKey && store.prefs.enterSends && !e.isComposing) {
      e.preventDefault();
      if (slash.length && store.draft !== `/${slash[sel]!.name}`) store.draft = `/${slash[sel]!.name}`;
      void send();
    }
  }
  async function addBlob(b: Blob, name = "") {
    if (!b.type.startsWith("image/")) return;
    images.push({ data: await toBase64(b), mimeType: b.type, url: URL.createObjectURL(b), name });
  }
  function removeImage(i: number) { URL.revokeObjectURL(images[i]!.url); images.splice(i, 1); }
  function paste(e: ClipboardEvent) {
    const imgs = [...(e.clipboardData?.items ?? [])].filter(i => i.type.startsWith("image/")).map(i => i.getAsFile()).filter((f): f is File => !!f);
    if (imgs.length) { e.preventDefault(); imgs.forEach(f => addBlob(f, f.name)); }
  }
  const IMAGE = /\.(png|jpe?g|gif|webp|bmp)$/i;
  const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp" };
  /** Dropped or picked paths: pictures become image attachments with a preview; other files go to Sage by path. */
  async function addPaths(paths: string[]) {
    for (const p of paths) {
      const name = p.split(/[\\/]/).pop() ?? p;
      if (IMAGE.test(p) && isTauri()) {
        try {
          const { invoke } = await import("@tauri-apps/api/core");
          const bytes = await invoke<ArrayBuffer>("read_image", { path: p });
          await addBlob(new Blob([bytes], { type: MIME[p.split(".").pop()!.toLowerCase()] }), name);
          continue;
        } catch { /* too large or unreadable: attach it by path instead */ }
      }
      if (!files.includes(p)) files.push(p);
    }
  }
  function drop(e: DragEvent) { // browser dev only; the desktop app gets real paths from Tauri below
    e.preventDefault(); store.dropChat = false;
    [...(e.dataTransfer?.files ?? [])].forEach(f => addBlob(f, f.name));
  }
  // Microphone: the first press records, the second turns the speech into text and adds it to the message.
  async function mic() {
    try {
      if (stt.state === "idle") return await stt.start();
      const said = await stt.stop();
      if (said) store.draft = store.draft.trim() ? `${store.draft.trimEnd()} ${said}` : said;
      box?.focus();
    } catch (e) {
      const m = (e as Error)?.name === "NotAllowedError" || (e as Error)?.name === "NotFoundError" ? "Sage cannot use a microphone. Check that one is connected and allowed in Windows privacy settings." : `Voice input failed: ${(e as Error)?.message ?? e}`;
      store.toast(m, "warning");
    }
  }
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const ext = (f: string) => (f.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "file").toLowerCase();
  $effect(() => { void store.draft; sel = 0; if (box) { box.style.height = "auto"; box.style.height = `${Math.min(box.scrollHeight, 260)}px`; } });

  onMount(() => {
    if (!isTauri()) {
      // Browser dev: a file drag anywhere in the window shows the drop view; dropping outside the box still attaches.
      const files = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
      const over = (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); store.dropChat = !(e.target as Element | null)?.closest?.("[data-drop]"); };
      const leave = (e: DragEvent) => { if (!e.relatedTarget) store.dropChat = false; };
      const onDrop = (e: DragEvent) => { if (!files(e) || (e.target as Element | null)?.closest?.("[data-drop]")) return; drop(e); };
      window.addEventListener("dragover", over); window.addEventListener("dragleave", leave); window.addEventListener("drop", onDrop);
      return () => { window.removeEventListener("dragover", over); window.removeEventListener("dragleave", leave); window.removeEventListener("drop", onDrop); };
    }
    let un: (() => void) | undefined;
    void import("@tauri-apps/api/webview").then(async ({ getCurrentWebview }) => {
      // Tauri reports every drop in the window; one over the Sources list (LessonPanel) adds sources instead of attaching.
      // One over a question card (Dock) attaches to that answer.
      const zone = (p: { x: number; y: number }) => document.elementFromPoint(p.x / devicePixelRatio, p.y / devicePixelRatio)?.closest("[data-drop]");
      un = await getCurrentWebview().onDragDropEvent(e => {
        const t = e.payload.type, z = t !== "leave" ? zone(e.payload.position) : null, src = z?.getAttribute("data-drop") === "sources";
        store.dropSources = src && t !== "drop"; store.dropChat = t !== "leave" && t !== "drop" && !z && store.view === "chat";
        if (t === "drop" && z?.getAttribute("data-drop") === "answer") z.dispatchEvent(new CustomEvent("sagedrop", { detail: e.payload.paths }));
        else if (t === "drop" && src) void store.addSources(e.payload.paths);
        else if (t === "drop" && store.view === "chat") { void addPaths(e.payload.paths); box?.focus(); }
      });
    });
    return () => un?.();
  });
</script>

<div class="composer card" class:hover={store.dropChat} class:answering role="group" aria-label="Message Sage">
  {#if slash.length}
    <ul class="slash" role="listbox" aria-label="Commands">
      {#each slash as c, i (c.name)}<li role="option" aria-selected={i === sel}><button class="quiet" class:on={i === sel} onmouseenter={() => (sel = i)} onclick={() => { store.draft = `/${c.name}`; void send(); }}><code>/{c.name}</code><span class="small muted">{hint(c)}</span></button></li>{/each}
      <li class="tiny muted keys" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Tab</kbd> complete · <kbd>Enter</kbd> run · <kbd>Esc</kbd> close</li>
    </ul>
  {/if}
  {#if images.length || files.length}
    <ul class="chips" aria-label="Attachments">
      {#each images as img, i (img.url)}
        <li class="pic"><button class="thumb" title="Show full size{img.name ? `: ${img.name}` : ""}" aria-label="Preview {img.name || "image"}" onclick={() => (store.preview = img.url)}><img src={img.url} alt="" /></button>
          <button class="x" title="Remove" aria-label="Remove {img.name || "image"}" onclick={() => removeImage(i)}>✕</button></li>
      {/each}
      {#each files as f, i (f)}
        <li class="file"><button type="button" class="open" title={readsInApp(f) ? `Preview ${f}` : `Open ${f} in its app`} aria-label="Preview {f.split(/[\\/]/).pop()}" onclick={() => previewFile(f)}><span class="ext" aria-hidden="true">{ext(f)}</span><span class="fname">{f.split(/[\\/]/).pop()}</span></button>
          <button class="x" title="Remove" aria-label="Remove {f.split(/[\\/]/).pop()}" onclick={() => files.splice(i, 1)}>✕</button></li>
      {/each}
    </ul>
  {/if}
  {#if store.quote}
    <div class="quote" role="group" aria-label="Asking about">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
      <span class="qtext">{store.quote}</span>
      <button type="button" class="quiet qx" title="Remove (Esc)" aria-label="Remove the quote" onclick={() => { store.quote = ""; box?.focus(); }}>✕</button>
    </div>
  {/if}
  {#if inking}<Ink onattach={png => void addBlob(png)} onclose={() => { inking = false; box?.focus(); }} />{/if}
  <textarea bind:this={box} bind:value={store.draft} rows={answering ? 1 : 2} onkeydown={keys} onpaste={paste} aria-label="Message"
    placeholder={store.quote ? "Ask about this…" : store.dialogs.some(d => d.ask) ? "Ask Sage anything before you answer…" : store.busy ? "Add a note while Sage works (it reads it before its next step)…" : store.messages.length ? "Reply in your own words, or ask a follow-up…" : "Ask a question, or name a topic to learn (type / for commands)"}></textarea>
  <div class="row tools" class:compact>
    <button class="quiet small icon" title="Attach files (or drag them in; paste images with Ctrl+V)" aria-label="Attach files" onclick={async () => addPaths(await pickFiles())}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8-8a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3" /></svg></button>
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
    {#if stt.state === "recording"}
      <span class="rec tiny" role="status"><span class="recdot" aria-hidden="true"></span>{clock(stt.seconds)}</span>
      <button class="quiet small" onclick={() => stt.stop(false)} title="Throw the recording away (Esc)">Cancel</button>
    {:else if stt.state === "working"}<span class="tiny muted" role="status">{stt.note || "Writing down what you said…"}</span>{/if}
    {#if store.prefs.stt}
      <button class="quiet small icon mic" class:live={stt.state === "recording"} style="--lvl:{stt.level}" disabled={stt.state === "working"}
        title={stt.state === "recording" ? "Stop and add what you said" : "Speak your message (speech becomes text on this computer)"} aria-label={stt.state === "recording" ? "Stop recording" : "Voice input"} aria-pressed={stt.state === "recording"} onclick={mic}>
        {#if stt.state === "recording"}<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" /></svg>
        {:else if stt.state === "working"}<span class="spin" aria-hidden="true"></span>
        {:else}<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>{/if}
      </button>
    {/if}
    {#if store.busy}<button class="small" onclick={() => store.stop()} title="Stop (Esc)">Stop</button>{/if}
    <button class="primary send" disabled={!store.draft.trim() && !images.length && !files.length} onclick={send} title="Send (Enter)" aria-label="Send">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  </div>
</div>

<style>
  .send { width: 2.25rem; height: 2.25rem; padding: 0; justify-content: center; border-radius: 50%; background: var(--brand, var(--accent)); border: 0; color: var(--on-accent, #fff);
    box-shadow: 0 4px 14px -4px color-mix(in srgb, var(--accent) 60%, transparent); transition: transform .15s var(--ease), box-shadow .15s, opacity .15s; }
  .send:hover:not(:disabled) { background: var(--brand, var(--accent)); color: var(--on-accent, #fff); transform: translateY(-1px) scale(1.04); box-shadow: 0 6px 18px -4px color-mix(in srgb, var(--accent) 70%, transparent); }
  .send:disabled { box-shadow: none; opacity: 1; background: color-mix(in srgb, var(--ink) 10%, transparent); color: color-mix(in srgb, var(--ink) 35%, transparent); }
  .icon { width: 2rem; height: 2rem; justify-content: center; padding: 0; border-radius: 50%; color: var(--muted); }
  .icon:hover:not(:disabled) { color: var(--ink); }
  .mic.live { color: var(--on-accent); background: var(--accent); box-shadow: 0 0 0 calc(2px + var(--lvl) * 7px) color-mix(in srgb, var(--accent) 22%, transparent); transition: box-shadow 80ms linear; }
  .mic.live:hover:not(:disabled) { color: var(--on-accent); background: var(--accent); }
  .rec { display: inline-flex; align-items: center; gap: .4rem; font-variant-numeric: tabular-nums; color: var(--ink); padding-inline: .3rem; }
  .recdot { width: .5rem; height: .5rem; border-radius: 50%; background: var(--block); animation: blink 1.2s ease-in-out infinite; }
  @keyframes blink { 50% { opacity: .35; } }
  .spin { width: .9rem; height: .9rem; border-radius: 50%; border: 1.5px solid var(--line); border-top-color: var(--accent); animation: turn .7s linear infinite; }
  @keyframes turn { to { transform: rotate(360deg); } }
  .icon[aria-pressed="true"]:not(.mic) { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
  /* The message box: a floating card on the canvas. Focus brightens its edge with a soft accent halo. */
  .composer { padding: .8rem .75rem .55rem 1.05rem; background: var(--surface); border-color: var(--line); display: grid; gap: .3rem; position: relative; border-radius: var(--r-lg);
    box-shadow: var(--lift); transition: border-color .12s ease-out, box-shadow .12s ease-out; }
  .composer.hover { border-color: var(--accent); border-style: dashed; }
  textarea { border: none; padding: .2rem 0; background: transparent; resize: none; min-height: 2.6rem; outline: none; font-size: 1em; border-radius: 0; }
  textarea:focus, textarea:focus-visible { outline: none; box-shadow: none; }
  .composer:focus-within { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); box-shadow: var(--lift), 0 0 0 3px color-mix(in srgb, var(--accent) 12%, transparent); }
  .pill { width: auto; max-width: 13rem; padding: .2rem 1.6rem .2rem .6rem; font: 400 .72rem var(--mono); border-radius: 999px; border-color: transparent; background-color: transparent; color: var(--muted); cursor: pointer; background-position: calc(100% - .85rem) 52%, calc(100% - .55rem) 52%; }
  .pill:hover, .pill:focus { color: var(--ink); border-color: transparent; background-color: color-mix(in srgb, var(--ink) 6%, transparent); box-shadow: none; }
  /* A narrow chat squeezes the model pickers; the box never grows past its column. */
  .pill { min-width: 0; flex: 0 1 auto; field-sizing: content; } /* as wide as the chosen name, so the arrow sits next to it */
  .composer { min-width: 0; grid-template-columns: minmax(0, 1fr); }
  .composer > .row { gap: .2rem; flex-wrap: nowrap; }
  .composer > .tools.compact { flex-wrap: wrap; }
  /* An open question gets the height on a short window: the message box stays, one line high. */
  @media (max-height: 700px) {
    .composer.answering { padding: .45rem .7rem .35rem .8rem; gap: .15rem; }
    .composer.answering textarea { min-height: 1.7rem; }
    .composer.answering .pill { display: none; } /* model and thinking pickers come back when the question closes */
  }
  /* Attachments: picture previews (click for full size) and file cards, each with its own remove button. */
  .chips { list-style: none; margin: 0 0 .2rem; padding: 0; display: flex; flex-wrap: wrap; gap: .5rem; }
  .chips li { position: relative; }
  .thumb { padding: 0; width: 4.5rem; height: 4.5rem; border-radius: var(--r-md); overflow: hidden; cursor: zoom-in; border: 1px solid var(--line); background: var(--raised); animation: pop .24s var(--ease); }
  .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .24s var(--ease); }
  .thumb:hover img { transform: scale(1.05); }
  .file { animation: pop .24s var(--ease); }
  .open { display: flex; align-items: center; gap: .55rem; height: 4.5rem; max-width: 15rem; padding: 0 1.6rem 0 .6rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); text-align: left; justify-content: flex-start; font-weight: 400; }
  .open:hover:not(:disabled) { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); background: var(--raised); }
  .ext { flex: none; display: grid; place-items: center; width: 2.4rem; height: 2.9rem; border-radius: .4rem; background: var(--accent-soft); color: var(--accent); font: 500 .62rem var(--mono); text-transform: uppercase; }
  .fname { font-size: .8rem; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .x { position: absolute; top: -.4rem; right: -.4rem; width: 1.25rem; height: 1.25rem; padding: 0; justify-content: center; border-radius: 50%; font-size: .6rem; background: var(--ink); color: var(--paper); border: 2px solid var(--surface); opacity: 0; transition: opacity .12s ease-out; }
  .x:hover:not(:disabled) { background: var(--ink); border-color: var(--surface); }
  .chips li:hover .x, .x:focus-visible { opacity: 1; }
  @media (hover: none) { .x { opacity: 1; } }
  @keyframes pop { from { opacity: 0; transform: scale(.92); } }
  /* The selected text this message asks about (SelectionAsk.svelte), as in ChatGPT: two lines at most, with a remove button. */
  .quote { display: flex; align-items: center; gap: .5rem; padding: .4rem .4rem .4rem .7rem; border-radius: var(--r-md); background: color-mix(in srgb, var(--ink) 5%, transparent); color: var(--muted); font-size: .84rem; animation: pop .18s var(--ease); }
  .qtext { flex: 1; min-width: 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; color: var(--ink); }
  .qx { width: 1.6rem; height: 1.6rem; padding: 0; justify-content: center; border-radius: 50%; font-size: .7rem; flex: none; }
  .slash { position: absolute; bottom: 100%; left: 0; right: 0; margin: 0 0 .6rem; padding: .35rem; list-style: none; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); box-shadow: var(--lift); max-height: 18rem; overflow-y: auto; overflow-x: hidden; z-index: 5; animation: up .12s ease-out; }
  @keyframes up { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
  .slash button { width: 100%; justify-content: flex-start; gap: .8rem; padding: .4rem .6rem; border-radius: var(--r); text-align: left; font-weight: 500; }
  .slash button span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .slash code { flex-shrink: 0; min-width: 7.5rem; color: var(--accent); font: 500 .82rem var(--mono); }
  .slash .keys { padding: .35rem .6rem .15rem; border-top: 1px solid var(--line); margin-top: .25rem; }
  .slash button.on { background: var(--raised); }
</style>
