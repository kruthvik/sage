<script lang="ts">
  // A test, pretest, drill round or question set (apps/sage/forms.ts askForm): one question at a time, a numbered
  // navigator to answer in any order, and a review before the one final submission. The tutor picks each question's
  // widget: multiple choice, select all that apply, fill in the blanks, or a written answer. Answers are kept as a
  // draft, so leaving and coming back loses nothing. Nothing is graded before the final submission.
  import { tick, untrack } from "svelte";
  import { store, type Dialog } from "../lib/store.svelte.ts";
  import { draftKey, readAssessment } from "../lib/assessment.ts";
  import { assessmentDelivery } from "../lib/assessment-delivery.svelte.ts";
  import Md from "./Md.svelte";
  import AnswerBox from "./AnswerBox.svelte";
  import Blanks from "./Blanks.svelte";
  import Confidence from "./Confidence.svelte";
  import AnswerFields from "./AnswerFields.svelte";
  import QuestionPicture from "./QuestionPicture.svelte";
  import { fieldsAnswer, readFields, reviewLabel, type AnswerField } from "../../../sage/answer-fields.ts";
  import { IDK } from "../../../sage/practice.ts";

  let { d, heading }: { d: Dialog; heading: string } = $props();
  type Q = { type: "mcq" | "multi"; question: string; options: string[]; other?: boolean } | { type: "blanks"; question: string; text: string } | { type: "open"; question: string; fields?: AnswerField[] };
  // parts: one entry per answer field (forms.ts open items with fields: a journal-entry table, numbered parts).
  // idk: "I don't know" (an answer: Sage teaches it), never the same as leaving it empty (a skip in practice).
  type A = { value: string; picks: string[]; fills: string[]; parts: string[][]; other: string; sure: number; idk?: boolean };
  const fieldsOf = (q: Q) => q.type === "open" ? readFields(q) : [];
  const payload = $derived.by((): { questions?: Q[]; survey?: boolean; test?: boolean } => {
    try { return JSON.parse(d.prefill ?? "{}") ?? {}; } catch { return {}; }
  });
  const qs = $derived(payload.questions ?? []);
  // A survey asks about the learner: no right answers, so no "I don't know", no confidence, nothing marked.
  const survey = $derived(!!payload.survey);
  // A test (apps/sage/forms.ts askForm): an empty answer counts as wrong. In practice it is a skip: nothing is recorded.
  const test = $derived(!!payload.test);
  // A question on an earlier topic says so (2026-12-07: "how does this relate to what we just learned"); a test stays neutral.
  const labelOf = (q: Q) => test ? "" : reviewLabel(store.lesson?.lesson?.nodes, store.lesson?.lesson?.current, (q as { review_node?: unknown }).review_node);
  const identity = $derived(readAssessment(d.prefill));
  const key = $derived(identity ? draftKey(identity) : null);
  const sending = $derived(key ? assessmentDelivery.states[key] : undefined);
  const waiting = $derived(sending === "sending" || sending === "uncertain");
  let answers = $state<A[]>([]);
  let loadedKey = $state<string | null>();
  let canSave = $state(false);
  $effect(() => {
    if (key && key === untrack(() => loadedKey)) return; // a new RPC request for the same attempt keeps in-memory edits
    let saved: Partial<A>[] = [];
    if (key) {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
        if (Array.isArray(value)) saved = value;
      } catch { /* No readable draft. The next write checks if storage is available. */ }
    }
    answers = qs.map((q, i) => ({ value: "", picks: [], fills: [], other: "", ...saved[i], parts: fieldsOf(q).map((_, k) => Array.isArray(saved[i]?.parts?.[k]) ? saved[i]!.parts![k]! : []), sure: typeof saved[i]?.sure === "number" ? saved[i].sure : 80 }));
    loadedKey = key;
  });
  $effect(() => {
    if (loadedKey !== key) return;
    let persisted = false;
    if (key) {
      try { localStorage.setItem(key, JSON.stringify(answers)); persisted = true; } catch { /* Retain current answers in memory. */ }
    }
    canSave = persisted;
  });

  /** The answer as the grader reads it (forms.ts: multi = one option per line; blanks = the passage with «fills»). */
  function answerText(q: Q, a: A) {
    if (a.idk && !survey) return IDK;
    if (q.type === "mcq" || q.type === "multi") {
      // q.other (surveys, choices): your own option counts as an answer. A graded question: a note, sent with a pick only.
      const pick = q.type === "multi" ? a.picks.join("\n") : a.value.trim(), t = a.other.trim();
      const own = !t ? "" : q.other ? `Other: ${t}` : pick ? `Note: ${t}` : "";
      return [pick, own].filter(Boolean).join("\n");
    }
    if (q.type === "blanks") { if (!a.fills.some(f => f.trim())) return ""; let k = 0; return q.text.replace(/\[\[[^\]]*\]\]/g, () => `«${a.fills[k++]?.trim() || "…"}»`); }
    const fields = fieldsOf(q);
    return fields.length ? fieldsAnswer(fields, a.parts) : a.value.trim();
  }
  /** Every gap of a fill-in-the-blanks question counts: some filled is "partly answered", not answered. */
  const gapsOf = (q: Q) => q.type === "blanks" ? (q.text.match(/\[\[[^\]]*\]\]/g) ?? []).length : 0;
  function stateOf(q: Q, a: A | undefined): { done: boolean; partial: boolean; word: string } {
    if (!a || !answerText(q, a)) return { done: false, partial: false, word: "Not answered" };
    if (a.idk) return { done: true, partial: false, word: "I don't know" };
    const filled = a.fills.filter(f => f.trim()).length, gaps = gapsOf(q);
    if (q.type === "blanks" && filled < gaps) return { done: false, partial: true, word: `Partly answered: ${filled} of ${gaps} gaps` };
    return { done: true, partial: false, word: "Answered" };
  }
  const states = $derived(qs.map((q, i) => stateOf(q, answers[i])));
  const answered = $derived(states.filter(s => s.done).length);
  const left = $derived(qs.length - answered);

  let at = $state(0), reviewing = $state(false), confirmEmpty = $state(false);
  // Options the learner ruled out, per question ("q:k"): struck through, still choosable, never sent.
  let struck = $state<string[]>([]);
  const strike = (key: string) => (struck = struck.includes(key) ? struck.filter(x => x !== key) : [...struck, key]);
  let focusTarget: HTMLElement | undefined = $state(), content: HTMLElement | undefined = $state();
  // The next question opens ready to answer: its first input takes the focus (not the question text, which showed a
  // focus ring around the whole question), and the question scrolls into view.
  const INPUT = "input:not([type=hidden]), textarea, select, [contenteditable=\"true\"], button.choice";
  async function go(i: number) {
    at = Math.max(0, Math.min(qs.length - 1, i)); reviewing = false; confirmEmpty = false;
    await tick();
    focusTarget?.scrollIntoView?.({ block: "nearest" });
    (content?.querySelector<HTMLElement>("input:checked") ?? content?.querySelector<HTMLElement>(INPUT) ?? focusTarget)?.focus({ preventScroll: true });
  }
  async function review() { reviewing = true; await tick(); focusTarget?.focus(); }
  const next = () => (at < qs.length - 1 ? go(at + 1) : review());
  // Ctrl+Enter moves on from any question (the answer boxes handle their own); on Review it does nothing, so only Submit all sends.
  const ctrlEnter = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.defaultPrevented && !reviewing) { e.preventDefault(); void next(); } };

  function submit() {
    if (waiting) return;
    if (left && !confirmEmpty) { confirmEmpty = true; return; }
    // A partly filled passage is sent as it is: its empty gaps are read as "…".
    const out = qs.map((q, i) => { const t = answerText(q, answers[i]!); return t ? (survey || t === IDK ? t : `${t}\n\n[confidence: ${answers[i]!.sure}%]`) : null; });
    const value = JSON.stringify({ answers: out });
    if (identity) void assessmentDelivery.submit(d.id, identity, value);
    else store.answer(d, { value });
  }
  const HINT: Record<Q["type"], string> = { mcq: "Pick one", multi: "Select all that apply", blanks: "Fill in the blanks", open: "Write your answer" };
  const hint = (q: Q) => (q.type === "mcq" || q.type === "multi") && q.other ? `${HINT[q.type]}, or write your own` : HINT[q.type];
  const mark = (s: { done: boolean; partial: boolean }) => s.done ? "✓" : s.partial ? "◐" : "";
  const excerpt = (t: string) => t.length > 140 ? `${t.slice(0, 140)}…` : t;
  const q = $derived(qs[at]);
  const a = $derived(answers[at]);
</script>

<div class="dock card form" role="dialog" aria-label={heading} tabindex="-1" onkeydown={ctrlEnter}>
  <header class="row head">
    <span class="eyebrow">{heading}</span>
    <span class="spacer"></span>
    <span class="count tiny">{answered} of {qs.length} answered</span>
  </header>

  <nav class="nav" aria-label="Questions">
    <ol>
      {#each qs as _, i}
        <li><button type="button" class="step" class:done={states[i]!.done} class:partial={states[i]!.partial} aria-current={!reviewing && i === at ? "step" : undefined}
          aria-label="Question {i + 1}: {states[i]!.word}" title={states[i]!.word} onclick={() => go(i)}>{i + 1}<span class="mark" aria-hidden="true">{mark(states[i]!)}</span></button></li>
      {/each}
      <li><button type="button" class="step review" aria-current={reviewing ? "step" : undefined} onclick={review}>Review</button></li>
    </ol>
  </nav>

  <div class="content" inert={waiting} bind:this={content}>
    {#if reviewing}
      <h3 class="qhead" tabindex="-1" bind:this={focusTarget}>Review your answers</h3>
      <p class="tiny muted">{survey ? "Nothing here is graded. Edit any answer first." : "Nothing is marked until you submit. Edit any question first."}</p>
      <ol class="review-list">
        {#each qs as rq, i}
          <li class:done={states[i]!.done}>
            <span class="num" aria-hidden="true">{i + 1}</span>
            <div class="rbody">
              <div class="rq"><Md text={excerpt(rq.question)} inline /></div>
              <div class="tiny"><strong>{states[i]!.word}</strong>{#if answers[i] && answerText(rq, answers[i]!)}{" · "}{excerpt(answerText(rq, answers[i]!).replace(/\n/g, "; "))}{survey ? "" : ` · ${answers[i]!.sure}% sure`}{/if}</div>
            </div>
            <button type="button" class="quiet small" aria-label="Edit question {i + 1}" onclick={() => go(i)}>Edit</button>
          </li>
        {/each}
      </ol>
    {:else if q && a}
      <div class="qhead" tabindex="-1" bind:this={focusTarget}>
        <span class="tiny muted">Question {at + 1} of {qs.length} · {hint(q)}</span>
        {#if labelOf(q)}<span class="review-tag">{labelOf(q)}</span>{/if}
        <div class="qt"><Md text={q.question} /></div>
        <QuestionPicture picture={(q as { picture?: unknown }).picture} />
      </div>
      {#if q.type === "mcq"}
        <fieldset class="opts">
          <legend class="sr-only">Question {at + 1}</legend>
          {#each survey ? q.options : [...q.options, "I don't know"] as o, k}
            {@const sk = `${at}:${k}`}
            <div class="optrow" class:out={struck.includes(sk)}>
              <label class="opt" class:idk={k === q.options.length} oncontextmenu={e => { if (!survey && k < q.options.length) { e.preventDefault(); strike(sk); } }}>
                <input type="radio" name="{d.id}-q{at}" value={o} bind:group={a.value} />
                <span class="key" aria-hidden="true">{k === q.options.length ? "?" : String.fromCharCode(65 + k)}</span><span class="otext"><Md text={o} inline /></span>
              </label>
              {#if !survey && k < q.options.length}<button type="button" class="quiet tiny strike" aria-pressed={struck.includes(sk)} title={struck.includes(sk) ? "Bring this option back" : "Rule this option out (or right-click it)"} aria-label="{struck.includes(sk) ? "Restore" : "Rule out"} option {String.fromCharCode(65 + k)}" onclick={() => strike(sk)}>{struck.includes(sk) ? "↺" : "✕"}</button>{/if}
            </div>
          {/each}
        </fieldset>
      {:else if q.type === "multi"}
        <fieldset class="opts">
          <legend class="sr-only">Question {at + 1}</legend>
          {#each q.options as o}
            <label class="opt"><input type="checkbox" value={o} bind:group={a.picks} /><Md text={o} inline /></label>
          {/each}
        </fieldset>
      {:else if q.type === "blanks"}
        <Blanks text={q.text} bind:fills={a.fills} label="Question {at + 1}" />
        {#if states[at]!.partial}<p class="tiny muted" role="status">{states[at]!.word}</p>{/if}
      {:else if fieldsOf(q).length}
        {#key at}<AnswerFields fields={fieldsOf(q)} bind:values={a.parts} />{/key}
      {:else}
        {#key at}<AnswerBox bind:value={a.value} rows={survey ? 6 : 4} label="Answer to question {at + 1}" placeholder={survey ? "Your answer, in as much detail as you like" : test ? "Your answer (empty counts as wrong)" : "Your answer (leave empty to skip; I don't know is below)"} onsend={next} sendHint="next" />{/key}
      {/if}
      {#if q.type === "mcq" || q.type === "multi"}
        {#key at}<AnswerBox bind:value={a.other} rows={2} label={q.other ? `Your own answer or more detail for question ${at + 1}` : `A note for Sage on question ${at + 1}`} placeholder={q.other ? "Other, or more detail (optional)" : "A note for Sage, e.g. why you picked it (optional, not graded)"} onsend={next} sendHint="next" />{/key}
      {/if}
      {#if !survey && q.type !== "mcq"}
        <!-- Not the same as leaving it empty: "I don't know" asks Sage to teach it; an empty answer is a skip in practice. -->
        <button type="button" class="quiet small idk-toggle" aria-pressed={!!a.idk} title="Sage teaches this point after you submit" onclick={() => (a.idk = !a.idk)}>{a.idk ? "✓ I don't know" : "I don't know"}</button>
      {/if}
      {#if !survey && !a.idk && (states[at]!.done || states[at]!.partial)}<Confidence bind:value={a.sure} />{/if}
    {/if}
  </div>

  <footer class="row">
    <span class="tiny muted" role="status">
      {sending === "sending" ? "Waiting for Sage to record your submission."
        : sending === "uncertain" ? "Sage has not confirmed your submission. Check before sending again."
        : sending === "retry" ? "Your submission was not recorded. You can send it again." : ""}
      {canSave ? "Draft saved on this device." : "Sage cannot save this draft. Leaving or restarting can lose your answers."}
    </span>
    <span class="spacer"></span>
    {#if reviewing}
      <button class="quiet small" disabled={waiting} onclick={() => store.answer(d, { cancelled: true })}>{survey ? "Close survey" : "Cancel assessment"}</button>
      {#if sending === "uncertain" && identity}
        <button class="primary" onclick={() => identity && assessmentDelivery.check(identity)}>Check submission</button>
      {:else}
        <button class="primary" disabled={waiting} onclick={submit}>{confirmEmpty && left ? "Submit anyway" : "Submit all"}</button>
      {/if}
    {:else}
      <button class="quiet small" disabled={at === 0} onclick={() => go(at - 1)}>← Previous</button>
      <button class="primary" onclick={next}>{at < qs.length - 1 ? "Next →" : "Review answers →"}</button>
    {/if}
  </footer>
  {#if reviewing && confirmEmpty && left}<p class="tiny warn" role="alert">{left} not fully answered. {survey ? "Unanswered questions are skipped." : test ? "Empty answers count as wrong." : "Unanswered questions are skipped: nothing is recorded, and Sage won't ask them again."}</p>{/if}
</div>

<style>
  .form { display: grid; gap: .8rem; border: 1px solid var(--line); border-radius: calc(var(--r) * 1.6); background: var(--surface); box-shadow: 0 1px 2px rgb(0 0 0 / .06), 0 10px 28px -16px rgb(0 0 0 / .35); margin: .5rem 0 .8rem; padding: 1rem 1.1rem; }
  .eyebrow::before { content: ""; display: inline-block; width: .45rem; height: .45rem; margin-right: .45rem; border-radius: 50%; background: var(--accent); vertical-align: .05rem; }
  .eyebrow { font: 400 .72rem var(--mono); color: var(--muted); }
  .count { font-variant-numeric: tabular-nums; color: var(--muted); }
  .spacer { flex: 1; }
  .nav ol { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .3rem; }
  .step { position: relative; min-width: 2rem; height: 2rem; border-radius: 999px; justify-content: center; padding: 0 .5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .step.done { border-color: var(--accent); background: var(--accent-soft); }
  .step.partial { border-style: dashed; border-color: var(--sun); }
  .step[aria-current="step"] { border-color: var(--accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 35%, transparent); }
  .step.review { font-weight: 600; }
  .mark { position: absolute; top: -.45rem; right: -.35rem; font-size: .7rem; line-height: 1; }
  .content { display: grid; gap: .6rem; min-width: 0; }
  .qhead { display: grid; gap: .25rem; }
  .qhead:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: var(--r); }
  h3.qhead { margin: 0; font: 600 1rem var(--display); }
  .qt { font-weight: 500; line-height: 1.6; }
  .qt :global(p) { margin: 0 0 .35rem; }
  .qt :global(blockquote) { margin: .3rem 0; padding: .4rem .75rem; border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line)); border-radius: var(--r-md); background: var(--accent-soft); font-weight: 500; }
  .qt :global(ol), .qt :global(ul) { margin: .2rem 0; padding-left: 1.3rem; font-weight: 500; }
  .opts { display: grid; gap: .35rem; margin: 0; padding: 0; border: 0; min-width: 0; }
  .opt { display: flex; align-items: center; gap: .6rem; padding: .55rem .75rem; border: 1px solid var(--line); border-radius: calc(var(--r) * 1.3); cursor: pointer; transition: border-color .12s, background .12s; }
  .opt:hover { border-color: color-mix(in srgb, var(--ink) 30%, var(--line)); }
  .opt:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); }
  .opt:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
  .opt input { flex: none; margin: 0; accent-color: var(--accent); width: 1.05rem; height: 1.05rem; }
  .opt.idk { color: var(--muted); }
  .idk-toggle { justify-self: start; border-radius: 999px; padding-inline: .9rem; }
  .idk-toggle[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); color: var(--ink); }
  .review-tag { justify-self: start; font: 600 .72rem var(--mono); color: var(--muted); padding: .1rem .5rem; border: 1px solid var(--line); border-radius: 999px; }
  .optrow { display: flex; align-items: center; gap: .3rem; }
  .optrow .opt { flex: 1; min-width: 0; }
  .strike { flex: none; width: 2rem; height: 2rem; padding: 0; justify-content: center; color: var(--muted); opacity: .45; }
  .optrow:hover .strike, .strike:focus-visible, .optrow.out .strike { opacity: 1; }
  .optrow.out .opt { opacity: .45; }
  .optrow.out .otext { text-decoration: line-through; text-decoration-thickness: 1.5px; }
  .key { flex: none; width: 1.4rem; text-align: center; font-size: .75rem; font-weight: 700; color: var(--muted); }
  .review-list { list-style: none; margin: 0; padding: 0; display: grid; gap: .4rem; max-height: 22rem; overflow: auto; }
  .review-list li { display: flex; align-items: flex-start; gap: .6rem; padding: .5rem .65rem; border: 1px solid var(--line); border-radius: var(--r); }
  .review-list li.done { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .num { flex: none; width: 1.6rem; height: 1.6rem; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: .8rem; border: 1px solid var(--line); background: var(--raised); }
  .rbody { flex: 1; min-width: 0; display: grid; gap: .15rem; overflow-wrap: anywhere; }
  .rq { font-weight: 600; }
  footer { gap: .5rem; flex-wrap: wrap; }
  .warn { margin: 0; color: var(--ink); padding: .35rem .65rem; border-radius: var(--r); background: var(--prec-soft); }
</style>
