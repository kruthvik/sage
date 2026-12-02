<script lang="ts">
  // An answer box: Enter makes a new line, Ctrl+Enter sends. Markdown (and $…$ maths, typed) renders in Preview
  // exactly as Sage and the grader will read it.
  import Md from "./Md.svelte";

  let { value = $bindable(""), rows = 4, label, placeholder = "Your answer", onsend, onpaste }:
    { value?: string; rows?: number; label: string; placeholder?: string; onsend?: () => void; onpaste?: (e: ClipboardEvent) => void } = $props();
  let box: HTMLTextAreaElement | undefined = $state();
  let preview = $state(false);

  /** Wrap the selection (or put the cursor between) `before` and `after`. */
  function wrap(before: string, after = "") {
    preview = false;
    const el = box; if (!el) { value += before + after; return; }
    const a = el.selectionStart, b = el.selectionEnd;
    value = value.slice(0, a) + before + value.slice(a, b) + after + value.slice(b);
    queueMicrotask(() => { el.focus(); el.setSelectionRange(a + before.length, b + before.length); });
  }
  const line = (prefix: string) => wrap((value && box && box.selectionStart && value[box.selectionStart - 1] !== "\n" ? "\n" : "") + prefix);
  const keys = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onsend?.(); } };
</script>

<div class="ab">
  {#if preview}
    <div class="pv" role="region" aria-label="Preview">{#if value.trim()}<Md text={value} />{:else}<span class="muted small">Nothing to preview yet.</span>{/if}</div>
  {:else}
    <textarea bind:this={box} {rows} bind:value aria-label={label} {placeholder} onkeydown={keys} {onpaste}></textarea>
  {/if}
  <div class="tools" role="toolbar" aria-label="Formatting">
    <button type="button" class="quiet tiny" title="Bold" onclick={() => wrap("**", "**")}><b>B</b></button>
    <button type="button" class="quiet tiny" title="Italic" onclick={() => wrap("*", "*")}><i>I</i></button>
    <button type="button" class="quiet tiny" title="Bulleted list" onclick={() => line("- ")}>• List</button>
    <span class="spacer"></span>
    <span class="tiny muted">Ctrl+Enter to send</span>
    <button type="button" class="quiet tiny" aria-pressed={preview} onclick={() => (preview = !preview)}>{preview ? "Edit" : "Preview"}</button>
  </div>
</div>

<style>
  .ab { display: grid; gap: .25rem; }
  .tools { display: flex; align-items: center; gap: .15rem; flex-wrap: wrap; }
  .tools button { padding: .1rem .45rem; }
  .spacer { flex: 1; }
  .pv { border: 1px solid var(--line); border-radius: var(--r); padding: .5rem .7rem; min-height: 4.5rem; max-height: 22rem; overflow: auto; }
  [aria-pressed="true"] { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
</style>
