<script lang="ts">
  // A short, unmissable "Correct!" / "Not quite" after each graded answer (quiz, question, activity, teach-back).
  // It never blocks (clicks pass through): it fades by itself, and any key dismisses it at once. Tests stay silent (no verdict).
  import { store } from "../lib/store.svelte.ts";
  import Md from "./Md.svelte";

  const v = $derived(store.verdict);
  $effect(() => {
    if (!v) return;
    const t = setTimeout(() => (store.verdict = null), v.right ? 1600 : 2600);
    const off = () => (store.verdict = null);
    window.addEventListener("keydown", off, { once: true });
    return () => { clearTimeout(t); window.removeEventListener("keydown", off); };
  });
  const TITLE = { correct: "Correct!", partly: "Partly right", wrong: "Not quite" } as const;
  const MARK = { correct: "✓", partly: "◐", wrong: "✕" } as const;
</script>

{#if v}
  {#key v.n}
    <div class="veil {v.label}" role="status" aria-live="assertive">
      <div class="card">
        <span class="mark" aria-hidden="true">{MARK[v.label]}</span>
        <strong>{TITLE[v.label]}</strong>
        {#if v.score < 100 || !v.right}<span class="score">{v.score}/100</span>{/if}
        {#if v.why}<p class="why"><Md text={v.why} inline /></p>{/if}
      </div>
    </div>
  {/key}
{/if}

<style>
  .veil {
    position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; pointer-events: none;
    background: color-mix(in srgb, var(--paper) 45%, transparent); backdrop-filter: blur(3px);
    animation: fade 2.6s ease forwards;
  }
  .veil.correct { animation-duration: 1.6s; }
  .card {
    display: grid; justify-items: center; gap: .35rem; min-width: 16rem; max-width: 30rem; padding: 1.4rem 2rem 1.2rem;
    border-radius: var(--r-lg); background: var(--surface); border: 1px solid var(--line); box-shadow: var(--lift);
    text-align: center; animation: pop .35s cubic-bezier(.2, 1.4, .4, 1);
  }
  /* Each result has its own colour and glyph: green check, amber half, red cross (the word says it too). */
  .mark {
    width: 3.6rem; height: 3.6rem; border-radius: 50%; display: grid; place-items: center; font-size: 1.8rem; font-weight: 700;
    background: var(--ok-soft); color: var(--ok); border: 1px solid color-mix(in srgb, var(--ok) 40%, transparent);
  }
  .partly .mark { background: var(--prec-soft); color: var(--sun); border-color: color-mix(in srgb, var(--sun) 40%, transparent); }
  .wrong .mark { background: var(--block-soft); color: var(--block); border-color: color-mix(in srgb, var(--block) 40%, transparent); }
  strong { font: 400 2rem/1.15 var(--serif); }
  .score { font: 400 .9rem var(--mono); color: var(--muted); font-variant-numeric: tabular-nums; }
  .why { margin: .2rem 0 0; color: var(--muted); font-size: .92rem; }
  @keyframes pop { from { transform: scale(.7); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes fade { 0%, 75% { opacity: 1; } 100% { opacity: 0; } }
  :global([data-reduced-motion]) .card { animation: none; }
</style>
