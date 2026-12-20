<script lang="ts">
  // The app's own right-click menu. It replaces the webview's default menu everywhere in the app and changes with what
  // was clicked: selected text, a text field, a link, a message, a session, or empty space. (Pages inside the browser pane keep
  // their own menu: the app cannot reach into other origins.)
  import { onMount, tick } from "svelte";
  import { store } from "../lib/store.svelte.ts";
  import { browser } from "../lib/browser.svelte.ts";
  import { tts, SKIP } from "../lib/tts.svelte.ts";
  import { isTauri } from "../lib/pi.ts";
  import { win } from "../lib/win.svelte.ts";
  import { openPath } from "../lib/os.ts";

  interface Item { label: string; icon: string; keys?: string; run: () => void | Promise<void>; danger?: boolean }
  type Entry = Item | "sep";

  let open = $state(false), x = $state(0), y = $state(0), entries = $state<Entry[]>([]), active = $state(0);
  let menu: HTMLElement | undefined = $state();
  const items = $derived(entries.filter((e): e is Item => e !== "sep"));

  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => store.toast("Copied."), () => store.toast("Could not copy.", "warning"));
  const quote = (t: string) => t.trim().replace(/\s+/g, " ").slice(0, 600);
  function toComposer(text: string) {
    if (text) store.draft = store.draft ? `${store.draft}\n${text}` : text;
    void tick().then(() => (document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement | null)?.focus());
  }

  function build(e: MouseEvent): Entry[] {
    const el = e.target as HTMLElement;
    const sel = window.getSelection()?.toString() ?? "";
    const field = el.closest("input, textarea") as HTMLInputElement | HTMLTextAreaElement | null;
    const link = el.closest("a[href]") as HTMLAnchorElement | null;
    const msg = el.closest(".assistant, .user") as HTMLElement | null;
    const out: Entry[] = [];

    if (field) {
      const [a, b] = [field.selectionStart ?? 0, field.selectionEnd ?? 0], picked = field.value.slice(a, b);
      out.push(
        { label: "Cut", icon: "✂", keys: "Ctrl+X", run: async () => { if (!picked) return; await copy(picked); field.setRangeText("", a, b, "end"); field.dispatchEvent(new Event("input", { bubbles: true })); } },
        { label: "Copy", icon: "⧉", keys: "Ctrl+C", run: () => { if (picked) return copy(picked); } },
        { label: "Paste", icon: "📋", keys: "Ctrl+V", run: async () => {
          try { const t = await navigator.clipboard.readText(); field.focus(); field.setRangeText(t, a, b, "end"); field.dispatchEvent(new Event("input", { bubbles: true })); }
          catch { store.toast("Press Ctrl+V to paste here.", "warning"); }
        } },
        { label: "Select all", icon: "▭", keys: "Ctrl+A", run: () => { field.focus(); field.select(); } },
        "sep",
      );
    } else if (sel.trim()) {
      const q = quote(sel);
      out.push(
        // The same quote as the "Ask Sage" button (SelectionAsk.svelte): a normal message, never a /ask command.
        { label: "Ask Sage about this…", icon: "?", run: () => { store.quote = q; toComposer(""); } },
        { label: "Ask in a side chat…", icon: "◧", run: () => { store.sideDraft = `About this part of my lesson: "${q}"\n`; browser.showSideChat(); } },
        { label: "Explain this more simply", icon: "✦", run: () => store.send(`> ${q}\n\nExplain this more simply, with an example.`) },
        { label: "Search the web", icon: "⌕", run: () => browser.open({ title: q.slice(0, 30), url: `https://duckduckgo.com/?q=${encodeURIComponent(q)}` }) },
        { label: "Copy", icon: "⧉", keys: "Ctrl+C", run: () => copy(sel) },
        "sep",
      );
    }
    const reply = el.closest(".assistant[data-key]") as HTMLElement | null;
    if (reply?.dataset.key && !field && !el.closest(SKIP)) out.push(
      { label: "Read aloud from here", icon: "🔊", run: () => {
        // From the start of the selection, else from the word you right-clicked.
        const s = window.getSelection(), r = sel.trim() && s?.rangeCount ? s.getRangeAt(0) : null, d = document as any;
        const p = r ? null : d.caretPositionFromPoint?.(e.clientX, e.clientY), c = r || p ? null : d.caretRangeFromPoint?.(e.clientX, e.clientY);
        const node = r?.startContainer ?? p?.offsetNode ?? c?.startContainer ?? el, off = r?.startOffset ?? p?.offset ?? c?.startOffset ?? 0;
        tts.startAt(reply, reply.dataset.key!, node, off);
      } },
      ...(tts.playing ? [{ label: "Stop reading", icon: "⏹", run: () => tts.stop() }] : []),
      "sep",
    );
    if (link) out.push(
      { label: "Open in side browser", icon: "↗", run: () => browser.open({ title: link.textContent?.trim() || link.href, url: link.href }) },
      { label: "Copy link", icon: "🔗", run: () => copy(link.href) },
      "sep",
    );
    if (msg && !sel.trim() && !field) out.push(
      { label: "Copy message", icon: "⧉", run: () => copy(msg.innerText) },
      { label: "Quote in my message", icon: "❝", run: () => toComposer(`> ${quote(msg.innerText)}\n`) },
      "sep",
    );
    const row = el.closest("[data-session]") as HTMLElement | null;
    if (row && !field) {
      const path = row.dataset.session!, title = row.dataset.title ?? "this session";
      out.push(
        { label: "Open", icon: "↵", run: () => { void store.openSession(path); } },
        { label: "Rename", icon: "✎", run: () => { store.renaming = path; } },
        { label: "Duplicate", icon: "⧉", run: () => store.sessionAction("clone", path, `${title} (copy)`) },
        { label: "Copy name", icon: "❝", run: () => copy(title) },
        { label: "Show in folder", icon: "📁", run: () => openPath(path.replace(/[\\/][^\\/]+$/, "")) },
        "sep",
        { label: "Delete", icon: "🗑", run: () => store.deleteSession(path, title), danger: true },
      );
    }
    // The app-wide items only on empty space: on a message, a link or a session, the menu is about that thing.
    if (out.length) return out;
    out.push(
      { label: "New session", icon: "＋", keys: "Ctrl+N", run: () => { void store.newSession(); } },
      { label: browser.visible ? "Hide side panel" : "Show side panel", icon: "◧", keys: "Ctrl+\\", run: () => { browser.visible = !browser.visible; } },
      { label: store.view === "settings" ? "Back to the lesson" : "Settings", icon: "⚙", keys: "Ctrl+,", run: () => { store.view = store.view === "settings" ? "chat" : "settings"; } },
    );
    if (store.busy) out.push({ label: "Stop Sage", icon: "■", keys: "Esc", run: () => store.stop(), danger: true });
    // The same as the title bar's buttons (TitleBar.svelte).
    if (isTauri()) out.push("sep",
      { label: win.full ? "Leave full screen" : "Full screen", icon: "⛶", keys: "F11", run: () => win.toggleFull() },
      ...(win.full ? [] : [{ label: win.max ? "Restore window" : "Maximize window", icon: "▢", keys: "Win+↑", run: () => win.toggleMax() }]),
      { label: "Minimize", icon: "–", keys: "Win+↓", run: () => win.minimize() },
      { label: "Quit Sage", icon: "✕", keys: "Alt+F4", run: () => win.close(), danger: true });
    return out;
  }

  async function show(e: MouseEvent) {
    e.preventDefault();
    entries = build(e); active = 0; x = e.clientX; y = e.clientY; open = true;
    await tick();
    if (!menu) return;
    const r = menu.getBoundingClientRect(), pad = 8;
    x = Math.min(x, window.innerWidth - r.width - pad); y = Math.min(y, window.innerHeight - r.height - pad);
    (menu.querySelector("button") as HTMLElement | null)?.focus();
  }
  const close = () => { open = false; };
  async function pick(i: Item) { close(); await i.run(); }

  function keys(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      (menu?.querySelectorAll("button")[active] as HTMLElement | undefined)?.focus();
    }
  }

  onMount(() => {
    const down = (e: MouseEvent) => { if (open && !menu?.contains(e.target as Node)) close(); };
    window.addEventListener("contextmenu", show);
    window.addEventListener("mousedown", down, true);
    window.addEventListener("keydown", keys, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("contextmenu", show); window.removeEventListener("mousedown", down, true);
      window.removeEventListener("keydown", keys, true); window.removeEventListener("blur", close); window.removeEventListener("resize", close);
    };
  });
</script>

{#if open}
  <div class="menu" bind:this={menu} role="menu" style="left:{x}px; top:{y}px">
    {#each entries as e, i (i)}
      {#if e === "sep"}{#if i < entries.length - 1}<div class="sep" role="separator"></div>{/if}
      {:else}
        <button role="menuitem" class:danger={e.danger} onclick={() => pick(e)} onmouseenter={ev => (ev.currentTarget as HTMLElement).focus()}>
          <span class="ic" aria-hidden="true">{e.icon}</span><span class="lb">{e.label}</span>{#if e.keys}<kbd>{e.keys}</kbd>{/if}
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .menu {
    position: fixed; z-index: 100; min-width: 15rem; max-width: 22rem; padding: .35rem;
    background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-md);
    box-shadow: var(--lift); animation: pop .12s ease-out; transform-origin: top left;
  }
  :global([data-reduced-motion]) .menu { animation: none; }
  @keyframes pop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: none; } }
  button {
    display: flex; align-items: center; gap: .6rem; width: 100%; padding: .38rem .6rem; border: none; border-radius: .2rem;
    background: transparent; font-weight: 500; font-size: .88rem; text-align: left; justify-content: flex-start; color: var(--ink);
  }
  button:focus-visible, button:focus { outline: none; background: var(--accent-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  button:active:not(:disabled) { transform: none; }
  button.danger { color: var(--block); }
  .ic { width: 1.1rem; text-align: center; color: var(--muted); font-size: .85rem; }
  .lb { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  kbd { background: transparent; border: none; font-weight: 500; opacity: .75; }
  .sep { height: 1px; background: var(--line); margin: .3rem .45rem; }
</style>
