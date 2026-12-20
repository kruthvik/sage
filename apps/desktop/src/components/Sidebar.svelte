<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { store } from "../lib/store.svelte.ts";
  import FocusSound from "./FocusSound.svelte";
  import FocusTimer from "./FocusTimer.svelte";
  import Logo from "./Logo.svelte";
  import { nav } from "../lib/nav.svelte.ts";
  import { allThemes, applyTheme } from "../lib/themes.ts";

  // The study modes: the tutor's own commands (apps/sage/lesson.ts), each opening its short intake in a new session.
  // Each has a dot-matrix mark (lit cells of a 3×3 grid, read left to right, top to bottom), in Sage's dot language.
  const START = [
    { cmd: "/learn", label: "Learn", hint: "Step by step", title: "Learn a topic: lessons node by node, at your pace", dots: [0, 0, 0, 0, 1, 0, 1, 1, 1] },
    { cmd: "/cram", label: "Cram", hint: "Exam soon", title: "Cram for an exam: exam-focused lessons and a final check", dots: [1, 1, 1, 1, 1, 1, 1, 1, 1] },
    { cmd: "/pretest", label: "Pretest", hint: "Test first", title: "Pretest: a short preread, a test first, then study only the gaps and test again", dots: [1, 0, 1, 0, 1, 0, 1, 0, 1] },
    { cmd: "/drill", label: "Drill", hint: "Rapid rounds", title: "Drill: rounds of mixed questions, then your mistakes explained", dots: [0, 0, 0, 1, 1, 1, 0, 0, 0] },
    { cmd: "/selfpaced", label: "Self-paced", hint: "You read, Sage asks", title: "Self-paced: you read your own material at your pace (it can stay private); Sage asks targeted questions on each section and teaches only what you miss", dots: [1, 1, 1, 0, 0, 0, 1, 1, 1] },
    { cmd: "/practice", label: "Practice", hint: "Mixed review", title: "Practice: mixed questions on what you studied", dots: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
    { cmd: "/build", label: "Build", hint: "Extend Sage", title: "Build for Sage: no teaching; Sage makes extensions, skills, commands and themes for you", dots: [0, 1, 0, 1, 1, 1, 0, 1, 0] },
  ];
  const has = (c: string) => store.commands.some(x => `/${x.name}` === c);
  // Tauri and the sidecar can return different path separators on Windows.
  const sessionPath = (path: string) => /^([a-z]:[\\/]|\\\\)/i.test(path) ? path.replaceAll("\\", "/") : path;
  const current = $derived(sessionPath(String(store.state.sessionFile ?? "")));
  // Only list sessions Pi has saved. A draft or lesson update is not a saved session.
  let find = $state("");
  const rows = $derived(find.trim() ? store.sessions.filter(s => s.title.toLowerCase().includes(find.trim().toLowerCase())) : store.sessions);
  // Sessions under date headings, newest first: Today, Yesterday, Previous 7 days, Previous 30 days, then each month.
  const group = (ms: number) => {
    const day = 864e5, today = new Date().setHours(0, 0, 0, 0);
    if (ms >= today) return "Today";
    if (ms >= today - day) return "Yesterday";
    if (ms >= today - 7 * day) return "Previous 7 days";
    if (ms >= today - 30 * day) return "Previous 30 days";
    return new Date(ms).toLocaleDateString([], { month: "long", year: "numeric" });
  };
  const switching = $derived(store.opening !== null);
  const when = (ms: number) => {
    const d = new Date(ms), now = new Date();
    return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  // Light / dark: switches to the default theme's light or obsidian side.
  const sys = new MediaQuery("(prefers-color-scheme: dark)");
  const dark = $derived((allThemes().find(t => t.id === store.prefs.theme)?.mode ?? (sys.current ? "dark" : "light")) === "dark");
  function flip() { store.prefs.theme = dark ? "warm-paper-light" : "warm-paper-dark"; store.savePrefs(); applyTheme(store.prefs.theme); }
</script>

<aside class="side">
  <div class="brand">
    <span class="mark"><Logo size={28} /></span><strong>Sage</strong><span class="spacer"></span>
    <button class="quiet history" title="Back (Alt+←)" aria-label="Back" disabled={!nav.h.canBack} onclick={() => nav.go(-1)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m9.5 4.5-3.5 3.5 3.5 3.5"/></svg></button>
    <button class="quiet history" title="Forward (Alt+→)" aria-label="Forward" disabled={!nav.h.canForward} onclick={() => nav.go(1)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6.5 4.5 3.5 3.5-3.5 3.5"/></svg></button>
  </div>
  <button class="new" title="New session (Ctrl+N)" aria-busy={store.opening === ""} disabled={switching || store.status.state !== "ready"} onclick={() => store.newSession()}><span class="plus" aria-hidden="true">+</span> New session<kbd aria-hidden="true">Ctrl N</kbd></button>

  <nav class="start" aria-label="Start">
    {#each START.filter(s => has(s.cmd) || !store.commands.length) as s}
      <button class="go" title={s.title} disabled={switching || store.status.state !== "ready"} onclick={async () => { if (await store.newSession()) await store.send(s.cmd); }}>
        <svg class="matrix" viewBox="0 0 14 14" aria-hidden="true">{#each s.dots as on, i}<circle cx={2 + (i % 3) * 5} cy={2 + Math.floor(i / 3) * 5} r="1.5" class:on />{/each}</svg>
        <span class="go-text"><span class="go-label">{s.label}</span><span class="go-hint">{s.hint}</span></span>
      </button>
    {/each}
  </nav>

  <div class="find">
    <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.2" /><path d="m13 13 3.5 3.5" /></svg>
    <input type="search" bind:value={find} placeholder="Search sessions" aria-label="Search sessions" onkeydown={e => { if (e.key === "Escape" && find) { e.stopPropagation(); find = ""; } }} />
  </div>
  <ul class="sessions">
    {#if store.sessionsLoading && !rows.length}
      {#each [1, 2, 3, 4] as k (k)}<li class="skeleton" aria-hidden="true"><span></span><span></span></li>{/each}
      <li class="sr-only" role="status">Loading sessions…</li>
    {:else if store.sessionsFailed}
      <li class="small muted pad">
        <span role="status">Could not load sessions.</span>
        <button class="quiet small" onclick={() => store.loadSessions()}>Retry</button>
      </li>
    {/if}
    {#each rows as s, i (s.path)}
      {@const active = sessionPath(s.path) === current}
      {#if group(s.modified) !== (i ? group(rows[i - 1]!.modified) : "")}<li class="label" aria-hidden="true">{group(s.modified)}</li>{/if}
      <li data-session={s.path} data-title={s.title}>
        {#if store.renaming === s.path}
          <!-- svelte-ignore a11y_autofocus -->
          <input class="rename" value={s.title} aria-label="Session name" autofocus onfocus={e => e.currentTarget.select()}
            onkeydown={e => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { store.renaming = ""; } }}
            onblur={e => { const v = e.currentTarget.value.trim(); if (store.renaming === s.path && v && v !== s.title) void store.sessionAction("rename", s.path, v); store.renaming = ""; }} />
        {:else}
          {@const opening = switching && sessionPath(store.opening ?? "") === sessionPath(s.path)}
          <button class="quiet" class:on={active || opening} class:opening aria-current={active ? "true" : undefined} aria-busy={opening} aria-disabled={switching} title="{s.title} · {when(s.modified)}" onclick={() => { if (!active && !switching) void store.openSession(s.path); }}>
            <span class="t">{s.title}</span>{#if opening}<span class="spin" aria-hidden="true"></span><span class="sr-only">Opening…</span>{/if}
          </button>
        {/if}
      </li>
    {:else}
      {#if find.trim()}<li class="tiny muted pad">No session matches “{find.trim()}”.</li>
      {:else if !store.sessionsLoading && !store.sessionsFailed}<li class="tiny muted pad">Your sessions show here.</li>{/if}
    {/each}
  </ul>

  {#if store.prefs.focusTimer}<FocusTimer />{/if}
  {#if store.prefs.focusSounds}<FocusSound />{/if}
  <div class="foot">
    <button class="quiet small settings" class:on={store.view === "settings"} title="Settings (Ctrl+,)" onclick={() => (store.view = store.view === "settings" ? "chat" : "settings")}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="2.6" /><path d="M10 2.5v2m0 11v2M2.5 10h2m11 0h2M4.7 4.7l1.4 1.4m7.8 7.8 1.4 1.4M4.7 15.3l1.4-1.4m7.8-7.8 1.4-1.4" /></svg>
      Settings</button>
    <span class="spacer"></span>
    <span class="status" title="Sage: {store.status.state}"><span class="dot {store.status.state}" aria-hidden="true"></span>{store.status.state === "ready" ? "Ready" : store.status.state === "starting" ? "Starting…" : "Stopped"}</span>
    <button class="quiet mode" title={dark ? "Light mode" : "Dark mode"} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onclick={flip}>
      {#if dark}<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.2" /><path d="M10 2.5v1.8m0 11.4v1.8M2.5 10h1.8m11.4 0h1.8M4.7 4.7 6 6m8 8 1.3 1.3M4.7 15.3 6 14m8-8 1.3-1.3" /></svg>
      {:else}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 12.2A6.5 6.5 0 0 1 7.8 4a6.5 6.5 0 1 0 8.2 8.2z" /></svg>{/if}
    </button>
  </div>
</aside>

<style>
  /* Attached to the window's left edge. */
  .side { border-right: 1px solid var(--line); background: var(--side, var(--surface)); display: flex; flex-direction: column; min-height: 0; padding: .85rem .7rem .55rem; gap: .25rem; }
  .brand { display: flex; align-items: center; gap: .55rem; margin: 0 .1rem .7rem; }
  .mark { display: grid; flex: none; border-radius: .55rem; overflow: hidden; box-shadow: 0 0 0 1px var(--line); }
  .brand strong { font: 400 1.45rem/1 var(--serif); letter-spacing: -.01em; }
  .history { min-width: 1.6rem; min-height: 1.6rem; justify-content: center; padding: 0; color: var(--muted); }
  .history svg { width: .9rem; height: .9rem; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .new { justify-content: flex-start; gap: .55rem; padding: .5rem .8rem; font-weight: 600; font-size: .88rem; background: transparent; white-space: nowrap; }
  .new kbd { margin-left: auto; opacity: 0; transition: opacity .12s ease-out; }
  .new:hover kbd, .new:focus-visible kbd { opacity: 1; }
  @media (max-width: 1000px) { .new kbd { display: none; } }
  .plus { font-weight: 500; font-size: 1.05rem; line-height: 1; transition: transform .24s var(--ease); }
  .new:hover .plus { transform: rotate(90deg); }
  /* Study modes: a grid of tiles, each with its dot-matrix mark. */
  .start { display: grid; grid-template-columns: 1fr 1fr; gap: .35rem; margin-top: .6rem; padding-bottom: .8rem; border-bottom: 1px dotted var(--line); }
  .go { display: flex; align-items: center; gap: .55rem; padding: .5rem .6rem; border-radius: var(--r-md); border: 1px solid var(--line); background: var(--surface); text-align: left; justify-content: flex-start; min-width: 0; }
  .go { transition: border-color .15s, transform .15s var(--ease), box-shadow .15s; }
  .go:hover:not(:disabled) { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); background: var(--paper); transform: translateY(-1px); box-shadow: 0 6px 16px -10px color-mix(in srgb, var(--accent) 70%, transparent); }
  .go-text { display: grid; min-width: 0; line-height: 1.2; }
  .go-label { font-size: .84rem; font-weight: 600; }
  .go-hint { font: 400 .66rem/1.3 var(--mono); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .matrix { width: 1.15rem; height: 1.15rem; flex: none; }
  .matrix circle { fill: color-mix(in srgb, var(--muted) 30%, transparent); transition: fill .12s ease-out; }
  .matrix circle.on { fill: var(--muted); }
  .go:hover:not(:disabled) .matrix circle.on { fill: var(--accent); }
  .rename { padding: .45rem .75rem; font-size: .86rem; }
  .label { margin: .9rem .75rem .35rem; font: 500 .78rem/1 var(--font); color: var(--muted); }
  .sessions .label { margin: .8rem .75rem .25rem; font-size: .72rem; }
  .sessions .label:first-child { margin-top: .2rem; }
  .find { position: relative; margin: .8rem 0 .3rem; }
  .find svg { position: absolute; left: .7rem; top: 50%; translate: 0 -50%; width: .85rem; height: .85rem; fill: none; stroke: var(--muted); stroke-width: 1.6; stroke-linecap: round; pointer-events: none; }
  .find input { width: 100%; padding: .4rem .7rem .4rem 2rem; font-size: .84rem; border-radius: var(--r-md); background: transparent; border-color: transparent; }
  .find input:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
  .find input:focus { background: var(--surface); border-color: var(--line); }
  .sessions { list-style: none; margin: 0; padding: 0; overflow-y: auto; overflow-x: hidden; flex: 1; display: grid; align-content: start; gap: .1rem; }
  .sessions button { width: 100%; justify-content: flex-start; align-items: baseline; gap: .6rem; padding: .45rem .75rem; font-weight: 400; font-size: .86rem; color: var(--muted); border-radius: var(--r-md); border: 1px solid transparent; }
  .sessions button::before { content: ""; width: .3rem; height: .3rem; transform: translateY(-.15rem); border-radius: 50%; background: color-mix(in srgb, var(--muted) 55%, transparent); flex: none; }
  .sessions button:hover:not(:disabled) { color: var(--ink); background: color-mix(in srgb, var(--ink) 5%, transparent); border-color: transparent; }
  .sessions button.on { background: var(--raised); border-color: var(--line); color: var(--ink); font-weight: 500; }
  .sessions button.on::before { background: var(--brand, var(--accent)); box-shadow: 0 0 0 3px var(--glow, transparent); }
  .sessions button.opening { color: var(--muted); }
  .spin { flex: none; width: .8rem; height: .8rem; align-self: center; border-radius: 50%; border: 1.5px solid var(--line); border-top-color: var(--accent); animation: spin .7s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  /* Long names wrap to a second line instead of being cut off; the full name is in the tooltip. */
  .t { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; min-width: 0; flex: 1; text-align: left; line-height: 1.35; }
  .pad { padding: .3rem .75rem; }
  .skeleton { display: flex; justify-content: space-between; gap: .6rem; padding: .55rem .75rem; }
  .skeleton span { height: .6rem; border-radius: 999px; background: linear-gradient(90deg, var(--line) 25%, color-mix(in srgb, var(--line) 40%, transparent) 50%, var(--line) 75%); background-size: 200% 100%; animation: shimmer 1.3s linear infinite; }
  .skeleton span:first-child { flex: 1; } .skeleton span:last-child { width: 2.5rem; }
  @keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  .foot { display: flex; align-items: center; gap: .35rem; border-top: 1px solid var(--line); padding-top: .55rem; margin-top: .3rem; }
  .foot svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
  .settings { gap: .45rem; padding: .35rem .6rem; color: var(--muted); }
  .settings:hover, .settings.on { color: var(--ink); }
  .status { display: inline-flex; align-items: center; gap: .4rem; font-size: .75rem; color: var(--muted); }
  .dot { width: .4rem; height: .4rem; border-radius: 50%; background: var(--sun); }
  .dot.ready { background: var(--ok); } .dot.exited { background: var(--block); }
  .mode { width: 2rem; height: 2rem; padding: 0; justify-content: center; color: var(--muted); }
  .mode:hover { color: var(--ink); }
</style>
