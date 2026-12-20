<script lang="ts">
  import { win } from "../lib/win.svelte.ts";
  // In full screen the bar stays (to leave it), but it does not move the window.
  const drag = $derived(win.full ? undefined : "");
</script>

<header class="titlebar" data-tauri-drag-region={drag}>
  <span class="name" data-tauri-drag-region={drag}>Sage</span>
  <span class="fill" data-tauri-drag-region={drag}></span>
  <button class="quiet" title="Minimize" aria-label="Minimize" onclick={() => win.minimize()}>
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5h8" /></svg></button>
  <button class="quiet" title={win.full ? "Leave full screen (F11)" : "Full screen (F11)"} aria-label={win.full ? "Leave full screen" : "Full screen"} onclick={() => win.toggleFull()}>
    <svg viewBox="0 0 12 12" aria-hidden="true">{#if win.full}<path d="M4.5 1.5v3h-3M7.5 1.5v3h3M4.5 10.5v-3h-3M7.5 10.5v-3h3" />{:else}<path d="M1.5 4.5v-3h3M10.5 4.5v-3h-3M1.5 7.5v3h3M10.5 7.5v3h-3" />{/if}</svg></button>
  {#if !win.full}
    <button class="quiet" title={win.max ? "Restore" : "Maximize"} aria-label={win.max ? "Restore" : "Maximize"} onclick={() => win.toggleMax()}>
      <svg viewBox="0 0 12 12" aria-hidden="true">{#if win.max}<path d="M3.5 3.5h6v6h-6zM5 3.5V2h5.5v5.5H9.5" />{:else}<path d="M2 2h8v8H2z" />{/if}</svg></button>
  {/if}
  <button class="quiet close" title="Close" aria-label="Close" onclick={() => win.close()}>
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg></button>
</header>

<style>
  /* Window chrome only: it blends into the canvas so the floating panels carry the layout. */
  .titlebar { display: flex; align-items: center; height: 30px; flex: none; background: var(--paper); user-select: none; -webkit-user-select: none; }
  .name { padding: 0 .9rem; font: 400 .72rem var(--mono); color: var(--muted); }
  .fill { flex: 1; align-self: stretch; }
  button { width: 46px; height: 100%; padding: 0; border: 0; border-radius: 0; display: grid; place-items: center; color: var(--muted); background: transparent; }
  button:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
  button:active:not(:disabled) { transform: none; }
  button.close:hover:not(:disabled) { background: #c42b1c; color: #fff; }
  svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 1.1; }
</style>
