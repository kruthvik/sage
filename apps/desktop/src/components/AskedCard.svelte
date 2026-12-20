<script lang="ts">
  // A tutor question once it is over, as one card in the reply that asked it: the question, your answer, how it went
  // (graded, followed, set aside) and the answer key. The answer never shows as a separate chat bubble: it went back
  // through the question's tool, not as a message to Sage.
  import { store, textOf, type ToolRun } from "../lib/store.svelte.ts";
  import Md from "./Md.svelte";
  import QuestionPicture from "./QuestionPicture.svelte";

  let { t, id, label, walking, onwalk }: { t: ToolRun; id: string; label: string; walking: boolean; onwalk: () => void } = $props();
  const a = $derived(t.args ?? {});
  const out = $derived(textOf(t.result?.content));
  const verdict = $derived(t.result?.details?.verdict);
  const check = $derived(t.result?.details?.check as { followed: boolean; reason: string; answer: string } | undefined);
  const sent = $derived(store.sent[id]);
  // Older results carry the answer only in their text.
  const raw = $derived(sent?.text ?? check?.answer ?? verdict?.answer ?? out.match(/^Learner's answer: "([\s\S]*?)"\n/)?.[1] ?? "");
  const picked = $derived(t.name === "choose" ? out.match(/The learner chose: "([\s\S]*)"\./)?.[1] : undefined);
  const sure = $derived(raw.match(/\[confidence: (\d+)%\]/)?.[1]);
  const files = $derived(sent?.files ?? [...raw.matchAll(/^\[attached file: (.+)\]$/gm)].map(x => x[1]!));
  const answer = $derived(raw.replace(/\n*\[confidence: \d+%\]\s*$/, "").replace(/^\[(attached file|image): .+\]$/gm, "").trim());
  // Stopped, then answered when it was asked again (/sage-resume): the answer counts, not the stop.
  const aside = $derived(!!t.result?.isError && out.includes("Operation aborted") && !sent);
  const none = $derived(!aside && !answer && !picked);
  // Sent, not back yet: the same card, checking. Once Sage has stopped with no result (the reply was stopped, or the
  // app closed while it graded), it says so instead of "Checking…" for ever.
  const state = $derived(!t.result ? (store.busy ? { kind: "checking", text: "Checking…" } : { kind: "aside", text: "Not checked: Sage stopped" }) : aside ? { kind: "aside", text: "Set aside" }
    : verdict ? { kind: verdict.label, text: `${verdict.label === "correct" ? "Correct" : verdict.label === "partly" ? "Partly right" : "Not quite"} · ${verdict.score}/100` }
    : check ? { kind: check.followed ? "correct" : "wrong", text: check.followed ? "Following" : "Not yet" }
    : picked ? { kind: "done", text: "Chosen" } : none ? { kind: "aside", text: "No answer" } : { kind: "done", text: "Answered" });
  const why = $derived(verdict?.why ?? (check && !check.followed ? check.reason : ""));
</script>

<div class="asked card {state.kind}" role="group" aria-label="{label}: {state.text}">
  <div class="row head">
    <span class="eyebrow">{label}</span><span class="spacer"></span>
    <span class="state tiny">{state.kind === "correct" ? "✓ " : state.kind === "wrong" ? "✕ " : state.kind === "partly" ? "◐ " : ""}{state.text}</span>
  </div>
  <div class="q"><Md text={a.question ?? `Explain “${a.topic}”`} /></div>
  <QuestionPicture picture={a.picture} />
  {#if Array.isArray(a.options)}
    <!-- The right option shows only once the question was answered: a set-aside one is asked again later. -->
    {@const key = state.kind !== "aside"}
    <ol class="opts small">{#each a.options as o, i}<li class:picked={o === picked} class:right={key && i === a.correct}><Md text={o} inline />{#if key && i === a.correct} ✓{/if}</li>{/each}</ol>
  {/if}
  {#if answer}
    <div class="mine">
      <div class="tiny muted">{sure ? `Your answer · ${sure}% sure` : "Your answer"}</div>
      <Md text={answer} />
      {#if sent?.images.length}<div class="pics">{#each sent.images as src}<button class="thumb" title="Show full size" onclick={() => (store.preview = src)}><img {src} alt="Your work" /></button>{/each}</div>{/if}
      {#if files.length}<div class="tiny muted">Files: {files.map(f => f.split(/[\\/]/).pop()).join(", ")}</div>{/if}
    </div>
  {/if}
  {#if why}<div class="why small"><Md text={why} inline /></div>{/if}
  {#if t.result && !aside}
    <details class="key">
      <summary class="tiny muted">Answer key</summary>
      {#if a.expected}<div class="small"><Md text={a.expected} /></div>{/if}
      <button class="quiet tiny" class:on={walking} onclick={onwalk}>{walking && !store.prefs.boardView ? "Hide whiteboard" : "Walk me through it"}</button>
    </details>
  {/if}
</div>

<style>
  .asked { display: grid; gap: .6rem; margin: .5rem 0 .8rem; padding: .9rem 1.1rem; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); }
  .eyebrow { font: 400 .72rem var(--mono); color: var(--muted); }
  .eyebrow::before { content: ""; display: inline-block; width: .45rem; height: .45rem; margin-right: .45rem; border-radius: 50%; background: var(--c, var(--accent)); vertical-align: .05rem; }
  .correct { --c: var(--ok, #22c55e); } .partly { --c: var(--sun, #f59e0b); } .wrong { --c: var(--block, #ef4444); } .aside, .checking { --c: var(--muted); }
  .checking .eyebrow::before { animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .3; } }
  :global([data-reduced-motion]) .checking .eyebrow::before { animation: none; }
  .state { color: var(--c, var(--muted)); font-weight: 600; }
  .q { font-weight: 500; line-height: 1.6; }
  .q :global(p) { margin: 0 0 .35rem; } .q :global(p:last-child) { margin: 0; }
  .aside .q { color: var(--muted); }
  .opts { margin: 0; padding-left: 1.3rem; display: grid; gap: .15rem; }
  .opts .picked { font-weight: 650; } .opts .right { color: var(--ok, #22c55e); }
  .mine { display: grid; gap: .3rem; padding: .6rem .8rem; border-left: 2px solid var(--c, var(--accent)); background: var(--raised); border-radius: var(--r-md); }
  .mine :global(p) { margin: 0; }
  .why { color: var(--muted); }
  .pics { display: flex; gap: .4rem; flex-wrap: wrap; }
  .thumb img { max-height: 5rem; border-radius: var(--r-md); }
  .key summary { cursor: pointer; width: fit-content; }
  .key[open] { display: grid; gap: .4rem; }
</style>
