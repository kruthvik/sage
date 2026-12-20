<script lang="ts">
  // Reads a question aloud with the learner's voice settings (Settings → Read aloud). A second press stops it.
  import { onDestroy } from "svelte";
  import { speechText, tts } from "../lib/tts.svelte.ts";
  let { text, label = "Read the question aloud" }: { text: string; label?: string } = $props();
  let on = $state(false);
  async function toggle() {
    if (on) { tts.stop(); on = false; return; }
    on = true;
    try { await tts.narrate(speechText(text)); } finally { on = false; }
  }
  onDestroy(() => { if (on) tts.stop(); });
</script>

<button type="button" class="quiet small speak" title={on ? "Stop reading" : label} aria-label={on ? "Stop reading" : label} aria-pressed={on} onclick={toggle}>
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if on}<rect x="6" y="6" width="12" height="12" rx="2" />{:else}<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />{/if}
  </svg>
</button>

<style>
  .speak { padding: .25rem .4rem; color: var(--muted); }
  .speak:hover:not(:disabled), .speak[aria-pressed="true"] { color: var(--accent); }
</style>
