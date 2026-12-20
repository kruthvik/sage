<script lang="ts">
  import { nav } from "../lib/nav.svelte.ts";
  import { store } from "../lib/store.svelte.ts";

  // The chat's header: the sidebar toggle, the open session as a pill, sign-in when needed and the study panel toggle,
  // mirrored left and right so each button sits next to the panel it opens.
  // It floats over the chat canvas and is not shown in Settings (App.svelte).
  let { session, sessions, compact, study, toggleSessions, toggleStudy }: {
    session: string;
    sessions: boolean;
    compact: boolean;
    study: boolean;
    toggleSessions: () => void;
    toggleStudy: () => void;
  } = $props();
  let more = $state<HTMLDetailsElement>();
  const signedOut = $derived(!!store.auth && !store.auth.providers.some(p => p.ready));
  function activate(action: () => void) {
    if (more?.open) {
      more.open = false;
      more.querySelector("summary")?.focus();
    }
    action();
  }
  function settings() { activate(() => { store.view = store.view === "settings" ? "chat" : "settings"; }); }
</script>

<nav aria-label="Workspace" class="workspace-nav">
  <button id="workspace-sessions" class="icon" type="button" aria-label="Sessions" title="{sessions ? "Hide" : "Show"} sessions (Ctrl+B)" aria-controls="workspace-session-pane" aria-expanded={sessions} onclick={toggleSessions}>
    <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2.5" /><path d="M7.5 4v12" /></svg>
  </button>
  {#if !sessions && !compact}<div class="actions">{@render actions()}</div>{/if}
  <div class="identity" title={session}><span class="pip" aria-hidden="true"></span><span class="sr-only">Session: </span><strong>{session}</strong></div>
  <span class="spacer"></span>
  {#if signedOut}<button type="button" class="primary signin" onclick={() => (store.view = "settings")}>Sign in</button>{/if}
  {#if store.messages.length && store.opening === null}
    <button type="button" class="study" aria-pressed={store.prefs.boardView} title={store.prefs.boardView ? "Whiteboard view is on: each new teaching section plays on the board. Press to turn it off and close the board" : "Whiteboard view: play the latest teaching section on the board, and each new one after it"} onclick={() => { store.prefs.boardView = !store.prefs.boardView; store.savePrefs(); }}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.75" y="3.75" width="14.5" height="10" rx="1.5" /><path d="M7 17l3-3 3 3" /></svg>
      <span>Whiteboard</span>
    </button>
  {/if}
  <button id="workspace-study" type="button" class="study" aria-label="Study panel" title="{study ? "Hide" : "Show"} the study panel: plan, sources, resources (Ctrl+\)" aria-controls="workspace-study-pane" aria-expanded={study} onclick={toggleStudy}>
    <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2.5" /><path d="M12.5 4v12" /></svg>
    <span>Study panel</span>
  </button>
  {#if compact}
    <details id="workspace-more" bind:this={more}>
      <summary>More</summary>
      <div class="more-actions">{@render actions()}</div>
    </details>
  {/if}
</nav>

{#snippet actions()}
  <button type="button" class="icon" aria-label="Back" title="Back (Alt+←)" disabled={!nav.h.canBack} onclick={() => activate(() => void nav.go(-1))}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg></button>
  <button type="button" class="icon" aria-label="Forward" title="Forward (Alt+→)" disabled={!nav.h.canForward} onclick={() => activate(() => void nav.go(1))}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg></button>
  <button type="button" class="icon" aria-label="Settings" title="Settings (Ctrl+,)" aria-pressed={store.view === "settings"} onclick={settings}><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="2.6" /><path d="M10 2.5v2m0 11v2M2.5 10h2m11 0h2M4.7 4.7l1.4 1.4m7.8 7.8 1.4 1.4M4.7 15.3l1.4-1.4m7.8-7.8 1.4-1.4" /></svg></button>
{/snippet}

<style>
  .workspace-nav { position: relative; z-index: 4; display: flex; flex: none; align-items: center; gap: .45rem; padding: .85rem 1rem .55rem; min-width: 0; border-bottom: 1px solid var(--line); background: var(--paper); }
  .identity { transition: border-color .2s; }
  .identity:hover { border-color: color-mix(in srgb, var(--accent) 35%, var(--line)); }
  .identity { display: inline-flex; align-items: center; gap: .55rem; min-inline-size: 0; max-inline-size: min(28rem, 50%); padding: .3rem .8rem; border: 1px solid var(--line); border-radius: .7rem; background: var(--surface); }
  .pip { inline-size: .38rem; block-size: .38rem; border-radius: 50%; background: var(--accent); flex: none; }
  strong { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 .76rem/1.3 var(--mono); color: color-mix(in srgb, var(--ink) 85%, var(--muted)); }
  button { min-block-size: 2rem; gap: .35rem; border-radius: 999px; font-size: .8rem; background: transparent; border-color: transparent; color: var(--muted); }
  button:hover:not(:disabled) { color: var(--ink); }
  .icon { inline-size: 2rem; padding: 0; justify-content: center; }
  .study { padding: .25rem .8rem .25rem .6rem; border: 1px solid var(--line); background: color-mix(in srgb, var(--surface) 85%, transparent); }
  .study span { white-space: nowrap; }
  @media (max-width: 1000px) { .study span { display: none; } .study { padding-inline: .5rem; } }
  .signin { color: var(--on-primary); background: var(--primary); padding-inline: 1rem; white-space: nowrap; flex-shrink: 0; }
  .signin:hover:not(:disabled) { color: var(--on-primary); }
  button[aria-expanded="true"], button[aria-pressed="true"] { color: var(--ink); background: color-mix(in srgb, var(--ink) 7%, transparent); }
  :is(button, summary):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (forced-colors: active) {
    button:is([aria-expanded="true"], [aria-pressed="true"]) { text-decoration: underline double; text-underline-offset: .2em; }
  }
  .actions { display: flex; gap: .1rem; }
  details { position: relative; flex: none; }
  summary { padding: .35rem .7rem; cursor: pointer; list-style: none; font-size: .8rem; color: var(--muted); border-radius: 999px; }
  summary::-webkit-details-marker { display: none; }
  summary:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 6%, transparent); }
  .more-actions { position: absolute; inset-block-start: 2.4rem; inset-inline-end: 0; display: flex; gap: .15rem; padding: .25rem; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); box-shadow: var(--lift); }
  svg { inline-size: 1.05rem; block-size: 1.05rem; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  @media (max-width: 640px) {
    .workspace-nav { gap: .3rem; padding-inline: .5rem; }
    .identity { max-inline-size: 40%; }
  }
</style>
