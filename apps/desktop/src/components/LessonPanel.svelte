<script lang="ts">
  import { tick } from "svelte";
  import { store } from "../lib/store.svelte.ts";
  import { openPath, pickFiles } from "../lib/os.ts";
  import { browser, previewFile, readsInApp as inApp } from "../lib/browser.svelte.ts";

  import PlanEditor from "./PlanEditor.svelte";
  import LessonGraph from "./LessonGraph.svelte";
  import { KINDS } from "../../../sage/resource-kinds.ts";
  import { THEMES } from "../../../sage/page-kit.ts";
  import { allThemes, pagePalette } from "../lib/themes.ts";

  let { section = "plan" }: { section?: "plan" | "sources" | "resources" } = $props();
  let editingPlan = $state(false);

  const WORD = { new: "not started", learning: "learning", short_term: "mastered (short term)", long_term: "mastered (long term)" } as const;
  const l = $derived(store.lesson?.lesson);
  const mastered = $derived(l ? l.nodes.filter((n: any) => n.level === "short_term" || n.level === "long_term").length : 0);
  // apps/sage/mastery.ts Method; a topic may differ from the lesson (set here, or by asking Sage in the chat).
  const METHOD: Record<string, string> = { teach: "Teach first", ptasd: "Pretest", drill: "Drill", cram: "Cram (exam only)", selfpaced: "Self-paced" };
  const PASS: Record<string, number> = { lenient: 70, normal: 80, strict: 90 };
  // examSoon (apps/sage/cram.ts): a learn or pretest lesson for an exam in days, which ends with the exit check.
  const kindName = $derived(l ? `${l.mode === "cram" ? "Cram" : l.method === "ptasd" ? "Pretest" : l.method === "drill" ? "Drill" : l.method === "selfpaced" ? "Self-paced" : "Learn"}${l.examSoon && l.mode !== "cram" ? " · exam soon" : ""}` : "");
  // The next review across this lesson's topics, for the one line on what reviews are for.
  const nextReview = $derived(l?.nodes.map((n: any) => n.due).filter(Boolean).sort()[0] as string | undefined);
  const dayText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const mixed = $derived(l ? new Set(l.nodes.map((n: any) => n.method)).size > 1 : false);
  // Progress: a mastered topic counts fully, a topic being learned counts half.
  const progress = $derived(l?.nodes.length ? Math.round(100 * l.nodes.reduce((t: number, n: any) => t + (n.level === "short_term" || n.level === "long_term" ? 1 : n.level === "learning" ? .5 : 0), 0) / l.nodes.length) : 0);
  const setNodeMethod = (i: number, m: string) => store.run(store.pi.call({ type: "prompt", message: `/sage-lesson-set ${JSON.stringify({ nodeMethod: { node: i + 1, method: m || null } })}` }));
  let askSrc = $state(""), findSrc = $state("");
  // Sources → search (apps/sage/sources.ts FIND_KINDS): what to look for, how hard, and the found ones left unticked.
  const FIND_KIND = [["web", "Web"], ["textbooks", "Textbooks"], ["papers", "Past papers"], ["academic", "Academic"]] as const;
  let findKind = $state<string>("web"), findDeep = $state(false), skipped = $state<string[]>([]);
  let adding = $state<"" | "web" | "text">(""), links = $state(""), pasted = $state({ name: "", body: "" });
  const found = $derived(store.lesson?.found ?? []);
  const picked = $derived(found.map(f => f.url).filter(u => !skipped.includes(u)));
  function find() {
    const q = findSrc.trim() || l?.topic;
    if (!q || store.lesson?.finding) return;
    skipped = [];
    void store.send(`/sage-find-sources ${JSON.stringify({ q, kind: findKind, deep: findDeep })}`);
  }
  // Files added outside Sage show up on their own: when the Sources tab opens, and when the window comes back into focus.
  $effect(() => { if (section === "sources") store.refreshSources(); });
  async function upload(dir?: string) { const paths = await pickFiles(dir); if (paths.length) await store.addSources(paths); }
  const sep = $derived(store.home.includes("\\") ? "\\" : "/");
  // A source opens in the study panel when the app can show it (PDF reader, Markdown reader, text, pictures, pages);
  // anything else (Word, slides…) opens in its own app.
  function openSource(name: string) {
    void previewFile(`${store.lesson?.sourcesPath}${sep}${name}`);
  }

  // Lesson settings: the intake choices, changeable mid-lesson (apps/sage lesson.ts sage-lesson-set validates them).
  let form = $state<{ strictness: string; level: string; longTerm: boolean; method: string; difficulty: string; goal: number; budget: number; pace: string; focus: string; exam: string; reviews: boolean; time: boolean } | null>(null);
  // The plan as a list, or as the concept map (apps/sage/graph.ts): topics, ideas, what needs what, and how sure Sage is.
  let planView = $state<"list" | "map">("list");
  const openForm = () => {
    form = { strictness: l.strictness ?? (l.mode === "cram" ? "strict" : "normal"), level: l.level, longTerm: !!l.longTerm, method: l.method ?? "teach", difficulty: l.difficulty ?? "standard", goal: l.goal ?? PASS[l.strictness ?? (l.mode === "cram" ? "strict" : "normal")] ?? 80,
      budget: l.budget ?? 0, pace: l.pace ?? "steady", focus: l.focus ?? "normal", exam: String(l.why ?? "").replace(/^Exam or test:?\s*/, ""), reviews: l.reviews !== "off", time: l.time !== "off" };
    // The form opens under the buttons: bring it into view.
    void tick().then(() => document.querySelector("form.settings")?.scrollIntoView({ block: "nearest", behavior: store.prefs.reducedMotion ? "auto" : "smooth" }));
  };
  // apps/sage/resource-kinds.ts: one list for the tutor and this panel. lesson: it runs in the lesson chat (a status line there, never a typed prompt).
  const GEN = Object.entries(KINDS).map(([type, k]) => ({ type, label: k.label, about: k.about, lesson: "lesson" in k }));
  // Kinds with a fixed form (no PDF, except flashcards). Slides still take a theme. Every other kind: Sage picks the form
  // that fits its goal, or the one the learner asks for (apps/sage/resource-prompts.ts; 2026-12-14: Page / Interactive /
  // PDF was confusing, so there is no format choice, only a PDF switch).
  const FIXED = ["flashcards", "recall", "slides", "audio", "practice", "braindump"];
  const FORM_NOTE = "Sage picks the form that fits: a poster to scan, a document to read, or a page that checks your answers. To get a certain one, say so in the box above.";
  // Page themes: the app's theme on screen (the default), the learner's own app themes, then the built-in page themes.
  // App and own themes go with their colours (apps/sage/side-chat.ts makeAsk), so Sage can draw any of them.
  const pageThemes = $derived.by(() => {
    void store.prefs.theme; // recomputed when the app theme changes
    const own = allThemes().filter(t => t.id.startsWith("user-") && t.tokens);
    return [{ id: "app", label: "App theme", palette: pagePalette() }, ...own.map(t => ({ id: t.id, label: t.label, palette: pagePalette(t) })),
      ...Object.keys(THEMES).map(t => ({ id: t, label: t[0]!.toUpperCase() + t.slice(1), palette: { colors: THEMES[t]!, dark: false } }))];
  });
  /** The theme options for /make: a built-in page theme by name, any other with its colours. */
  function themeOpts(id: string) {
    if (THEMES[id]) return { theme: id };
    const t = pageThemes.find(x => x.id === id) ?? pageThemes[0]!;
    const name = (t.id === "app" ? `app-${store.prefs.theme}` : t.id).toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 48);
    const p = t.id === "app" ? pagePalette() : t.palette; // read now: the app theme may have changed since this list was drawn
    return { theme: name, palette: p.colors, dark: p.dark };
  }
  const FILE_NOTE: Record<string, string> = { flashcards: "Also saved as an Anki deck (.apkg): open it to import the cards into Anki.", audio: "Open it and press Save audio for a .wav file, or Save video for a narrated slide video, to play anywhere." };
  // Custom: what to cover in the learner's own words, e.g. one subtopic (apps/sage/resources.ts MakeAsk about).
  const SCOPE = [["", "Whole lesson"], ["node", "This idea"], ["mistakes", "My mistakes"], ["sources", "My sources"], ["custom", "Custom"]] as const;
  const LENGTH = [["short", "Short"], ["", "Standard"], ["long", "Long"]] as const;
  const LEVEL = [["easier", "Easier"], ["", "Same"], ["harder", "Harder"]] as const;
  let gen = $state({ type: "cheatsheet", focus: "", scope: "", about: "", length: "", level: "", pdf: false, theme: "app" });
  const kind = $derived(GEN.find(g => g.type === gen.type)!);
  const pdfOk = $derived(!FIXED.includes(gen.type) || gen.type === "flashcards");
  const themed = $derived(gen.type === "slides" || !FIXED.includes(gen.type));
  const custom = $derived(gen.scope === "custom");
  function makeIt() {
    // No braces in about: /make reads its options from the last {…} (apps/sage/side-chat.ts parseMake).
    const focus = gen.focus.trim(), about = custom ? gen.about.replace(/[{}]/g, " ").trim() : "";
    if ((gen.type === "other" && !focus) || (custom && !about && !kind.lesson)) return;
    // A brain dump runs in the lesson itself (apps/sage/resources.ts sage-braindump): the chat shows a status line.
    if (kind.lesson) void store.send(`/sage-braindump ${focus}`.trim());
    // Everything else is made in a make tab of the side chat (apps/sage/side-chat.ts /make), beside the lesson.
    else {
      const opts = Object.fromEntries(Object.entries({ scope: custom ? "" : gen.scope, about, length: gen.length, level: gen.level, pdf: pdfOk && gen.pdf, ...(themed ? themeOpts(gen.theme) : {}) }).filter(([, v]) => v));
      void store.sideAsk(`/make ${gen.type} ${focus} ${Object.keys(opts).length ? JSON.stringify(opts) : ""}`.replace(/\s+/g, " ").trim());
      browser.active = "lesson"; browser.section = "chat";
    }
    gen.focus = ""; gen.about = "";
  }
  async function saveForm() {
    if (!form) return;
    await store.run(store.pi.call({ type: "prompt", message: `/sage-lesson-set ${JSON.stringify(form)}` }));
    form = null;
  }
  const dropRequest = (i: number) => store.run(store.pi.call({ type: "prompt", message: `/sage-lesson-set ${JSON.stringify({ requests: (l?.requests ?? []).filter((_: string, k: number) => k !== i) })}` }));
</script>

<svelte:window onfocus={() => { if (section === "sources") store.refreshSources(); }} />
<aside class="lesson" aria-label="Lesson" data-drop="sources">
  <section hidden={section !== "plan"} aria-label="Plan">
  {#if l}
    <div class="eyebrow">{kindName}{#if l.nodes.length} · topic {Math.min(l.current + 1, l.nodes.length)} of {l.nodes.length}{/if}</div>
    <h2>{l.topic}</h2>
    {#if l.planDraft}<p class="draft tiny">Draft plan. Press Edit plan to change it yourself, or tell Sage in the chat what to change, or that it looks good.</p>{/if}
    <!-- Mastery as a dot matrix: one dot per topic. Filled green = mastered, ring = learning, the current topic is blue. -->
    <div class="mastery" role="progressbar" aria-label="Lesson progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-valuetext="{mastered} of {l.nodes.length} topics mastered">
      <span class="count">{mastered} / {l.nodes.length} mastered</span>
      <span class="matrix" aria-hidden="true">{#each l.nodes as n, i}<i class={n.level} class:now={i === l.current} title={n.title}></i>{/each}</span>
    </div>
    <p class="meta">{l.strictness ?? (l.mode === "cram" ? "strict" : "normal")} mastery · {l.difficulty ?? "standard"}{#if l.pace && l.pace !== "steady"} · {l.pace} pace{/if} · {l.answered} answers</p>
    {#if l.clock}<p class="meta" title="Your time for this sitting, and Sage's estimate for the topics left. The pace is up to you (Settings).">{l.clock}</p>{/if}
    {#if l.target}<details class="more"><summary>What the exam tests</summary><p class="small">{l.target}</p></details>{/if}
    <!-- What you asked for that holds all lesson (apps/sage/context.ts): Sage sees this list with each of your messages. -->
    {#if l.requests?.length}
      <section class="requests" aria-label="Your requests for this lesson">
        <h3>Your requests <span class="tiny muted">Sage keeps to these all lesson</span></h3>
        <ul>{#each l.requests as r, i (r)}<li><span>{r}</span><button type="button" class="quiet x" title="Remove" aria-label="Remove request: {r}" onclick={() => dropRequest(i)}>✕</button></li>{/each}</ul>
      </section>
    {/if}

    {#if !editingPlan && l.graph}
      <div class="seg-row view-toggle" role="radiogroup" aria-label="Show the plan as">
        <button type="button" role="radio" aria-checked={planView === "list"} class:on={planView === "list"} onclick={() => (planView = "list")}>List</button>
        <button type="button" role="radio" aria-checked={planView === "map"} class:on={planView === "map"} onclick={() => (planView = "map")}>Map</button>
      </div>
    {/if}
    {#if editingPlan}<PlanEditor lesson={l} onclose={() => (editingPlan = false)} />{:else if planView === "map" && l.graph}
      <LessonGraph graph={l.graph} ongo={i => store.send("/sage-goto " + (i + 1))} />
    {:else}
    <ol class="nodes">
      {#each l.nodes as n, i}
        {@const now = i === l.current}
        <li class:now class:done={n.done} aria-current={now ? "step" : undefined}>
          <div class="node-row">
            <span class="dot {n.level}" aria-hidden="true"></span>
            <span class="t">{n.title}<span class="sr-only">, {WORD[n.level as keyof typeof WORD]}</span>{#if mixed || n.ownMethod}<span class="meth">{METHOD[n.method] ?? n.method}</span>{/if}</span>
            {#if !n.done && n.level !== "short_term" && n.level !== "long_term"}
              <button class="skip tiny quiet" title="I already know this: test out of it, or just skip it" onclick={() => store.send(`/skip ${i + 1}`)}>Skip</button>
            {/if}
          </div>
          {#if now && n.subtopics?.length}
            <ul class="subtopics" aria-label="Subtopics">{#each n.subtopics as s}<li>{s}</li>{/each}</ul>
          {/if}
          {#if now && n.gaps?.length}
            <ul class="gaps" aria-label="Still needed for this topic">{#each n.gaps as g}<li>{g}</li>{/each}</ul>
          {/if}
        </li>
      {/each}
    </ol>{/if}
    {#if !store.lesson?.due.length && nextReview}<p class="tiny muted">Next review {dayText(nextReview)}: quick questions on topics you finished, so they stay in your memory.</p>{/if}
    <details class="more"><summary>How Sage decides you know a topic</summary>
      <p class="small muted">Sage moves on only when you show a topic without help: right answers of different kinds, an explanation in your own words, then an unaided final test. Spaced reviews later check that it sticks. Skipping is always up to you.</p>
    </details>
    <div class="plan-actions" role="group" aria-label="Lesson actions">
      <button class="small" aria-expanded={editingPlan} title="Edit the plan yourself: rename, reorder, add topics, write notes, highlight, ask Sage" onclick={() => (editingPlan = !editingPlan)}>Edit plan</button>
      <button class="small quiet" aria-label="Lesson settings" onclick={() => (form ? (form = null) : openForm())} aria-expanded={!!form}>Settings</button>
      <button class="small quiet" disabled={store.busy} title="Practice: mixed questions on topics you already studied, due reviews first. Builds memory; no new teaching." onclick={() => store.send("/practice")}>Practice</button>
      <button class="small quiet" disabled={store.busy} title="Report: a table of how you did on each topic, today and in reviews a day or more later. It does not interrupt the lesson." onclick={() => store.send("/report")}>Report</button>
      <button class="small quiet map" aria-label="Map" title="The lesson as a concept map" aria-pressed={planView === "map"} onclick={() => { if (!l.graph) return void store.send("/map"); editingPlan = false; planView = planView === "map" ? "list" : "map"; }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m2.5 5 5-2 5 2 5-2v12l-5 2-5-2-5 2zM7.5 3v12m5-10v12"/></svg></button>
      <button class="small quiet" title="Every lesson and how far each idea has grown" onclick={() => store.send("/map all")}>All lessons</button>
    </div>
    <p class="tiny muted actions-hint"><strong>Practice</strong> quizzes you on what you studied, so it sticks. <strong>Report</strong> shows your results per topic.</p>
    {#if form}
      <form class="settings card stack" onsubmit={e => { e.preventDefault(); void saveForm(); }}>
        <h3>Lesson settings</h3>
        <label>Mastery level
          <select bind:value={form.strictness}>
            <option value="lenient">Lenient: 2 right answers, 2 kinds</option>
            <option value="normal">Normal: 3 right answers, 2 kinds</option>
            <option value="strict">Strict: 5 right (90+), 3 kinds, last 2 in a row</option>
          </select></label>
        <label>How well I know it
          <select bind:value={form.level}>
            <option value="Brand new to me">New to me: full lessons</option>
            <option value="Seen it, but shaky">Seen it, but shaky: quicker on basics</option>
            <option value="Know it, want practice">Know it: short refreshers, more practice</option>
          </select></label>
        <label>Difficulty of questions and material
          <select bind:value={form.difficulty}>
            <option value="easier">Easier: smaller steps, more examples</option>
            <option value="standard">Standard: a good course or your exam</option>
            <option value="harder">Harder: deeper, multi-step, less help</option>
            <option value="challenge">Challenge: beyond the exam</option>
          </select></label>
        <label>Study method (every topic without its own)
          <select bind:value={form.method}>
            <option value="teach">Teach first, then practise</option>
            <option value="ptasd">Pretest: preread, test first, study the gaps, test again</option>
            <option value="drill">Drill: questions only, mistakes explained after each round</option>
            <option value="cram">Cram: only what the exam tests</option>
            <option value="selfpaced">Self-paced: you read, Sage asks and fills the gaps</option>
          </select></label>
        {#if form.method === "drill" || l.nodes.some((n: any) => n.method === "drill")}
          <label>Drill goal accuracy
            <select bind:value={form.goal}>{#each [70, 80, 90, 95] as g}<option value={g}>{g} %</option>{/each}</select></label>
        {/if}
        <details class="small"><summary>A different method for one topic</summary>
          {#each l.nodes as n, i}
            <label class="row tiny">{i + 1}. {n.title}
              <select value={n.ownMethod ? n.method : ""} onchange={e => setNodeMethod(i, (e.currentTarget as HTMLSelectElement).value)}>
                <option value="">Same as the lesson</option>
                {#each Object.entries(METHOD) as [k, v]}<option value={k}>{v}</option>{/each}
              </select></label>
          {/each}
        </details>
        <label class="check" title="Off: no clock, no estimate and no reminders about time. The pace below still applies."><input type="checkbox" bind:checked={form.time} /> Track time (a clock and Sage's estimate)</label>
        <label>Time for this sitting
          <select bind:value={form.budget} disabled={!form.time}>
            {#each [[30, "About 30 minutes"], [45, "About 45 minutes"], [60, "About 1 hour"], [90, "About 1.5 hours"], [120, "About 2 hours"], [180, "About 3 hours"], [240, "About 4 hours"], [360, "About 6 hours"], [0, "No limit"]] as [v, t]}<option value={v}>{t}</option>{/each}
          </select></label>
        <label>Pace (only you change it)
          <select bind:value={form.pace}>
            <option value="slower">Slower: smaller steps, more examples and checks</option>
            <option value="steady">Steady</option>
            <option value="faster">Faster: shorter parts, fewer checks, test-outs offered</option>
          </select></label>
        <label>Focus
          <select bind:value={form.focus}>
            <option value="lesson">Lesson-directed: deep teaching, a few sharp activities that find gaps</option>
            <option value="normal">Normal</option>
            <option value="activity">Activity-directed: short lessons, more applied practice</option>
          </select></label>
        <p class="tiny muted">{form.time ? "Sage shows the time left and its estimate for the rest. It never speeds up or slows down by itself." : "Time is off: Sage shows and says nothing about time."} Mastery rules stay the same at every pace.</p>
        {#if String(l.why ?? "").startsWith("Exam or test")}
          <label>Exam details <input bind:value={form.exam} placeholder="when, format, what you may use" /></label>
        {/if}
        <!-- A cram lesson is one-time by design: it never schedules reviews (apps/sage/cram.ts examSoon). -->
        {#if l.mode !== "cram"}
          <label class="check" title={String(l.why ?? "").startsWith("Exam or test") ? "Off: a one-time lesson for an exam soon. It ends with an exit check and schedules no reviews." : "Off: reviews come back on a fixed 1, 3, 7… day schedule."}><input type="checkbox" bind:checked={form.longTerm} /> Remember it for weeks (spaced reviews)</label>
        {/if}
        <label class="check" title="Short questions on topics you already studied, mixed into new ones so they stick"><input type="checkbox" bind:checked={form.reviews} /> Review questions on earlier topics</label>
        <div class="row"><button class="primary small">Save</button><button type="button" class="small quiet" onclick={() => (form = null)}>Cancel</button></div>
      </form>
    {/if}
  {:else}
    <h2>No lesson in this chat yet</h2>
    <p class="small muted">Add your notes, study guides or past papers under Sources first. Then start Learn or Cram: Sage builds the plan from them, and you review it before it starts.</p>
  {/if}

  {#if store.lesson?.due.length}
    <h3>Reviews due</h3>
    <p class="tiny muted">Quick questions on topics you finished earlier, so they stay in your memory.</p>
    <ul class="small plain due">{#each store.lesson.due as d}<li title="{d.title} ({d.lesson})">{d.title} <span class="tiny muted">· {d.lesson}</span></li>{/each}</ul>
  {/if}

  </section>

  <section hidden={section !== "resources"} aria-label="Saved resources">
  <h3>Resources</h3>
  {#if store.lesson?.resources?.length}
    <ul class="srcs">{#each store.lesson.resources as r (r.file)}<li><button type="button" class="src" aria-label="Open resource: {r.name}" onclick={() => browser.open({ title: r.name, file: r.file })}>
      <span class="ext" aria-hidden="true">{r.file.split(".").pop()}</span><span class="sname">{r.name.replace(/ \(PDF\)$/, "")}</span></button></li>{/each}</ul>
  {:else}<p class="tiny muted">Cheat sheets, study guides, flashcards, practice tests and more, made from this lesson and your mistakes.</p>{/if}
  <div class="row">
    <button class="small" disabled={store.busy} onclick={() => store.send("/make")}>Make…</button>
    <!-- This lesson's own folder (apps/sage/resources.ts resourcesDir), not the root of every lesson's resources. -->
    <button class="small quiet" disabled={!store.lesson?.resourcesPath} onclick={() => openPath(store.lesson!.resourcesPath!)}>Open folder</button>
  </div>

  </section>

  <section hidden={section !== "sources"} aria-label="Sources">
  <!-- Add sources, as NotebookLM: search the web, or upload, link, Drive, textbooks, copied text (apps/sage sage.ts sage-find-sources …). -->
  <form class="search" aria-label="Search the web for new sources" onsubmit={e => { e.preventDefault(); find(); }}>
    <input bind:value={findSrc} placeholder={l?.topic ? `Search the web for new sources (default: ${l.topic})` : "Search the web for new sources"} aria-label="Search the web for new sources" />
    <div class="search-row">
      <label class="pill" title="What to look for">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9c-2.6-2.5-3.9-5.5-3.9-9S9.4 5.5 12 3z" /></svg>
        <select bind:value={findKind} aria-label="What to look for">{#each FIND_KIND as [v, t]}<option value={v}>{t}</option>{/each}</select>
      </label>
      <label class="pill" title="Fast: a quick search. Deep: more searches, and each page is checked first.">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.8-4.8M19 3v4M17 5h4" /></svg>
        <select bind:value={findDeep} aria-label="Research depth"><option value={false}>Fast research</option><option value={true}>Deep research</option></select>
      </label>
      <button class="find-go quiet icon" aria-label="Search" title="Search" disabled={store.lesson?.finding || !(findSrc.trim() || l?.topic)}>
        {#if store.lesson?.finding}<span class="spin" aria-hidden="true"></span>{:else}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>{/if}
      </button>
    </div>
  </form>
  {#if store.lesson?.finding}<p class="tiny muted status" role="status">Searching the web{findDeep ? " and checking each page" : ""}…</p>{/if}

  {#if found.length}
    <div class="results" aria-label="Sources found">
      <div class="results-head">
        <span>{found.length} {found.length === 1 ? "source" : "sources"} found</span>
        <button type="button" class="tiny quiet" onclick={() => (skipped = skipped.length ? [] : found.map(f => f.url))}>{skipped.length ? "Select all" : "Select none"}</button>
      </div>
      <ul>
        {#each found as f (f.url)}
          {@const host = new URL(f.url).hostname.replace(/^www\./, "")}
          <li>
            <label class="hit">
              <input type="checkbox" checked={!skipped.includes(f.url)} onchange={e => (skipped = e.currentTarget.checked ? skipped.filter(u => u !== f.url) : [...skipped, f.url])} />
              <span class="fav" aria-hidden="true">{host[0]?.toUpperCase()}</span>
              <span class="hit-text"><span class="hit-title">{f.title}</span><span class="tiny muted">{host}{f.why ? ` · ${f.why}` : ""}</span></span>
            </label>
            <button type="button" class="quiet icon look" title="Look at it in the browser pane" aria-label="Look at {f.title}" onclick={() => browser.open({ title: f.title, url: f.url })}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
            </button>
          </li>
        {/each}
      </ul>
      <div class="results-foot">
        <button type="button" class="small quiet" onclick={() => store.send(`/sage-drop-found ${JSON.stringify(found.map(f => f.url))}`)}>Dismiss</button>
        <button type="button" class="small primary" disabled={!picked.length} onclick={() => { void store.send(`/sage-add-found ${JSON.stringify(picked)}`); skipped = []; }}>Import{picked.length ? ` (${picked.length})` : ""}</button>
      </div>
    </div>
  {/if}

  <div class="chips">
    <button type="button" class="chip" onclick={() => upload()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>Upload files</button>
    <button type="button" class="chip" class:on={adding === "web"} aria-expanded={adding === "web"} onclick={() => (adding = adding === "web" ? "" : "web")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg>Websites</button>
    {#if store.lesson?.drive}<button type="button" class="chip" title={store.lesson.drive} onclick={() => upload(store.lesson?.drive)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 3h7l6 10.5-3.5 6h-12l-3.5-6zM8.5 3l6 10.5M2.5 13.5h19M15.5 3 9.5 13.5 6 19.5" /></svg>Drive</button>{/if}
    <button type="button" class="chip" title="Find open textbook chapters on the topic" onclick={() => { findKind = "textbooks"; find(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5C5.5 4.5 8.5 4.5 12 6.5c3.5-2 6.5-2 9-1v13c-2.5-1-5.5-1-9 1-3.5-2-6.5-2-9-1zM12 6.5v13" /></svg>Textbooks</button>
    <button type="button" class="chip" class:on={adding === "text"} aria-expanded={adding === "text"} onclick={() => (adding = adding === "text" ? "" : "text")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v3H9zM9 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-3" /></svg>Copied text</button>
  </div>

  {#if adding === "web"}
    <form class="add" onsubmit={e => { e.preventDefault(); const urls = links.split(/\s+/).filter(Boolean); if (urls.length) { void store.send(`/sage-add-urls ${JSON.stringify(urls)}`); links = ""; adding = ""; } }}>
      <textarea bind:value={links} rows="3" placeholder="Paste web pages or PDF links, one per line" aria-label="Web links"></textarea>
      <div class="add-foot"><span class="tiny muted">For a YouTube video, copy its transcript and use Copied text.</span><button type="button" class="small quiet" onclick={() => (adding = "")}>Cancel</button><button class="small primary" disabled={!links.trim()}>Add</button></div>
    </form>
  {:else if adding === "text"}
    <form class="add" onsubmit={e => { e.preventDefault(); if (pasted.body.trim()) { void store.send(`/sage-add-text ${JSON.stringify(pasted)}`); pasted = { name: "", body: "" }; adding = ""; } }}>
      <input bind:value={pasted.name} placeholder="Name (optional), e.g. lecture notes" aria-label="Name for this source" />
      <textarea bind:value={pasted.body} rows="6" placeholder="Paste your text here" aria-label="Text"></textarea>
      <div class="add-foot"><span></span><button type="button" class="small quiet" onclick={() => (adding = "")}>Cancel</button><button class="small primary" disabled={!pasted.body.trim()}>Add</button></div>
    </form>
  {/if}

  {#if store.lesson?.sources.length}
    <h3>Your sources</h3>
    <!-- A guide per source (apps/sage/sources.ts ensureGuides): summary, key topics, questions to ask it. -->
    <ul class="srcs">
      {#each store.lesson.sources as s}
        {@const g = store.lesson.guides?.[s]}
        <li>
          <button type="button" class="src" disabled={!store.lesson.sourcesPath} title={inApp(s) ? `Read ${s} here` : `Open ${s} in its app`} aria-label="Open source: {s}" onclick={() => openSource(s)}>
            <span class="ext" aria-hidden="true">{(s.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "file").toLowerCase()}</span>
            <span class="sname">{s}{#if !g && store.lesson.reading?.includes(s)}<span class="tiny muted"> · reading…</span>{/if}</span>
          </button>
          {#if g}
            <details class="guide"><summary class="tiny">What it covers</summary>
              <p class="tiny">{g.summary}</p>
              {#if g.topics.length}<p class="tiny muted">Topics: {g.topics.join(" · ")}</p>{/if}
              {#if g.questions.length}<div class="asks">{#each g.questions as q}<button class="tiny quiet ask" disabled={store.busy} title="Ask your sources this (answer with citations)" onclick={() => store.send(`/ask-sources ${q}`)}>{q}</button>{/each}</div>{/if}
            </details>
          {/if}
        </li>
      {/each}
    </ul>
    <form class="row" onsubmit={e => { e.preventDefault(); const q = askSrc.trim(); if (q) { void store.send(`/ask-sources ${q}`); askSrc = ""; } }}>
      <input class="grow" bind:value={askSrc} placeholder="Ask your sources…" aria-label="Ask your sources" />
      <button class="small" disabled={!askSrc.trim() || store.busy}>Ask</button>
    </form>
  {/if}

  <!-- A file dragged anywhere over this panel becomes a source (Composer.svelte routes the drop); a click picks files. -->
  <button type="button" class="drop" class:on={store.dropSources} class:compact={!!store.lesson?.sources.length} onclick={() => upload()}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>
    <span>{store.dropSources ? "Drop to add to your sources" : "Drag & drop your files to upload."}</span>
    <span class="tiny muted">PDF, Word, slides, Markdown, text and images. Sage uses all of them.</span>
  </button>
  <!-- Each session has its own sources folder (apps/sage/lesson.ts sourcesDir); a chat not started yet shares one. -->
  <div class="row folder">
    <button class="small quiet" disabled={!store.lesson?.sourcesPath} onclick={() => openPath(store.lesson!.sourcesPath!)}>Open sources folder</button>
    <button class="small quiet" title="Show files added to the sources folder outside Sage" onclick={() => store.refreshSources()}>Refresh</button>
  </div>
  </section>

  <section hidden={section !== "resources"} aria-label="Resource generator">
  <!-- Made in a make tab of the side chat (apps/sage/side-chat.ts /make), apart from the lesson chat. -->
  <h3>Generate</h3>
  <form class="gen" aria-label="Generate a study resource" onsubmit={e => { e.preventDefault(); makeIt(); }}>
    <fieldset class="kinds">
      <legend class="sr-only">What to make</legend>
      {#each GEN as g (g.type)}
        <label class="kind" class:on={gen.type === g.type}>
          <input type="radio" name="gen-kind" value={g.type} bind:group={gen.type} class="sr-only" aria-label={g.label} aria-describedby="about-{g.type}" />
          <span class="name">{g.label}{#if g.lesson}<span class="chat" aria-hidden="true">in lesson</span>{/if}</span>
          <span class="about" id="about-{g.type}">{g.about}</span>
        </label>
      {/each}
    </fieldset>

    <!-- The learner's own request: it wins over the kind's usual traits (apps/sage/resource-prompts.ts MAKER_RULES). -->
    <input bind:value={gen.focus} maxlength="500"
      placeholder={gen.type === "other" ? "Describe it, e.g. a checklist for lab reports" : "Anything else? e.g. as a table, no quiz, only the hard parts"}
      aria-label={gen.type === "other" ? "What to make" : "Your request (optional)"} />

    {#snippet seg(label: string, opts: readonly (readonly [string, string])[], key: "scope" | "length" | "level")}
      <div class="seg" role="radiogroup" aria-label={label}>
        <span class="seg-label">{label}</span>
        <div class="seg-row">
          {#each opts as [v, t]}<button type="button" role="radio" aria-checked={gen[key] === v} class:on={gen[key] === v} onclick={() => (gen[key] = v)}>{t}</button>{/each}
        </div>
      </div>
    {/snippet}
    <div class="specs">
      {@render seg("From", SCOPE, "scope")}
      {#if custom}<input class="about" bind:value={gen.about} maxlength="300" placeholder="What to cover, e.g. ser vs estar in the preterite" aria-label="What to cover" />{/if}
      {@render seg("Length", LENGTH, "length")}
      {@render seg("Level", LEVEL, "level")}
      {#if pdfOk}<label class="pdf small"><input type="checkbox" bind:checked={gen.pdf} /> Also save a PDF</label>{/if}
      {#if themed}
        <div class="seg" role="radiogroup" aria-label="Theme">
          <span class="seg-label">Theme</span>
          <div class="seg-row swatches">
            {#each pageThemes as t (t.id)}
              <button type="button" role="radio" aria-checked={gen.theme === t.id} class:on={gen.theme === t.id} title={t.id === "app" ? "The theme Sage uses now" : t.label} onclick={() => (gen.theme = t.id)}>
                <span class="sw" aria-hidden="true" style:background="linear-gradient(135deg, {t.palette.colors[1]} 50%, {t.palette.colors[5]} 50%)"></span>{t.label}</button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
    <p class="tiny muted">{FILE_NOTE[gen.type] ?? (FIXED.includes(gen.type) ? "" : FORM_NOTE)}</p>

    {#if kind.lesson}<p class="tiny muted">Sage asks you to write in the lesson, then asks about each gap. Nothing is graded.</p>{/if}

    <button class="go primary" disabled={(gen.type === "other" && !gen.focus.trim()) || (custom && !gen.about.trim() && !kind.lesson) || (!!kind.lesson && store.busy)}>
      {kind.lesson ? "Start a brain dump" : `Make ${kind.type === "other" ? "it" : kind.label.toLowerCase()}`}<span aria-hidden="true">→</span>
    </button>
    {#if kind.lesson && store.busy}<p class="tiny muted">Wait for Sage to finish its current reply.</p>{/if}
  </form>

  <p class="tiny muted">Made from this lesson, your mistakes and your sources, in a chat tab beside the lesson: ask there for changes and it saves the new version.</p>
  </section>
</aside>

<style>
  .plan-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 14px 0 .25rem; margin-top: .5rem; border-top: 1px solid var(--line); }
  .plan-actions button { flex: none; white-space: nowrap; font-size: .76rem; font-weight: 500; padding: .3rem .7rem; min-height: 2rem; }
  .plan-actions .map { min-width: 1.8rem; justify-content: center; }
  .view-toggle { margin: .2rem 0 .4rem; max-width: 12rem; }
  .map svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linejoin: round; }
  /* The first heading of a tab needs no rule above it: the tab bar already separates it. */
  section > h3:first-child { margin-top: .4rem; padding-top: 0; border-top: 0; }
  form.row { flex-wrap: nowrap; }
  form.row input { flex: 1; width: auto; min-width: 0; }
  .srcs { list-style: none; margin: .3rem 0 .75rem; padding: 0; display: grid; gap: .35rem; }
  .srcs li { min-width: 0; }
  .src { width: 100%; justify-content: flex-start; gap: .6rem; padding: .45rem .6rem; border-radius: var(--r-md); text-align: left; background: var(--paper); }
  .src:hover:not(:disabled) { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); background: var(--paper); }
  .ext { flex: none; display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: .4rem; background: var(--accent-soft); color: var(--accent); font: 500 .6rem var(--mono); text-transform: uppercase; }
  .sname { flex: 1; min-width: 0; font-size: .84rem; font-weight: 500; overflow-wrap: anywhere; }
  /* Sources: a search card, results to tick, add-source chips and a drop zone, as NotebookLM's add-sources panel. */
  section svg { width: 1.05rem; height: 1.05rem; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .search { margin: .5rem 0 .25rem; padding: .7rem .7rem .5rem; border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--line)); border-radius: var(--r-lg); background: var(--raised); display: grid; gap: .55rem; }
  .search:focus-within { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .search input { border: 0; background: transparent; padding: .25rem .2rem; font-size: .92rem; box-shadow: none; outline: none; width: 100%; }
  .search-row { display: flex; align-items: center; gap: .4rem; }
  .pill { position: relative; display: inline-flex; align-items: center; gap: .35rem; padding: .3rem .55rem; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); color: var(--ink); font-size: .78rem; cursor: pointer; }
  .pill:hover { border-color: color-mix(in srgb, var(--ink) 30%, var(--line)); }
  .pill select { field-sizing: content; appearance: none; border: 0; background: transparent; padding: 0 .9rem 0 0; font: inherit; color: inherit; cursor: pointer; box-shadow: none;
    background-image: linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%); background-size: 4px 4px; background-position: right 4px center, right 0 center; background-repeat: no-repeat; }
  .find-go { margin-left: auto; width: 2rem; height: 2rem; padding: 0; justify-content: center; border-radius: 50%; }
  .spin { width: .9rem; height: .9rem; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--accent); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 2.4s; } }
  .status { margin: .2rem .3rem 0; }
  .results { margin: .5rem 0 0; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--paper); overflow: hidden; }
  .results-head, .results-foot { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .45rem .7rem; font-size: .78rem; color: var(--muted); }
  .results-foot { justify-content: flex-end; border-top: 1px solid var(--line); }
  .results ul { list-style: none; margin: 0; padding: 0 .3rem; display: grid; }
  .results li { display: flex; align-items: flex-start; gap: .2rem; border-top: 1px solid color-mix(in srgb, var(--line) 60%, transparent); }
  .hit { flex: 1; min-width: 0; display: flex; align-items: flex-start; gap: .55rem; padding: .5rem .4rem; cursor: pointer; }
  .hit input { margin-top: .5rem; flex: none; accent-color: var(--accent); }
  .fav { flex: none; display: grid; place-items: center; width: 1.6rem; height: 1.6rem; margin-top: .1rem; border-radius: .35rem; background: var(--accent-soft); color: var(--accent); font: 600 .72rem var(--mono); }
  .hit-text { min-width: 0; display: grid; gap: .1rem; }
  .hit-title { font-size: .84rem; font-weight: 500; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .hit-text .tiny { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .look { flex: none; width: 1.9rem; height: 1.9rem; padding: 0; margin-top: .35rem; justify-content: center; color: var(--muted); }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: .4rem; margin: .8rem 0 .2rem; }
  .chip { display: inline-flex; align-items: center; gap: .4rem; padding: .38rem .7rem; border-radius: 999px; font-size: .8rem; font-weight: 500; background: transparent; }
  .chip.on { border-color: var(--accent); background: var(--accent-soft); }
  .add { display: grid; gap: .45rem; margin: .5rem 0 0; padding: .6rem; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--raised); }
  .add textarea, .add input { width: 100%; font-size: .84rem; resize: vertical; }
  .add-foot { display: flex; align-items: center; gap: .4rem; }
  .add-foot > :first-child { flex: 1; }
  .drop { width: 100%; display: grid; justify-items: center; gap: .35rem; margin: 1rem 0 .4rem; padding: 1.4rem 1rem; border: 1.5px dashed var(--line); border-radius: var(--r-lg); background: color-mix(in srgb, var(--accent) 3%, var(--surface)); color: var(--ink); font-size: .84rem; font-weight: 400; text-align: center; white-space: normal; transition: border-color .12s, background-color .12s; }
  .drop svg { width: 1.4rem; height: 1.4rem; color: var(--muted); }
  .drop.compact { padding: .8rem 1rem; }
  .drop:hover:not(:disabled), .drop.on { border-color: var(--accent); background: var(--accent-soft); }
  .folder { justify-content: center; gap: 6px; }
  .guide { margin: .15rem .2rem 0 2.9rem; }
  .guide summary { cursor: pointer; color: var(--muted); }
  .guide p { margin: .3rem 0; }
  .asks { display: grid; gap: .2rem; margin: .2rem 0 .4rem; }
  .ask { text-align: left; justify-content: flex-start; white-space: normal; border: 1px solid var(--line); border-radius: var(--r-md); padding: .3rem .6rem; }
  .meth { margin-left: .4rem; padding: 0 .35rem; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); white-space: nowrap; }
  .lesson { background: transparent; padding: .6rem 1rem 1rem; overflow-y: auto; overflow-x: hidden; min-height: 0; }
  h3 { font: 400 .74rem/1.2 var(--mono); color: var(--muted); margin: 1.35rem 0 .5rem; padding-top: .8rem; border-top: 1px dotted var(--line); }
  .settings { padding: .8rem; margin: .5rem 0; }
  .settings h3 { margin: 0; font-size: .9rem; }
  .settings label:not(.check) { display: grid; gap: .25rem; font-size: .85rem; }
  .settings select, .settings input { font-size: .85rem; padding: .35rem .5rem; }
  .eyebrow { font: 400 .72rem var(--mono); color: var(--muted); }
  h2 { font: 400 1.65rem/1.12 var(--serif); letter-spacing: -.01em; margin: .3rem 0 .6rem; overflow-wrap: anywhere; }
  .draft { margin: 0 0 .6rem; padding: .35rem .6rem; border-radius: var(--r); background: var(--accent-soft); color: var(--ink); }
  /* Mastery: a count and a dot matrix, one dot per topic. */
  .mastery { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .55rem .75rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--paper); }
  .count { font: 400 .76rem var(--mono); color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .matrix { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .3rem; }
  .matrix i { width: .5rem; height: .5rem; border-radius: 50%; background: color-mix(in srgb, var(--muted) 30%, transparent); }
  .matrix i.learning { background: transparent; box-shadow: inset 0 0 0 1.5px var(--accent); }
  .matrix i.short_term, .matrix i.long_term { background: var(--ok); }
  .matrix i.now:not(.short_term, .long_term) { background: var(--accent); box-shadow: 0 0 0 2px var(--paper), 0 0 0 3px color-mix(in srgb, var(--accent) 50%, transparent); }
  .meta { margin: .45rem .1rem 0; font: 400 .7rem var(--mono); color: var(--muted); }
  .more { margin: .5rem .1rem; font-size: .8rem; }
  .more summary { cursor: pointer; color: var(--muted); }
  .more summary:hover { color: var(--ink); }
  .more p { margin: .35rem 0; }
  /* Topics: the current one is a card with what it still needs; the rest a quiet list of dots. */
  .nodes { list-style: none; padding: 0; margin: .8rem 0 .4rem; display: grid; gap: .1rem; }
  .nodes > li { padding: .38rem .6rem; border-radius: var(--r-md); font-size: .86rem; border: 1px solid transparent; color: var(--muted); }
  .nodes > li.now { margin: .15rem 0 .35rem; padding: .75rem .85rem .8rem; background: var(--raised); color: var(--ink); border-color: color-mix(in srgb, var(--accent) 42%, var(--line)); border-radius: var(--r-lg); box-shadow: var(--lift); }
  .nodes > li.now .t { font-weight: 600; font-size: .95rem; }
  .nodes > li.done:not(.now) .t { color: var(--muted); }
  .node-row { display: flex; align-items: baseline; gap: .6rem; }
  .nodes .t { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .dot { flex: none; width: .5rem; height: .5rem; border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--muted) 70%, transparent); transform: translateY(-.05rem); }
  .dot.learning { border-color: var(--accent); }
  .dot.short_term, .dot.long_term { border-color: var(--ok); background: var(--ok); }
  .now .dot { border-color: var(--accent); background: var(--accent); }
  .skip { padding: .1rem .5rem; opacity: 0; transition: opacity .12s ease-out; font-weight: 500; flex: none; }
  .nodes > li:hover .skip, .nodes > li.now .skip, .skip:focus-visible { opacity: 1; }
  .gaps { list-style: none; margin: .55rem 0 0 1.1rem; padding: .5rem 0 0; border-top: 1px dotted var(--line); display: grid; gap: .3rem; font-size: .8rem; color: var(--muted); font-weight: 400; }
  .gaps li { display: flex; gap: .5rem; align-items: baseline; overflow-wrap: anywhere; }
  .subtopics { margin: .45rem 0 0 1.1rem; padding-left: 1rem; display: grid; gap: .15rem; font-size: .8rem; color: var(--muted); font-weight: 400; }
  .actions-hint { margin: .35rem 0 0; }
  .gaps li::before { content: ""; flex: none; width: .3rem; height: .3rem; border-radius: 50%; background: var(--accent); transform: translateY(-.1rem); }
  @media (forced-colors: active) { .matrix i, .dot { forced-color-adjust: none; border: 1px solid CanvasText; } }
  .plain { padding-left: 1rem; margin: .3rem 0 .65rem; display: grid; gap: .25rem; }
  .plain li { min-width: 0; overflow-wrap: anywhere; }
  /* Lesson names can be whole paragraphs: one line each here, the full text in the tooltip. */
  .due li { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .link { border: none; background: none; padding: 0; color: var(--accent); text-align: left; cursor: pointer; font: inherit; text-underline-offset: .18em; max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
  .link:hover { text-decoration: underline; }
  /* Generate: compact chips, readable option rows, clear maker choice, and one primary action. */
  .gen { display: grid; gap: .8rem; margin: .45rem 0 .75rem; }
  .gen > input { font-size: .84rem; padding: .42rem .6rem; min-width: 0; }
  /* Each kind is a small card: its name, and one line on what it is (resource-kinds.ts). */
  .kinds { border: 0; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: .35rem; }
  .kind { display: grid; align-content: start; gap: .15rem; padding: .45rem .6rem; border: 1px solid var(--line); border-radius: var(--r-md);
    background: var(--paper); cursor: pointer; transition: border-color .12s, background-color .12s; min-width: 0; }
  .kind:hover { border-color: color-mix(in srgb, var(--ink) 30%, var(--line)); }
  .kind:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
  .kind.on { background: var(--accent-soft); border-color: var(--accent); }
  .kind .name { font: 600 .78rem/1.2 var(--font); display: flex; gap: .35rem; align-items: baseline; flex-wrap: wrap; }
  .kind .about { font-size: .68rem; line-height: 1.3; color: var(--muted); }
  .kind .chat { font: 400 .6rem/1 var(--mono); color: var(--accent); }
  .specs { display: grid; gap: .5rem; }
  .specs > .about { font-size: .84rem; padding: .42rem .6rem; min-width: 0; }
  .pdf { display: flex; align-items: center; gap: .4rem; color: var(--ink); }
  .seg { display: grid; gap: .35rem; }
  .seg-label { font: 400 .68rem/1.1 var(--mono); color: var(--muted); }
  .seg-row { display: flex; flex-wrap: wrap; gap: .25rem; }
  .seg-row button { flex: 1 1 auto; justify-content: center; min-width: max-content; border: 1px solid var(--line); border-radius: 999px; padding: .3rem .52rem; font-size: .75rem; font-weight: 500; background: var(--paper); color: var(--ink); white-space: nowrap; }
  .seg-row button:hover:not(:disabled) { border-color: color-mix(in srgb, var(--ink) 30%, var(--line)); }
  .seg-row button.on { background: var(--accent-soft); border-color: var(--accent); color: var(--ink); font-weight: 600; }
  .swatches button { display: inline-flex; align-items: center; gap: .3rem; }
  .sw { width: .8rem; height: .8rem; border-radius: 50%; border: 1px solid var(--line); flex: none; }
  /* The one primary action: full width, label and arrow centred together. */
  .gen .go { display: flex; justify-content: center; gap: .5rem; align-items: center; width: 100%; padding: .6rem 1rem; font: 600 .86rem/1.1 var(--font); }
  :global([data-reduced-motion]) .kind { transition: none; }
  @media (prefers-reduced-motion: reduce) { .kind { transition: none; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  .requests { margin: .7rem 0; padding: .6rem .75rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--raised); }
  .requests h3 { display: flex; align-items: baseline; flex-wrap: wrap; gap: .1rem .5rem; margin: 0 0 .35rem; font: 600 .82rem var(--display); }
  .requests ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .25rem; }
  .requests li { display: flex; align-items: flex-start; gap: .4rem; font-size: .84rem; line-height: 1.4; }
  .requests li span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .requests .x { flex: none; width: 1.5rem; height: 1.5rem; padding: 0; justify-content: center; font-size: .7rem; color: var(--muted); }
</style>
