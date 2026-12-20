<script lang="ts">
  // Read aloud's player, docked on the right edge of the chat while a reply is read. Selected text gets one "Ask Sage"
  // button (SelectionAsk.svelte); right-click → "Read aloud from here" starts reading at a word (ContextMenu.svelte).
  import { store } from "../lib/store.svelte.ts";
  import { tts } from "../lib/tts.svelte.ts";

  const rate = $derived(store.prefs.tts.rate);
  const faster = () => tts.faster();

  const back = () => tts.seek(tts.off ? tts.i : tts.i - 1);
  // While a reply is read: Alt+Shift+← / → skip a word, Alt+Shift+↑ / ↓ a sentence. The modifiers keep the arrows
  // free for the message box (it always has focus) and Alt+← / → for back and forward (nav.svelte.ts).
  function onKey(e: KeyboardEvent) {
    if (!tts.key || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") tts.skipWord(-1);
    else if (e.key === "ArrowRight") tts.skipWord(1);
    else if (e.key === "ArrowUp") back();
    else if (e.key === "ArrowDown") tts.seek(tts.i + 1);
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={onKey} />

{#if tts.key}
  <div class="player" role="group" aria-label="Read aloud">
    <button class="quiet" title="Back one sentence (Alt+Shift+↑)" aria-label="Back one sentence" onclick={back}>⏮</button>
    <button class="quiet word" title="Back one word (Alt+Shift+←)" aria-label="Back one word" onclick={() => tts.skipWord(-1)}>‹</button>
    <button class="primary play" class:busy={!!tts.loading || tts.waiting} title={tts.paused ? "Resume" : "Pause"} aria-label={tts.paused ? "Resume" : "Pause"} onclick={() => tts.toggle()}>{tts.paused ? "▶" : "⏸"}</button>
    <button class="quiet word" title="Next word (Alt+Shift+→)" aria-label="Next word" onclick={() => tts.skipWord(1)}>›</button>
    <button class="quiet" title="Next sentence (Alt+Shift+↓)" aria-label="Next sentence" disabled={tts.i >= tts.parts.length - 1} onclick={() => tts.seek(tts.i + 1)}>⏭</button>
    <button class="quiet rate" title="Reading speed (click for faster)" aria-label="Reading speed {rate} times" onclick={faster}>{rate}×</button>
    <button class="quiet" title="Stop reading" aria-label="Stop reading" onclick={() => tts.stop()}>⏹</button>
    {#if tts.loading || tts.waiting}<p class="status tiny" role="status">{tts.loading || "Waiting for Sage…"}</p>{/if}
  </div>
{/if}

<style>
  .player { position: absolute; right: .75rem; top: 50%; transform: translateY(-50%); z-index: 15; display: flex; flex-direction: column; align-items: center; gap: .2rem;
    padding: .35rem; border: 1px solid var(--line); border-radius: 1.4rem; background: var(--surface); box-shadow: var(--lift); }
  .player button { width: 2.2rem; height: 2.2rem; padding: 0; justify-content: center; border-radius: 50%; font-size: .85rem; }
  .player .word { height: 1.7rem; font-size: 1.15rem; }
  .rate { font-size: .72rem !important; font-weight: 700; font-variant-numeric: tabular-nums; }
  .play.busy { animation: pulse 1.4s ease-in-out infinite; }
  :global([data-reduced-motion]) .play.busy { animation: none; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--sun) 45%, transparent); } }
  .status { position: absolute; right: calc(100% + .5rem); top: 50%; transform: translateY(-50%); width: max-content; max-width: min(14rem, 35vw); overflow-wrap: anywhere; margin: 0; padding: .25rem .6rem; border-radius: var(--r); background: var(--surface); border: 1px solid var(--line); color: var(--muted); }
</style>
