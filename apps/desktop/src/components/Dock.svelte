<script lang="ts">
  // Pi extension dialogs (select / confirm / input / editor). A tutor question (quiz, open question, activity,
  // teach-back, lesson check) shows as a card inside the reply that asked it (Message.svelte), so the chat goes on
  // around it and the learner starts it when ready. A written answer is a QuestionCard; a question set a QuestionForm.
  // Other dialogs (intake, your own extensions) dock above the composer.
  import { store, type Dialog } from "../lib/store.svelte.ts";
  import Md from "./Md.svelte";
  import QuestionForm from "./QuestionForm.svelte";
  import QuestionCard from "./QuestionCard.svelte";
  import SpeakButton from "./SpeakButton.svelte";
  import QuestionPicture from "./QuestionPicture.svelte";
  // Spoken form of a question with its choices: "1. …, 2. …".
  const spoken = (q: string, opts: string[]) => [q, ...opts.map((o, i) => `${i + 1}. ${o.split(/\s{2}·\s{2}/)[0]}`)].join("\n");

  // spec / tool: the asking tool call's arguments and name, for a tutor question (QuestionCard).
  let { d, spec, tool }: { d: Dialog; spec?: Record<string, unknown>; tool?: string } = $props();
  let value = $state("");
  let pick = $state(0);
  // Multiple choice: the learner can strike out options they ruled out (the ✕ beside each, or right-click). A struck
  // option stays readable and can be restored; it is not sent anywhere.
  let struck = $state<number[]>([]);
  const quizzing = $derived(d.ask && d.method === "select" && tool !== "choose");
  const strike = (i: number) => (struck = struck.includes(i) ? struck.filter(k => k !== i) : [...struck, i]);
  let root: HTMLElement | undefined = $state();
  // A question set (activities.ts askForm): every question on one card.
  const formHead = $derived((d.method === "input" || d.method === "editor") && d.title.startsWith("Sage form\n") ? d.title.slice(10) : "");

  const start = () => store.startQuestion(d);
  // Numbered sequences: lesson intake (apps/sage/lesson.ts) "Cram  ·  step 2 of 5\nQuestion", where BACK goes one
  // step back, and the test-out quiz (activities.ts test_out) "Test-out · 2 of 5\nQuestion", which has no going back.
  const BACK = "← Back";
  const head = $derived(d.title.match(/^(.+?)\s+·\s+(step )?(\d+) of (\d+)\n([\s\S]*)$/));
  const stepN = $derived(head ? Number(head[3]) : 0), stepOf = $derived(head ? Number(head[4]) : 0);
  const title = $derived(head ? head[5]! : d.title);
  const canBack = $derived(!!head?.[2] && stepN > 1);
  const options = $derived((d.options ?? []).filter(o => o !== BACK));
  const back = () => done({ value: BACK });
  // An option "Label  ·  what it means" shows the meaning as a hint under the label.
  const split = (o: string) => { const [label, ...hint] = o.split(/\s{2}·\s{2}/); return { label: label!, hint: hint.join(" · ") }; };
  $effect(() => {
    // A tutor question starts with no option marked, so the first one never looks like the answer.
    void d.held; value = formHead ? "" : d.prefill ?? ""; pick = d.ask ? -1 : 0; struck = [];
    // A held card never takes the focus: the learner may be typing to Sage.
    if (!d.held) queueMicrotask(() => ((d.ask && d.method === "select" ? root : root?.querySelector("textarea, input, button.opt, button.primary")) as HTMLElement | null | undefined)?.focus());
  });

  const done = (v: Parameters<typeof store.answer>[1]) => store.answer(d, v);
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done({ cancelled: true }); return; }
    if (d.method === "select" && options.length) {
      const n = options.length;
      if (e.key === "ArrowDown") { e.preventDefault(); pick = (pick + 1) % n; }
      else if (e.key === "ArrowUp") { e.preventDefault(); pick = pick < 0 ? n - 1 : (pick - 1 + n) % n; }
      else if (e.key === "Enter" && pick >= 0) { e.preventDefault(); done({ value: options[pick] }); }
      else if (e.key === "Backspace" && canBack) { e.preventDefault(); back(); }
      else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) { e.preventDefault(); done({ value: options[Number(e.key) - 1] }); }
      if (e.key.startsWith("Arrow")) (root?.querySelectorAll("button.opt")[pick] as HTMLElement | undefined)?.focus();
    }
  }
  const ctrlEnter = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done({ value }); } };
</script>

{#if d.held}
  <!-- The question waits in the reply until the learner starts it; meanwhile the message box talks to Sage. -->
  <div class="dock held card" bind:this={root} role="group" aria-label="Question waiting">
    <div class="eyebrow">{formHead ? "Question set" : d.page ? "Activity" : d.method === "select" ? `Question · ${options.length} choices` : "Question"}</div>
    <div class="peek"><Md text={formHead || (typeof spec?.question === "string" ? spec.question : title) || "Sage has a question for you."} /></div>
    <div class="row">
      <span class="tiny muted">Answer when ready. Writing to Sage sets it aside.</span>
      <span class="spacer"></span>
      <SpeakButton text={spoken(formHead || (typeof spec?.question === "string" ? spec.question : title), d.method === "select" ? options : [])} />
      <button class="quiet small" onclick={() => done({ cancelled: true })}>Skip</button>
      <button class="primary" onclick={start}>{formHead ? "Start question set" : d.page ? "Start activity" : "Start question"} →</button>
    </div>
  </div>
{:else if formHead}
  <QuestionForm {d} heading={formHead} />
{:else if d.ask && d.method === "editor"}
  <QuestionCard {d} {spec} {tool} />
{:else}
<div class="dock card" bind:this={root} onkeydown={keys} aria-label={title} role="dialog" tabindex="-1">
  {#if head}
    <div class="steps">
      <span class="eyebrow">{head[1]} · {head[2] ?? ""}{stepN} of {stepOf}</span>
      <span class="bar" aria-hidden="true">{#each { length: stepOf } as _, i}<i class:done={i < stepN}></i>{/each}</span>
    </div>
  {/if}
  {#if d.ask && !head}<div class="row head"><span class="eyebrow">{d.page ? "Activity" : "Question"}</span><span class="spacer"></span><SpeakButton text={spoken(title, d.method === "select" ? options : [])} /><button class="quiet tiny" title="Skip (Esc)" onclick={() => done({ cancelled: true })}>Skip</button></div>{/if}
  {#if title}<div class="title"><Md text={title} /></div>{/if}
  {#if d.ask && spec?.picture}<QuestionPicture picture={spec.picture} />{/if}
  {#if d.message}<div class="small"><Md text={d.message} /></div>{/if}

  {#if d.method === "select"}
    <div class="opts">
      {#each options as o, i}
        {@const s = split(o)}
        {@const out = quizzing && struck.includes(i)}
        <div class="optrow" class:out>
          <button class="opt" class:on={i === pick} aria-describedby={out ? "struck-note" : undefined} onclick={() => (out ? strike(i) : done({ value: o }))} onfocus={() => (pick = i)}
            oncontextmenu={e => { if (quizzing) { e.preventDefault(); strike(i); } }}>
            <kbd>{i + 1}</kbd><span class="txt"><span class="label"><Md text={s.label} inline /></span>{#if s.hint}<span class="hint"><Md text={s.hint} inline /></span>{/if}</span>
          </button>
          {#if quizzing}<button type="button" class="quiet tiny strike" aria-pressed={out} title={out ? "Bring this option back" : "Rule this option out (or right-click it)"} aria-label="{out ? "Restore" : "Rule out"} option {i + 1}" onclick={() => strike(i)}>{out ? "↺" : "✕"}</button>{/if}
        </div>
      {/each}
    </div>
    {#if quizzing && struck.length}<p class="tiny muted" id="struck-note">Ruled out: click it again (or ↺) to bring it back.</p>{/if}
    {#if tool === "choose"}
      <!-- A choice is not a test: your own option is as good as a listed one. -->
      <form class="row" onsubmit={e => { e.preventDefault(); if (value.trim()) done({ value: value.trim() }); }}>
        <input bind:value placeholder="Or write your own…" aria-label="Your own option" style="flex:1" onkeydown={e => e.stopPropagation()} />
        <button class="primary" disabled={!value.trim()}>Send</button>
      </form>
    {/if}
  {:else if d.method === "confirm"}
    <div class="row"><button class="primary" onclick={() => done({ confirmed: true })}>Yes</button><button onclick={() => done({ confirmed: false })}>No</button></div>
  {:else if d.method === "input"}
    <form class="row" onsubmit={e => { e.preventDefault(); done({ value }); }}>
      <input bind:value placeholder={d.placeholder ?? ""} aria-label={title} style="flex:1" />
      <button class="primary">{head ? "Next →" : "OK"}</button>
    </form>
  {:else}
    <textarea rows={7} bind:value aria-label={d.title} onkeydown={ctrlEnter}></textarea>
    <div class="row"><span class="spacer"></span><button class="primary" onclick={() => done({ value })}>Send <kbd>Ctrl+Enter</kbd></button></div>
  {/if}
  {#if canBack || !d.ask || head}
  <div class="row tiny muted">
    {#if canBack}<button class="quiet tiny" onclick={back}>← Back</button>{/if}
    <span class="spacer"></span>{#if !d.ask || head}<button class="quiet tiny" onclick={() => done({ cancelled: true })}>{head ? "Cancel" : "Skip"} <kbd>Esc</kbd></button>{/if}</div>
  {/if}
</div>
{/if}

<style>
  .held { gap: .4rem; }
  .eyebrow { font: 400 .72rem var(--mono); color: var(--muted); }
  .peek { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; font-weight: 500; line-height: 1.55; }
  .peek :global(p) { margin: 0; }
  .steps { display: flex; align-items: center; gap: .75rem; }
  .bar { display: flex; gap: .25rem; flex: 1; max-width: 12rem; margin-left: auto; }
  .bar i { flex: 1; height: 4px; border-radius: 2px; background: var(--line); transition: background .2s; }
  .bar i.done { background: var(--accent); }
  .txt { display: grid; gap: .1rem; }
  .hint { font-size: .82em; font-weight: 400; color: var(--muted); }
  @keyframes rise { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
  :global([data-reduced-motion]) .held { animation: none; }
  /* One quiet surface (A2UI-style), an accent dot on the label; the question reads as body text. */
  .dock { display: grid; gap: .7rem; margin: .5rem 0 .8rem; padding: 1rem 1.1rem; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--lift); animation: rise .18s ease-out; }
  .eyebrow::before { content: ""; display: inline-block; width: .45rem; height: .45rem; margin-right: .45rem; border-radius: 50%; background: var(--accent); vertical-align: .05rem; }
  .head { gap: .5rem; }
  .title { font-weight: 500; font-size: 1rem; line-height: 1.6; }
  .title :global(strong) { font-weight: 650; }
  .title :global(p) { margin: 0; }
  .opts { display: grid; gap: .35rem; }
  .opt { justify-content: flex-start; text-align: left; font-weight: 500; width: 100%; gap: .65rem; padding: .55rem .75rem; border-radius: var(--r-md); }
  .opt kbd { min-width: 1.5rem; text-align: center; font-family: var(--display); }
  .opt.on { border-color: var(--accent); background: var(--accent-soft); }
  .optrow { display: flex; align-items: center; gap: .3rem; }
  .optrow .opt { flex: 1; min-width: 0; }
  .strike { flex: none; width: 2rem; height: 2rem; padding: 0; justify-content: center; color: var(--muted); opacity: .45; }
  .optrow:hover .strike, .strike:focus-visible, .optrow.out .strike { opacity: 1; }
  .optrow.out .opt { opacity: .45; }
  .optrow.out .opt .label { text-decoration: line-through; text-decoration-thickness: 1.5px; }
  .opt.on kbd { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }
</style>
