<script lang="ts">
  // Select text in the chat and one "Ask Sage" button appears beside it, as in ChatGPT. The selection goes above the
  // message box as a quote (Composer.svelte); the learner types the question under it and sends a normal message.
  // (2026-12-13: "natively embedded into the chat ui like in chatgpt… simplify it".) Right-click keeps the other actions.
  import { tick } from "svelte";
  import { store } from "../lib/store.svelte.ts";

  let { root }: { root: HTMLElement | undefined } = $props();
  let at = $state<{ x: number; y: number; text: string } | null>(null);

  const quote = (t: string) => t.trim().replace(/\s*\n\s*/g, " ").slice(0, 600);
  function check() {
    const sel = window.getSelection(), text = sel?.toString() ?? "";
    if (!root || !sel?.rangeCount || text.trim().length < 3) { at = null; return; }
    const r = sel.getRangeAt(0);
    const host = r.commonAncestorContainer instanceof Element ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
    if (!host || !root.contains(host) || host.closest("input, textarea, [contenteditable]")) { at = null; return; }
    const b = r.getBoundingClientRect();
    at = { x: Math.min(Math.max(b.left + b.width / 2, 70), window.innerWidth - 70), y: b.top, text: quote(text) };
  }
  const later = () => setTimeout(check, 0);
  async function ask() {
    if (!at) return;
    store.quote = at.text;
    at = null; window.getSelection()?.removeAllRanges();
    await tick();
    document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus();
  }
</script>

<svelte:document onmouseup={later} onkeyup={later} onselectionchange={() => { if (!window.getSelection()?.toString().trim()) at = null; }} />
<svelte:window onscrollcapture={() => (at = null)} />

{#if at}
  <button type="button" class="ask" style="left: {at.x}px; top: {at.y}px" onmousedown={e => e.preventDefault()} onclick={ask}>
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h4v4c0 2.5-1.5 4-4 5M15 7h4v4c0 2.5-1.5 4-4 5" /></svg>
    Ask Sage
  </button>
{/if}

<style>
  .ask { position: fixed; z-index: 40; transform: translate(-50%, calc(-100% - .5rem)); gap: .4rem; padding: .35rem .85rem; border: 1px solid var(--line); border-radius: 999px;
    background: var(--raised); color: var(--ink); box-shadow: var(--lift); white-space: nowrap; font-size: .84rem; animation: pop .12s ease-out; }
  .ask:hover:not(:disabled), .ask:focus-visible { background: var(--accent-soft); }
  @keyframes pop { from { opacity: 0; transform: translate(-50%, calc(-100% - .2rem)); } }
  :global([data-reduced-motion]) .ask { animation: none; }
</style>
