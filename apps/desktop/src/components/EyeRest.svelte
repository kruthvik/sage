<script lang="ts">
  // The 20-20-20 eye rest: after every 20 minutes with Sage in view, look about 20 feet (6 m) away for 20 seconds.
  // Turn off here, on the card; turn on again in Settings → What Sage shows.
  import { onDestroy } from "svelte";
  import { store } from "../lib/store.svelte.ts";

  const EVERY = 20 * 60, REST = 20;
  let seen = 0, left = $state(0);
  const t = setInterval(() => {
    if (!store.prefs.eyeRest) { seen = 0; left = 0; return; }
    if (left) { left--; return; }
    if (!document.hidden && ++seen >= EVERY) { seen = 0; left = REST; }
  }, 1000);
  onDestroy(() => clearInterval(t));
  function off() {
    store.prefs.eyeRest = false; store.savePrefs(); left = 0;
    store.toast("Eye-rest reminders are off. Turn them on again in Settings → What Sage shows.");
  }
</script>

{#if left}
  <div class="eye" role="status">
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.8" /></svg>
    <div class="txt"><strong>Rest your eyes</strong><span class="small muted">Look at something about 20 feet (6 m) away.</span></div>
    <span class="n" aria-label="{left} seconds left">{left}</span>
    <button class="tiny quiet" onclick={() => (left = 0)}>Skip</button>
    <button class="tiny quiet" onclick={off}>Turn off</button>
  </div>
{/if}

<style>
  .eye { position: fixed; top: 3rem; left: 50%; transform: translateX(-50%); z-index: 60; display: flex; align-items: center; gap: .7rem;
    background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-md); box-shadow: var(--lift); padding: .55rem .8rem; animation: in .24s var(--ease); }
  .eye svg { color: var(--accent); flex: none; }
  .txt { display: grid; gap: .05rem; }
  .n { font: 700 1.1rem var(--mono); font-variant-numeric: tabular-nums; min-width: 1.6rem; text-align: center; }
  @keyframes in { from { opacity: 0; transform: translate(-50%, -.4rem); } }
</style>
