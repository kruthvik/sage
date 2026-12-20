<script lang="ts">
  // A markdown file you edit in place (lib/livemd.ts). It saves by itself a moment after you stop typing, when you
  // leave it, and on Ctrl+S.
  import { onMount, untrack } from "svelte";
  import type { EditorView } from "@codemirror/view";
  import { liveEditor, setText } from "../lib/livemd.ts";

  let { label, text, onsave, allowEmpty = true, placeholder = "" }: {
    label: string; text: string; onsave: (text: string) => unknown; allowEmpty?: boolean; placeholder?: string;
  } = $props();

  let host: HTMLDivElement, view: EditorView | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let status = $state<"idle" | "saved" | "unsaved" | "saving">("idle"); // idle: nothing typed yet
  // Sage writes files with one trailing newline, so compare without trailing space.
  const same = (a: string, b: string) => a.replace(/\s*$/, "") === b.replace(/\s*$/, "");

  async function flush() {
    clearTimeout(timer);
    if (!view) return;
    const doc = view.state.doc.toString();
    if (same(doc, text)) { if (status !== "idle") status = "saved"; return; }
    if (!allowEmpty && !doc.trim()) return; // an empty prompt would mean "restore built-in": never do that by accident
    status = "saving";
    await onsave(doc);
    status = view && same(view.state.doc.toString(), doc) ? "saved" : "unsaved";
  }

  onMount(() => {
    view = liveEditor(host, untrack(() => text), { label, placeholder,
      onchange: () => { status = "unsaved"; clearTimeout(timer); timer = setTimeout(flush, 1000); },
      onblur: () => void flush(), onsave: () => void flush() });
    return () => { void flush(); view?.destroy(); view = undefined; };
  });
  // Fresh text from Sage (a rebuild, a restore) replaces what is shown, unless you have edits not yet saved.
  $effect(() => { const t = text; untrack(() => { if (view && (status === "saved" || status === "idle") && !same(view.state.doc.toString(), t)) setText(view, t); }); });
</script>

<div class="md-editor">
  <div class="host" bind:this={host}></div>
  <span class="status tiny" class:busy={status === "unsaved" || status === "saving"} aria-live="polite">{{ idle: "", saved: "Saved", saving: "Saving…", unsaved: "Edited" }[status]}</span>
</div>

<style>
  .md-editor { position: relative; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); transition: border-color 120ms ease-out, box-shadow 120ms ease-out; }
  .md-editor:focus-within { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent); }
  .status { position: absolute; right: 14px; bottom: 10px; color: var(--muted); font-variant-numeric: tabular-nums; pointer-events: none; opacity: .7; }
  .status.busy { opacity: 1; }
  .host :global(.cm-editor) { max-height: 32rem; font: var(--text-size, 15px)/1.7 var(--reading, var(--font)); color: var(--ink); background: transparent; border-radius: 12px; }
  .host :global(.cm-editor.cm-focused) { outline: none; }
  .host :global(.cm-scroller) { font: inherit; line-height: inherit; padding: 20px 24px 32px; }
  .host :global(.cm-content) { padding: 0; min-height: 10rem; caret-color: var(--accent); max-width: 70ch; }
  .host :global(.cm-line) { padding: 0; }
  .host :global(.cm-cursor) { border-left: 2px solid var(--accent); }
  .host :global(.cm-selectionBackground), .host :global(.cm-focused .cm-selectionBackground), .host :global(.cm-content ::selection) { background: color-mix(in srgb, var(--accent) 28%, transparent) !important; }
  .host :global(.cm-placeholder) { color: var(--muted); font-style: italic; }
  .host :global(.cm-md-h) { font-family: var(--serif, var(--reading)); font-weight: 400; color: var(--ink); letter-spacing: -.01em; }
  .host :global(.cm-md-h1) { font-size: 1.75em; line-height: 1.25; padding-top: .3em !important; }
  .host :global(.cm-md-h2) { font-size: 1.4em; line-height: 1.3; padding-top: .55em !important; }
  .host :global(.cm-md-h3) { font-size: 1.15em; padding-top: .45em !important; }
  .host :global(.cm-md-h4), .host :global(.cm-md-h5), .host :global(.cm-md-h6) { font-size: 1em; font-weight: 600; font-family: inherit; }
  .host :global(.cm-md-strong) { font-weight: 650; }
  .host :global(.cm-md-em) { font-style: italic; }
  .host :global(.cm-md-strike) { text-decoration: line-through; color: var(--muted); }
  .host :global(.cm-md-code) { font: .88em var(--mono, ui-monospace, monospace); background: color-mix(in srgb, var(--ink) 7%, transparent); border-radius: 4px; padding: .05em .3em; }
  .host :global(.cm-md-link) { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
  .host :global(.cm-md-quote) { color: var(--muted); padding-left: 1em !important; background: color-mix(in srgb, var(--ink) 4%, transparent); }
  .host :global(.cm-md-fence) { font: .88em/1.6 var(--mono, ui-monospace, monospace); background: color-mix(in srgb, var(--ink) 6%, transparent); padding-inline: .8em !important; }
  .host :global(.cm-md-hr) { background: linear-gradient(var(--line), var(--line)) center / 100% 1px no-repeat; }
  .host :global(.cm-md-bullet) { color: var(--muted); display: inline-block; width: 1ch; text-align: center; }
</style>
