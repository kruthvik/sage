<script lang="ts">
  import { store, textOf, type ToolRun } from "../lib/store.svelte.ts";
  import { tick } from "svelte";
  import Md from "./Md.svelte";
  import { previewFile, readsInApp } from "../lib/browser.svelte.ts";
  import { tts, SKIP } from "../lib/tts.svelte.ts";
  import Dock from "./Dock.svelte";
  import StudyWidget from "./StudyWidget.svelte";
  import AskedCard from "./AskedCard.svelte";
  import { teaches } from "../lib/board.ts";
  import type { Rec } from "../lib/pi.ts";

  let { m, results, live = false, editable = false, retry = false }: { m: Rec; results: Record<string, Rec>; live?: boolean; editable?: boolean; retry?: boolean } = $props();
  let copied = $state(false);
  const copy = () => navigator.clipboard.writeText(said).then(() => { copied = true; setTimeout(() => (copied = false), 1500); }, () => store.toast("Could not copy.", "warning"));
  // Your last message can be edited: Sage goes back to just before it and answers the new text (store.editLast).
  let editing = $state(false), draft = $state("");
  const saveEdit = () => { const t = draft.trim(); if (!t) return; editing = false; void store.editLast(t); };

  // Plain labels for the tutor's tools; anything else (your own extensions) shows its tool name.
  const LABEL: Record<string, string> = {
    read: "Read a file", write: "Wrote a file", edit: "Edited a file", bash: "Ran a command", grep: "Searched files", find: "Found files", ls: "Listed a folder",
    visual: "Made a visual", show_study_widget: "Showed a demo", show_image: "Showed a picture", map: "Drew a concept map", web: "Read a web page", browse: "Showed a web page", delegate: "Asked a helper", set_plan: "Planned the lesson", checkpoint: "Checked progress", grade: "Graded your answer",
    quiz: "Asked a quiz question", ask_question: "Asked a question", activity: "Made an activity", teach_back: "Asked you to explain", lesson_check: "Checked you are following",
    start_practice: "Started practice", final_test: "Final test", exit_check: "Exit check", test_out: "Test-out quiz", skip_node: "Skipped ahead", question_set: "Question set", survey: "Survey", choose: "Choice",
  };
  const brief = (args: Rec) => {
    const v = args?.path ?? args?.command ?? args?.title ?? args?.question ?? args?.task ?? args?.query ?? "";
    const s = typeof v === "string" ? v : JSON.stringify(v);
    // A question or title reads as a short plain line, never raw Markdown or LaTeX; paths and commands stay exact.
    const plain = args?.path ?? args?.command ? s : s.replace(/\*\*|__|`|\$+|\\[()[\]]|^#+/gm, "").replace(/\s+/g, " ").trim();
    return plain.length > 90 ? `${plain.slice(0, 90)}…` : plain;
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
  // A click on the words of a reply reads from there, in any reply (a drag still selects text). A click on anything else
  // (an answer box, a question card, your answer, a button, blank space) never starts or moves read-aloud.
  function jump(e: MouseEvent) {
    if (!key || !said || !box || window.getSelection()?.toString() || (e.target as HTMLElement).closest(`a, button, input, select, textarea, label, summary, [contenteditable], .qcard, .asked, .user, ${SKIP}`)) return;
    const d = document as any, p = d.caretPositionFromPoint?.(e.clientX, e.clientY), r = p ? null : d.caretRangeFromPoint?.(e.clientX, e.clientY);
    const node: Node | undefined = p?.offsetNode ?? r?.startContainer, off = p?.offset ?? r?.startOffset;
    if (node?.nodeType !== Node.TEXT_NODE || node.parentElement?.closest(SKIP)) return;
    // The caret lookup snaps to the nearest text, even from blank space: count only a click on the words themselves.
    const all = document.createRange(); all.selectNodeContents(node);
    if (![...all.getClientRects()].some(b => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom)) return;
    tts.startAt(box, key, node, off ?? 0);
  }
  // When it was sent or written: the time, and the date too when it is not today.
  const stamp = $derived.by(() => {
    const t = Number(m.timestamp);
    if (!t) return "";
    const d = new Date(t), time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
  });
  // Files sent with a message travel as "[attached file: path]" lines (Composer.svelte): show them as cards, not text.
  const ATTACHED = /^\[attached file: (.+)\]$/gm;
  const userText = $derived(m.role === "user" ? textOf(m.content) : "");
  const attached = $derived([...userText.matchAll(ATTACHED)].map(x => x[1]!));
  const userSaid = $derived(userText.replace(ATTACHED, "").trim());
  const images = (content: unknown) => Array.isArray(content) ? content.filter((b: Rec) => b.type === "image") : [];
  const needsLogin = (e: unknown) => /No API key found|\/login|Pick a model/i.test(String(e ?? ""));
  const badLogin = (e: unknown) => /\b401\b|authentication_error|invalid.{0,4}(x-)?api.?key/i.test(String(e ?? ""));
  const said = $derived(m.role === "assistant" ? textOf(m.content).trim() : "");
  const board = $derived(key ? store.boards[key] : undefined);
  // A question Sage asked (apps/sage/activities.ts QUESTION_TOOLS) stays readable once it is done, with what a full answer shows.
  // A stopped one stays too (a session switch): it is asked again when the learner comes back.
  const ASKED = ["quiz", "ask_question", "activity", "teach_back", "lesson_check", "choose"];
  // Answered or being checked: from the moment the answer is sent, the question shows as its card (AskedCard).
  // A question the tool sent back for a redraft (its own checks or the independent checker, or bad arguments) was never
  // shown to the learner: it folds into the work steps, so its answer key never shows in the chat.
  const SENT_BACK = /^(Not shown to the learner|Validation failed for tool)/;
  const rejected = (t: ToolRun) => [...ASKED, "question_set", "final_test", "test_out", "pretest"].includes(t.name) && !!t.result && SENT_BACK.test(textOf(t.result.content).trim());
  // A failed or sent-back step says what happened in plain words on its line (2026-12-14: "failed tool calls are still
  // hard to decipher"); the raw text stays inside the line for anyone who opens it.
  function failNote(t: ToolRun) {
    const out = t.result ? textOf(t.result.content).trim() : "";
    if (rejected(t)) return /^Validation/.test(out) ? "Sage wrote it in a form the app could not show, so it rewrote it before you saw it." : "Sage's checker found a problem, so it was fixed before you saw it.";
    if (!t.isError) return "";
    if (/^Operation aborted|^The operation was aborted/i.test(out)) return t.name === "question_set" ? "Set aside when you wrote to Sage." : "Stopped when you wrote to Sage.";
    if (/^Validation failed for tool/.test(out)) return "Sage called it the wrong way and tried again.";
    return `It did not work: ${(out.split("\n")[0] ?? "").slice(0, 120) || "no reason given"}`;
  }
  const asked = (t: ToolRun, id: string) => ASKED.includes(t.name) && !rejected(t) && (!!t.result || !!store.sent[id]) && !!(t.args?.question || t.args?.topic);
  // The answered card's label: what kind of question it was.
  const CARD: Record<string, string> = { quiz: "Quiz", ask_question: "Question", activity: "Activity", teach_back: "Explain it", lesson_check: "Check", choose: "Choice" };
  // A tool step with nothing to show but its line (no question, demo, picture, mark or answer). Two or more in a row fold
  // into one row ("Sage worked: Read a file · Searched files · 3 steps"), so a busy turn does not stack line after line.
  const plain = (t: ToolRun, id: string) => rejected(t) || !ASKED.includes(t.name) && t.name !== "show_study_widget" && !t.result?.details?.studyWidget && !t.result?.details?.image?.url
    && !t.result?.details?.verdict && !t.result?.details?.set && !Array.isArray(t.args?.questions) && !store.sent[id] && !store.dialogs.some(d => d.ask && d.tool === id);
  const blocks = $derived.by(() => {
    const out: ({ b: Rec } | { steps: Rec[] })[] = [];
    for (const b of (m.content ?? []) as Rec[]) {
      if (b?.type === "thinking" && !store.prefs.showThinking) continue; // unseen: it does not split a run of steps
      const last = out.at(-1);
      if (b?.type === "toolCall" && plain(run(b), b.id)) { if (last && "steps" in last) last.steps.push(b); else out.push({ steps: [b] }); }
      else out.push({ b });
    }
    return out;
  });
  /** The question, its answer key and how it went, as text for a whiteboard walkthrough of solving it. */
  function questionText(t: ToolRun, id: string) {
    const a = t.args, v = t.result?.details?.verdict, mine = v?.answer ?? store.sent[id]?.text;
    return [`A question the learner answered. Walk through solving it.`, `Question: ${a.question ?? `Explain: ${a.topic}`}`,
      a.options ? `Options: ${a.options.map((o: string, i: number) => `${i === a.correct ? "(right) " : ""}${o}`).join(" | ")}` : "",
      a.expected ? `A full answer shows: ${a.expected}` : "", mine ? `The learner answered: ${mine}` : "",
      v ? `Result: ${v.label} (${v.score}/100)${v.why ? `. ${v.why}` : ""}` : ""].filter(Boolean).join("\n");
  }
</script>

{#snippet fileCard(f: string)}
  <button type="button" class="filecard" title={readsInApp(f) ? `Preview ${f}` : `Open ${f} in its app`} onclick={() => previewFile(f)}>
    <span class="ext" aria-hidden="true">{f.split(".").pop()?.slice(0, 4)}</span><span class="fname">{f.split(/[\\/]/).pop()}</span>
  </button>
{/snippet}

{#snippet toolLine(t: ToolRun)}
  <details class="tool" class:err={t.isError} open={store.prefs.showTools && t.running}>
    <summary class="tiny muted">
      <span class="state" class:run={t.running} class:bad={t.isError} aria-hidden="true"></span><span class="sr-only">{t.running ? "Working:" : t.isError ? "Failed:" : "Done:"}</span>
      {rejected(t) ? (t.name === "question_set" ? "Redrafted a question set" : "Redrafted a question") : LABEL[t.name] ?? t.name}{#if failNote(t)}<span class="fail">{failNote(t)}</span>{:else}<span class="arg">{brief(t.args)}</span>{/if}
    </summary>
    {#if rejected(t) && !store.prefs.showTools}<p class="tiny muted">You never saw this draft. The rewritten one follows.</p>
    {:else}<pre class="tiny">{JSON.stringify(t.args, null, 2)}</pre>{/if}
    {#if !rejected(t) || store.prefs.showTools}{#if t.result ?? t.partial}<pre class="tiny out">{textOf((t.result ?? t.partial)?.content)}</pre>{/if}{/if}
  </details>
{/snippet}

{#if m.role === "user"}
  <div class="user">
    {#each images(m.content) as img}{@const src = `data:${img.mimeType};base64,${img.data}`}<button class="thumb" title="Show full size" onclick={() => (store.preview = src)}><img {src} alt="Attached by you" /></button>{/each}
    {#if editing}
      <div class="edit">
        <!-- svelte-ignore a11y_autofocus (the learner just pressed Edit) -->
        <textarea bind:value={draft} autofocus aria-label="Edit your message"
          onkeydown={e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(); } else if (e.key === "Escape") editing = false; }}></textarea>
        <div class="row"><button class="small quiet" onclick={() => (editing = false)}>Cancel</button><button class="small primary" disabled={!draft.trim()} onclick={saveEdit}>Send edit</button></div>
      </div>
    {:else}
      {#if attached.length}<div class="files">{#each attached as f (f)}{@render fileCard(f)}{/each}</div>{/if}
      {#if userSaid}<div class="bubble"><Md text={userSaid} /></div>{/if}
    {/if}
    {#if stamp && !editing}<time class="stamp">{stamp}</time>{/if}
    {#if editable && !editing}<button class="tiny quiet editbtn" title="Edit your message and get a new reply" onclick={() => { draft = textOf(m.content); editing = true; }}>Edit</button>{/if}
  </div>
{:else if m.role === "assistant"}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the reading cursor also moves with the bar's buttons and slider) -->
  <div class="assistant" class:live class:reading data-key={key} bind:this={box} onclick={jump}>
    {#if key && said && !reading}
      <div class="speak" class:keep={!live && teaches(said)}>
        <button class="quiet tiny" title="Read this reply aloud. Or click a word to read from there." onclick={() => tts.start(key)}><svg class="spk" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg> Read aloud</button>
        {#if !live}
          <button class="quiet tiny" title="Copy this reply (as Markdown)" onclick={copy}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{#if copied}<path d="m5 12.5 4.5 4.5L19 7.5" />{:else}<rect x="8.5" y="8.5" width="11" height="11" rx="2.2" /><path d="M15.5 8.5V6.7a2.2 2.2 0 0 0-2.2-2.2H6.7a2.2 2.2 0 0 0-2.2 2.2v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" />{/if}</svg> {copied ? "Copied" : "Copy"}</button>
          {#if retry}<button class="quiet tiny" title="Ask again and get a new reply in place of this one" onclick={() => store.retry()}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></svg> Retry</button>{/if}
        {/if}
        {#if !live && teaches(said)}
          <button class="quiet tiny board-btn" class:on={board?.open} title="Sage draws this explanation on a whiteboard, says it aloud and points at each part" onclick={() => store.walk(key, said)}><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M8 20l4-4 4 4M7 12l3-3 2 2 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg> Walk me through it</button>
        {/if}
      </div>
    {/if}
    {#if reading}<span class="tts-caret" aria-hidden="true"></span>{/if}
    {#each blocks as g}
      {#if "steps" in g && g.steps.length > 1}
        {@const ts = g.steps.map(run)}
        {@const busy = ts.some(t => t.running)}
        <details class="tool steps" class:err={ts.some(t => t.isError)} open={store.prefs.showTools && busy}>
          <summary class="tiny muted">
            <span class="state" class:run={busy} class:bad={ts.some(t => t.isError)} aria-hidden="true"></span><span class="sr-only">{busy ? "Working:" : "Done:"}</span>
            {busy ? "Working" : "Sage worked"}: {[...new Set(ts.map(t => rejected(t) ? "Redrafted a question" : LABEL[t.name] ?? t.name))].join(" · ")}<span class="arg">{ts.length} steps</span>
          </summary>
          <div class="steplist">{#each ts as t (t.id)}{@render toolLine(t)}{/each}</div>
        </details>
      {:else}
      {#each "steps" in g ? g.steps : [g.b] as b}
      {#if b?.type === "text" && b.text}<Md text={b.text} />
      {:else if b?.type === "thinking" && b.thinking && store.prefs.showThinking}
        <details class="thinking"><summary class="tiny muted">Thinking</summary><div class="small muted"><Md text={b.thinking} /></div></details>
      {:else if b?.type === "toolCall"}
        {@const t = run(b)}
        <!-- A question's own card says what it is: its tool line shows only with Settings → show tools. -->
        {#if !ASKED.includes(t.name) || rejected(t) || store.prefs.showTools}{@render toolLine(t)}{/if}
        {#if t.result && (t.name === "show_study_widget" || t.result.details?.studyWidget)}
          {#key `${store.state.sessionId}:${b.id}`}
            <StudyWidget descriptor={t.result.details?.studyWidget} fallback={textOf(t.result.content)} />
          {/key}
        {/if}
        {@const img = t.result?.details?.image}
        {#if img?.url}
          <figure class="pic">
            <img src={img.url} alt={img.caption || img.title} width={img.width || undefined} height={img.height || undefined} loading="lazy" />
            <figcaption>{#if img.caption}<span>{img.caption}</span>{/if}<a class="tiny muted" href={img.page} target="_blank" rel="noreferrer">{img.title} · {img.credit}{img.license ? ` · ${img.license}` : ""}</a></figcaption>
          </figure>
        {/if}
        {@const v = t.result?.details?.verdict}
        {#if v && !asked(t, b.id)}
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
        {#if !Array.isArray(set) && t.result && !rejected(t) && Array.isArray(t.args?.questions) && !store.dialogs.some(d => d.ask && d.tool === b.id)}
          <!-- A test's questions stay readable after it is sent (its marks come with the review at the end). -->
          <details class="asked">
            <summary class="tiny muted">{LABEL[t.name] ?? "Questions"}: <span class="arg">{t.args.title ?? `${t.args.questions.length} questions`}</span></summary>
            <ol class="small">{#each t.args.questions as qq}<li><Md text={qq.question} inline /></li>{/each}</ol>
          </details>
        {/if}
        {#if Array.isArray(set)}
          <ol class="set" aria-label="Your results">
            {#each set as s}
              <!-- Each result folds open to the whole answer, the correct one and the grader's reason; misses start open. -->
              <li class="verdict {s.label}">
                <details class="sr" open={s.label === "wrong" || s.label === "partly"}>
                  <summary>
                    <span class="vm" aria-hidden="true">{s.label === "correct" ? "✓" : s.label === "partly" ? "◐" : s.label === "wrong" ? "✕" : s.label === "skipped" ? "–" : "?"}</span>
                    <span class="sq"><Md text={s.question} inline /></span>
                    {#if s.score !== undefined}<span class="vs">{s.score}/100</span>{/if}
                  </summary>
                  <dl class="small">
                    {#if s.answer}<dt>Your answer</dt><dd><Md text={s.answer} /></dd>{/if}
                    {#if s.key}<dt>Correct answer</dt><dd><Md text={s.key} /></dd>{/if}
                    {#if s.why}<dt>Why</dt><dd><Md text={s.why} inline /></dd>{/if}
                  </dl>
                </details>
              </li>
            {/each}
          </ol>
        {/if}
        {@const q = store.dialogs.find(d => d.ask && d.tool === b.id)}
        {#if q}<Dock d={q} spec={t.args} tool={t.name} />{/if}
        {#if !q && asked(t, b.id)}
          {@const qb = store.boards[`q:${b.id}`]}
          <AskedCard {t} id={b.id} label={CARD[t.name] ?? "Question"} walking={!!qb?.open} onwalk={() => store.walk(`q:${b.id}`, questionText(t, b.id))} />
        {/if}
        {@const a = store.sent[b.id]}
        {#if a && !q && !asked(t, b.id)}
          <div class="user answer" aria-label="Your answer">
            {#each a.images as src}<button class="thumb" title="Show full size" onclick={() => (store.preview = src)}><img {src} alt="Your work" /></button>{/each}
            {#if a.text || a.files.length}<div class="bubble">{#if a.text}<Md text={a.text} />{/if}</div>{/if}
            {#if a.files.length}<div class="files">{#each a.files as f (f)}{@render fileCard(f)}{/each}</div>{/if}
          </div>
        {/if}
      {/if}
      {/each}
      {/if}
    {/each}
    {#if m.stopReason === "error"}
      <!-- Pi says "use /login" when no key is set; in the app, sign-in is in Settings → Accounts. -->
      {#if needsLogin(m.errorMessage)}<div class="error small" role="alert">Sage is not signed in to a model service yet. <button class="small primary" onclick={() => (store.view = "settings")}>Sign in</button></div>
      {:else if badLogin(m.errorMessage)}<div class="error small" role="alert">The model service did not accept your sign-in or API key. <button class="small primary" onclick={() => (store.view = "settings")}>Check accounts</button></div>
      {:else}<div class="error small" role="alert">The model service failed: {m.errorMessage ?? "unknown error"}{#if retry} <button class="quiet tiny" onclick={() => store.retry()}>Try again</button>{/if}</div>{/if}
    {/if}
    {#if m.stopReason === "aborted"}<div class="tiny muted">Stopped.</div>{/if}
    {#if stamp && !live}<time class="stamp">{stamp}</time>{/if}
  </div>
{:else if m.role === "custom" && m.customType === "sage-side" && m.details?.q}
  <!-- Older sessions: a question asked on the side while a tutor question waited ("sage-side", no longer sent). -->
  <div class="user side"><div class="bubble"><Md text={m.details.q} /></div></div>
  <div class="assistant"><Md text={String(m.details.a ?? "")} /></div>
{:else if m.role === "custom" && m.customType === "sage-action"}
  <!-- A step Sage took for the learner (apps/sage/lesson.ts hostAction): its label only; the instruction is for the tutor. -->
  <div class="action tiny" role="status"><span class="dot" aria-hidden="true"></span>{m.details?.label ?? "Sage action"}</div>
{:else if m.role === "custom" || m.role === "branchSummary" || m.role === "compactionSummary"}
  <div class="note small"><Md text={m.role === "custom" ? textOf(m.content) : m.summary ?? ""} /></div>
{:else if m.role === "bashExecution"}
  <details class="tool"><summary class="tiny muted">$ {m.command}</summary><pre class="tiny out">{m.output}</pre></details>
{/if}

<style>
  .verdict { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; margin: .5rem 0 .75rem; padding: .5rem .85rem; border-radius: var(--r-md); border: 1px solid color-mix(in srgb, var(--ok) 35%, var(--line)); background: var(--ok-soft); font-size: .9rem; }
  .verdict.partly { border-color: color-mix(in srgb, var(--sun) 35%, var(--line)); background: var(--prec-soft); } .verdict.wrong { border-color: color-mix(in srgb, var(--block) 35%, var(--line)); background: var(--block-soft); }
  .verdict { position: relative; }
  .verdict .why { display: none; flex-basis: 100%; color: var(--ink); }
  .verdict:hover .why, .verdict:focus .why, .verdict:focus-within .why { display: block; }
  .set { list-style: none; padding: 0; margin: .4rem 0 .7rem; display: grid; gap: .3rem; }
  .set .verdict { margin: 0; }
  .set .sq { flex: 1; min-width: 0; }
  .sr { flex: 1; min-width: 0; }
  .sr summary { display: flex; align-items: center; gap: .55rem; cursor: pointer; list-style: none; }
  .sr summary::-webkit-details-marker { display: none; }
  .sr .vm { flex: none; }
  .sr summary::after { content: "▸"; color: var(--muted); font-size: .75rem; transition: transform .12s ease-out; }
  .sr[open] summary::after { transform: rotate(90deg); }
  .sr summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--r); }
  .sr dl { display: grid; gap: .15rem; margin: .5rem 0 .1rem 1.85rem; min-width: 0; }
  .sr dt { color: var(--muted); font-size: .78rem; font-weight: 600; margin-top: .35rem; }
  .sr dd { margin: 0; min-width: 0; overflow-x: auto; }
  .sr dd :global(p:last-child) { margin-bottom: 0; }
  .verdict strong { font-weight: 600; }
  .vm { width: 1.3rem; height: 1.3rem; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: .72rem; background: var(--ok); color: var(--paper); }
  .partly .vm { background: var(--sun); color: #18181b; } .wrong .vm { background: var(--block); color: var(--paper); }
  .vs { font: 400 .78rem var(--mono); color: var(--muted); font-variant-numeric: tabular-nums; } .va { color: var(--muted); font-size: .85rem; }
  .user { display: flex; flex-direction: column; align-items: flex-end; gap: .5rem; margin: 2.75rem 0 1.5rem; }
  .edit { width: 100%; display: grid; gap: .35rem; }
  /* Grows with its text (up to most of the window), so a long message is never edited through a slot. */
  .edit textarea { width: 100%; font: inherit; field-sizing: content; min-height: 4.5lh; max-height: 65vh; resize: vertical; }
  .stamp { display: block; font-size: .7rem; color: var(--muted); font-variant-numeric: tabular-nums; margin-top: -.25rem; }
  .assistant > .stamp { margin-top: .35rem; }
  .edit .row { justify-content: flex-end; }
  /* Shown under your last message on hover, in the gap before the reply; it takes no space of its own, so the gap to the reply stays even. */
  .user { position: relative; }
  .editbtn { position: absolute; right: 0; top: 100%; margin-top: .1rem; padding: .15rem .55rem; opacity: 0; transition: opacity .15s; }
  .user:hover .editbtn, .editbtn:focus-visible { opacity: 1; }
  .bubble { background: var(--raised); border: 1px solid var(--line); border-radius: var(--r-lg) var(--r-lg) .35rem var(--r-lg); padding: .65rem 1.1rem; max-width: min(80%, 34rem); }
  .bubble :global(p) { margin: .25rem 0; }
  .files { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .4rem; max-width: 85%; }
  .filecard { display: flex; align-items: center; gap: .55rem; max-width: 16rem; padding: .4rem .8rem .4rem .45rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); text-align: left; justify-content: flex-start; font-weight: 400; }
  .filecard:hover:not(:disabled) { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); background: var(--raised); }
  .filecard .ext { flex: none; display: grid; place-items: center; width: 2rem; height: 2.3rem; border-radius: .35rem; background: var(--accent-soft); color: var(--accent); font: 500 .58rem var(--mono); text-transform: uppercase; }
  .filecard .fname { font-size: .82rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .thumb { padding: 0; border: none; background: none; cursor: zoom-in; }
  .user img { display: block; max-width: 16rem; max-height: 12rem; border-radius: var(--r-md); border: 1px solid var(--line); transition: opacity .12s ease-out; }
  .thumb:hover img { opacity: .85; }
  /* A reply reads as part of one conversation on the chat column, not as a card: only questions and widgets are cards.
     Its actions (read aloud, whiteboard) sit under it and show on hover. */
  /* One turn can be several assistant messages (one per tool round): they stack closely and read as one reply. */
  .assistant { display: flex; flex-direction: column; margin: 0 0 .35rem; content-visibility: auto; contain-intrinsic-size: auto 6rem; }
  .assistant > :global(*) { min-width: 0; }
  .assistant > :global(.prose) { border-left: 2px solid color-mix(in srgb, var(--accent) 40%, var(--line)); padding-left: 1rem; }
  .assistant.live, .assistant.reading { content-visibility: visible; }
  .assistant { position: relative; }
  /* New turns ease in: a short fade and lift. Tool lines fade in as they arrive. */
  .user, .assistant { animation: rise .32s var(--ease) both; }
  .tool, .thinking { animation: fade .25s ease-out both; }
  @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
  @keyframes fade { from { opacity: 0; } }
  .speak { order: 99; display: flex; gap: .15rem; margin: .35rem 0 0 -.6rem; opacity: 0; transition: opacity .12s ease-out; }
  .speak button { color: var(--muted); padding: .2rem .6rem; font-size: .72rem; gap: .3rem; }
  .assistant:hover .speak, .speak:focus-within { opacity: 1; }
  /* A teaching reply keeps its whiteboard button in sight (faint until hovered), so the learner knows it is there. */
  .speak.keep { opacity: .55; gap: .2rem; }
  .board-btn.on { color: var(--ink); background: var(--accent-soft); }
  .asked { margin: .5rem 0; padding: .4rem .8rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); }
  .asked summary { cursor: pointer; display: flex; gap: .4rem; min-width: 0; }
  .user.side { margin: 1rem 0 .4rem; }
  .user.answer { margin: .6rem 0 1rem; }
  /* Read aloud's cursor (lib/tts.svelte.ts mark): it glides onto each word as it is said. */
  .tts-caret { position: absolute; left: 0; top: 0; opacity: 0; pointer-events: none; z-index: 1; border-radius: .15rem;
    background: color-mix(in srgb, var(--accent) 28%, transparent); box-shadow: inset 0 -2px 0 var(--accent);
    transition: transform .16s ease-out, width .16s ease-out, height .16s ease-out, opacity .2s; }
  /* Tool steps are background detail: small muted lines with no box, tight together, so the eye stays on the reply.
     A tiny dot says how each went (green done, blue ring working, red failed). Click a line to see what it did. */
  .tool, .thinking { margin: 0; padding: 0; }
  :is(.tool, .thinking):not(:has(+ :is(.tool, .thinking))) { margin-bottom: .9rem; }
  :global(.prose) + :is(.tool, .thinking) { margin-top: .6rem; }
  .tool summary, .thinking summary { cursor: pointer; list-style: none; display: flex; gap: .5rem; align-items: center; min-width: 0; padding: .1rem 0; font: 400 .78rem/1.5 var(--font); color: var(--muted); opacity: .8; }
  .tool summary::-webkit-details-marker, .thinking summary::-webkit-details-marker { display: none; }
  .tool summary:hover, .thinking summary:hover, .tool[open] summary, .thinking[open] summary { opacity: 1; color: var(--ink); }
  .state { flex: none; width: .35rem; height: .35rem; border-radius: 50%; background: var(--ok); }
  /* An open arc that turns, so a running step (drawing the whiteboard, finding a picture) reads as a spinner, not a closed circle. */
  .state.run { width: .6rem; height: .6rem; background: transparent; border: 1.5px solid var(--accent); border-right-color: transparent; animation: spin .8s linear infinite; }
  :global([data-reduced-motion]) .state.run { animation-duration: 3s; }
  .state.bad { background: var(--block); }
  @keyframes spin { to { transform: rotate(360deg); } }
  .tool.err summary { color: var(--block); }
  .thinking summary::before { content: ""; flex: none; width: .35rem; height: .35rem; border-radius: 50%; box-sizing: border-box; border: 1px solid var(--muted); }
  /* A failed or sent-back step: what happened, in words, where the arguments would be. */
  .fail { min-width: 0; overflow-wrap: anywhere; font-size: .74rem; color: var(--muted); }
  .tool.err .fail { color: var(--block); }
  .arg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; font: 400 .72rem var(--mono); opacity: .75; }
  .tool > :not(summary), .thinking > :not(summary) { margin: .3rem 0 .6rem .85rem; }
  .tool pre { font-size: .72rem; }
  /* A folded run of steps: its lines indented under one summary, without their own extra margin. */
  .steplist { display: grid; gap: .05rem; padding-left: .55rem; border-left: 1px solid var(--line); }
  .steplist > :global(.tool) { margin: 0; }
  @media (max-width: 640px) { .arg { display: none; } }
  pre { background: var(--paper); border: 1px solid var(--line); border-radius: var(--r-md); padding: .4rem .6rem; overflow: auto; max-height: 18rem; white-space: pre-wrap; overflow-wrap: anywhere; overflow-x: hidden; margin: .3rem 0; }
  .note { border-left: 2px solid var(--line); padding: .1rem .8rem; margin: .8rem 0; color: var(--muted); }
  .action { display: flex; align-items: center; justify-content: center; gap: .5rem; margin: .9rem 0; color: var(--muted); text-align: center; }
  .action::before, .action::after { content: ""; flex: 1; max-width: 6rem; height: 1px; background: var(--line); }
  .action .dot { width: .4rem; height: .4rem; border-radius: 50%; background: var(--accent); flex: none; }
  .pic { margin: .75rem 0; }
  .pic img { display: block; max-width: 100%; max-height: 26rem; width: auto; height: auto; border-radius: var(--r-md); border: 1px solid var(--line); background: var(--surface); }
  .pic figcaption { display: flex; flex-direction: column; gap: .15rem; margin-top: .4rem; }
  .pic figcaption a { text-decoration: none; }
  .pic figcaption a:hover { text-decoration: underline; }
  .error { border: 1px solid color-mix(in srgb, var(--block) 35%, var(--line)); background: var(--block-soft); padding: .5rem .85rem; border-radius: var(--r-md); margin: .6rem 0 0; }
</style>
