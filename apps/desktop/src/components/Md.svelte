<script lang="ts">
  import { md } from "../lib/md.ts";
  let { text, inline = false }: { text: string; inline?: boolean } = $props();
  function copyCode(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".copy-code");
    if (!b) return;
    void navigator.clipboard.writeText(b.parentElement?.querySelector("code")?.textContent ?? "").then(() => { b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); });
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the click lands on a real button inside) -->
{#if inline}<span class="prose">{@html md(text, true)}</span>{:else}<div class="prose" onclick={copyCode}>{@html md(text)}</div>{/if}
