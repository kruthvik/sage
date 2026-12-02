<script lang="ts">
  import { store, textOf, type ToolRun } from "../lib/store.svelte.ts";
  import { tick } from "svelte";
  import Md from "./Md.svelte";
  import { tts, SKIP } from "../lib/tts.svelte.ts";
  import Dock from "./Dock.svelte";
  import Whiteboard from "./Whiteboard.svelte";
  import StudyWidget from "./StudyWidget.svelte";
  import { activityWidget } from "../../../sage/study-widgets.ts";
  import { teaches } from "../lib/board.ts";
  import type { Rec } from "../lib/pi.ts";

  let { m, results, live = false, editable = false }: { m: Rec; results: Record<string, Rec>; live?: boolean; editable?: boolean } = $props();
  // Your last message can be edited: Sage goes back to just before it and answers the new text (store.editLast).
  let editing = $state(false), draft = $state("");
  const saveEdit = () => { const t = draft.trim(); if (!t) return; editing = false; void store.editLast(t); };

  // Plain labels for the tutor's tools; anything else (your own extensions) shows its tool name.
  const LABEL: Record<string, string> = {
    read: "Read a file", write: "Wrote a file", edit: "Edited a file", bash: "Ran a command", grep: "Searched files", find: "Found files", ls: "Listed a folder",
    visual: "Made a visual", web: "Read a web page", browse: "Showed a web page", delegate: "Asked a helper", set_plan: "Planned the lesson", checkpoint: "Checked progress", grade: "Graded your answer",
    quiz: "Asked a quiz question", ask_question: "Asked a question", activity: "Made an activity", teach_back: "Asked you to explain", lesson_check: "Checked you are following",
    start_practice: "Started practice", final_test: "Final test", exit_check: "Exit check", test_out: "Test-out quiz", skip_node: "Skipped ahead", question_set: "Question set", choose: "Choice",
  };
  const brief = (args: Rec) => {
    const v = args?.path ?? args?.command ?? args?.title ?? args?.question ?? args?.task ?? args?.query ?? "";
    const s = typeof v === "string" ? v : JSON.stringify(v);
    return s.length > 90 ? `${s.slice(0, 90)}…` : s;
  };
  const run = (c: Rec): ToolRun => {
    const r = results[c.id], t = store.tools[c.id];
    return t ?? { id: c.id, name: c.name, args: c.arguments ?? {}, running: live && !r, result: r, isError: r?.isError };
  };
  const key = $derived(m.role === "assistant" ? String(m.timestamp ?? "") : "");
  const reading = $derived(!!key && tts.key === key);
  let box: HTMLElement | undefined = $state();
  // The reading cursor: redraw when the sentence or word moves, or the reply's text grows.
  $effect(() => {
    if (!reading || !box) return;
    void tts.i; void tts.word; void tts.parts.length; void textOf(m.content);
    void tick().then(() => { if (box && tts.key === key) tts.mark(box); });
  });
  // While this reply is read, a click in its text moves the cursor there (a drag still selects text).
  function jump(e: MouseEvent) {
    if (!reading || !box || window.getSelection()?.toString() || (e.target as HTMLElement).closest(`a, button, input, select, textarea, label, summary, ${SKIP}`)) return;
    const d = document as any, p = d.caretPositionFromPoint?.(e.clientX, e.clientY), r = p ? null : d.caretRangeFromPoint?.(e.clientX, e.clientY);
    const node = p?.offsetNode ?? r?.startContainer, off = p?.offset ?? r?.startOffset;
    if (node) tts.startAt(box, key, node, off ?? 0);
  }
  const images = (content: unknown) => Array.isArray(content) ? content.filter((b: Rec) => b.type === "image") : [];
  const needsLogin = (e: unknown) => /No API key found|\/login|Pick a model/i.test(String(e ?? ""));
  const said = $derived(m.role === "assistant" ? textOf(m.content).trim() : "");
  const board = $derived(key ? store.boards[key] : undefined);
  // A question Sage asked (apps/sage/activities.ts QUESTION_TOOLS) stays readable once it is done, with what a full answer shows.
  // A stopped one stays too (a session switch): it is asked again when the learner comes back.
  const ASKED = ["quiz", "ask_question", "activity", "teach_back", "lesson_check", "choose"];
  const asked = (t: ToolRun) => ASKED.includes(t.name) && !!t.result && !!(t.args?.question || t.args?.topic);
  /** The question, its answer key and how it went, as text for a whiteboard walkthrough of solving it. */
  function questionText(t: ToolRun, id: string) {
    const a = t.args, v = t.result?.details?.verdict, mine = v?.answer ?? store.sent[id]?.text;
    return [`A question the learner answered. Walk through solving it.`, `Question: ${a.question ?? `Explain: ${a.topic}`}`,
      a.options ? `Options: ${a.options.map((o: string, i: number) => `${i === a.correct ? "(right) " : ""}${o}`).join(" | ")}` : "",
      a.expected ? `A full answer shows: ${a.expected}` : "", mine ? `The learner answered: ${mine}` : "",
      v ? `Result: ${v.label} (${v.score}/100)${v.why ? `. ${v.why}` : ""}` : ""].filter(Boolean).join("\n");
  }
</script>

{#if m.role === "user"}
  <div class="user">
    {#each images(m.content) as img}{@const src = `data:${img.mimeType};base64,${img.data}`}<button class="thumb" title="Show full size" onclick={() => (store.preview = src)}><img {src} alt="Attached by you" /></button>{/each}
    {#if editing}
      <div class="edit">
        <!-- svelte-ignore a11y_autofocus (the learner just pressed Edit) -->
        <textarea rows={Math.min(10, draft.split(String.fromCharCode(10)).length + 1)} bind:value={draft} autofocus aria-label="Edit your message"
          onkeydown={e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(); } else if (e.key === "Escape") editing = false; }}></textarea>
        <div class="row"><button class="small quiet" onclick={() => (editing = false)}>Cancel</button><button class="small primary" disabled={!draft.trim()} onclick={saveEdit}>Send edit</button></div>
      </div>
    {:else if textOf(m.content)}<div class="bubble"><Md text={textOf(m.content)} /></div>{/if}
    {#if editable && !editing}<button class="tiny quiet editbtn" title="Edit your message and get a new reply" onclick={() => { draft = textOf(m.content); editing = true; }}>Edit</button>{/if}
  </div>
{:else if m.role === "assistant"}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the reading cursor also moves with the bar's buttons and slider) -->
  <div class="assistant" class:live class:reading data-key={key} bind:this={box} onclick={jump}>
    {#if key && said && !reading}
      <div class="speak" class:keep={!live && teaches(said)}>
        <button class="quiet tiny" title="Read this reply aloud. Or select a word to read from there." onclick={() => tts.start(key)}><svg class="spk" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg> Read aloud</button>
        {#if !live && teaches(said)}
          <button class="quiet tiny board-btn" class:on={board?.open} aria-expanded={!!board?.open} title="Sage draws this explanation on a whiteboard, says it aloud and points at each part" onclick={() => store.walk(key, said)}><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M8 20l4-4 4 4M7 12l3-3 2 2 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg> {board?.open && !store.prefs.boardView ? "Hide whiteboard" : "Walk me through it"}</button>
        {/if}
      </div>
    {/if}
    {#if reading}<span class="tts-caret" aria-hidden="true"></span>{/if}
    {#each m.content ?? [] as b}
      {#if b?.type === "text" && b.text}<Md text={b.text} />
      {:else if b?.type === "thinking" && b.thinking && store.prefs.showThinking}
        <details class="thinking"><summary class="tiny muted">Thinking</summary><div class="small muted"><Md text={b.thinking} /></div></details>
      {:else if b?.type === "toolCall"}
        {@const t = run(b)}
        <details class="tool" class:err={t.isError} open={store.prefs.showTools && t.running}>
          <summary class="tiny muted">
            <span class="state">{t.running ? "…" : t.isError ? "✕" : "✓"}</span>
            {LABEL[t.name] ?? t.name}<span class="arg">{brief(t.args)}</span>
          </summary>
          <pre class="tiny">{JSON.stringify(t.args, null, 2)}</pre>
          {#if t.result ?? t.partial}<pre class="tiny out">{textOf((t.result ?? t.partial)?.content)}</pre>{/if}
        </details>
        {#if t.name === "show_study_widget" && t.result}
          {#key `${store.state.sessionId}:${b.id}`}
            <StudyWidget descriptor={t.result.details?.studyWidget} fallback={textOf(t.result.content)} />
          {/key}
        {/if}
        {@const practice = t.name === "activity" ? activityWidget(b.id, t.args) : undefined}
        {#if practice}
          <!-- An inline activity (apps/sage/study-widgets.ts): its Submit answers the question card below. -->
          {#key `${store.state.sessionId}:${b.id}`}
            <StudyWidget descriptor={practice} ask={store.dialogs.find(d => d.ask && d.tool === b.id)} />
          {/key}
        {/if}
        {@const v = t.result?.details?.verdict}
        {#if v}
          <!-- Hover (or focus) the mark to see why: the independent grader's reason. -->
          <div class="verdict {v.label}" role="note" title={v.why ?? ""}>
            <span class="vm" aria-hidden="true">{v.label === "correct" ? "✓" : v.label === "partly" ? "◐" : "✕"}</span>
            <strong>{v.label === "correct" ? "Correct" : v.label === "partly" ? "Partly right" : "Not quite"}</strong>
            <span class="vs">{v.score}/100</span>
            {#if v.answer}<span class="va">· you said “{v.answer.length > 80 ? v.answer.slice(0, 80) + "…" : v.answer}”</span>{/if}
            {#if v.why}<span class="why small">{v.why}</span>{/if}
          </div>
        {/if}
        {@const set = t.result?.details?.set}
        {#if !Array.isArray(set) && t.result && Array.isArray(t.args?.questions) && !store.dialogs.some(d => d.ask && d.tool === b.id)}
          <!-- A test's questions stay readable after it is sent (its marks come with the review at the end). -->
          <details class="asked">
            <summary class="tiny muted">{LABEL[t.name] ?? "Questions"}: <span class="arg">{t.args.title ?? `${t.args.questions.length} questions`}</span></summary>
            <ol class="small">{#each t.args.questions as qq}<li><Md text={qq.question} inline /></li>{/each}</ol>
          </details>
        {/if}
        {#if Array.isArray(set)}
          <ol class="set" aria-label="Your results">
            {#each set as s}
              <li class="verdict {s.label}" title={s.why ?? ""}>
                <span class="vm" aria-hidden="true">{s.label === "correct" ? "✓" : s.label === "partly" ? "◐" : s.label === "wrong" ? "✕" : "?"}</span>
                <span class="sq"><Md text={s.question} inline />{#if s.answer}<span class="va"> · you said “{s.answer.length > 80 ? s.answer.slice(0, 80) + "…" : s.answer}”</span>{/if}</span>
                {#if s.score !== undefined}<span class="vs">{s.score}/100</span>{/if}
                {#if s.why}<span class="why small">{s.why}</span>{/if}
              </li>
            {/each}
          </ol>
        {/if}
        {@const q = store.dialogs.find(d => d.ask && d.tool === b.id)}
        {#if q}<Dock d={q} />{/if}
        {#if !q && asked(t)}
          {@const qb = store.boards[`q:${b.id}`]}
          <details class="asked">
            <summary class="tiny muted">{LABEL[t.name] ?? "Question"}: <span class="arg">{t.args.question ?? t.args.topic}</span></summary>
            <div class="small">
              <Md text={t.args.question ?? `Explain “${t.args.topic}”`} />
              {#if t.args.options}<ol class="opts">{#each t.args.options as o, i}<li class:right={i === t.args.correct}><Md text={o} inline />{#if i === t.args.correct} ✓{/if}</li>{/each}</ol>{/if}
              {#if t.args.expected}<div class="key"><strong class="tiny">A full answer shows</strong><Md text={t.args.expected} /></div>{/if}
              <button class="quiet tiny board-btn" class:on={qb?.open} onclick={() => store.walk(`q:${b.id}`, questionText(t, b.id))}>{qb?.open && !store.prefs.boardView ? "Hide whiteboard" : "Walk me through it"}</button>
            </div>
          </details>
          <!-- In whiteboard view, boards play on the stage above the chat (Chat.svelte), not inside the reply. -->
          {#if qb?.open && !store.prefs.boardView}
            {#if qb.board}<Whiteboard board={qb.board} asks={qb.asks} onclose={() => (qb.open = false)} onquestion={(qq, at) => store.askBoard(`q:${b.id}`, qq, at)} />
            {:else if qb.error}<div class="error small" role="alert">{qb.error} <button class="quiet tiny" onclick={() => store.walk(`q:${b.id}`, questionText(t, b.id))}>Try again</button></div>
            {:else}<div class="drawing muted small" role="status"><span class="pen" aria-hidden="true"></span> Sage is drawing the whiteboard…</div>{/if}
          {/if}
        {/if}
        {@const a = store.sent[b.id]}
        {#if a && !q}
          <div class="user answer" aria-label="Your answer">
            {#each a.images as src}<button class="thumb" title="Show full size" onclick={() => (store.preview = src)}><img {src} alt="Your work" /></button>{/each}
            {#if a.text || a.files.length}<div class="bubble">{#if a.text}<Md text={a.text} />{/if}{#each a.files as f}<div class="tiny muted">📎 {f.split(/[\\/]/).pop()}</div>{/each}</div>{/if}
          </div>
        {/if}
      {/if}
    {/each}
    {#if board?.open && !store.prefs.boardView}
      {#if board.board}<Whiteboard board={board.board} asks={board.asks} onclose={() => (board.open = false)} onquestion={(q, at) => store.askBoard(key, q, at)} />
      {:else if board.error && needsLogin(board.error)}<div class="error small" role="alert">Sign in to a model service first. <button class="small primary" onclick={() => (store.view = "settings")}>Sign in</button></div>
      {:else if board.error}<div class="error small" role="alert">{board.error} <button class="quiet tiny" onclick={() => store.walk(key, said)}>Try again</button></div>
      {:else}<div class="drawing muted small" role="status"><span class="pen" aria-hidden="true"></span> Sage is drawing the whiteboard…</div>{/if}
    {/if}
    {#if m.stopReason === "error"}
      <!-- Pi says "use /login" when no key is set; in the app, sign-in is in Settings → Accounts. -->
      {#if needsLogin(m.errorMessage)}<div class="error small" role="alert">Sage is not signed in to a model service yet. <button class="small primary" onclick={() => (store.view = "settings")}>Sign in</button></div>
      {:else}<div class="error small" role="alert">The model service failed: {m.errorMessage ?? "unknown error"}</div>{/if}
    {/if}
    {#if m.stopReason === "aborted"}<div class="tiny muted">Stopped.</div>{/if}
  </div>
{:else if m.role === "custom" && m.customType === "sage-side" && m.details?.q}
  <!-- A question asked while a tutor question waited (apps/sage/activities.ts "sage-side"). -->
  <div class="user side"><div class="bubble"><Md text={m.details.q} /></div></div>
  <div class="assistant"><Md text={String(m.details.a ?? "")} /></div>
{:else if m.role === "custom" || m.role === "branchSummary" || m.role === "compactionSummary"}
  <div class="note small"><Md text={m.role === "custom" ? textOf(m.content) : m.summary ?? ""} /></div>
{:else if m.role === "bashExecution"}
  <details class="tool"><summary class="tiny muted">$ {m.command}</summary><pre class="tiny out">{m.output}</pre></details>
{/if}

<style>
  .verdict { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; margin: .4rem 0 .7rem; padding: .4rem .75rem; border-radius: 0 var(--r) var(--r) 0; border-left: 4px solid var(--accent); background: var(--accent-soft); font-size: .92rem; }
  .verdict.partly { border-left-color: var(--sun); background: var(--prec-soft); } .verdict.wrong { border-left-color: var(--block); background: var(--block-soft); }
  .verdict { position: relative; }
  .verdict .why { display: none; flex-basis: 100%; color: var(--ink); }
  .verdict:hover .why, .verdict:focus .why, .verdict:focus-within .why { display: block; }
  .set { list-style: none; padding: 0; margin: .4rem 0 .7rem; display: grid; gap: .3rem; }
  .set .verdict { margin: 0; }
  .set .sq { flex: 1; min-width: 0; }
  .verdict strong { font-family: var(--display); font-weight: 600; letter-spacing: .01em; }
  .vm { width: 1.35rem; height: 1.35rem; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: .78rem; background: var(--accent); color: var(--on-accent); }
  .partly .vm { background: var(--sun); color: #1c1b18; border-radius: 0; } .wrong .vm { background: var(--block); color: var(--surface); border-radius: .15rem; }
  .vs { font: 600 .85rem var(--display); color: var(--muted); font-variant-numeric: tabular-nums; } .va { color: var(--muted); font-size: .85rem; }
  .user { display: flex; flex-direction: column; align-items: flex-end; gap: .35rem; margin: 1.6rem 0; }
  .edit { width: min(80%, 40rem); display: grid; gap: .35rem; }
  .edit textarea { width: 100%; font: inherit; }
  .edit .row { justify-content: flex-end; }
  .editbtn { opacity: 0; transition: opacity .15s; }
  .user:hover .editbtn, .editbtn:focus-visible { opacity: 1; }
  .bubble { background: var(--bubble, var(--accent-soft)); border-radius: .9rem .9rem .2rem .9rem; padding: .55rem 1rem; max-width: 80%; }
  .bubble :global(p) { margin: .25rem 0; }
  .thumb { padding: 0; border: none; background: none; cursor: zoom-in; }
  .user img { max-width: 16rem; max-height: 12rem; border-radius: var(--r); border: 1px solid var(--line); }
  .assistant { margin: 1.25rem 0; content-visibility: auto; contain-intrinsic-size: auto 6rem; }
  .assistant.live, .assistant.reading { content-visibility: visible; }
  /* content-visibility contains position: fixed, so a whiteboard set to Full would fill only this reply. */
  .assistant:has(:global(.wb)) { content-visibility: visible; }
  .assistant.reading { position: relative; }
  .speak { display: flex; margin: 0 0 .3rem; opacity: 0; transition: opacity .15s; }
  .speak button { color: var(--muted); padding: .2rem .5rem; font-family: var(--display); letter-spacing: .03em; }
  .assistant:hover .speak, .speak:focus-within { opacity: 1; }
  /* A teaching reply keeps its whiteboard button in sight (faint until hovered), so the learner knows it is there. */
  .speak.keep { opacity: .55; gap: .2rem; }
  .board-btn.on { color: var(--ink); background: var(--accent-soft); }
  .asked { margin: .4rem 0; padding: .3rem .7rem; border: 1px solid var(--line); border-radius: var(--r); }
  .asked summary { cursor: pointer; display: flex; gap: .4rem; min-width: 0; font-family: var(--display); }
  .asked .opts { margin: .2rem 0; padding-left: 1.4rem; } .asked .right { font-weight: 600; }
  .asked .key { margin: .4rem 0; padding: .3rem .6rem; border-left: 3px solid var(--accent); background: var(--accent-soft); }
  .user.side { margin: 1rem 0 .4rem; }
  .user.answer { margin: .6rem 0 1rem; }
  .drawing { display: flex; align-items: center; gap: .55rem; margin: .6rem 0; padding: .7rem .9rem; border: 1.5px dashed var(--line); border-radius: var(--r); }
  .pen { width: .9rem; height: .9rem; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--ink); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  :global([data-reduced-motion]) .pen { animation-duration: 3s; }
  /* Read aloud's cursor (lib/tts.svelte.ts mark): it glides onto each word as it is said. */
  .tts-caret { position: absolute; left: 0; top: 0; opacity: 0; pointer-events: none; z-index: 1; border-radius: .15rem;
    background: color-mix(in srgb, var(--sun) 35%, transparent); box-shadow: inset 0 -2px 0 var(--ink);
    transition: transform .16s ease-out, width .16s ease-out, height .16s ease-out, opacity .2s; }
  .tool, .thinking { margin: .25rem 0; }
  .tool summary { cursor: pointer; list-style: none; display: flex; gap: .4rem; align-items: baseline; }
  .tool summary::-webkit-details-marker { display: none; }
  .state { width: 1em; text-align: center; }
  .tool.err .state { color: var(--block); }
  .arg { font-family: var(--mono); opacity: .8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .tool summary { font-family: var(--display); letter-spacing: .02em; }
  .tool summary:hover { color: var(--ink); }
  pre { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: .4rem .6rem; overflow: auto; max-height: 18rem; white-space: pre-wrap; overflow-wrap: anywhere; overflow-x: hidden; margin: .3rem 0; }
  .note { border-left: 2px solid var(--ink); padding: .1rem .8rem; margin: .8rem 0; color: var(--muted); }
  .error { border-left: 4px solid var(--block); background: var(--block-soft); padding: .4rem .75rem; border-radius: 0 var(--r) var(--r) 0; }
</style>
