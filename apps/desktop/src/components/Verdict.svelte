<script lang="ts">
  // A short, unmissable "Correct!" / "Not quite" after each graded answer (quiz, question, activity, teach-back).
  // It never blocks (clicks pass through): it fades by itself, and any key dismisses it at once. Tests stay silent (no verdict).
  import { store } from "../lib/store.svelte.ts";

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
        {#if v.why}<p class="why">{v.why}</p>{/if}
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
    border-radius: var(--r); background: var(--surface); border: 2px solid var(--ink); box-shadow: 8px 8px 0 var(--accent);
    text-align: center; animation: pop .35s cubic-bezier(.2, 1.4, .4, 1);
  }
  .partly .card { box-shadow: 8px 8px 0 var(--sun); } .wrong .card { box-shadow: 8px 8px 0 var(--block); }
  /* Each result keeps its own Bauhaus shape: a blue circle, a yellow square, a red tile. */
  .mark {
    width: 4.2rem; height: 4.2rem; border-radius: 50%; display: grid; place-items: center; font-size: 2.3rem; font-weight: 800;
    background: var(--accent); color: var(--on-accent);
  }
  .partly .mark { background: var(--sun); color: #1c1b18; border-radius: 0; } .wrong .mark { background: var(--block); color: var(--surface); border-radius: .2rem; }
  strong { font: 600 1.6rem/1.2 var(--display); letter-spacing: .01em; }
  .score { font: 600 1rem var(--display); color: var(--muted); font-variant-numeric: tabular-nums; }
  .why { margin: .2rem 0 0; color: var(--muted); font-size: .92rem; }
  @keyframes pop { from { transform: scale(.7); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes fade { 0%, 75% { opacity: 1; } 100% { opacity: 0; } }
  :global([data-reduced-motion]) .card { animation: none; }
</style>
