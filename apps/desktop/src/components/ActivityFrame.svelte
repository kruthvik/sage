<script lang="ts">
  // An activity page (the code template or the tutor's own HTML) inside its question card. The page calls
  // sage.submit(text) (apps/sage/lesson.ts SUBMIT_HELPER): its Submit answers this card's question at once.
  // Pages run without the app's origin (no allow-same-origin): they can show and submit, nothing else.
  import { onMount } from "svelte";
  import { fileSrc } from "../lib/browser.svelte.ts";
  import { store, type Dialog } from "../lib/store.svelte.ts";
  import { pageTheme } from "../lib/themes.ts";
  import { pageReply } from "../lib/page-host.ts";

  let { d }: { d: Dialog } = $props();
  let frame: HTMLIFrameElement | undefined = $state();
  let src = $state(""), tall = $state(false);
  $effect(() => { const file = d.page?.file; if (typeof file === "string") void fileSrc(file).then(s => (src = s)); });

  onMount(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frame || e.source !== frame.contentWindow || e.origin !== "null") return;
      if (e.data?.sage === "theme?") { // the page takes the app's look
        frame.contentWindow?.postMessage(pageTheme(), "*");
        return;
      }
      if (e.data?.sage === "katex?" || e.data?.sage === "image?") { // bundled maths and pictures for the page
        void pageReply(e.data).then(r => r && frame?.contentWindow?.postMessage(r, "*")).catch(() => {});
        return;
      }
      if (e.data?.sage !== "submit" || typeof e.data.text !== "string" || e.data.activityId !== d.page?.activityId) return;
      if (!store.dialogs.some(x => x.id === d.id)) { store.toast("This activity is not waiting for an answer."); return; }
      if (d.tool) store.sent[d.tool] = { text: e.data.text.slice(0, 20_000), images: [], files: [] };
      store.answer(d, { value: e.data.text.slice(0, 20_000) });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });
</script>

{#if src}
  <div class="frame" class:tall>
    <iframe bind:this={frame} title={String(d.page?.title ?? "Activity")} {src} sandbox="allow-scripts allow-forms allow-modals allow-downloads" allow="fullscreen; clipboard-write"></iframe>
    <button type="button" class="quiet tiny grow" aria-pressed={tall} onclick={() => (tall = !tall)}>{tall ? "Smaller" : "Taller"}</button>
  </div>
{/if}

<style>
  .frame { position: relative; }
  iframe { display: block; width: 100%; height: 26rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--paper); transition: height .25s var(--ease); }
  .tall iframe { height: min(48rem, 80vh); }
  .grow { position: absolute; right: .4rem; bottom: .4rem; background: var(--surface); }
</style>
