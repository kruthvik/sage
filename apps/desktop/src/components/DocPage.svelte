<script lang="ts">
  // A Markdown file Sage saved (a study resource), shown in the app's own reader: theme, fonts and maths as in chat.
  import type { Tab } from "../lib/browser.svelte.ts";
  import { openPath } from "../lib/os.ts";
  import Md from "./Md.svelte";

  let { tab, shown }: { tab: Tab; shown: boolean } = $props();
  let body = $state<string | null>(null), failed = $state(false);
  $effect(() => {
    fetch(tab.src).then(r => (r.ok ? r.text() : Promise.reject())).then(t => (body = t), () => (failed = true));
  });
</script>

<div class="doc" hidden={!shown}>
  <div class="row tools"><button class="small quiet" onclick={() => tab.file && openPath(tab.file)}>Open file</button></div>
  {#if failed}<p class="muted small">This file could not be read.</p>
  {:else if body === null}<p class="muted small">Loading…</p>
  {:else}<Md text={body} />{/if}
</div>

<style>
  .doc { flex: 1; min-height: 0; overflow-y: auto; padding: 1rem 1.4rem 2rem; background: var(--paper); }
  .tools { justify-content: flex-end; margin-bottom: .4rem; }
</style>
