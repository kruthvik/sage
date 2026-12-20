<script lang="ts">
  // Find in page (Ctrl+F): matches in the open view are marked with the CSS Custom Highlight API (no DOM changes, so
  // the chat's own rendering is never touched). Enter / Shift+Enter move between matches, Esc closes.
  import { onDestroy, tick, untrack } from "svelte";
  let { onclose }: { onclose: () => void } = $props();
  let q = $state(""), at = $state(0), count = $state(0);
  let input: HTMLInputElement | undefined = $state();
  let ranges: Range[] = [];
  const supported = typeof CSS !== "undefined" && "highlights" in CSS;

  function search() {
    ranges = [];
    const needle = q.trim().toLowerCase();
    const root = document.querySelector("main");
    if (needle && root) {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: n => (n.parentElement?.closest("script, style, .find, [hidden], .katex-mathml") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      for (let n = walk.nextNode(); n && ranges.length < 2000; n = walk.nextNode()) {
        const text = n.textContent?.toLowerCase() ?? "";
        for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) {
          const r = new Range(); r.setStart(n, i); r.setEnd(n, i + needle.length); ranges.push(r);
        }
      }
    }
    count = ranges.length; at = Math.min(at, Math.max(count - 1, 0));
    paint();
  }
  function paint() {
    if (!supported) return;
    CSS.highlights.set("find", new Highlight(...ranges));
    const cur = ranges[at];
    if (cur) { CSS.highlights.set("find-current", new Highlight(cur)); cur.startContainer.parentElement?.scrollIntoView({ block: "center" }); }
    else CSS.highlights.delete("find-current");
  }
  function move(d: number) { if (!count) return; at = (at + d + count) % count; paint(); }
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onclose(); }
    else if (e.key === "Enter") { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
  }
  $effect(() => { void q; untrack(() => { at = 0; search(); }); });
  // Ctrl+F again while open: select the text, ready for a new search.
  export function focus() { input?.focus(); input?.select(); }
  void tick().then(focus);
  onDestroy(() => { if (supported) { CSS.highlights.delete("find"); CSS.highlights.delete("find-current"); } });
</script>

<div class="find card" role="search" aria-label="Find in page">
  <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="m13.2 13.2 3.8 3.8" /></svg>
  <input bind:this={input} bind:value={q} onkeydown={keys} placeholder="Find in chat" aria-label="Find in chat" spellcheck="false" />
  <span class="count tiny" aria-live="polite">{q.trim() ? (count ? `${at + 1} of ${count}` : "No matches") : ""}</span>
  <button class="quiet icon" title="Previous (Shift+Enter)" aria-label="Previous match" disabled={!count} onclick={() => move(-1)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 12.5 5-5 5 5" /></svg></button>
  <button class="quiet icon" title="Next (Enter)" aria-label="Next match" disabled={!count} onclick={() => move(1)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5" /></svg></button>
  <button class="quiet icon" title="Close (Esc)" aria-label="Close find" onclick={onclose}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5.5 5.5 9 9m0-9-9 9" /></svg></button>
</div>

<style>
  .find { position: absolute; top: .6rem; right: 1rem; z-index: 40; display: flex; align-items: center; gap: .3rem; padding: .3rem .35rem .3rem .7rem;
    border-radius: 999px; background: var(--surface); box-shadow: var(--lift); animation: drop .16s var(--ease); }
  @keyframes drop { from { opacity: 0; translate: 0 -4px; } }
  svg { width: 1rem; height: 1rem; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .find > svg { color: var(--muted); }
  input { width: 13rem; border: none; background: none; padding: .25rem .2rem; box-shadow: none; }
  input:focus, input:focus-visible { outline: none; box-shadow: none; }
  .count { min-width: 4.5rem; text-align: right; color: var(--muted); font-variant-numeric: tabular-nums; }
  .icon { width: 1.8rem; height: 1.8rem; padding: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; color: var(--muted); }
  .icon:hover:not(:disabled) { color: var(--ink); background: color-mix(in srgb, var(--ink) 7%, transparent); }
  :global(::highlight(find)) { background-color: color-mix(in srgb, var(--sun, #e0a92a) 38%, transparent); color: inherit; }
  :global(::highlight(find-current)) { background-color: var(--accent); color: var(--on-accent); }
</style>
