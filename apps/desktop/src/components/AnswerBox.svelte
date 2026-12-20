<script lang="ts">
  // An answer box that formats as you type, as in Obsidian (lib/livemd.ts): **bold** shows bold, the marks show only
  // where the cursor is. Ctrl+B / Ctrl+I turn bold and italic on and off, Ctrl+Z undoes, Enter makes a new line,
  // Ctrl+Enter sends. The answer is Markdown (and $…$ maths), exactly as Sage and the grader read it.
  import { onMount, untrack } from "svelte";
  import type { EditorView } from "@codemirror/view";
  import { bulletLine, liveEditor, setText, toggleMark } from "../lib/livemd.ts";

  let { value = $bindable(""), rows = 4, label, placeholder = "Your answer", onsend, onpaste, sendHint = "send" }:
    { value?: string; rows?: number; label: string; placeholder?: string; onsend?: () => void; sendHint?: string; onpaste?: (e: ClipboardEvent) => void } = $props();
  let host: HTMLDivElement, view: EditorView | undefined = $state();

  onMount(() => {
    view = liveEditor(host, untrack(() => value), { label, placeholder, onpaste,
      onchange: () => { value = view!.state.doc.toString(); },
      keys: [{ key: "Mod-Enter", preventDefault: true, run: () => { value = view!.state.doc.toString(); onsend?.(); return true; } }] });
    return () => { view?.destroy(); view = undefined; };
  });
  // A new value from outside (a prefill, cleared after sending) replaces the text.
  $effect(() => { const v = value; untrack(() => { if (view && view.state.doc.toString() !== v) setText(view, v); }); });
</script>

<div class="ab" style="--rows:{rows}">
  <div class="host" bind:this={host}></div>
  <div class="tools" role="toolbar" aria-label="Formatting">
    <button type="button" class="quiet tiny" title="Bold (Ctrl+B)" aria-label="Bold" onmousedown={e => e.preventDefault()} onclick={() => view && toggleMark(view, "**")}><b>B</b></button>
    <button type="button" class="quiet tiny" title="Italic (Ctrl+I)" aria-label="Italic" onmousedown={e => e.preventDefault()} onclick={() => view && toggleMark(view, "*")}><i>I</i></button>
    <button type="button" class="quiet tiny" title="Bulleted list" aria-label="Bulleted list" onmousedown={e => e.preventDefault()} onclick={() => view && bulletLine(view)}>•≡</button>
    <span class="spacer"></span>
    <span class="tiny muted">Ctrl+Z undo · Ctrl+Enter {sendHint}</span>
  </div>
</div>

<style>
  .ab { display: grid; border: 1px solid var(--line); border-radius: calc(var(--r) * 1.5); background: var(--paper, var(--surface)); transition: border-color .12s, box-shadow .12s; }
  .ab:focus-within { border-color: color-mix(in srgb, var(--accent) 70%, var(--line)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
  .host :global(.cm-editor) { max-height: 22rem; font: inherit; line-height: 1.55; color: var(--ink); background: transparent; }
  .host :global(.cm-editor.cm-focused) { outline: none; }
  .host :global(.cm-scroller) { font: inherit; line-height: inherit; padding: .7rem .85rem .3rem; }
  .host :global(.cm-content) { padding: 0; min-height: calc(var(--rows) * 1.55em); caret-color: var(--accent); }
  .host :global(.cm-line) { padding: 0; }
  .host :global(.cm-cursor) { border-left: 2px solid var(--accent); }
  .host :global(.cm-selectionBackground), .host :global(.cm-focused .cm-selectionBackground), .host :global(.cm-content ::selection) { background: color-mix(in srgb, var(--accent) 28%, transparent) !important; }
  .host :global(.cm-placeholder) { color: var(--muted); }
  .host :global(.cm-md-strong) { font-weight: 650; }
  .host :global(.cm-md-em) { font-style: italic; }
  .host :global(.cm-md-strike) { text-decoration: line-through; color: var(--muted); }
  .host :global(.cm-md-code) { font: .88em var(--mono, ui-monospace, monospace); background: color-mix(in srgb, var(--ink) 7%, transparent); border-radius: 4px; padding: .05em .3em; }
  .host :global(.cm-md-h) { font-weight: 650; }
  .host :global(.cm-md-quote) { color: var(--muted); padding-left: 1em !important; }
  .host :global(.cm-md-bullet) { color: var(--muted); display: inline-block; width: 1ch; text-align: center; }
  .tools { display: flex; align-items: center; gap: .1rem; flex-wrap: wrap; padding: .3rem .4rem .4rem; }
  .tools :global(button.quiet) { padding: .15rem .45rem; color: var(--muted); }
  .tools :global(button.quiet:hover) { color: var(--ink); }
  .spacer { flex: 1; }
</style>
