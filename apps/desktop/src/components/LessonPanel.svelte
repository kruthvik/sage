<script lang="ts">
  import { store } from "../lib/store.svelte.ts";
  import { openPath } from "../lib/os.ts";
  import { browser } from "../lib/browser.svelte.ts";

  const MARK = { new: "○", learning: "◐", short_term: "●", long_term: "★" } as const;
  const WORD = { new: "not started", learning: "learning", short_term: "mastered (short term)", long_term: "mastered (long term)" } as const;
  const l = $derived(store.lesson?.lesson);
  const mastered = $derived(l ? l.nodes.filter((n: any) => n.level === "short_term" || n.level === "long_term").length : 0);
  // apps/sage/mastery.ts Method; a topic may differ from the lesson (set here, or by asking Sage in the chat).
  const METHOD: Record<string, string> = { teach: "Teach first", ptasd: "PTASD", drill: "Drill", cram: "Cram (exam only)" };
  const PASS: Record<string, number> = { lenient: 70, normal: 80, strict: 90 };
  const kindName = $derived(l ? (l.mode === "cram" ? "Cram" : l.method === "ptasd" ? "PTASD" : l.method === "drill" ? "Drill" : "Learn") : "");
  const mixed = $derived(l ? new Set(l.nodes.map((n: any) => n.method)).size > 1 : false);
  // Progress: a mastered topic counts fully, a topic being learned counts half.
  const progress = $derived(l?.nodes.length ? Math.round(100 * l.nodes.reduce((t: number, n: any) => t + (n.level === "short_term" || n.level === "long_term" ? 1 : n.level === "learning" ? .5 : 0), 0) / l.nodes.length) : 0);
  const setNodeMethod = (i: number, m: string) => store.run(store.pi.call({ type: "prompt", message: `/sage-lesson-set ${JSON.stringify({ nodeMethod: { node: i + 1, method: m || null } })}` }));
  let askSrc = $state("");
  const sep = $derived(store.home.includes("\\") ? "\\" : "/");

  // Lesson settings: the intake choices, changeable mid-lesson (apps/sage lesson.ts sage-lesson-set validates them).
  let form = $state<{ strictness: string; level: string; longTerm: boolean; method: string; difficulty: string; goal: number; budget: number; exam: string } | null>(null);
  const openForm = () => {
    form = { strictness: l.strictness ?? (l.mode === "cram" ? "strict" : "normal"), level: l.level, longTerm: !!l.longTerm, method: l.method ?? "teach", difficulty: l.difficulty ?? "standard", goal: l.goal ?? PASS[l.strictness ?? (l.mode === "cram" ? "strict" : "normal")] ?? 80,
      budget: l.budget ?? 0, exam: String(l.why ?? "").replace(/^Exam or test:?\s*/, "") };
  };
  // apps/sage/resources.ts RESOURCES. chat: only the tutor can make it (a map, a spoken recap, a graded activity).
  const GEN: { type: string; label: string; glyph: string; chat?: true }[] = [
    { type: "cheatsheet", label: "Cheat sheet", glyph: "▤" }, { type: "guide", label: "Study guide", glyph: "☰" },
    { type: "flashcards", label: "Flashcards", glyph: "◫" }, { type: "test", label: "Practice test", glyph: "✎" },
    { type: "worked", label: "Worked examples", glyph: "∑" }, { type: "mistakes", label: "My mistakes", glyph: "✕" },
    { type: "faq", label: "FAQ", glyph: "?" }, { type: "summary", label: "Summary", glyph: "¶" }, { type: "glossary", label: "Glossary", glyph: "Aa" },
    { type: "timeline", label: "Timeline", glyph: "⟶" }, { type: "mindmap", label: "Mind map", glyph: "✳", chat: true },
    { type: "audio", label: "Listening recap", glyph: "♪", chat: true }, { type: "activity", label: "Activity", glyph: "◈", chat: true },
    { type: "other", label: "Anything else", glyph: "+" },
  ];
  const SCOPE = [["", "Whole lesson"], ["node", "This idea"], ["mistakes", "My mistakes"], ["sources", "My sources"]] as const;
  const LENGTH = [["short", "Short"], ["", "Standard"], ["long", "Long"]] as const;
  const LEVEL = [["easier", "Easier"], ["", "Same"], ["harder", "Harder"]] as const;
  const OUT = [["", "Page"], ["pdf", "PDF"], ["interactive", "Interactive"]] as const;
  let gen = $state({ type: "cheatsheet", focus: "", scope: "", length: "", level: "", out: "" });
  const kind = $derived(GEN.find(g => g.type === gen.type)!);
  const output = $derived(gen.type === "flashcards" && gen.out === "interactive" ? "" : gen.out);
  const settings = $derived(store.config?.settings);
  // A chat-only kind always goes to the tutor; otherwise the learner's choice (Settings → Models), saved at once.
  const maker = $derived(kind.chat ? "tutor" : settings?.maker === "tutor" || settings?.maker === "helper" ? settings.maker : "chat");
  const helperModel = $derived(settings?.models?.helper ? settings.models.helper.split("/").slice(1).join("/") : "the tutor's model");
  const setMaker = (m: string) => { if (settings) void store.saveTutorSettings({ ...settings, maker: m }); };
  function makeIt() {
    const focus = gen.focus.trim();
    if (gen.type === "other" && !focus) return;
    const opts = { scope: gen.scope, length: gen.length, level: gen.level, pdf: output === "pdf", interactive: output === "interactive" };
    if (maker === "chat") void store.studio(gen.type, kind.label, focus, opts); // a new conversation (apps/sage/studio.ts)
    else if (maker === "tutor") {
      const words = [SCOPE, LENGTH, LEVEL, OUT].map((opts, i) => opts.find(o => o[0] === [gen.scope, gen.length, gen.level, output][i] && o[0])?.[1]).filter(Boolean);
      void store.send(`/make ${gen.type} ${focus}${words.length ? ` (${words.join(", ").toLowerCase()})` : ""}`.trim());
    } else {
      store.generate(gen.type, kind.label, focus, opts);
    }
    gen.focus = "";
  }
  async function saveForm() {
    if (!form) return;
    await store.run(store.pi.call({ type: "prompt", message: `/sage-lesson-set ${JSON.stringify(form)}` }));
    form = null;
  }
</script>

<aside class="lesson" aria-label="Lesson" data-drop="sources">
  {#if l}
    <div class="eyebrow tiny">{kindName} lesson{#if l.nodes.length} · topic {Math.min(l.current + 1, l.nodes.length)} of {l.nodes.length}{/if}</div>
    <h2>{l.topic}</h2>
    {#if l.planDraft}<p class="tiny muted">Draft plan. Tell Sage in the chat what to change, or that it looks good.</p>{/if}
    <p class="tiny muted">mastery: {l.strictness ?? (l.mode === "cram" ? "strict" : "normal")} · difficulty: {l.difficulty ?? "standard"} · {l.answered} answers</p>
    <div class="meter" role="progressbar" aria-label="Lesson progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style="width:{progress}%"></i></div>
    <p class="tiny"><b>{progress}%</b> <span class="muted">· {mastered} of {l.nodes.length} topics mastered</span></p>
    <p class="tiny muted" title="Mastery learning (Bloom): you move on once you show a topic without help, not after a set time. Each topic needs right answers of different kinds, an explanation in your own words and an unaided final test; spaced reviews then check that it sticks.">Sage moves on only when you show a topic without help: different kinds of right answers, then an unaided final test. Skipping is always up to you.</p>
    <!-- One block per idea, coloured by how far it has grown (the same facts as the text above and the marks below). -->
    <div class="strip" aria-hidden="true">{#each l.nodes as n, i}<i class={n.level} class:now={i === l.current}></i>{/each}</div>
    {#if l.target}<details class="small"><summary>What the exam tests</summary><p class="small">{l.target}</p></details>{/if}

    <ol class="nodes">
      {#each l.nodes as n, i}
        <li class:now={i === l.current} class:done={n.done} aria-current={i === l.current ? "step" : undefined}>
          <span class="mark {n.level}" aria-hidden="true">{MARK[n.level as keyof typeof MARK] ?? "○"}</span>
          <span class="t">{#if i === l.current}<span class="current-topic tiny muted">Current topic</span>{/if}{n.title}<span class="sr-only">, {WORD[n.level as keyof typeof WORD]}</span>{#if mixed || n.ownMethod}<span class="meth tiny">{METHOD[n.method] ?? n.method}</span>{/if}</span>
          {#if !n.done && n.level !== "short_term" && n.level !== "long_term"}
            <button class="skip tiny quiet" title="I already know this: test out of it, or just skip it" onclick={() => store.send(`/skip ${i + 1}`)}>Skip</button>
          {/if}
        </li>
        {#if i === l.current && n.gaps?.length}
          <li class="gaps tiny"><span class="muted">Still needed:</span><ul>{#each n.gaps as g}<li>{g}</li>{/each}</ul></li>
        {/if}
      {/each}
    </ol>
    <p class="tiny muted legend"><span class="mark new">○</span> not started · <span class="mark learning">◐</span> learning · <span class="mark short_term">●</span> mastered · <span class="mark long_term">★</span> long term</p>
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
            <option value="ptasd">PTASD: preread, test, study the gaps, test again</option>
            <option value="drill">Drill: questions only, mistakes explained after each round</option>
            <option value="cram">Cram: only what the exam tests</option>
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
        {#if l.mode === "cram"}
          <label>Time I want to spend
            <select bind:value={form.budget}>
              {#each [[60, "About 1 hour"], [120, "About 2 hours"], [180, "About 3 hours"], [240, "About 4 hours"], [360, "About 6 hours"], [0, "No limit"]] as [v, t]}<option value={v}>{t}</option>{/each}
            </select></label>
        {/if}
        {#if String(l.why ?? "").startsWith("Exam or test")}
          <label>Exam details <input bind:value={form.exam} placeholder="when, format, what you may use" /></label>
        {/if}
        <label class="check"><input type="checkbox" bind:checked={form.longTerm} /> Remember it for weeks (spaced reviews)</label>
        <div class="row"><button class="primary small">Save</button><button type="button" class="small quiet" onclick={() => (form = null)}>Cancel</button></div>
      </form>
    {/if}
    <div class="row">
      <button class="small quiet" onclick={() => (form ? (form = null) : openForm())} aria-expanded={!!form}>Settings</button>
      <button class="small" disabled={store.busy} onclick={() => store.send("/plan")}>Change plan</button>
      <button class="small quiet" onclick={() => store.send("/map")}>Map</button>
      <button class="small quiet" title="Every lesson and how far each idea has grown" onclick={() => store.send("/map all")}>All lessons</button>
      <button class="small quiet" disabled={store.busy} onclick={() => store.send("/practice")}>Practice</button>
    </div>
  {:else}
    <h2>No lesson in this chat yet</h2>
    <p class="small muted">Add your notes, study guides or past papers under Sources first. Then start Learn or Cram: Sage builds the plan from them, and you review it before it starts.</p>
  {/if}

  {#if store.lesson?.due.length}
    <h3>Reviews due</h3>
    <ul class="small plain">{#each store.lesson.due as d}<li>{d.title} <span class="tiny muted">({d.lesson})</span></li>{/each}</ul>
  {/if}

  <h3>Resources</h3>
  {#if store.lesson?.resources?.length}
    <ul class="small plain">{#each store.lesson.resources as r (r.file)}<li><button class="link" onclick={() => browser.open({ title: r.name, file: r.file })}>{r.name}</button></li>{/each}</ul>
  {:else}<p class="tiny muted">Cheat sheets, study guides, flashcards, practice tests and more, made from this lesson and your mistakes.</p>{/if}
  <div class="row">
    <button class="small" disabled={store.busy} onclick={() => store.send("/make")}>Make…</button>
    <button class="small quiet" disabled={!store.home} onclick={() => openPath(`${store.home}${sep}study${sep}resources`)}>Open folder</button>
  </div>

  <!-- A file dragged anywhere over this panel becomes a source (Composer.svelte routes the drop). -->
  <div class="drop" class:on={store.dropSources}>
  <h3>Sources</h3>
  {#if store.lesson?.sources.length}
    <!-- A guide per source (apps/sage/sources.ts ensureGuides): summary, key topics, questions to ask it. -->
    <ul class="small plain srcs">
      {#each store.lesson.sources as s}
        {@const g = store.lesson.guides?.[s]}
        <li>
          {#if g}
            <details><summary>{s}</summary>
              <p class="tiny">{g.summary}</p>
              {#if g.topics.length}<p class="tiny muted">Topics: {g.topics.join(" · ")}</p>{/if}
              {#if g.questions.length}<div class="asks">{#each g.questions as q}<button class="tiny quiet ask" disabled={store.busy} title="Ask your sources this (answer with citations)" onclick={() => store.send(`/ask-sources ${q}`)}>{q}</button>{/each}</div>{/if}
            </details>
          {:else}{s}{#if /\.(pdf|md|txt)$/i.test(s)}<span class="tiny muted"> · reading…</span>{/if}{/if}
          {#if store.lesson.sourcesPath && /\.pdf$/i.test(s)}
            <button type="button" class="link" aria-label="Read PDF: {s}" onclick={() => browser.open({ title: s, file: `${store.lesson?.sourcesPath}${sep}${s}` })}>Read PDF</button>
          {/if}
        </li>
      {/each}
    </ul>
    <form class="row" onsubmit={e => { e.preventDefault(); const q = askSrc.trim(); if (q) { void store.send(`/ask-sources ${q}`); askSrc = ""; } }}>
      <input class="grow" bind:value={askSrc} placeholder="Ask your sources…" aria-label="Ask your sources" />
      <button class="small" disabled={!askSrc.trim() || store.busy}>Ask</button>
    </form>
  {:else}<p class="tiny muted">Drag notes, PDFs or past exams here, or into the sources folder. Sage uses all of them.</p>{/if}
  {#if store.dropSources}<p class="tiny">Drop to add to your sources</p>{/if}
  </div>
  <div class="row">
    <!-- Each session has its own sources folder (apps/sage/lesson.ts sourcesDir). -->
    <button class="small" disabled={!store.lesson?.sourcesPath} onclick={() => openPath(store.lesson!.sourcesPath!)}>Open folder</button>
    <button class="small quiet" disabled={store.busy} onclick={async () => { await store.send("/add-source"); await store.send("/sage-state"); }}>Add text</button>
  </div>

  <!-- A helper session writes these (apps/sage/resources.ts sage-generate), apart from the lesson chat. -->
  <h3>Generate</h3>
  <form class="gen" aria-label="Generate a study resource" onsubmit={e => { e.preventDefault(); makeIt(); }}>
    <fieldset class="kinds">
      <legend class="sr-only">What to make</legend>
      {#each GEN as g (g.type)}
        <label class="kind" class:on={gen.type === g.type} title={g.chat ? `${g.label}: the tutor makes it in the chat` : g.label}>
          <input type="radio" name="gen-kind" value={g.type} bind:group={gen.type} class="sr-only" />
          <span class="name">{g.label}</span>{#if g.chat}<span class="chat" aria-hidden="true">chat</span>{/if}
        </label>
      {/each}
    </fieldset>

    <input bind:value={gen.focus} maxlength="500"
      placeholder={gen.type === "other" ? "Describe it, e.g. a formula sheet" : "Focus (optional), e.g. node 2"}
      aria-label={gen.type === "other" ? "What to make" : "Focus"} />

    {#snippet seg(label: string, opts: readonly (readonly [string, string])[], key: "scope" | "length" | "level" | "out", off: (v: string) => boolean = () => false)}
      <div class="seg" role="radiogroup" aria-label={label}>
        <span class="seg-label">{label}</span>
        <div class="seg-row">
          {#each opts as [v, t]}<button type="button" role="radio" aria-checked={(key === "out" ? output : gen[key]) === v} class:on={(key === "out" ? output : gen[key]) === v} disabled={off(v)} onclick={() => (gen[key] = v)}>{t}</button>{/each}
        </div>
      </div>
    {/snippet}
    <div class="specs">
      {@render seg("From", SCOPE, "scope")}
      {@render seg("Length", LENGTH, "length")}
      {@render seg("Level", LEVEL, "level")}
      {@render seg("As", OUT, "out", v => v === "interactive" && gen.type === "flashcards")}
    </div>

    {#if gen.type === "flashcards"}<p class="tiny muted">Flashcards are available as a page or PDF.</p>{/if}
    {#if kind.chat}<p class="tiny muted">The tutor makes this in the chat.</p>{:else if !settings}<p class="tiny muted">The maker choice is available when Sage loads your settings.</p>{/if}
    <div class="by" role="radiogroup" aria-label="Who makes it">
      <button type="button" role="radio" aria-checked={maker === "chat"} class:on={maker === "chat"} disabled={!!kind.chat || !settings} onclick={() => setMaker("chat")}>
        <b>New chat</b><span>say what you want, then it's made · listed in the sidebar</span></button>
      <button type="button" role="radio" aria-checked={maker === "helper"} class:on={maker === "helper"} disabled={!!kind.chat || !settings} onclick={() => setMaker("helper")}>
        <b>Helper</b><span>in the background · {helperModel}</span></button>
      <button type="button" role="radio" aria-checked={maker === "tutor"} class:on={maker === "tutor"} disabled={!!kind.chat || !settings} onclick={() => setMaker("tutor")}>
        <b>Tutor</b><span>in the chat · {store.state.model?.id ?? "current model"}</span></button>
    </div>

    <button class="go primary" disabled={(gen.type === "other" && !gen.focus.trim()) || (maker === "tutor" && store.busy)}>
      Make {kind.type === "other" ? "it" : kind.label.toLowerCase()}<span aria-hidden="true">→</span>
    </button>
    {#if maker === "tutor" && store.busy}<p class="tiny muted">Wait for the tutor to finish its current reply.</p>{/if}
  </form>

  {#if store.gens.length}
    <ul class="slips" aria-live="polite">
      {#each store.gens as g (g.id)}
        <li class:busy={g.busy} class:err={!!g.error}>
          <span class="state" aria-hidden="true">{#if g.busy}<span class="pen"></span>{:else if g.error}✕{:else}✓{/if}</span>
          <div class="what">
            {#if g.file}<button class="link" onclick={() => browser.open({ title: g.title, file: g.file! })}>{g.title}</button>
            {:else}<span>{g.title}</span>{/if}
            <span class="tiny muted">{g.busy ? "A helper is writing it…" : g.error ? `Could not generate: ${g.error}` : g.note ?? (g.file?.endsWith(".pdf") ? "PDF" : g.file?.endsWith(".html") ? "Interactive page" : "Page")}</span>
          </div>
          {#if !g.busy}<button class="tiny quiet again" aria-label={`${g.error ? "Retry" : "Make again"}: ${g.title}`} title={g.error ? "Retry" : "Make it again"} onclick={() => store.generate(g.ask.type, g.ask.label, g.ask.focus, g.ask.opts)}>{g.error ? "Retry" : "↻"}</button>{/if}
        </li>
      {/each}
    </ul>
  {:else}<p class="tiny muted">Made from this lesson, your mistakes and your sources. A helper works in the background, so your lesson chat stays clean.</p>{/if}
</aside>

<style>
  .drop { border: 1px dashed transparent; border-radius: var(--r); margin: 0 -.5rem; padding: 0 .5rem .1rem; transition: border-color .12s, background-color .12s; }
  .drop.on { border-color: var(--accent); background: var(--accent-soft); }
  .srcs details summary { cursor: pointer; overflow-wrap: anywhere; }
  .srcs details p { margin: .3rem 0; }
  .asks { display: grid; gap: .2rem; margin: .2rem 0 .4rem; }
  .ask { text-align: left; justify-content: flex-start; white-space: normal; border: 1px solid var(--line); border-radius: var(--r); padding: .2rem .45rem; }
  .eyebrow { font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: var(--accent); }
  .meter { height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; margin: .35rem 0 .1rem; }
  .meter i { display: block; height: 100%; background: var(--accent); transition: width .3s; }
  .meth { margin-left: .4rem; padding: 0 .35rem; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); white-space: nowrap; }
  .current-topic { display: block; font-size: .68rem; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: var(--accent); margin-bottom: .1rem; }
  .lesson { border-left: 1px solid var(--line); background: var(--surface); padding: 1.05rem .95rem; overflow-y: auto; overflow-x: hidden; min-height: 0; }
  h2 { font-size: 1.12rem; line-height: 1.3; margin-bottom: .25rem; overflow-wrap: anywhere; }
  h3 { font: 600 .7rem/1.2 var(--display); text-transform: uppercase; letter-spacing: .12em; color: var(--muted); margin: 1.35rem 0 .4rem; padding-top: .75rem; border-top: 1px solid var(--line); }
  .strip { display: flex; gap: 2px; height: 6px; margin: .55rem 0 .35rem; background: var(--line); border: 1px solid var(--line); border-radius: 999px; overflow: hidden; }
  .strip i { flex: 1; background: var(--surface); }
  .strip i.learning { background: var(--sun); } .strip i.short_term { background: var(--accent); } .strip i.long_term { background: var(--block); }
  .strip i.now { box-shadow: inset 0 -2px 0 var(--ink); }
  .nodes { list-style: none; padding: 0; margin: .65rem 0; display: grid; gap: .2rem; }
  .nodes > li { display: flex; gap: .5rem; padding: .42rem .55rem; border-radius: var(--r); font-size: .88rem; border: 1px solid transparent; }
  .nodes > li.now { background: var(--accent-soft); font-weight: 600; border-color: color-mix(in srgb, var(--accent) 42%, var(--line)); }
  .nodes > li.done:not(.now) .t { color: var(--muted); }
  .nodes > li { align-items: flex-start; }
  .settings { padding: .8rem; margin: .5rem 0; }
  .settings h3 { margin: 0; font-size: .9rem; }
  .settings label:not(.check) { display: grid; gap: .25rem; font-size: .85rem; }
  .settings select, .settings input { font-size: .85rem; padding: .35rem .5rem; }
  .nodes .t { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .skip { padding: .1rem .45rem; opacity: 0; transition: opacity .12s; font-weight: 500; flex: none; }
  .nodes > li:hover .skip, .nodes > li.now .skip, .skip:focus-visible { opacity: 1; }
  .mark { width: 1rem; text-align: center; color: var(--muted); flex: none; margin-top: .08rem; }
  .mark.learning { color: var(--prec); } .mark.short_term { color: var(--accent); } .mark.long_term { color: var(--block); }
  .legend .mark { width: auto; margin-top: 0; }
  .gaps { display: block !important; padding: .15rem .55rem .3rem 2rem !important; }
  .gaps ul { margin: .2rem 0 .35rem; padding-left: 1rem; display: grid; gap: .2rem; }
  .gaps li { overflow-wrap: anywhere; }
  .legend { margin-top: .25rem; line-height: 1.5; }
  .plain { padding-left: 1rem; margin: .3rem 0 .65rem; display: grid; gap: .25rem; }
  .plain li { min-width: 0; overflow-wrap: anywhere; }
  .link { border: none; background: none; padding: 0; color: var(--accent); text-align: left; cursor: pointer; font: inherit; text-underline-offset: .18em; max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
  .link:hover { text-decoration: underline; }
  /* Generate: compact chips, readable option rows, clear maker choice, and one primary action. */
  .gen { display: grid; gap: .65rem; margin: .45rem 0 .75rem; }
  .gen > input { font-size: .84rem; padding: .42rem .6rem; min-width: 0; }
  .kinds { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: .32rem; }
  .kind { display: inline-flex; align-items: center; gap: .32rem; padding: .34rem .58rem; border: 1px solid var(--line); border-radius: var(--r);
    background: var(--paper); cursor: pointer; transition: border-color .12s, background-color .12s, color .12s; max-width: 100%; }
  .kind:hover { border-color: var(--ink); }
  .kind:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
  .kind.on { background: var(--primary); color: var(--on-primary); border-color: var(--primary); font-weight: 600; }
  .kind .name { font: 500 .78rem/1.2 var(--display); letter-spacing: .01em; }
  .kind.on .name { font-weight: 600; }
  .kind .chat { font: 600 .62rem/1 var(--display); text-transform: uppercase; letter-spacing: .06em; opacity: .75; }
  .specs { display: grid; gap: .5rem; }
  .seg { display: grid; gap: .24rem; }
  .seg-label { font: 600 .66rem/1.1 var(--display); text-transform: uppercase; letter-spacing: .1em; color: var(--muted); }
  .seg-row { display: flex; flex-wrap: wrap; gap: .25rem; }
  .seg-row button { flex: 1 1 auto; min-width: max-content; border: 1px solid var(--line); border-radius: var(--r); padding: .3rem .52rem; font-size: .75rem; font-weight: 500; background: var(--paper); color: var(--ink); white-space: nowrap; }
  .seg-row button:hover:not(:disabled) { border-color: var(--ink); }
  .seg-row button.on { background: var(--accent-soft); border-color: var(--accent); color: var(--ink); font-weight: 600; }
  .by { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); gap: .35rem; }
  .by button { display: grid; gap: .12rem; text-align: left; align-items: start; padding: .45rem .6rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--paper); min-width: 0; }
  .by button b { font: 600 .8rem/1.2 var(--display); }
  .by button span { font-size: .72rem; line-height: 1.3; color: var(--muted); overflow-wrap: anywhere; white-space: normal; }
  .by button.on { border-color: var(--accent); background: var(--accent-soft); }
  .go { display: flex; justify-content: space-between; align-items: center; padding: .55rem .8rem; font: 600 .86rem/1.1 var(--display); letter-spacing: .02em; }
  .slips { list-style: none; padding: 0; margin: .25rem 0 .6rem; display: grid; gap: .35rem; }
  .slips li { display: flex; gap: .5rem; align-items: flex-start; padding: .45rem .55rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--paper);
    animation: slip .2s ease-out; }
  .slips li.busy { border-color: color-mix(in srgb, var(--sun) 65%, var(--line)); }
  .slips li.err { border-color: color-mix(in srgb, var(--block) 65%, var(--line)); background: var(--block-soft); }
  .slips .state { flex: none; width: 1rem; text-align: center; font-weight: 700; color: var(--accent); margin-top: .1rem; }
  .slips li.err .state { color: var(--block); }
  .slips .what { flex: 1; min-width: 0; display: grid; gap: .12rem; font-size: .84rem; }
  .slips .what > * { overflow-wrap: anywhere; white-space: normal; }
  .slips li.err .what .tiny { color: var(--block); }
  .again { flex: none; padding: .15rem .45rem; font-size: .82rem; }
  @keyframes slip { from { opacity: 0; transform: translateY(-4px); } }
  :global([data-reduced-motion]) .slips li, :global([data-reduced-motion]) .kind { animation: none; transition: none; }
  @media (prefers-reduced-motion: reduce) { .slips li, .kind { animation: none; transition: none; } }
  .pen { display: inline-block; flex: none; width: .8rem; height: .8rem; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--ink); animation: spin .8s linear infinite; }
  :global([data-reduced-motion]) .pen { animation-duration: 2.5s; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
