<script lang="ts">
  // Pi extension dialogs (select / confirm / input / editor). A tutor question (quiz, open question, activity,
  // teach-back, lesson check) shows as a card inside the reply that asked it (Message.svelte), so the chat goes on
  // around it and the learner starts it when ready. Other dialogs (intake, your own extensions) dock above the composer.
  import { store, type Dialog } from "../lib/store.svelte.ts";
  import { browser } from "../lib/browser.svelte.ts";
  import Md from "./Md.svelte";
  import Ink from "./Ink.svelte";
  import AnswerBox from "./AnswerBox.svelte";
  import QuestionForm from "./QuestionForm.svelte";
  import Confidence from "./Confidence.svelte";
  import { pickFiles, toBase64 } from "../lib/os.ts";

  let { d }: { d: Dialog } = $props();
  let value = $state("");
  let pick = $state(0);
  let root: HTMLElement | undefined = $state();
  // A tutor question's answer works like a message: scratch work, files, pasted or handwritten images.
  let scratch = $state(""), showScratch = $state(false), inking = $state(false), confidence = $state(50);
  // A question set (activities.ts askForm): every question on one card.
  const formHead = $derived((d.method === "input" || d.method === "editor") && d.title.startsWith("Sage form\n") ? d.title.slice(10) : "");
  let files = $state<string[]>([]);
  let images = $state<{ data: string; mimeType: string; url: string }[]>([]);

  const start = () => { if (!store.sideBusy) store.startQuestion(d); };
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
    void d.held; value = formHead ? "" : d.prefill ?? ""; pick = 0; confidence = 50;
    scratch = ""; showScratch = false; inking = false; files = []; images = [];
    // A held card never takes the focus: the learner may be typing to Sage.
    if (!d.held) queueMicrotask(() => (root?.querySelector("textarea, input, button.opt, button.primary") as HTMLElement | null)?.focus());
  });

  const done = (v: Parameters<typeof store.answer>[1]) => store.answer(d, v);
  let ink: { png: () => Promise<Blob | null> } | undefined = $state();
  // One text, as the tutor reads it: images go inline and the tutor saves them as files (activities.ts saveImages).
  // A drawing still open on the pad goes too.
  async function send() {
    const drawn = inking ? await ink?.png() : null;
    if (drawn) await addBlob(drawn);
    const text = [value.trim(), scratch.trim() && `Scratch work:\n${scratch.trim()}`].filter(Boolean).join("\n\n");
    const sure = d.ask && text ? `\n\n[confidence: ${confidence}%]` : ""; // read by activities.ts startAttempt
    if (d.tool) store.sent[d.tool] = { text, images: images.map(i => i.url), files: [...files] };
    done({ value: [text, ...files.map(f => `[attached file: ${f}]`), ...images.map(i => `[image: data:${i.mimeType};base64,${i.data}]`)].filter(Boolean).join("\n\n") + sure });
  }
  async function addBlob(b: Blob) {
    if (b.type.startsWith("image/")) images.push({ data: await toBase64(b), mimeType: b.type, url: URL.createObjectURL(b) });
  }
  function paste(e: ClipboardEvent) {
    const imgs = [...(e.clipboardData?.items ?? [])].filter(i => i.type.startsWith("image/")).map(i => i.getAsFile()).filter((f): f is File => !!f);
    if (d.ask && imgs.length) { e.preventDefault(); imgs.forEach(addBlob); }
  }
  // Files dropped on the card (Composer routes the desktop app's drops here).
  $effect(() => {
    if (!root) return;
    const on = (e: Event) => files.push(...(e as CustomEvent<string[]>).detail.filter(p => !files.includes(p)));
    root.addEventListener("sagedrop", on);
    return () => root?.removeEventListener("sagedrop", on);
  });
  function keys(e: KeyboardEvent) {
    if (inking) return; // the handwriting pad has its own keys (Esc closes it, not the question)
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done({ cancelled: true }); return; }
    if (d.method === "select" && options.length) {
      const n = options.length;
      if (e.key === "ArrowDown") { e.preventDefault(); pick = (pick + 1) % n; }
      else if (e.key === "ArrowUp") { e.preventDefault(); pick = (pick - 1 + n) % n; }
      else if (e.key === "Enter") { e.preventDefault(); done({ value: options[pick] }); }
      else if (e.key === "Backspace" && canBack) { e.preventDefault(); back(); }
      else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) { e.preventDefault(); done({ value: options[Number(e.key) - 1] }); }
      if (e.key.startsWith("Arrow")) (root?.querySelectorAll("button.opt")[pick] as HTMLElement | undefined)?.focus();
    }
  }
</script>

{#if d.held}
  <!-- The question waits in the reply until the learner starts it; meanwhile the message box talks to Sage. -->
  <div class="dock held card" bind:this={root} role="group" aria-label="Question waiting">
    <div class="eyebrow">{formHead ? "Question set" : d.page ? "Activity" : d.method === "select" ? `Question · ${options.length} choices` : "Question"}</div>
    <div class="peek"><Md text={formHead || title || "Sage has a question for you."} /></div>
    <div class="row">
      <span class="tiny muted">{store.sideBusy ? "Sage is answering you first." : "Read on or ask Sage first. Answer when ready."}</span>
      <span class="spacer"></span>
      <button class="quiet small" onclick={() => done({ cancelled: true })}>Skip</button>
      <button class="primary" disabled={store.sideBusy} onclick={start}>{formHead ? "Start question set" : d.page ? "Start activity" : "Start question"} →</button>
    </div>
  </div>
{:else if formHead}
  <QuestionForm {d} heading={formHead} />
{:else}
<div class="dock card" data-drop={d.ask ? "answer" : undefined} bind:this={root} onkeydown={keys} aria-label={title} role="dialog" tabindex="-1">
  {#if head}
    <div class="steps">
      <span class="eyebrow">{head[1]} · {head[2] ?? ""}{stepN} of {stepOf}</span>
      <span class="bar" aria-hidden="true">{#each { length: stepOf } as _, i}<i class:done={i < stepN}></i>{/each}</span>
    </div>
  {/if}
  {#if d.ask && !head}<div class="eyebrow">{d.page ? "Activity" : "Question"}</div>{/if}
  {#if title}<div class="title"><Md text={title} /></div>{/if}
  {#if d.message}<div class="small"><Md text={d.message} /></div>{/if}

  {#if d.method === "select"}
    <div class="opts">
      {#each options as o, i}
        {@const s = split(o)}
        <button class="opt" class:on={i === pick} onclick={() => done({ value: o })} onfocus={() => (pick = i)}>
          <kbd>{i + 1}</kbd><span class="txt"><span class="label"><Md text={s.label} inline /></span>{#if s.hint}<span class="hint"><Md text={s.hint} inline /></span>{/if}</span>
        </button>
      {/each}
    </div>
  {:else if d.method === "confirm"}
    <div class="row"><button class="primary" onclick={() => done({ confirmed: true })}>Yes</button><button onclick={() => done({ confirmed: false })}>No</button></div>
  {:else if d.method === "input"}
    <form class="row" onsubmit={e => { e.preventDefault(); done({ value }); }}>
      <input bind:value placeholder={d.placeholder ?? ""} aria-label={title} style="flex:1" />
      <button class="primary">{head ? "Next →" : "OK"}</button>
    </form>
  {:else}
    {@const ctrlEnter = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }}
    {#if d.ask}
      <AnswerBox bind:value rows={4} label={title} onsend={send} onpaste={paste} />
      {#if d.ask}<Confidence bind:value={confidence} />{/if}
    {:else}
      <textarea rows={7} bind:value aria-label={d.title} onkeydown={ctrlEnter} onpaste={paste}></textarea>
    {/if}
    {#if d.ask}
      {#if showScratch}<textarea class="scratch" rows="5" bind:value={scratch} aria-label="Scratch work" placeholder="Scratch work: steps, rough sums, notes. Sage and the grader read it with your answer." onkeydown={ctrlEnter} onpaste={paste}></textarea>{/if}
      {#if images.length || files.length}
        <div class="row chips">
          {#each images as img, i}<span class="pic"><button class="chip" title="Show full size" onclick={() => (store.preview = img.url)}><img src={img.url} alt="Your work" /></button><button class="quiet x" title="Remove" aria-label="Remove image" onclick={() => images.splice(i, 1)}>✕</button></span>{/each}
          {#each files as f, i}<button class="chip tiny" title="Remove {f}" onclick={() => files.splice(i, 1)}>{f.split(/[\\/]/).pop()} ✕</button>{/each}
        </div>
      {/if}
      {#if inking}<Ink bind:this={ink} onattach={png => void addBlob(png)} onclose={() => (inking = false)} />{/if}
    {/if}
    <div class="row">
      {#if d.ask}
        <button class="quiet small" aria-pressed={showScratch} title="Show your working beside the answer" onclick={() => (showScratch = !showScratch)}>✎ Scratch work</button>
        <button class="quiet small icon" title="Attach files (or drag them onto this card; paste images with Ctrl+V)" aria-label="Attach files" onclick={async () => files.push(...await pickFiles())}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8-8a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3" /></svg></button>
        <button class="quiet small icon" title="Handwrite your working (pen, finger or mouse)" aria-label="Handwriting pad" aria-pressed={inking} onclick={() => (inking = !inking)}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></svg></button>
      {/if}
      <span class="spacer"></span>
      <button class="primary" onclick={send}>{d.ask ? "Submit answer" : "Send"} <kbd>Ctrl+Enter</kbd></button>
    </div>
  {/if}
  <div class="row tiny muted">
    {#if d.page}<button class="quiet tiny" onclick={() => browser.open(d.page!)}>Open the activity</button>{/if}
    {#if canBack}<button class="quiet tiny" onclick={back}>← Back</button>{/if}
    {#if d.ask}<span>You can still ask Sage in the message box.</span>{/if}
    <span class="spacer"></span><button class="quiet tiny" onclick={() => done({ cancelled: true })}>{head ? "Cancel" : "Skip"} <kbd>Esc</kbd></button></div>
</div>
{/if}

<style>
  .held { gap: .4rem; }
  .eyebrow { font-size: .72rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  .peek { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; font-family: var(--display); font-weight: 600; }
  .peek :global(p) { margin: 0; }
  .steps { display: flex; align-items: center; gap: .75rem; }
  .bar { display: flex; gap: .25rem; flex: 1; max-width: 12rem; margin-left: auto; }
  .bar i { flex: 1; height: 4px; border-radius: 2px; background: var(--line); transition: background .2s; }
  .bar i.done { background: var(--accent); }
  .txt { display: grid; gap: .1rem; }
  .hint { font-size: .82em; font-weight: 400; color: var(--muted); }
  @keyframes rise { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
  :global([data-reduced-motion]) .held { animation: none; }
  /* The question card: inked edge, a yellow print offset and a blue head rule, so a waiting question is unmissable. */
  .dock { display: grid; gap: .55rem; border: 1.5px solid var(--ink); border-top: 4px solid var(--accent); box-shadow: 4px 4px 0 var(--sun); border-radius: var(--r); animation: rise .18s ease-out; }
  .held { border: 1.5px solid var(--ink); box-shadow: 4px 4px 0 var(--sun); border-radius: var(--r); }
  .title { font-weight: 600; font-family: var(--display); font-size: 1.05rem; letter-spacing: .005em; }
  .dock { margin: .5rem 0 .8rem; }
  .title :global(p) { margin: 0; }
  .opts { display: grid; gap: .35rem; }
  .opt { justify-content: flex-start; text-align: left; font-weight: 500; width: 100%; gap: .65rem; padding: .5rem .7rem; }
  .opt kbd { min-width: 1.5rem; text-align: center; font-family: var(--display); }
  .opt.on { border-color: var(--ink); background: var(--accent-soft); box-shadow: inset 4px 0 0 var(--accent); }
  .scratch { font-family: var(--mono, ui-monospace, monospace); font-size: .9em; background: repeating-linear-gradient(transparent 0 1.45em, color-mix(in srgb, var(--line) 70%, transparent) 1.45em calc(1.45em + 1px)); line-height: 1.45em; }
  .icon { width: 2rem; height: 2rem; justify-content: center; padding: 0; color: var(--muted); }
  [aria-pressed="true"] { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
  .chips { gap: .35rem; flex-wrap: wrap; }
  .chip { padding: .15rem .4rem; font-weight: 500; }
  .chip img { height: 2.5rem; border-radius: .2rem; }
  .pic { position: relative; display: inline-flex; }
  .pic .x { position: absolute; top: -.45rem; right: -.45rem; width: 1.2rem; height: 1.2rem; padding: 0; justify-content: center; border-radius: 50%; font-size: .65rem; background: var(--ink); color: var(--surface); opacity: 0; transition: opacity .12s; }
  .pic:hover .x, .pic .x:focus-visible { opacity: 1; }
  .opt.on kbd { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }
</style>
