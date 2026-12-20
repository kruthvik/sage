<script lang="ts">
  import { tick, untrack } from "svelte";
  import { store } from "../lib/store.svelte.ts";
  import Message from "./Message.svelte";
  import { joinSteps } from "../lib/steps.ts";
  import Dock from "./Dock.svelte";
  import Composer from "./Composer.svelte";
  import ReadAloud from "./ReadAloud.svelte";
  import Whiteboard from "./Whiteboard.svelte";
  import { teachesSection } from "../lib/board.ts";
  import { textOf } from "../lib/store.svelte.ts";
  import SelectionAsk from "./SelectionAsk.svelte";
  import { browser } from "../lib/browser.svelte.ts";

  let { compact = false }: { compact?: boolean } = $props();
  let scroller: HTMLElement | undefined = $state();
  let stick = $state(true);
  const toBottom = () => { stick = true; scroller?.scrollTo({ top: scroller.scrollHeight, behavior: store.prefs.reducedMotion ? "auto" : "smooth" }); };

  // toolResult messages render inside their tool call, so they are not rows of their own.
  // Hidden notes for the tutor stay hidden, except side questions asked while a question waited: they show where asked.
  // Wordless tool steps join the reply after them (lib/steps.ts), the live one too, so a run of steps is one row.
  const joined = $derived(joinSteps([...store.messages.filter(m => m.role !== "toolResult" && !(m.role === "custom" && m.display === false && !(m.customType === "sage-side" && m.details?.q))), ...(store.live ? [store.live] : [])]));
  const rows = $derived(store.live ? joined.slice(0, -1) : joined);
  const liveRow = $derived(store.live ? joined.at(-1) : undefined);
  const lastUser = $derived(rows.map(m => m.role === "user" && !m.customType).lastIndexOf(true));
  const lastReply = $derived(rows.map(m => m.role === "assistant").lastIndexOf(true));
  const results = $derived(Object.fromEntries(store.messages.filter(m => m.role === "toolResult").map(m => [m.toolCallId, m])));
  // Tutor questions show inside the reply that asked them (Message.svelte); one with no reply on screen (asked again
  // by /sage-resume) shows at the end of the chat. Other dialogs dock above the message box.
  const shownCalls = $derived(new Set([...rows, ...(store.live ? [store.live] : [])].flatMap(m => m.role === "assistant" ? (m.content ?? []).filter((b: any) => b?.type === "toolCall").map((b: any) => b.id) : [])));
  const loose = $derived(store.dialogs.find(d => d.ask && !(d.tool && shownCalls.has(d.tool))));
  const docked = $derived(store.dialogs.find(d => !d.ask));

  $effect(() => {
    // Follow the stream only while the learner is at the bottom.
    const last = store.live?.content?.at(-1);
    void store.messages.length; void last?.text; void last?.thinking; void store.dialogs.length;
    if (stick && store.opening === null) void tick().then(() => scroller?.scrollTo({ top: scroller.scrollHeight }));
  });
  // Starters fill the message box; the learner finishes the sentence and sends.
  const STARTERS: [string, string, string][] = [
    ["Learn", "/learn ", "A planned lesson, step by step"], ["Cram", "/cram ", "Exam-ready in about 3 hours"],
    ["Explain", "Explain ", "One idea, then a quick check"], ["Practice", "Quiz me on ", "Questions on what you know"],
  ];
  // New chat: greeting, message box and starters sit together in the middle of the screen.
  const switching = $derived(store.opening !== null);
  const empty = $derived(store.loaded && !rows.length && !store.live);
  const start = (text: string) => { store.draft = text; void tick().then(() => (document.querySelector('textarea[aria-label="Message"]') as HTMLTextAreaElement | null)?.focus()); };
  // Whiteboard view: each new teaching reply is drawn and played on the stage. Replies from before are not
  // (opening a session would start a helper for an old reply); turning the view on walks the latest one.
  const lastTeach = () => { const m = [...rows].reverse().find(m => m.role === "assistant" && teachesSection(textOf(m.content).trim())); return m ? { key: String(m.timestamp ?? ""), said: textOf(m.content).trim(), at: Number(m.timestamp) } : undefined; };
  const since = Date.now();
  $effect(() => {
    if (switching || !store.prefs.boardView || store.live) return;
    const t = lastTeach();
    if (t?.key && t.at > since && !store.boards[t.key]) store.walk(t.key, t.said);
  });
  // Turning whiteboard view on (the header's button, WorkspaceNav.svelte) walks the latest teaching reply.
  let wasBoard = store.prefs.boardView;
  $effect(() => {
    const on = store.prefs.boardView;
    untrack(() => {
      const t = on && !wasBoard ? lastTeach() : undefined;
      if (t?.key && !store.boards[store.stage]?.open) store.walk(t.key, t.said);
      const open = store.boards[store.stage];
      if (!on && wasBoard && open?.open) open.open = false; // the same button closes the board: one step
      wasBoard = on;
    });
  });
  // The stage: only a board that is open (never by itself at start or when a session opens; 2026-12-08). The board takes
  // the whole chat area and the chat hides; "Show chat" brings it back under the board, and closing the board ends it. A
  // question Sage asks meanwhile docks above the message box, so it can be answered without the chat.
  const staged = $derived(store.boards[store.stage]);
  const onStage = $derived(!empty && !!staged?.open);
  const closeBoard = () => { if (staged) staged.open = false; };
  let showChat = $state(false);
  $effect(() => { if (!onStage) showChat = false; });
  const boardOnly = $derived(onStage && !showChat);
  // The chat comes back where the learner left it: at the bottom when they were following it.
  $effect(() => { if (!boardOnly && stick) void tick().then(() => scroller?.scrollTo({ top: scroller.scrollHeight })); });
  const asking = $derived(boardOnly ? store.dialogs.find(d => d.ask) : undefined);
  // Sending a message always brings the chat to the bottom, so your message and the reply are in view.
  $effect(() => { if (store.pending) { stick = true; void tick().then(() => scroller?.scrollTo({ top: scroller.scrollHeight })); } });
  // After feedback on an answer Sage stops, so the learner can ask first; Next goes on (store.next). Shown while the
  // latest graded answer is newer than the last Next or new question, and Sage is not working. A self-paced section the
  // learner is reading (read_section) pauses the same way: its Start button asks that section's questions.
  const ASKS = ["quiz", "ask_question", "activity", "teach_back", "lesson_check", "question_set", "choose", "test_out", "final_test", "pretest", "read_section"];
  const awaitingNext = $derived.by((): false | { reading?: string } => {
    if (store.busy || store.live || store.pending || store.dialogs.length) return false;
    for (let i = store.messages.length - 1; i >= 0; i--) {
      const m = store.messages[i]!;
      if (m.role === "custom" && m.customType === "sage-action") return false;
      if (m.role === "custom" && m.customType === "sage-reask") return m.details?.pause ? {} : false; // a question asked again, then answered
      // The same rule as apps/sage/lesson.ts pausesForNext: an answer's verdict, a lesson check, or a practice set's review.
      if (m.role === "toolResult" && ASKS.includes(m.toolName)) return m.details?.verdict || m.details?.check || m.details?.pause ? { reading: m.details?.reading } : false;
    }
    return false;
  });
  // A question set the learner set aside by writing to Sage (apps/sage/lesson.ts parkedSet): it waits until they go back.
  const parked = $derived.by(() => {
    if (store.busy || store.live || store.pending || store.dialogs.length) return false;
    let wrote = false;
    for (let i = store.messages.length - 1; i >= 0; i--) {
      const m = store.messages[i]!;
      if (m.role === "user") wrote = true;
      if (m.role === "custom" && m.customType === "sage-reask") return false;
      if (m.role === "toolResult" && ASKS.includes(m.toolName))
        return wrote && m.toolName === "question_set" && !!m.isError && textOf(m.content).includes("Operation aborted");
    }
    return false;
  });
  // The Next bar and the reading divider sit under the latest reply: bring them into view when they appear.
  $effect(() => { if ((awaitingNext || parked) && untrack(() => stick)) void tick().then(() => scroller?.scrollTo({ top: scroller.scrollHeight })); });
  const onScroll = () => { if (scroller) stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80; };
</script>

{#if onStage}
  <section class="stage" hidden={switching} aria-label="Whiteboard">
    {#if staged?.open && staged.board}
      {#key store.stage}<Whiteboard stage board={staged.board} asks={staged.asks} onclose={closeBoard} onquestion={(q, at) => store.askBoard(store.stage, q, at)} />{/key}
    {:else if staged?.open && staged.error}<div class="error small" role="alert">{staged.error} <button class="quiet tiny" onclick={() => store.walk(store.stage, staged.text)}>Try again</button> <button class="quiet tiny" onclick={closeBoard}>Close</button></div>
    {:else}<p class="muted small"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> Sage is drawing the whiteboard… <button class="quiet tiny" onclick={closeBoard}>Cancel</button></p>{/if}
  </section>
{/if}
{#if switching}
  <div class="scroll"><div class="empty loading" role="status">
    <span class="spinner" aria-hidden="true"></span>
    <p class="muted">{store.opening ? "Loading your session…" : "Creating a new session…"}</p>
  </div></div>
{/if}
<div class="scroll" hidden={switching || boardOnly} class:centered={empty} class:under={onStage} bind:this={scroller} onscroll={onScroll}>
  <div class="col">
    {#if !store.loaded && store.status.state !== "exited"}
      <div class="empty loading" role="status" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <p class="muted">{store.status.state === "starting" ? "Starting Sage…" : "Loading your session…"}</p>
      </div>
    {:else if empty}
      <h1 class="greet"><span class="pip" aria-hidden="true"></span>{new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening"}</h1>
      <p class="sub muted small">What do you want to learn? Sage teaches first, then checks what you understood.</p>
      {#if store.auth && !store.auth.providers.some(p => p.ready)}
        <!-- First start: no model service yet. Sign-in happens inside the app (Settings → Accounts). -->
        <div class="first card small"><span>Connect a model service to start your first lesson. You can sign in or use an API key.</span>
          <button class="primary small" onclick={() => (store.view = "settings")}>Sign in</button></div>
      {/if}
    {/if}
    {#each rows as m, i (i)}<Message {m} {results} editable={i === lastUser && !store.pending} retry={i === lastReply && i > lastUser && !store.pending && !store.busy && !store.dialogs.some(d => d.ask)} />{/each}
    {#if liveRow}<Message m={liveRow} {results} live />{/if}
    {#if loose}<Dock d={loose} />{/if}
    {#if awaitingNext}
      {#if awaitingNext.reading}
        <!-- Self-paced: a divider while the learner reads; the chat stays free for their questions. -->
        <div class="readbar" role="group" aria-label="Reading a section">
          <span class="rule" aria-hidden="true"></span>
          <span class="small muted">Reading <strong>{awaitingNext.reading}</strong>. Ask anything below while you read.</span>
          <button class="small primary" onclick={() => void store.next()}>Start the questions →</button>
          <span class="rule" aria-hidden="true"></span>
        </div>
      {:else}
        <div class="nextbar" role="group" aria-label="Before the next question">
          <span class="small muted">Questions about this? Ask below, select any text, or use a side chat.</span>
          <span class="spacer"></span>
          <button class="small quiet" onclick={() => { store.sideDraft = ""; browser.showSideChat(); }}>Side chat</button>
          <button class="small primary" onclick={() => void store.next()}>Next →</button>
        </div>
      {/if}
    {:else if parked}
      <div class="nextbar" role="group" aria-label="Question set waiting">
        <span class="small muted">Your question set is waiting, with your answers so far. Ask more below, or go back to it.</span>
        <span class="spacer"></span>
        <button class="small primary" onclick={() => store.resumeSet()}>Back to the questions →</button>
      </div>
    {/if}
    {#if store.pending}
      {@const said = store.pending.text.replace(/^\[attached file: .+\]$/gm, "").trim()}
      {@const files = [...store.pending.text.matchAll(/^\[attached file: (.+)\]$/gm)].map(x => x[1]!.split(/[\\/]/).pop())}
      <div class="user pending" aria-label="Your message, sending">
        {#each store.pending.images as src}<img class="thumb" {src} alt="Attached by you" />{/each}
        {#if files.length}<div class="tiny muted">{files.length === 1 ? "1 file" : `${files.length} files`}: {files.join(", ")}</div>{/if}
        {#if said}<div class="bubble">{said}</div>{/if}
      </div>
    {/if}
    {#if store.activity.state === "working"}<div class="working muted small" role="status" aria-live="polite"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> {store.activity.label}</div>{/if}
  </div>
</div>

<ReadAloud />
<SelectionAsk root={scroller} />

<div class="bottom col" hidden={switching} class:centered={empty}>
  {#if onStage}
    <button class="small quiet chat-toggle" aria-pressed={showChat} title={showChat ? "Hide the chat: the whiteboard fills the view" : "Show the chat under the whiteboard"} onclick={() => (showChat = !showChat)}>{showChat ? "Hide chat" : "Show chat"}</button>
  {/if}
  {#if asking}<Dock d={asking} spec={asking.tool ? store.tools[asking.tool]?.args : undefined} tool={asking.tool ? store.tools[asking.tool]?.name : undefined} />{/if}
  {#if !stick && !empty && !boardOnly}
    <button class="jump" title="Jump to the latest message" aria-label="Jump to the latest message" onclick={toBottom}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12m-5-5 5 5 5-5" /></svg>{#if store.live}<span>Sage is replying</span>{/if}</button>
  {/if}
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
      <button class="small starter" title="See and edit brain.md, your teaching guide and Sage's notes" onclick={() => { store.settingsAt = "memory"; store.view = "settings"; }}>Your teaching guide</button>
    </div>
    <div class="interview">
      <button disabled={store.opening !== null || store.status.state !== "ready"} title="About five minutes of tiny tasks in a new chat, so Sage can see how you learn: order, explaining, telling ideas apart, new-looking cases, confidence and study habits. Sage drafts brain.md, saves it once you agree, and checks your memory a day later (/how-i-learn)."
        onclick={async () => { if (await store.newSession()) await store.send("/how-i-learn"); }}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3A1.5 1.5 0 0 1 4 11.5z" /><path d="M7.5 7.5h5M7.5 10h3" /></svg>
        <span class="iv-text"><strong>Tell Sage how you learn</strong><span>Three short forms in a new chat, about 5 minutes. It shapes every lesson.</span></span>
        <svg class="arrow" viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
      </button>
    </div>
  {/if}
</div>

<style>
  [hidden] { display: none; }
  .scroll { flex: 1; overflow-y: auto; overflow-x: hidden; min-height: 0; }
  /* Whiteboard view: the board takes all the free height; the chat is a short scrolling strip above the message box. */
  .stage { flex: 1 1 0; min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; padding: .5rem 1rem; border-bottom: 1px solid var(--line); }
  .stage > :global(.wb) { width: 100%; }
  .scroll.under { flex: 0 1 auto; max-height: 22vh; }
  .chat-toggle { justify-self: end; padding: .2rem .7rem; font-size: .76rem; color: var(--muted); }
  .error { border: 1px solid color-mix(in srgb, var(--block) 35%, var(--line)); background: var(--block-soft); padding: .5rem .85rem; border-radius: var(--r-md); }
  .col { max-width: var(--chat-width, 48rem); margin: 0 auto; padding: 0 1.25rem; width: 100%; }
  .scroll .col { padding-top: 1.5rem; padding-bottom: 1rem; }
  .scroll :global(.assistant > .prose .table table:has(th:nth-child(3))) { min-width: 30rem; }
  .empty { margin-top: 14vh; text-align: center; }
  .scroll.centered { flex: 0 0 auto; margin-top: auto; overflow: visible; }
  .bottom.centered { margin-bottom: auto; padding-bottom: 12vh; }
  .greet { display: flex; align-items: center; justify-content: center; gap: .6rem; margin: 0 0 .5rem; font: 400 clamp(2rem, 4.5vw, 3rem)/1.1 var(--serif); letter-spacing: -.015em; }
  .greet .pip { width: .6rem; height: .6rem; border-radius: 50%; background: var(--accent); flex: none; }
  .sub { text-align: center; margin: 0 0 1.4rem; }
  .interview { display: flex; justify-content: center; margin-top: 1.25rem; }
  .interview button { gap: .75rem; padding: .6rem .8rem .6rem .9rem; border-radius: 14px; border: 1px solid var(--line); background: color-mix(in srgb, var(--surface) 80%, transparent); text-align: left; justify-content: flex-start; }
  .interview button:hover:not(:disabled) { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); background: var(--surface); }
  .interview svg { width: 1.15rem; height: 1.15rem; flex: none; fill: none; stroke: var(--accent); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .interview .arrow { width: .95rem; height: .95rem; stroke: var(--muted); transition: transform .12s ease-out; }
  .interview button:hover .arrow { transform: translateX(2px); stroke: var(--ink); }
  .iv-text { display: grid; gap: .1rem; }
  .iv-text strong { font-size: .86rem; font-weight: 600; }
  .iv-text span { font-size: .76rem; color: var(--muted); font-weight: 400; }
  .starters { display: flex; flex-wrap: wrap; justify-content: center; gap: .45rem; margin-top: .4rem; }
  .starter { border-radius: 999px; padding: .35rem .95rem; background: color-mix(in srgb, var(--surface) 80%, transparent); border: 1px solid var(--line); color: var(--muted); font-weight: 500; }
  .starter:hover:not(:disabled), .starter:focus-visible { color: var(--ink); border-color: color-mix(in srgb, var(--ink) 30%, var(--line)); }
  .first { display: flex; align-items: center; justify-content: center; gap: .8rem; margin: 0 auto 1rem; width: fit-content; }
  .pending { opacity: .7; display: flex; flex-direction: column; align-items: flex-end; gap: .35rem; margin: 2.75rem 0 1.5rem; }
  .pending .bubble { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); padding: .65rem 1.1rem; max-width: 80%; white-space: pre-wrap; }
  .pending .thumb { max-width: 12rem; max-height: 9rem; border-radius: var(--r-md); border: 1px solid var(--line); }
  .working { padding: .5rem 0; display: flex; align-items: center; gap: .55rem; }
  .loading { display: grid; justify-items: center; gap: .6rem; }
  .spinner { width: 1.6rem; height: 1.6rem; border: 2px solid var(--line); border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .dots { display: inline-flex; gap: .3rem; }
  .dots i { width: .35rem; height: .35rem; border-radius: 50%; background: var(--accent); animation: blink 1.2s ease-in-out infinite; }
  .dots i:nth-child(2) { animation-delay: .2s; } .dots i:nth-child(3) { animation-delay: .4s; }
  @keyframes blink { 0%, 80%, 100% { opacity: .25; transform: scale(.8); } 40% { opacity: 1; transform: none; } }
  :global([data-reduced-motion]) .spinner, :global([data-reduced-motion]) .dots i { animation-duration: 3s; }
  .bottom { position: relative; padding-bottom: 1rem; display: grid; gap: .45rem; }
  .bottom > :global(.dock), .bottom > :global(.qcard) { margin: 0; } /* the grid gap spaces them */
  .jump { position: absolute; bottom: calc(100% + .6rem); left: 50%; transform: translateX(-50%); z-index: 3; gap: .4rem; padding: .35rem .8rem; font-size: .78rem; background: var(--surface); box-shadow: var(--lift); color: var(--muted); animation: rise .24s var(--ease); }
  .jump:hover:not(:disabled) { color: var(--ink); }
  .jump:active:not(:disabled) { transform: translateX(-50%) scale(.98); }
  .jump svg { width: .95rem; height: .95rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  @keyframes rise { from { opacity: 0; translate: 0 4px; } }
  .notice { border: 1px solid color-mix(in srgb, var(--sun) 35%, var(--line)); background: var(--prec-soft); padding: .45rem .85rem; border-radius: var(--r-md); }
  .statuses { display: flex; gap: .9rem; flex-wrap: wrap; font-family: var(--mono); }
  .widget { margin: 0; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-md); padding: .45rem .7rem; white-space: pre-wrap; font-family: var(--mono); }
  @media (max-width: 640px) {
    .col { padding: 0 .75rem; }
  }
  .nextbar { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; padding: .55rem .6rem .55rem .9rem; margin: .75rem 0 .5rem; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); animation: rise .18s ease-out; }
  .nextbar .spacer { flex: 1; }
  .readbar { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; justify-content: center; margin: 1rem 0 .5rem; text-align: center; animation: rise .18s ease-out; }
  .readbar .rule { flex: 1 1 2rem; height: 1px; background: var(--line); }
</style>
