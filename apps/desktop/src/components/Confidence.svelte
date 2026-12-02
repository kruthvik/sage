<script lang="ts">
  // How sure the learner is, as a slider (0-100 %, starts in the middle). Sent with the answer as "[confidence: 70%]"
  // (apps/sage/activities.ts CONFIDENCE): sure-but-wrong answers point the tutor at a misconception.
  let { value = $bindable(50), label = "How sure are you?" }: { value?: number; label?: string } = $props();
  const word = $derived(value < 25 ? "A guess" : value < 50 ? "Unsure" : value < 80 ? "Fairly sure" : "Certain");
</script>

<label class="sure">
  <span class="tiny muted">{label}</span>
  <input type="range" min="0" max="100" step="5" bind:value style="--p: {value}%" aria-valuetext="{value}%, {word}" />
  <span class="tiny val"><b>{value}%</b> {word}</span>
</label>

<style>
  .sure { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: .6rem; }
  input { width: 100%; accent-color: var(--accent); background: transparent; }
  .val { min-width: 7.5rem; text-align: right; color: var(--muted); }
  .val b { color: var(--ink); }
</style>
