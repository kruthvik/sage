<script lang="ts">
  import { store } from "../lib/store.svelte.ts";
  import { openPath } from "../lib/os.ts";
  import { browser } from "../lib/browser.svelte.ts";

  const MARK = { new: "○", learning: "◐", short_term: "●", long_term: "★" } as const;
  const WORD = { new: "not started", learning: "learning", short_term: "mastered (short term)", long_term: "mastered (long term)" } as const;
  const l = $derived(store.lesson?.lesson);
  const mastered = $derived(l ? l.nodes.filter((n: any) => n.level === "short_term" || n.level === "long_term").length : 0);
  const sep = $derived(store.home.includes("\\") ? "\\" : "/");

  // Lesson settings: the intake choices, changeable mid-lesson (apps/sage lesson.ts sage-lesson-set validates them).
  let form = $state<{ strictness: string; level: string; longTerm: boolean; method: string; budget: number; exam: string } | null>(null);
  const openForm = () => {
    form = { strictness: l.strictness ?? (l.mode === "cram" ? "strict" : "normal"), level: l.level, longTerm: !!l.longTerm, method: l.method ?? "normal",
      budget: l.budget ?? 0, exam: String(l.why ?? "").replace(/^Exam or test:?\s*/, "") };
  };
  // The file kinds of apps/sage/resources.ts RESOURCES (maps, recaps and activities need the chat: "Make…" above).
  const GEN = [["cheatsheet", "Cheat sheet"], ["guide", "Study guide"], ["flashcards", "Flashcards"], ["test", "Practice test"], ["worked", "Worked examples"],
    ["mistakes", "My mistakes"], ["summary", "Summary"], ["glossary", "Glossary"], ["timeline", "Timeline"], ["other", "Something else (describe it)"]] as const;
  let genType = $state<string>("cheatsheet"), genFocus = $state(""), genPdf = $state(false);
  async function saveForm() {
    if (!form) return;
    await store.run(store.pi.call({ type: "prompt", message: `/sage-lesson-set ${JSON.stringify(form)}` }));
    form = null;
  }
</script>

<aside class="lesson" aria-label="Lesson" data-drop="sources">
  {#if l}
    <h2>{l.topic}</h2>
    <p class="tiny muted">{l.mode === "cram" ? "Cram" : l.method === "ptasd" ? "PTASD" : "Learn"} · mastery: {l.strictness ?? (l.mode === "cram" ? "strict" : "normal")} · {mastered}/{l.nodes.length} mastered · {l.answered} answers</p>
    <!-- One block per idea, coloured by how far it has grown (the same facts as the text above and the marks below). -->
    <div class="strip" aria-hidden="true">{#each l.nodes as n, i}<i class={n.level} class:now={i === l.current}></i>{/each}</div>
    {#if l.target}<details class="small"><summary>What the exam tests</summary><p class="small">{l.target}</p></details>{/if}

    <ol class="nodes">
      {#each l.nodes as n, i}
        <li class:now={i === l.current} class:done={n.done} aria-current={i === l.current ? "step" : undefined}>
          <span class="mark {n.level}" aria-hidden="true">{MARK[n.level as keyof typeof MARK] ?? "○"}</span>
          <span class="t">{n.title}<span class="sr-only">, {WORD[n.level as keyof typeof WORD]}</span></span>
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
        <label>Study method
          <select bind:value={form.method}>
            <option value="normal">Teach first, then practise</option>
            <option value="ptasd">PTASD: preread, test, study the gaps</option>
          </select></label>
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
    <h2>No lesson yet</h2>
    <p class="small muted">Start one from the left, or ask Sage to teach you something. The plan and your mastery show here.</p>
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
    <ul class="small plain">{#each store.lesson.sources as s}<li>{s}</li>{/each}</ul>
  {:else}<p class="tiny muted">Drag notes, PDFs or past exams here, or into the sources folder. Sage uses all of them.</p>{/if}
  {#if store.dropSources}<p class="tiny">Drop to add to your sources</p>{/if}
  </div>
  <div class="row">
    <button class="small" disabled={!store.home} onclick={() => openPath(`${store.home}${sep}sources`)}>Open folder</button>
    <button class="small quiet" disabled={store.busy} onclick={() => store.send("/add-source")}>Add text</button>
  </div>

  <!-- A helper session writes these (apps/sage/resources.ts sage-generate), apart from the lesson chat. -->
  <h3>Generate</h3>
  <form class="gen" onsubmit={e => { e.preventDefault(); const k = GEN.find(g => g[0] === genType)!; store.generate(k[0], k[1], genFocus.trim(), genPdf); genFocus = ""; }}>
    <select bind:value={genType} aria-label="What to generate">{#each GEN as [v, t]}<option value={v}>{t}</option>{/each}</select>
    <input bind:value={genFocus} placeholder={genType === "other" ? "What should it make? e.g. journal entry templates" : "Focus (optional), e.g. node 2"} aria-label={genType === "other" ? "What to make" : "Focus"} maxlength="500" />
    <div class="row">
      <label class="tiny check"><input type="checkbox" bind:checked={genPdf} /> As a PDF</label>
      <button class="small primary" disabled={genType === "other" && !genFocus.trim()}>Generate</button>
    </div>
  </form>
  {#if store.gens.length}
    <ul class="small plain gens" aria-live="polite">
      {#each store.gens as g (g.id)}
        <li>
          {#if g.busy}<span class="pen" aria-hidden="true"></span> <span class="muted">A helper is writing {g.title}…</span>
          {:else if g.error}<span class="err">{g.error}</span>
          {:else if g.file}<button class="link" onclick={() => browser.open({ title: g.title, file: g.file! })}>{g.title}{g.file.endsWith(".pdf") ? " (PDF)" : ""}</button>{#if g.note}<span class="tiny muted">{g.note}</span>{/if}{/if}
        </li>
      {/each}
    </ul>
  {:else}<p class="tiny muted">Review materials from this lesson, your mistakes and your sources. A helper makes them, so your lesson chat stays clean.</p>{/if}
</aside>

<style>
  .drop { border: 1px dashed transparent; border-radius: var(--r); margin: 0 -.5rem; padding: 0 .5rem .1rem; transition: border-color .12s, background-color .12s; }
  .drop.on { border-color: var(--accent); background: var(--accent-soft); }
  .lesson { border-left: 1px solid var(--line); background: var(--surface); padding: 1.1rem 1rem; overflow-y: auto; overflow-x: hidden; min-height: 0; }
  h2 { font-size: 1.15rem; margin-bottom: .2rem; }
  h3 { font: 600 .7rem/1.2 var(--display); text-transform: uppercase; letter-spacing: .14em; color: var(--muted); margin-top: 1.6rem; padding-top: .7rem; border-top: 1px solid var(--line); }
  .strip { display: flex; gap: 2px; height: 8px; margin: .5rem 0 .3rem; background: var(--ink); border: 2px solid var(--ink); }
  .strip i { flex: 1; background: var(--surface); }
  .strip i.learning { background: var(--sun); } .strip i.short_term { background: var(--accent); } .strip i.long_term { background: var(--block); }
  .strip i.now { box-shadow: inset 0 -2px 0 var(--ink); }
  .nodes { list-style: none; padding: 0; margin: .6rem 0; display: grid; gap: .1rem; }
  .nodes > li { display: flex; gap: .5rem; padding: .32rem .45rem; border-radius: 0 var(--r) var(--r) 0; font-size: .9rem; border-left: 2px solid transparent; }
  .nodes > li.now { background: var(--accent-soft); font-weight: 600; border-left-color: var(--ink); }
  .nodes > li.done:not(.now) .t { color: var(--muted); }
  .nodes > li { align-items: center; }
  .settings { padding: .8rem; margin: .5rem 0; }
  .settings h3 { margin: 0; font-size: .9rem; }
  .settings label:not(.check) { display: grid; gap: .25rem; font-size: .85rem; }
  .settings select, .settings input { font-size: .85rem; padding: .35rem .5rem; }
  .nodes .t { flex: 1; min-width: 0; }
  .skip { padding: .05rem .45rem; opacity: 0; transition: opacity .12s; font-weight: 500; }
  .nodes > li:hover .skip, .nodes > li.now .skip, .skip:focus-visible { opacity: 1; }
  .mark { width: 1rem; text-align: center; color: var(--muted); }
  .mark.learning { color: var(--prec); } .mark.short_term { color: var(--accent); } .mark.long_term { color: var(--block); }
  .legend .mark { width: auto; }
  .gaps { display: block !important; padding-left: 1.9rem !important; }
  .gaps ul { margin: .2rem 0 .4rem; padding-left: 1rem; }
  .legend { margin-top: .2rem; }
  .plain { padding-left: 1rem; margin: .3rem 0 .6rem; }
  .link { border: none; background: none; padding: 0; color: var(--accent); text-align: left; cursor: pointer; font: inherit; text-underline-offset: .18em; }
  .link:hover { text-decoration: underline; }
  .gen { display: grid; gap: .35rem; margin: .4rem 0; }
  .gen select, .gen input { font-size: .85rem; padding: .3rem .5rem; }
  .gen .row { display: flex; gap: .6rem; align-items: center; justify-content: space-between; }
  .gens li { flex-wrap: wrap; }
  .gens li { display: flex; gap: .4rem; align-items: center; margin: .2rem 0; } .gens .err { color: var(--block); }
  .pen { flex: none; width: .8rem; height: .8rem; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--ink); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
