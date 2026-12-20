<script lang="ts">
  // A tutor question in the reply that asked it (Message.svelte → Dock): the prompt, then the inputs the tutor asked
  // for (apps/sage/answer-fields.ts: f(1,4) = [ ], a point, a choice, a formula) or one answer box, a work area for
  // steps, files and handwriting, how sure the learner is, and Submit. It all reaches the tutor as one text answer.
  import { onDestroy, untrack } from "svelte";
  import { store, type Dialog } from "../lib/store.svelte.ts";
  import Md from "./Md.svelte";
  import Ink from "./Ink.svelte";
  import AnswerBox from "./AnswerBox.svelte";
  import AnswerFields from "./AnswerFields.svelte";
  import Confidence from "./Confidence.svelte";
  import SpeakButton from "./SpeakButton.svelte";
  import StudyPractice from "./StudyPractice.svelte";
  import ActivityFrame from "./ActivityFrame.svelte";
  import StudyWidget from "./StudyWidget.svelte";
  import QuestionPicture from "./QuestionPicture.svelte";
  import { answerable, readStudyWidget } from "../../../sage/study-widgets.ts";
  import { activityPractice, IDK, REVISE } from "../../../sage/practice.ts";
  import { fieldsAnswer, readFields, reviewLabel } from "../../../sage/answer-fields.ts";
  import { pickFiles, toBase64 } from "../lib/os.ts";

  // spec: the question tool's own arguments (question, fields, work); tool: its name.
  let { d, spec, tool = "" }: { d: Dialog; spec?: Record<string, unknown>; tool?: string } = $props();
  const fields = $derived(readFields(spec));
  const KIND: Record<string, [string, string]> = {
    lesson_check: ["Quick check", "Not graded"], ask_question: ["Question", "Graded"], teach_back: ["Teach it back", "Graded"], activity: ["Activity", "Graded"],
  };
  const kind = $derived(KIND[tool] ?? [d.page ? "Activity" : "Question", ""]);
  // An activity runs in the card: a template as native controls (practice.ts), code or the tutor's own HTML as a page.
  const practice = $derived(tool === "activity" && d.tool ? activityPractice(d.tool, spec) : undefined);
  // A question can carry a live widget (answer-fields.ts widget) to explore before answering.
  const widget = $derived(spec?.widget && typeof spec.widget === "object" && d.tool ? readStudyWidget({ ...spec.widget, version: 1, id: `q:${d.tool}` }) : undefined);
  // A practice widget (ledger, tree, recall, steps) is the answer box: its work is the answer (study-widgets.ts answerable).
  const answering = $derived(!!widget && answerable(widget));
  let widgetText = $state(""), widgetStarted = $state(false);
  const framed = $derived(tool === "activity" && !practice && typeof d.page?.file === "string");
  let practiceText = $state(""), started = $state(false), revising = $state(false), change = $state("");
  function revise(e: SubmitEvent) {
    e.preventDefault();
    if (change.trim()) done({ value: REVISE + change.trim() });
  }
  const prompt = $derived(typeof spec?.question === "string" && spec.question.trim() ? spec.question : d.title);
  // A question on an earlier topic says so, from its review_node (the host's number, not the tutor's wording).
  const review = $derived(reviewLabel(store.lesson?.lesson?.nodes, store.lesson?.lesson?.current, spec?.review_node));

  let root: HTMLElement | undefined = $state();
  let value = $state(""), values = $state<string[][]>([]), work = $state(""), showWork = $state(false), inking = $state(false), confidence = $state(80);
  const filled = $derived(values.filter(v => v.some(x => x?.trim())).length);
  let files = $state<string[]>([]);
  let images = $state<{ data: string; mimeType: string; url: string }[]>([]);
  let imageGeneration = 0;
  $effect.pre(() => { // before the first render: the fields bind to values[i]
    void d.held; value = d.prefill ?? ""; values = fields.map(() => []); work = ""; showWork = spec?.work === true;
    inking = false; confidence = 80; files = []; untrack(clearImages);
    // A held card never takes the focus: the learner may be typing to Sage.
    if (!d.held) queueMicrotask(() => (root?.querySelector("input, textarea, .cm-content, button.choice") as HTMLElement | null)?.focus());
  });

  const done = (v: Parameters<typeof store.answer>[1]) => store.answer(d, v);
  let ink: { png: () => Promise<Blob | null> } | undefined = $state();
  // One text, as the tutor reads it: images go inline and the tutor saves them as files (activities.ts saveImages).
  // A drawing still open on the pad goes too.
  async function send() {
    const drawn = inking ? await ink?.png() : null;
    if (drawn) await addBlob(drawn);
    const answer = practice ? (started ? practiceText : "") : [fields.length ? fieldsAnswer(fields, values) : answering ? "" : value.trim(), answering && widgetStarted ? widgetText : ""].filter(Boolean).join("\n\n");
    const text = [answer, work.trim() && `Work:\n${work.trim()}`].filter(Boolean).join("\n\n");
    const sure = text ? `\n\n[confidence: ${confidence}%]` : ""; // read by activities.ts startAttempt
    const valueToSend = [text, ...files.map(f => `[attached file: ${f}]`), ...images.map(i => `[image: data:${i.mimeType};base64,${i.data}]`)].filter(Boolean).join("\n\n") + sure;
    if (d.tool) {
      // The sent reply now owns the previews.
      store.sent[d.tool] = { text, images: images.map(i => i.url), files: [...files] };
      images = [];
    }
    done({ value: valueToSend });
  }
  function releaseImage(url: string) {
    if (store.preview === url) store.preview = null;
    URL.revokeObjectURL(url);
  }
  function clearImages() {
    imageGeneration++;
    for (const image of $state.snapshot(images)) releaseImage(image.url);
    images = [];
  }
  onDestroy(clearImages);
  function removeImage(i: number) {
    const [image] = images.splice(i, 1);
    if (image) releaseImage(image.url);
  }
  async function addBlob(b: Blob) {
    if (!b.type.startsWith("image/")) return;
    const generation = imageGeneration, data = await toBase64(b);
    if (generation === imageGeneration) images.push({ data, mimeType: b.type, url: URL.createObjectURL(b) });
  }
  function paste(e: ClipboardEvent) {
    const imgs = [...(e.clipboardData?.items ?? [])].filter(i => i.type.startsWith("image/")).map(i => i.getAsFile()).filter((f): f is File => !!f);
    if (imgs.length) { e.preventDefault(); imgs.forEach(addBlob); }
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
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done({ cancelled: true }); }
    else if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.defaultPrevented) { e.preventDefault(); void send(); } // the answer box sends its own
  }
</script>

<div class="qcard" data-drop="answer" bind:this={root} onkeydown={keys} aria-label={kind[0]} role="dialog" tabindex="-1">
  <header class="top">
    <span class="icon-tile" aria-hidden="true">
      {#if tool === "lesson_check"}<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.7 2.7L16 9.8" /></svg>
      {:else if tool === "teach_back"}<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v10H9l-5 4z" /></svg>
      {:else}<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6" /><path d="M12 17h.01" /></svg>{/if}
    </span>
    <div class="titles">
      <span class="kind">{kind[0]}</span>
      <span class="note">{[review, kind[1], fields.length > 1 ? `${fields.length} parts` : ""].filter(Boolean).join(" · ")}</span>
    </div>
    <span class="spacer"></span>
    <SpeakButton text={[prompt, ...fields.map(f => f.label ?? "")].filter(Boolean).join("\n")} />
    <button type="button" class="quiet small skip" title="Skip (Esc): you'd rather not do this one. Sage moves on and won't ask it again." onclick={() => done({ cancelled: true })}>Skip</button>
  </header>

  <div class="prompt"><Md text={prompt} /></div>

  <QuestionPicture picture={spec?.picture} />
  {#if widget}<div class="qwidget"><StudyWidget descriptor={widget} graded={answering} bind:text={widgetText} bind:started={widgetStarted} /></div>{/if}

  {#if practice}
    {#key practice.id}<StudyPractice p={practice} bind:text={practiceText} bind:started />{/key}
  {:else if framed}
    <ActivityFrame {d} />
  {:else if fields.length}
    <AnswerFields {fields} bind:values />
  {:else if !answering}
    <AnswerBox bind:value rows={3} label={prompt} onsend={send} onpaste={paste} />
  {/if}

  {#if tool === "activity"}
    <div class="change">
      <button type="button" class="quiet small" aria-expanded={revising} onclick={() => (revising = !revising)}>Ask for a change</button>
      {#if revising}
        <form class="row" onsubmit={revise}>
          <input bind:value={change} maxlength="500" aria-label="What should change in this activity?" placeholder="For example: harder, fewer items, about photosynthesis" />
          <button class="small" disabled={!change.trim()}>Send request</button>
        </form>
      {/if}
    </div>
  {/if}

  {#if !framed}
  <section class="work" class:open={showWork}>
    <div class="workbar">
      <button type="button" class="quiet small" aria-expanded={showWork} onclick={() => (showWork = !showWork)}>✎ Show work</button>
      <span class="spacer"></span>
      <button type="button" class="quiet icon" title="Attach files (or drag them onto this card; paste images with Ctrl+V)" aria-label="Attach files" onclick={async () => files.push(...await pickFiles())}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8-8a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3" /></svg></button>
      <button type="button" class="quiet icon" title="Handwrite your working (pen, finger or mouse)" aria-label="Handwriting pad" aria-pressed={inking} onclick={() => (inking = !inking)}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></svg></button>
    </div>
    {#if showWork}<textarea class="scratch" rows="5" bind:value={work} aria-label="Your work" placeholder="Steps, rough sums, notes. Sage and the grader read them with your answer." onpaste={paste}></textarea>{/if}
    {#if images.length || files.length}
      <div class="chips">
        {#each images as img, i}<span class="pic"><button type="button" class="chip" title="Show full size" onclick={() => (store.preview = img.url)}><img src={img.url} alt="Your work" /></button><button type="button" class="quiet x" title="Remove" aria-label="Remove image" onclick={() => removeImage(i)}>✕</button></span>{/each}
        {#each files as f, i}<button type="button" class="chip tiny" title="Remove {f}" onclick={() => files.splice(i, 1)}>{f.split(/[\\/]/).pop()} ✕</button>{/each}
      </div>
    {/if}
    {#if inking}<Ink bind:this={ink} onattach={png => void addBlob(png)} onclose={() => (inking = false)} />{/if}
  </section>
  {/if}

  {#if framed}<p class="tiny muted">The activity's own Submit button sends your answer.</p>{:else}
  <footer class="foot">
    <Confidence bind:value={confidence} />
    <div class="send">
      {#if fields.length > 1}<span class="count" aria-live="polite">{filled} of {fields.length} answered</span>{/if}
      <!-- Not Skip: "I don't know" asks Sage to teach it (apps/sage/activities.ts noAnswer); Skip only moves on. -->
      <button type="button" class="quiet idk" title="Sage explains it, then asks a new question on it" onclick={() => done({ value: IDK })}>I don't know</button>
      <button type="button" class="primary submit" title="Ctrl+Enter" onclick={send}>Submit answer <span aria-hidden="true">→</span></button>
    </div>
  </footer>
  {/if}
</div>

<style>
  /* A question stands apart from the lesson and its demos with an accent edge and icon tile. */
  @keyframes qrise { from { opacity: 0; transform: translateY(8px) scale(.99); } }
  /* A thin accent gradient along the top marks the card the learner acts on. */
  .qcard { position: relative; overflow: hidden; animation: qrise .35s var(--ease) both; }
  .qcard::before { content: ""; position: absolute; inset: 0 0 auto; height: 2px; background: var(--brand, var(--accent)); opacity: .85; }
  .qcard { display: grid; gap: 1rem; margin: .8rem 0 1.2rem; padding: 1.15rem 1.3rem 1.1rem; border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line)); border-radius: calc(var(--r) * 2);
    background: var(--surface); animation: rise .2s ease-out; }
  @keyframes rise { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
  :global([data-reduced-motion]) .qcard { animation: none; }
  .top { display: flex; align-items: center; gap: .7rem; }
  .icon-tile { display: grid; place-items: center; width: 2.2rem; height: 2.2rem; flex: none; border-radius: calc(var(--r) * 1.2); background: var(--accent-soft); color: var(--accent); }
  .titles { display: grid; line-height: 1.25; }
  .kind { font: 600 .98rem var(--display, inherit); color: var(--ink); }
  .note { font-size: .8rem; color: var(--muted); }
  .note:empty { display: none; }
  .skip { color: var(--muted); }
  .skip:hover { color: var(--ink); }
  .spacer { flex: 1; }
  .prompt { font-size: 1.06rem; line-height: 1.65; }
  .prompt :global(p) { margin: 0 0 .4rem; }
  .prompt :global(p:last-child) { margin-bottom: 0; }
  .prompt :global(strong) { font-weight: 600; }
  .prompt :global(ol), .prompt :global(ul) { margin: .3rem 0; padding-left: 1.4rem; }
  .work { display: grid; gap: .45rem; }
  .workbar { display: flex; align-items: center; gap: .15rem; }
  .workbar button { color: var(--muted); border-radius: 999px; }
  .workbar button:hover, [aria-expanded="true"], [aria-pressed="true"] { color: var(--ink); }
  .icon { width: 2rem; height: 2rem; padding: 0; justify-content: center; }
  [aria-pressed="true"] { background: color-mix(in srgb, var(--ink) 9%, transparent); }
  .scratch { width: 100%; font-family: var(--mono, ui-monospace, monospace); font-size: .9em; line-height: 1.6em; border: 1px dashed color-mix(in srgb, var(--ink) 18%, var(--line)); border-radius: calc(var(--r) * 1.3); padding: .6rem .8rem;
    background: repeating-linear-gradient(transparent 0 1.6em, color-mix(in srgb, var(--line) 45%, transparent) 1.6em calc(1.6em + 1px)) color-mix(in srgb, var(--ink) 2.5%, var(--surface)); background-attachment: local; resize: vertical; }
  .scratch:focus { outline: none; border-style: solid; border-color: var(--accent); }
  .chips { display: flex; gap: .35rem; flex-wrap: wrap; }
  .chip { padding: .15rem .4rem; font-weight: 500; }
  .chip img { height: 2.5rem; border-radius: .2rem; }
  .pic { position: relative; display: inline-flex; }
  .pic .x { position: absolute; top: -.45rem; right: -.45rem; width: 1.2rem; height: 1.2rem; padding: 0; justify-content: center; border-radius: 50%; font-size: .65rem; background: var(--ink); color: var(--surface); opacity: 0; transition: opacity .12s; }
  .pic:hover .x, .pic .x:focus-visible { opacity: 1; }
  .foot { display: flex; align-items: center; justify-content: space-between; gap: .6rem 1rem; flex-wrap: wrap; padding-top: .85rem; border-top: 1px solid var(--line); }
  .send { display: flex; align-items: center; gap: .7rem; margin-left: auto; }
  .count { font-size: .8rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .qwidget :global(.example) { margin: 0; }
  .change { display: grid; gap: .4rem; justify-items: start; }
  .change .row { display: flex; gap: .5rem; width: 100%; }
  .change input { flex: 1; min-width: 10rem; }
  .submit { padding-inline: 1.1rem; border-radius: 999px; font-weight: 600; }
  .idk { padding-inline: .9rem; border-radius: 999px; font-size: .85rem; }
</style>
