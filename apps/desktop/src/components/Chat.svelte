<script lang="ts">
  import { tick } from "svelte";
  import { store } from "../lib/store.svelte.ts";
  import Message from "./Message.svelte";
  import Dock from "./Dock.svelte";
  import Composer from "./Composer.svelte";
  import ReadAloud from "./ReadAloud.svelte";
  import Logo from "./Logo.svelte";
  import Md from "./Md.svelte";
  import Whiteboard from "./Whiteboard.svelte";
  import { teaches } from "../lib/board.ts";
  import { textOf } from "../lib/store.svelte.ts";

  let { compact = false }: { compact?: boolean } = $props();
  let scroller: HTMLElement | undefined = $state();
  let stick = true;

  // toolResult messages render inside their tool call, so they are not rows of their own.
  // Hidden notes for the tutor stay hidden, except side questions asked while a question waited: they show where asked.
  const rows = $derived(store.messages.filter(m => m.role !== "toolResult" && !(m.role === "custom" && m.display === false && !(m.customType === "sage-side" && m.details?.q))));
  const lastUser = $derived(rows.map(m => m.role === "user" && !m.customType).lastIndexOf(true));
  const results = $derived(Object.fromEntries(store.messages.filter(m => m.role === "toolResult").map(m => [m.toolCallId, m])));
  // Tutor questions show inside the reply that asked them (Message.svelte); one with no reply on screen (asked again
  // by /sage-resume) shows at the end of the chat. Other dialogs dock above the message box.
  const shownCalls = $derived(new Set([...rows, ...(store.live ? [store.live] : [])].flatMap(m => m.role === "assistant" ? (m.content ?? []).filter((b: any) => b?.type === "toolCall").map((b: any) => b.id) : [])));
  const loose = $derived(store.dialogs.find(d => d.ask && !(d.tool && shownCalls.has(d.tool))));
  const docked = $derived(store.dialogs.find(d => !d.ask));

  $effect(() => {
    // Follow the stream only while the learner is at the bottom.
    void store.messages.length; void store.live?.content?.length; void JSON.stringify(store.live?.content?.at(-1) ?? "").length; void store.dialogs.length;
    if (stick) void tick().then(() => scroller?.scrollTo({ top: scroller.scrollHeight }));
  });
  // Starters fill the message box; the learner finishes the sentence and sends.
  const STARTERS: [string, string, string][] = [
    ["Learn", "/learn ", "A planned lesson, step by step"], ["Cram", "/cram ", "Exam-ready in about 3 hours"],
    ["Explain", "Explain ", "One idea, then a quick check"], ["Practice", "Quiz me on ", "Questions on what you know"],
  ];
  // New chat: greeting, message box and starters sit together in the middle of the screen.
  const empty = $derived(store.loaded && !rows.length && !store.live);
  const start = (text: string) => { store.draft = text; void tick().then(() => (document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement | null)?.focus()); };
  // Whiteboard view: each new teaching reply is drawn and played on the stage. Replies from before are not
  // (opening a session would start a helper for an old reply); turning the view on walks the latest one.
  const lastTeach = () => { const m = [...rows].reverse().find(m => m.role === "assistant" && teaches(textOf(m.content).trim())); return m ? { key: String(m.timestamp ?? ""), said: textOf(m.content).trim(), at: Number(m.timestamp) } : undefined; };
  const since = Date.now();
  $effect(() => {
    if (!store.prefs.boardView || store.live) return;
    const t = lastTeach();
    if (t?.key && t.at > since && !store.boards[t.key]) store.walk(t.key, t.said);
  });
  function boardView() {
    store.prefs.boardView = !store.prefs.boardView; store.savePrefs();
    const t = lastTeach();
    if (store.prefs.boardView && !store.boards[store.stage]?.open && t?.key) store.walk(t.key, t.said);
  }
  const staged = $derived(store.prefs.boardView ? store.boards[store.stage] : undefined);
  // Sending a message always brings the chat to the bottom, so your message and the reply are in view.
  $effect(() => { if (store.pending) { stick = true; void tick().then(() => scroller?.scrollTo({ top: scroller.scrollHeight })); } });
  const onScroll = () => { if (scroller) stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80; };
</script>

{#if !empty}<button class="quiet tiny mode" class:on={store.prefs.boardView} aria-pressed={store.prefs.boardView} title="Whiteboard view: the board fills most of the screen and each teaching reply plays on it" onclick={boardView}>{store.prefs.boardView ? "Chat view" : "Whiteboard view"}</button>{/if}
{#if store.prefs.boardView && !empty}
  <section class="stage" aria-label="Whiteboard">
    {#if staged?.open && staged.board}
      {#key store.stage}<Whiteboard stage board={staged.board} asks={staged.asks} onclose={() => (staged.open = false)} onquestion={(q, at) => store.askBoard(store.stage, q, at)} />{/key}
    {:else if staged?.open && staged.error}<div class="error small" role="alert">{staged.error} <button class="quiet tiny" onclick={() => store.walk(store.stage, staged.text)}>Try again</button></div>
    {:else if staged?.open}<p class="muted small"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> Sage is drawing the whiteboard…</p>
    {:else}<p class="muted small">Each explanation Sage gives plays here. Ask below, or press “Walk me through it” on a reply or a question.</p>{/if}
  </section>
{/if}
<div class="scroll" class:centered={empty} class:under={store.prefs.boardView && !empty} bind:this={scroller} onscroll={onScroll}>
  <div class="col">
    {#if !store.loaded && store.status.state !== "exited"}
      <div class="empty loading" role="status" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <p class="muted">{store.status.state === "starting" ? "Starting Sage…" : "Loading your session…"}</p>
      </div>
    {:else if empty}
      <h1 class="greet"><Logo size={30} /> {new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening"}</h1>
      <p class="sub muted small">What do you want to learn? Sage teaches first, then checks what you understood.</p>
      {#if store.auth && !store.auth.providers.some(p => p.ready)}
        <!-- First start: no model service yet. Sign-in happens inside the app (Settings → Accounts). -->
        <div class="first card small"><span>Connect a model service to start your first lesson. You can sign in or use an API key.</span>
          <button class="primary small" onclick={() => (store.view = "settings")}>Sign in</button></div>
      {/if}
    {/if}
    {#each rows as m, i (i)}<Message {m} {results} editable={i === lastUser && !store.pending} />{/each}
    {#if store.live}<Message m={store.live} {results} live />{/if}
    {#if loose}<Dock d={loose} />{/if}
    {#each store.side as s (s.id)}
      <!-- Asked while a question waits: answered on the side; the pair becomes a chat message once the tutor has it. -->
      <div class="side-q"><Md text={s.q} /></div>
      {#if s.a === undefined}<div class="side-a muted small"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> Sage is answering…</div>
      {:else}<div class="side-a" class:err={s.error}><Md text={s.a} /></div>{/if}
    {/each}
    {#if store.pending}
      <div class="user pending" aria-label="Your message, sending">
        {#each store.pending.images as src}<img class="thumb" {src} alt="Attached by you" />{/each}
        {#if store.pending.text}<div class="bubble">{store.pending.text}</div>{/if}
      </div>
    {/if}
    {#if store.activity.state === "working"}<div class="working muted small" role="status" aria-live="polite"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> {store.activity.label}</div>{/if}
  </div>
</div>

<ReadAloud />

<div class="bottom col" class:centered={empty}>
  {#if store.notice}<div class="notice small" role="status">{store.notice}</div>{/if}
  {#if Object.keys(store.statuses).length}
    <div class="statuses tiny muted">{#each Object.entries(store.statuses) as [k, v] (k)}<span>{v}</span>{/each}</div>
  {/if}
  {#each Object.entries(store.widgets) as [k, lines] (k)}<pre class="widget tiny">{lines.join("\n")}</pre>{/each}
  {#if docked}<Dock d={docked} />{/if}
  <Composer {compact} />
  {#if empty}
    <div class="starters">
      {#each STARTERS as [label, text, hint] (label)}<button class="small starter" title={hint} onclick={() => start(text)}>{label}</button>{/each}
      <button class="small starter" title="See and edit how Sage teaches you" onclick={() => (store.view = "settings")}>Your teaching guide</button>
    </div>
  {/if}
</div>

<style>
  .scroll { flex: 1; overflow-y: auto; overflow-x: hidden; min-height: 0; }
  /* Whiteboard view: the board takes all the free height; the chat is a short scrolling strip above the message box. */
  .stage { flex: 1 1 0; min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; padding: .5rem 1rem; border-bottom: 1px solid var(--line); }
  .stage > :global(.wb) { width: 100%; }
  .scroll.under { flex: 0 1 auto; max-height: 22vh; }
  .mode { align-self: flex-end; flex-shrink: 0; margin: .25rem .75rem 0; color: var(--muted); }
  .mode.on { color: var(--ink); background: var(--accent-soft); }
  .error { border-left: 4px solid var(--block); background: var(--block-soft); padding: .4rem .75rem; border-radius: 0 var(--r) var(--r) 0; }
  .col { max-width: var(--chat-width, 48rem); margin: 0 auto; padding: 0 1.25rem; width: 100%; }
  .scroll .col { padding-top: 1.25rem; padding-bottom: 1rem; }
  .scroll :global(.assistant > .prose .table table:has(th:nth-child(3))) { min-width: 30rem; }
  .empty { margin-top: 14vh; text-align: center; }
  .scroll.centered { flex: 0 0 auto; margin-top: auto; overflow: visible; }
  .bottom.centered { margin-bottom: auto; padding-bottom: 12vh; }
  .greet { display: flex; align-items: center; justify-content: center; gap: .7rem; margin: 0 0 .4rem; font: 400 2rem/1.2 var(--reading, var(--font)); letter-spacing: -.015em; }
  .sub { text-align: center; margin: 0 0 1rem; }
  .starters { display: flex; flex-wrap: wrap; justify-content: center; gap: .4rem; }
  .starter { border-radius: 999px; padding: .3rem .85rem; background: transparent; border: 1px solid var(--line); color: var(--muted); }
  .starter:hover, .starter:focus-visible { color: var(--ink); border-color: var(--muted); }
  .first { display: flex; align-items: center; justify-content: center; gap: .8rem; margin: 0 auto 1rem; width: fit-content; }
  .side-q { margin: 1rem 0 .5rem auto; width: fit-content; max-width: 80%; background: var(--bubble, var(--accent-soft)); border-radius: .9rem .9rem .2rem .9rem; padding: .45rem .9rem; }
  .side-q :global(p) { margin: .1rem 0; }
  .side-a { font-family: var(--reading, var(--font)); margin-bottom: 1rem; } .side-a.err { color: var(--block); }
  .pending { opacity: .7; }
  .working { padding: .5rem 0; display: flex; align-items: center; gap: .55rem; }
  .loading { display: grid; justify-items: center; gap: .6rem; }
  .spinner { width: 1.6rem; height: 1.6rem; border: 3px solid var(--line); border-top-color: var(--ink); border-radius: 50%; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .dots { display: inline-flex; gap: .25rem; }
  .dots i { width: .4rem; height: .4rem; border-radius: 50%; background: var(--accent); animation: blink 1.2s ease-in-out infinite; }
  .dots i:nth-child(1) { background: var(--block); } .dots i:nth-child(2) { background: var(--sun); border-radius: 0; }
  .dots i:nth-child(2) { animation-delay: .2s; } .dots i:nth-child(3) { animation-delay: .4s; }
  @keyframes blink { 0%, 80%, 100% { opacity: .25; transform: scale(.8); } 40% { opacity: 1; transform: none; } }
  :global([data-reduced-motion]) .spinner, :global([data-reduced-motion]) .dots i { animation-duration: 3s; }
  .bottom { padding-bottom: .9rem; display: grid; gap: .45rem; }
  .notice { border-left: 4px solid var(--sun); background: var(--prec-soft); padding: .4rem .75rem; border-radius: 0 var(--r) var(--r) 0; }
  .statuses { display: flex; gap: .9rem; flex-wrap: wrap; font-family: var(--display); letter-spacing: .02em; }
  .widget { margin: 0; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: .4rem .6rem; white-space: pre-wrap; }
</style>
