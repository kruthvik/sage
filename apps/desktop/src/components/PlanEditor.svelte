<script lang="ts">
  // The lesson plan as a document you edit yourself, in the side pane: rename, reorder (Alt+↑/↓ moves a line), add or
  // cut topics and subtopics, write notes under a topic ("more on X", "skip the history"), highlight what matters
  // (==text==, Ctrl+H), and ask Sage about any selected part. "Send to Sage" hands your version to the tutor, which
  // updates the plan with set_plan (unchanged titles keep their mastery). Unsent edits survive closing the editor.
  import { onMount } from "svelte";
  import type { EditorView } from "@codemirror/view";
  import { moveLineDown, moveLineUp } from "@codemirror/commands";
  import { liveEditor, setText, toggleMark } from "../lib/livemd.ts";
  import { store } from "../lib/store.svelte.ts";

  let { lesson, onclose }: { lesson: any; onclose: () => void } = $props();
  const METHOD: Record<string, string> = { teach: "teach", ptasd: "pretest", drill: "drill", cram: "cram", selfpaced: "self-paced" };

  /** The plan as Markdown: one ## heading per topic, its subtopics as bullets. */
  function planDoc(l: any) {
    const head = [`# ${l.topic}`, l.why ? `Goal: ${l.why}` : "", l.target ? `Exam tests: ${l.target}` : ""].filter(Boolean).join("\n\n");
    const nodes = l.nodes.map((n: any, i: number) => [`## ${i + 1}. ${n.title}${n.ownMethod ? ` *(${METHOD[n.method] ?? n.method})*` : ""}`,
      ...(n.subtopics ?? []).map((s: string) => `- ${s}`)].join("\n"));
    return `${head}\n\n${nodes.join("\n\n")}\n`;
  }
  const original = $derived(planDoc(lesson));
  const key = $derived(`sage.planEdit:${store.state.sessionId ?? ""}`);
  let host: HTMLDivElement, view: EditorView | undefined = $state();
  let text = $state(""), hasSel = $state(false);
  const changed = $derived(text.trim() !== original.trim());

  onMount(() => {
    let saved = "";
    try { saved = localStorage.getItem(key) ?? ""; } catch { /* not kept: fine */ }
    text = saved || original;
    view = liveEditor(host, text, { label: "Your lesson plan", placeholder: "Your plan",
      onchange: () => { text = view!.state.doc.toString(); try { localStorage.setItem(key, text); } catch { /* not kept */ } },
      keys: [{ key: "Alt-ArrowUp", run: moveLineUp }, { key: "Alt-ArrowDown", run: moveLineDown }, { key: "Mod-h", preventDefault: true, run: v => { toggleMark(v, "=="); return true; } }] });
    const sel = () => { hasSel = !!view && !view.state.selection.main.empty; };
    host.addEventListener("keyup", sel); host.addEventListener("mouseup", sel);
    view.focus();
    return () => { view?.destroy(); view = undefined; };
  });

  function reset() { try { localStorage.removeItem(key); } catch { /* fine */ } text = original; if (view) setText(view, original); }
  // Ask about the selected part: it goes into the message box as a quote, for your question.
  function ask() {
    if (!view) return;
    const { from, to } = view.state.selection.main, q = view.state.sliceDoc(from, to).replace(/\s+/g, " ").trim().slice(0, 400);
    if (!q) return;
    const d = store.draft.trimEnd();
    store.draft = `${d}${d ? "\n\n" : ""}About my plan:\n> ${q}\n\n`;
    const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]');
    box?.focus(); box?.setSelectionRange(box.value.length, box.value.length);
  }
  async function send() {
    if (!changed) return;
    await store.send(`I edited the lesson plan. My version:\n\n${text.trim()}\n\nUpdate the plan with set_plan to match it: keep the titles of topics that stay (their mastery is kept), and follow my notes and ==highlights==. Then tell me in a few lines what changed.`);
    reset(); onclose();
  }
</script>

<section class="pe" aria-label="Edit the plan">
  <div class="bar" role="toolbar" aria-label="Plan editor">
    <button type="button" class="quiet tiny" title="Highlight (Ctrl+H)" onmousedown={e => e.preventDefault()} onclick={() => view && toggleMark(view, "==")}><mark>H</mark> Highlight</button>
    <button type="button" class="quiet tiny" title="Move the line up (Alt+↑)" aria-label="Move line up" onmousedown={e => e.preventDefault()} onclick={() => view && moveLineUp(view)}>↑</button>
    <button type="button" class="quiet tiny" title="Move the line down (Alt+↓)" aria-label="Move line down" onmousedown={e => e.preventDefault()} onclick={() => view && moveLineDown(view)}>↓</button>
    <button type="button" class="quiet tiny" disabled={!hasSel} title="Ask Sage about the selected part (it goes into the message box)" onmousedown={e => e.preventDefault()} onclick={ask}>Ask Sage</button>
    <span class="spacer"></span>
    <button type="button" class="quiet tiny" disabled={!changed} title="Back to the plan as it is now" onclick={reset}>Reset</button>
  </div>
  <div class="host" bind:this={host}></div>
  <p class="tiny muted hint">Edit freely: rename, reorder, add or cut topics, write notes under a topic. Ctrl+Z undoes.</p>
  <div class="row">
    <button class="small quiet" onclick={onclose}>Close</button>
    <span class="spacer"></span>
    <button class="small primary" disabled={!changed || store.busy} title={store.busy ? "Sage is busy: wait for the reply to finish" : changed ? "" : "Nothing changed yet"} onclick={send}>Send to Sage</button>
  </div>
</section>

<style>
  .pe { display: grid; gap: .35rem; margin: .6rem 0; }
  .bar { display: flex; align-items: center; gap: .1rem; flex-wrap: wrap; padding: .15rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--paper); }
  .bar button { padding: .2rem .5rem; color: var(--muted); }
  .bar button:hover:not(:disabled) { color: var(--ink); }
  .bar mark { background: color-mix(in srgb, var(--sun) 45%, transparent); color: inherit; padding: 0 .2em; border-radius: 2px; }
  .spacer { flex: 1; }
  .host { border: 1px solid var(--line); border-radius: var(--r-md); background: var(--paper); }
  .host:focus-within { border-color: color-mix(in srgb, var(--accent) 70%, var(--line)); }
  .host :global(.cm-editor) { max-height: 60vh; font: .88rem/1.6 var(--mono, ui-monospace, Consolas, monospace); color: var(--ink); background: transparent; }
  .host :global(.cm-editor.cm-focused) { outline: none; }
  .host :global(.cm-scroller) { font: inherit; padding: .6rem .7rem; }
  .host :global(.cm-content) { caret-color: var(--accent); min-height: 12rem; }
  .host :global(.cm-cursor) { border-left: 2px solid var(--accent); }
  .host :global(.cm-selectionBackground), .host :global(.cm-focused .cm-selectionBackground) { background: color-mix(in srgb, var(--accent) 28%, transparent) !important; }
  .host :global(.cm-md-h) { font-weight: 650; color: var(--accent); }
  .host :global(.cm-md-strong) { font-weight: 650; }
  .host :global(.cm-md-em) { font-style: italic; }
  .hint { margin: 0; }
  .row { display: flex; align-items: center; gap: .4rem; }
</style>
