<script lang="ts">
  // The picture a question is about (apps/sage/answer-fields.ts PICTURE), found on Wikimedia Commons by its words.
  // Not found or offline: the question shows without it.
  import Md from "./Md.svelte";
  import { findPicture as look } from "../lib/page-host.ts";
  import { store } from "../lib/store.svelte.ts";
  let { picture }: { picture: unknown } = $props();
  const p = $derived(picture && typeof picture === "object" && typeof (picture as any).query === "string" && (picture as any).query.trim()
    ? picture as { query: string; drawing?: boolean; caption?: string } : undefined);
</script>

{#if p}
  {#await look(p.query.trim().slice(0, 80), p.drawing === true)}
    <div class="qpic loading" aria-hidden="true"></div>
  {:then img}
    {#if img}
      <figure class="qpic">
        <button type="button" class="zoom" title="Show full size" onclick={() => (store.preview = img.url)}><img src={img.url} alt={p.caption || img.title} loading="lazy" /></button>
        <figcaption>{#if p.caption}<span class="small"><Md text={p.caption} inline /></span>{/if}<a class="tiny muted" href={img.page} target="_blank" rel="noreferrer">{img.title} · {img.credit}{img.license ? ` · ${img.license}` : ""}</a></figcaption>
      </figure>
    {/if}
  {/await}
{/if}

<style>
  .qpic { margin: .2rem 0 .4rem; display: grid; gap: .3rem; justify-items: start; }
  .qpic.loading { height: 10rem; border-radius: var(--r-md); background: color-mix(in srgb, var(--ink) 5%, transparent); }
  .zoom { padding: 0; border: 0; background: none; cursor: zoom-in; }
  img { display: block; max-width: 100%; max-height: 18rem; width: auto; height: auto; border-radius: var(--r-md); border: 1px solid var(--line); background: var(--surface); }
  figcaption { display: flex; flex-direction: column; gap: .1rem; }
  figcaption a { text-decoration: none; }
  figcaption a:hover { text-decoration: underline; }
</style>
