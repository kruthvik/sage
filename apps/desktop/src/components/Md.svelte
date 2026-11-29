<script lang="ts">
  import { md } from "../lib/md.ts";
  let { text, inline = false }: { text: string; inline?: boolean } = $props();
</script>

{#if inline}<span class="prose">{@html md(text, true)}</span>{:else}<div class="prose">{@html md(text)}</div>{/if}
