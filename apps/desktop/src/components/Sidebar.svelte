<script lang="ts">
  import { win } from "../lib/win.svelte.ts";
  import { MediaQuery } from "svelte/reactivity";
  import { store } from "../lib/store.svelte.ts";
  import FocusSound from "./FocusSound.svelte";
  import { allThemes, applyTheme } from "../lib/themes.ts";
  import Logo from "./Logo.svelte";
  import { nav } from "../lib/nav.svelte.ts";

  // The tutor's own commands (apps/sage/lesson.ts). Each opens its short intake through Pi's dialog protocol.
  // Each gets one of Kandinsky's Bauhaus shapes, so the four starts are easy to tell apart at a glance.
  const START = [
    { cmd: "/learn", label: "Learn a topic", hint: "Lessons node by node, at your pace", shape: "circle" },
    { cmd: "/cram", label: "Cram for an exam", hint: "Exam-focused lessons, a final check", shape: "square" },
    { cmd: "/ptasd", label: "Study (PTASD)", hint: "Preread, test, assess, study, test again", shape: "triangle" },
    { cmd: "/practice", label: "Practice", hint: "Mixed questions on what you studied", shape: "half" },
    { cmd: "/build", label: "Build for Sage", hint: "No teaching: Sage makes extensions, skills, commands and themes for you", shape: "ring" },
  ];
  const has = (c: string) => store.commands.some(x => `/${x.name}` === c);
  const when = (ms: number) => {
    const d = new Date(ms), now = new Date();
    return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  // Light / dark: the leaf turns over. It switches to the default theme's light or dark side.
  const sys = new MediaQuery("(prefers-color-scheme: dark)");
  const dark = $derived((allThemes().find(t => t.id === store.prefs.theme)?.mode ?? (sys.current ? "dark" : "light")) === "dark");
  function flip() { store.prefs.theme = dark ? "warm-paper-light" : "warm-paper-dark"; store.savePrefs(); applyTheme(store.prefs.theme); }
</script>

<aside class="side">
  <div class="brand row" data-tauri-drag-region={win.full ? undefined : ""}><Logo size={24} /><strong data-tauri-drag-region={win.full ? undefined : ""}>Sage</strong><span class="spacer" data-tauri-drag-region={win.full ? undefined : ""}></span>
    <button class="quiet nav" title="Back (Alt+←, mouse back button)" aria-label="Back" disabled={!nav.h.canBack} onclick={() => nav.go(-1)}>‹</button>
    <button class="quiet nav" title="Forward (Alt+→, mouse forward button)" aria-label="Forward" disabled={!nav.h.canForward} onclick={() => nav.go(1)}>›</button>
  </div>
  <div class="stripe" aria-hidden="true"><i></i><i></i><i></i></div>
  <button class="new" title="New session (Ctrl+N)" onclick={() => store.newSession()}><span class="plus" aria-hidden="true">+</span> New session</button>

  <nav class="start" aria-label="Start">
    {#each START.filter(s => has(s.cmd) || !store.commands.length) as s}
      <button class="go" title={s.hint} disabled={store.status.state !== "ready"} onclick={async () => { await store.newSession(); await store.send(s.cmd); }}>
        <span class="shape {s.shape}" aria-hidden="true"></span><span>{s.label}</span>
      </button>
    {/each}
  </nav>

  <h3 class="eyebrow label">Sessions</h3>
  <ul class="sessions">
    {#if store.sessionsLoading}
      {#each [1, 2, 3, 4] as k (k)}<li class="skeleton" aria-hidden="true"><span></span><span></span></li>{/each}
      <li class="sr-only" role="status">Loading sessions…</li>
    {:else}
    {#each store.sessions as s (s.path)}
      <li data-session={s.path} data-title={s.title}>
        {#if store.renaming === s.path}
          <!-- svelte-ignore a11y_autofocus -->
          <input class="rename" value={s.title} aria-label="Session name" autofocus onfocus={e => e.currentTarget.select()}
            onkeydown={e => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { store.renaming = ""; } }}
            onblur={e => { const v = e.currentTarget.value.trim(); if (store.renaming === s.path && v && v !== s.title) void store.sessionAction("rename", s.path, v); store.renaming = ""; }} />
        {:else}
          <button class="quiet" class:on={s.path === store.state.sessionFile} aria-current={s.path === store.state.sessionFile ? "true" : undefined} title="{s.title} · {when(s.modified)}" onclick={() => store.openSession(s.path)}>
            <span class="t">{s.title}</span>
          </button>
        {/if}
      </li>
    {:else}
      <li class="tiny muted pad">Your sessions show here.</li>
    {/each}
    {/if}
  </ul>

  {#if store.prefs.focusSounds}<FocusSound />{/if}
  <div class="foot">
    <button class="quiet" class:on={store.view === "settings"} title="Settings (Ctrl+,)" onclick={() => (store.view = store.view === "settings" ? "chat" : "settings")}>Settings</button>
    <span class="spacer"></span>
    <span class="dot {store.status.state}" title="Sage: {store.status.state}"></span><span class="tiny muted">{store.status.state === "ready" ? "Ready" : store.status.state === "starting" ? "Starting…" : "Stopped"}</span>
    <button class="quiet mode" class:dark title={dark ? "Light mode" : "Dark mode"} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onclick={flip}>
      <span class="leaf" aria-hidden="true">
        <svg class="day" viewBox="0 0 24 24"><path d="M4.5 19.5C4.5 10.5 9.5 4 20 4c0 10.5-6.5 15.5-15.5 15.5z" /><path class="vein" d="M4.5 19.5 14 10" /></svg>
        <svg class="night" viewBox="0 0 24 24"><path d="M4.5 19.5C4.5 10.5 9.5 4 20 4c0 10.5-6.5 15.5-15.5 15.5z" /><path class="vein" d="M4.5 19.5 14 10" /></svg>
      </span>
    </button>
  </div>
</aside>

<style>
  .side { border-right: 1px solid var(--line); background: var(--side, var(--surface)); display: flex; flex-direction: column; min-height: 0; padding: .9rem .75rem .6rem; gap: .3rem; }
  .brand { padding: .2rem .45rem .55rem; gap: .6rem; font: 600 1.3rem/1.2 var(--display); letter-spacing: .01em; }
  .nav { padding: 0; width: 1.8rem; height: 1.8rem; justify-content: center; font-size: 1.3rem; line-height: 1; color: var(--muted); }
  /* De Stijl rule under the name: red, yellow and blue blocks split by ink. */
  .stripe { display: flex; gap: 2px; height: 4px; margin: 0 .45rem .7rem; background: var(--ink); }
  .stripe i { background: var(--block); flex: 5; } .stripe i:nth-child(2) { background: var(--sun); flex: 2; } .stripe i:nth-child(3) { background: var(--accent); flex: 3; }
  .new { justify-content: flex-start; gap: .65rem; padding: .5rem .6rem; font-weight: 600; background: var(--surface); }
  .plus { width: 1.4rem; height: 1.4rem; border-radius: 50%; display: grid; place-items: center; background: var(--primary, var(--accent)); color: var(--on-primary, var(--on-accent)); font-weight: 700; line-height: 1; transition: transform .2s; }
  .new:hover .plus { transform: rotate(90deg); }
  .start { display: grid; gap: .1rem; margin-top: .3rem; }
  .go { text-align: left; width: 100%; border-color: transparent; background: transparent; padding: .42rem .6rem; font-size: .9rem; font-weight: 500; gap: .7rem; }
  .go:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); border-color: transparent; }
  .shape { width: .75rem; height: .75rem; flex: none; transition: transform .2s; }
  .go:hover:not(:disabled) .shape { transform: scale(1.2); }
  .circle { border-radius: 50%; background: var(--accent); }
  .square { background: var(--block); }
  .triangle { background: var(--sun); clip-path: polygon(50% 4%, 100% 96%, 0 96%); }
  .half { background: var(--ink); border-radius: .75rem .75rem 0 0; height: .375rem; margin: .1875rem 0; }
  .ring { border-radius: 50%; border: 2px solid var(--ink); }
  .rename { padding: .3rem .55rem; font-size: .88rem; }
  .label { margin: 1.3rem .6rem .35rem; }
  .sessions { list-style: none; margin: 0; padding: 0; overflow-y: auto; overflow-x: hidden; flex: 1; display: grid; align-content: start; gap: .08rem; }
  .sessions button { width: 100%; justify-content: flex-start; gap: .6rem; padding: .45rem .65rem; font-weight: 400; font-size: .88rem; border-radius: 0 var(--r) var(--r) 0; border-left: 2px solid transparent; }
  .sessions button.on { background: color-mix(in srgb, var(--ink) 7%, transparent); border-left-color: var(--ink); font-weight: 500; }
  .foot button.on { background: color-mix(in srgb, var(--ink) 9%, transparent); }
  .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; text-align: left; }
  .pad { padding: .3rem .65rem; }
  .skeleton { display: flex; justify-content: space-between; gap: .6rem; padding: .5rem .65rem; }
  .skeleton span { height: .7rem; border-radius: .2rem; background: linear-gradient(90deg, var(--line) 25%, color-mix(in srgb, var(--line) 40%, transparent) 50%, var(--line) 75%); background-size: 200% 100%; animation: shimmer 1.3s linear infinite; }
  .skeleton span:first-child { flex: 1; } .skeleton span:last-child { width: 2.5rem; }
  @keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  .foot { display: flex; align-items: center; gap: .4rem; border-top: 1px solid var(--line); padding-top: .55rem; margin-top: .3rem; }
  .dot { width: .5rem; height: .5rem; background: var(--sun); }
  .dot.ready { background: var(--accent); border-radius: 50%; } .dot.exited { background: var(--block); }
  /* The mode leaf: sunny yellow face by day, it turns over to its blue underside by night. */
  .mode { width: 2rem; height: 2rem; padding: 0; justify-content: center; perspective: 120px; margin-left: .2rem; }
  .leaf { display: grid; width: 1.2rem; height: 1.2rem; transform-style: preserve-3d; transition: transform .7s cubic-bezier(.35, 1.5, .5, 1); }
  .leaf svg { grid-area: 1 / 1; width: 100%; height: 100%; backface-visibility: hidden; fill: var(--sun); stroke: var(--ink); stroke-width: 1.4; stroke-linejoin: round; stroke-linecap: round; }
  .leaf .night { transform: rotateY(180deg); fill: var(--accent); }
  .vein { fill: none; }
  .mode:hover .leaf { transform: rotate(-14deg); }
  .mode.dark .leaf { transform: rotateY(180deg); }
  .mode.dark:hover .leaf { transform: rotateY(180deg) rotate(-14deg); }
</style>
