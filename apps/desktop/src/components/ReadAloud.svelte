<script lang="ts">
  // Read aloud's player, docked on the right edge of the chat while a reply is read, and the "Read from here" chip
  // that appears when you select a word in one of Sage's replies.
  import { store } from "../lib/store.svelte.ts";
  import { tts, RATES, SKIP } from "../lib/tts.svelte.ts";

  const rate = $derived(store.prefs.tts.rate);
  function faster() {
    const next = RATES.find(r => r > rate) ?? RATES[0]!;
    store.prefs.tts.rate = next; store.savePrefs(); tts.retune();
  }

  let chip = $state<{ x: number; y: number; reply: HTMLElement; node: Node; off: number } | null>(null);
  function onSelect() {
    const s = window.getSelection(), r = s && !s.isCollapsed && s.rangeCount ? s.getRangeAt(0) : null;
    const reply = r && (r.startContainer.parentElement?.closest(".assistant[data-key]") as HTMLElement | null);
    if (!r || !reply?.dataset.key || r.startContainer.parentElement?.closest(SKIP) || !s!.toString().trim()) { chip = null; return; }
    const b = r.getBoundingClientRect();
    chip = { x: b.left + b.width / 2, y: b.top, reply, node: r.startContainer, off: r.startOffset };
  }
  function readHere() {
    if (!chip) return;
    tts.startAt(chip.reply, chip.reply.dataset.key!, chip.node, chip.off);
    window.getSelection()?.removeAllRanges(); chip = null;
  }
</script>

<svelte:document onselectionchange={onSelect} />
<svelte:window onscrollcapture={() => (chip = null)} />

{#if chip}
  <button class="chip" style="left:{chip.x}px; top:{chip.y}px" onmousedown={e => e.preventDefault()} onclick={readHere}><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M16.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg> Read from here</button>
{/if}

{#if tts.key}
  <div class="player" role="group" aria-label="Read aloud">
    <button class="quiet" title="Back one sentence" aria-label="Back one sentence" onclick={() => tts.seek(tts.off ? tts.i : tts.i - 1)}>⏮</button>
    <button class="primary play" class:busy={!!tts.loading || tts.waiting} title={tts.paused ? "Resume" : "Pause"} aria-label={tts.paused ? "Resume" : "Pause"} onclick={() => tts.toggle()}>{tts.paused ? "▶" : "⏸"}</button>
    <button class="quiet" title="Next sentence" aria-label="Next sentence" disabled={tts.i >= tts.parts.length - 1} onclick={() => tts.seek(tts.i + 1)}>⏭</button>
    <button class="quiet rate" title="Reading speed (click for faster)" aria-label="Reading speed {rate} times" onclick={faster}>{rate}×</button>
    <button class="quiet" title="Stop reading" aria-label="Stop reading" onclick={() => tts.stop()}>⏹</button>
    {#if tts.loading || tts.waiting}<p class="status tiny" role="status">{tts.loading || "Waiting for Sage…"}</p>{/if}
  </div>
{/if}

<style>
  .player { position: absolute; right: .75rem; top: 50%; transform: translateY(-50%); z-index: 15; display: flex; flex-direction: column; align-items: center; gap: .2rem;
    padding: .35rem; border: 1px solid var(--ink); border-radius: 1.4rem; background: var(--surface); box-shadow: var(--lift); }
  .player button { width: 2.2rem; height: 2.2rem; padding: 0; justify-content: center; border-radius: 50%; font-size: .85rem; }
  .rate { font-size: .72rem !important; font-weight: 700; font-variant-numeric: tabular-nums; }
  .play.busy { animation: pulse 1.4s ease-in-out infinite; }
  :global([data-reduced-motion]) .play.busy { animation: none; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--sun) 45%, transparent); } }
  .status { position: absolute; right: calc(100% + .5rem); top: 50%; transform: translateY(-50%); width: max-content; max-width: min(14rem, 35vw); overflow-wrap: anywhere; margin: 0; padding: .25rem .6rem; border-radius: var(--r); background: var(--surface); border: 1px solid var(--line); color: var(--muted); }
  .chip { position: fixed; z-index: 40; transform: translate(-50%, calc(-100% - .4rem)); padding: .3rem .7rem; font-size: .8rem; border-radius: var(--r); border-color: var(--ink); box-shadow: var(--lift); }
</style>
