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

  let { d, heading }: { d: Dialog; heading: string } = $props();
  type Q = { type: "mcq" | "multi"; question: string; options: string[] } | { type: "blanks"; question: string; text: string } | { type: "open"; question: string };
  type A = { value: string; picks: string[]; fills: string[]; sure: number };
  const payload = $derived.by((): { questions?: Q[] } => {
    try { return JSON.parse(d.prefill ?? "{}") ?? {}; } catch { return {}; }
  });
  const qs = $derived(payload.questions ?? []);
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
    answers = qs.map((_, i) => ({ value: "", picks: [], fills: [], ...saved[i], sure: typeof saved[i]?.sure === "number" ? saved[i].sure : 50 }));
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
    if (q.type === "multi") return a.picks.join("\n");
    if (q.type === "blanks") { if (!a.fills.some(f => f.trim())) return ""; let k = 0; return q.text.replace(/\[\[[^\]]*\]\]/g, () => `«${a.fills[k++]?.trim() || "…"}»`); }
    return a.value.trim();
  }
  /** Every gap of a fill-in-the-blanks question counts: some filled is "partly answered", not answered. */
  const gapsOf = (q: Q) => q.type === "blanks" ? (q.text.match(/\[\[[^\]]*\]\]/g) ?? []).length : 0;
  function stateOf(q: Q, a: A | undefined): { done: boolean; partial: boolean; word: string } {
    if (!a || !answerText(q, a)) return { done: false, partial: false, word: "Not answered" };
    const filled = a.fills.filter(f => f.trim()).length, gaps = gapsOf(q);
    if (q.type === "blanks" && filled < gaps) return { done: false, partial: true, word: `Partly answered: ${filled} of ${gaps} gaps` };
    return { done: true, partial: false, word: "Answered" };
  }
  const states = $derived(qs.map((q, i) => stateOf(q, answers[i])));
  const answered = $derived(states.filter(s => s.done).length);
  const left = $derived(qs.length - answered);

  let at = $state(0), reviewing = $state(false), confirmEmpty = $state(false);
  let focusTarget: HTMLElement | undefined = $state();
  async function go(i: number) {
    at = Math.max(0, Math.min(qs.length - 1, i)); reviewing = false; confirmEmpty = false;
    await tick(); focusTarget?.focus();
  }
  async function review() { reviewing = true; await tick(); focusTarget?.focus(); }
  const next = () => (at < qs.length - 1 ? go(at + 1) : review());

  function submit() {
    if (waiting) return;
    if (left && !confirmEmpty) { confirmEmpty = true; return; }
    // A partly filled passage is sent as it is: its empty gaps are read as "…".
    const out = qs.map((q, i) => { const t = answerText(q, answers[i]!); return t ? `${t}\n\n[confidence: ${answers[i]!.sure}%]` : null; });
    const value = JSON.stringify({ answers: out });
    if (identity) void assessmentDelivery.submit(d.id, identity, value);
    else store.answer(d, { value });
  }
  const HINT: Record<Q["type"], string> = { mcq: "Pick one", multi: "Select all that apply", blanks: "Fill in the blanks", open: "Write your answer" };
  const mark = (s: { done: boolean; partial: boolean }) => s.done ? "✓" : s.partial ? "◐" : "";
  const excerpt = (t: string) => t.length > 140 ? `${t.slice(0, 140)}…` : t;
  const q = $derived(qs[at]);
  const a = $derived(answers[at]);
</script>

<div class="dock card form" role="dialog" aria-label={heading} tabindex="-1">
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

  <div class="content" inert={waiting}>
    {#if reviewing}
      <h3 class="qhead" tabindex="-1" bind:this={focusTarget}>Review your answers</h3>
      <p class="tiny muted">Nothing is marked until you submit. Edit any question first.</p>
      <ol class="review-list">
        {#each qs as rq, i}
          <li class:done={states[i]!.done}>
            <span class="num" aria-hidden="true">{i + 1}</span>
            <div class="rbody">
              <div class="rq"><Md text={excerpt(rq.question)} inline /></div>
              <div class="tiny"><strong>{states[i]!.word}</strong>{#if answers[i] && answerText(rq, answers[i]!)}{" · "}{excerpt(answerText(rq, answers[i]!).replace(/\n/g, "; "))} · {answers[i]!.sure}% sure{/if}</div>
            </div>
            <button type="button" class="quiet small" aria-label="Edit question {i + 1}" onclick={() => go(i)}>Edit</button>
          </li>
        {/each}
      </ol>
    {:else if q && a}
      <div class="qhead" tabindex="-1" bind:this={focusTarget}>
        <span class="tiny muted">Question {at + 1} of {qs.length} · {HINT[q.type]}</span>
        <div class="qt"><Md text={q.question} /></div>
      </div>
      {#if q.type === "mcq"}
        <fieldset class="opts">
          <legend class="sr-only">Question {at + 1}</legend>
          {#each [...q.options, "I don't know"] as o, k}
            <label class="opt" class:idk={k === q.options.length}>
              <input type="radio" name="{d.id}-q{at}" value={o} bind:group={a.value} />
              <span class="key" aria-hidden="true">{k === q.options.length ? "?" : String.fromCharCode(65 + k)}</span><Md text={o} inline />
            </label>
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
      {:else}
        {#key at}<AnswerBox bind:value={a.value} rows={4} label="Answer to question {at + 1}" placeholder="Your answer (leave empty if you don't know)" onsend={next} />{/key}
      {/if}
      {#if states[at]!.done || states[at]!.partial}<Confidence bind:value={a.sure} />{/if}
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
      <button class="quiet small" disabled={waiting} onclick={() => store.answer(d, { cancelled: true })}>Cancel assessment</button>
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
  {#if reviewing && confirmEmpty && left}<p class="tiny warn" role="alert">{left} not fully answered. Empty answers count as “don't know”.</p>{/if}
</div>

<style>
  .form { display: grid; gap: .8rem; border: 1.5px solid var(--ink); border-top: 4px solid var(--accent); box-shadow: 4px 4px 0 var(--sun); border-radius: var(--r); margin: .5rem 0 .8rem; padding: 1rem 1.1rem; }
  .eyebrow { font-size: .72rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  .count { font-variant-numeric: tabular-nums; color: var(--muted); }
  .spacer { flex: 1; }
  .nav ol { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .3rem; }
  .step { position: relative; min-width: 2.2rem; height: 2.2rem; justify-content: center; padding: 0 .5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .step.done { border-color: var(--accent); background: var(--accent-soft); }
  .step.partial { border-style: dashed; border-color: var(--sun); }
  .step[aria-current="step"] { border: 2px solid var(--ink); }
  .step.review { font-weight: 600; }
  .mark { position: absolute; top: -.45rem; right: -.35rem; font-size: .7rem; line-height: 1; }
  .content { display: grid; gap: .6rem; min-width: 0; }
  .qhead { display: grid; gap: .25rem; }
  .qhead:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: var(--r); }
  h3.qhead { margin: 0; font: 600 1rem var(--display); }
  .qt { font-weight: 600; line-height: 1.5; }
  .qt :global(p) { margin: 0 0 .35rem; }
  .qt :global(blockquote) { margin: .3rem 0; padding: .3rem .7rem; border-left: 3px solid var(--accent); background: var(--accent-soft); font-weight: 500; }
  .qt :global(ol), .qt :global(ul) { margin: .2rem 0; padding-left: 1.3rem; font-weight: 500; }
  .opts { display: grid; gap: .35rem; margin: 0; padding: 0; border: 0; min-width: 0; }
  .opt { display: flex; align-items: center; gap: .6rem; padding: .45rem .65rem; border: 1px solid var(--line); border-radius: var(--r); cursor: pointer; }
  .opt:has(input:checked) { border-color: var(--ink); background: var(--accent-soft); box-shadow: inset 4px 0 0 var(--accent); }
  .opt:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
  .opt input { flex: none; margin: 0; accent-color: var(--accent); width: 1.05rem; height: 1.05rem; }
  .opt.idk { color: var(--muted); }
  .key { flex: none; width: 1.4rem; text-align: center; font-size: .75rem; font-weight: 700; color: var(--muted); }
  .review-list { list-style: none; margin: 0; padding: 0; display: grid; gap: .4rem; max-height: 22rem; overflow: auto; }
  .review-list li { display: flex; align-items: flex-start; gap: .6rem; padding: .5rem .65rem; border: 1px solid var(--line); border-radius: var(--r); }
  .review-list li.done { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .num { flex: none; width: 1.6rem; height: 1.6rem; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: .8rem; border: 1.5px solid var(--ink); }
  .rbody { flex: 1; min-width: 0; display: grid; gap: .15rem; overflow-wrap: anywhere; }
  .rq { font-weight: 600; }
  footer { gap: .5rem; flex-wrap: wrap; }
  .warn { margin: 0; color: var(--ink); border-left: 3px solid var(--sun); padding-left: .5rem; }
</style>
