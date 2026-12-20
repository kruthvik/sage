<script lang="ts">
  import { wheelSideways } from "../lib/hscroll.ts";
  // The side chat in the right pane (apps/sage/side-chat.ts): one tab per task. The learner opens a tab with + for each
  // question or resource they want; Sage's own side work (a delegated job, a visual, a resource) appears in one shared
  // "Sage's work" tab, each job's brief and result, where they can ask about it. The lesson keeps waiting where it is.
  import { tick } from "svelte";
  import { store, type SideTab } from "../lib/store.svelte.ts";
  import Md from "./Md.svelte";

  let draft = $state(""), log: HTMLDivElement | undefined = $state(), input: HTMLTextAreaElement | undefined = $state();
  let tablist: HTMLDivElement | undefined = $state();
  // A new tab exists only on this screen until its first message: then the backend keeps it under this id.
  let fresh = $state<string | null>(null), active = $state<string | null>(null);
  const tabs = $derived<SideTab[]>(store.side?.tabs ?? []);
  const shown = $derived<SideTab[]>(fresh && !tabs.some(t => t.id === fresh) ? [...tabs, { id: fresh, title: "New chat", kind: "chat", busy: false, turns: [] }] : tabs);
  const tab = $derived(shown.find(t => t.id === active) ?? shown.at(-1));
  // Each session has its own tabs: show this session's when the chat opens or the session changes.
  $effect(() => { if (store.state.sessionId) { fresh = null; active = null; void store.sideChat({ load: true }); } });
  // Follow new text only while the learner is at the bottom: every publish (any tab, every 250 ms while one works)
  // replaces the tabs, so scrolling on each one pinned the log and they could not scroll up (2026-12-15).
  let stuck = true, shownId: string | undefined;
  const onScroll = () => { if (log) stuck = log.scrollHeight - log.scrollTop - log.clientHeight < 48; };
  $effect(() => {
    const id = tab?.id; void tab?.turns.length; void tab?.busy; void tab?.live;
    const switched = id !== shownId; shownId = id;
    if (switched || stuck) void tick().then(() => { log?.scrollTo({ top: log.scrollHeight }); stuck = true; });
  });

  // A tab Sage opened for the learner (a resource request, "Ask in side chat"): show it.
  $effect(() => { const id = store.sideFocus; if (id) { active = id; fresh = null; store.sideFocus = null; } });
  $effect(() => {
    const text = store.sideDraft;
    if (text === null) return;
    store.sideDraft = null;
    fresh = active = `chat-${Date.now().toString(36)}`;
    draft = text;
    void tick().then(() => { input?.focus(); input?.setSelectionRange(draft.length, draft.length); });
  });
  let copied = $state(-1), editing = $state(-1), editText = $state("");
  // A new tab's model is kept here until its first message; after that the backend keeps it with the tab.
  let picked = $state<Record<string, string>>({});
  const chosen = $derived(tab ? picked[tab.id] ?? tab.model ?? tab.used ?? "" : "");
  const pickModel = (id: string) => { if (!tab) return; if (tabs.some(t => t.id === tab.id)) void store.sideChat({ tab: tab.id, model: id }); else picked[tab.id] = id; };
  const k = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
  // Edit a learner message, or retry the last reply: that turn and the later ones are dropped, the text is sent again.
  function resend(i: number, text: string) { editing = -1; if (tab && text.trim() && !tab.busy) void store.sideChat({ text: text.trim(), tab: tab.id, from: i }); }
  const lastUser = $derived(tab ? tab.turns.map(t => t.role).lastIndexOf("user") : -1);
  // A side answer quoted into the main chat's message box (first 12 lines), for the tutor to pick up.
  const quoteMain = (text: string) => { store.draft = `> ${text.split("\n").slice(0, 12).join("\n> ")}\n\n`; };
  const copy = (i: number, text: string) => navigator.clipboard.writeText(text).then(() => { copied = i; setTimeout(() => (copied = -1), 1500); }, () => store.toast("Could not copy.", "warning"));
  async function newTab() {
    fresh = active = `chat-${Date.now().toString(36)}`;
    draft = "";
    await tick();
    input?.focus();
  }
  function select(id: string) { active = id; }
  // The shown tab (picked, new, or a task Sage just started) scrolls into view, close button included.
  $effect(() => { const id = tab?.id; void tick().then(() => tablist?.querySelector<HTMLElement>(`[data-tab="${id}"]`)?.parentElement?.scrollIntoView?.({ block: "nearest", inline: "nearest" })); });
  function close(t: SideTab) {
    const i = shown.indexOf(t), next = shown[i + 1] ?? shown[i - 1];
    if (t.id === fresh) fresh = null; else void store.sideChat({ close: t.id });
    if (tab?.id === t.id) active = next?.id ?? null;
  }
  function send(e?: Event) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || tab?.busy) return;
    draft = ""; stuck = true;
    const id = tab?.id ?? `chat-${Date.now().toString(36)}`;
    active = id; if (id === fresh) fresh = null;
    void store.sideChat({ text, tab: id, ...(picked[id] ? { model: picked[id] } : {}) });
  }
  const keys = (e: KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
  function tabKeys(e: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) || !tab) return;
    e.preventDefault();
    const i = shown.indexOf(tab), n = shown.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowLeft" ? -1 : 1) + n) % n;
    select(shown[next]!.id);
    void tick().then(() => tablist?.querySelector<HTMLElement>(`[data-tab="${shown[next]!.id}"]`)?.focus());
  }
</script>

<section class="side" aria-label="Side chat">
  <div class="tabs">
    <div class="tablist" role="tablist" aria-label="Side chats" tabindex="-1" bind:this={tablist} onkeydown={tabKeys} onwheel={wheelSideways}>
      {#each shown as t (t.id)}
        <div class="tab" class:on={t.id === tab?.id} class:task={t.kind === "task"}>
          <button type="button" role="tab" data-tab={t.id} aria-selected={t.id === tab?.id} tabindex={t.id === tab?.id ? 0 : -1} title={t.title} onclick={() => select(t.id)}>
            {#if t.busy}<span class="spin" aria-label="Working"></span>{:else if t.kind === "task"}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5 8 14l8-8" /></svg>{/if}
            <span class="name">{t.title}</span>
          </button>
          <button type="button" class="x" title="Close tab" aria-label="Close {t.title}" disabled={t.busy} onclick={() => close(t)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8" /></svg></button>
        </div>
      {/each}
    </div>
    <button type="button" class="add" title="New side chat" aria-label="New side chat" onclick={newTab}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 5v10M5 10h10" /></svg></button>
  </div>

  <div class="meta">
    <select class="pill" aria-label="Model for this side chat" title="The model this side chat uses. Other side chats keep their own." value={chosen} onfocus={() => store.loadModels()} onchange={e => pickModel(e.currentTarget.value)} disabled={!!tab?.busy}>
      {#if !chosen}<option value="">Default model</option>{/if}
      {#if chosen && !store.models.some(m => `${m.provider}/${m.id}` === chosen)}<option value={chosen}>{chosen}</option>{/if}
      {#each store.models as m}<option value="{m.provider}/{m.id}">{m.name ?? m.id}</option>{/each}
    </select>
    {#if tab?.usage}<span class="tiny muted" title="Context used by this side chat">{tab.usage.tokens === null ? "Context: unknown" : `${k(tab.usage.tokens)} of ${k(tab.usage.window)} tokens (${Math.round(tab.usage.tokens / tab.usage.window * 100)}%)`}</span>{/if}
  </div>

  <div class="log" bind:this={log} onscroll={onScroll} aria-live="polite" role="tabpanel" aria-label={tab?.title ?? "New chat"}>
    {#if !tab?.turns.length}
      <div class="empty">
        <p class="lead">Ask on the side</p>
        <p class="small muted">Each tab is one task. Your lesson waits where it is. For example:</p>
        <ul class="small muted">
          <li>“Explain a debit memo vs. a credit memo using my textbook”</li>
          <li>“Make a practice test on bank reconciliations”</li>
        </ul>
        <p class="tiny muted">When Sage reads your sources or builds something on the side, it shows in the “Sage's work” tab.</p>
      </div>
    {/if}
    {#each tab?.turns ?? [] as t, i (i)}
      {#if t.role === "user" && (t.task !== undefined || (tab?.kind === "task" && i === 0))}
        <!-- One of Sage's jobs (the "Sage's work" tab, apps/sage/side-chat.ts WORK_TAB): its brief, folded when long. -->
        <details class="brief" open={t.text.length < 400}><summary class="tiny muted">Sage started{t.task ? `: ${t.task}` : " this task"}</summary><Md text={t.text} /></details>
      {:else if t.role === "assistant" && t.task !== undefined}
        <div class="assistant" class:err={t.error}><span class="tiny muted">Result: {t.task}</span><Md text={t.text} /></div>
      {:else if t.role === "user" && t.request}
        <!-- A resource request (apps/sage/side-chat.ts requestRows): what was picked, and the exact brief the maker got. -->
        <section class="request" aria-label="Your request">
          <span class="tiny muted">Your request</span>
          <dl>{#each t.request as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}</dl>
          {#if t.brief}<details><summary class="tiny">What Sage was told</summary><pre>{t.brief}</pre></details>{/if}
        </section>
      {:else}
        <div class={t.role} class:err={t.error}>{#if t.role === "user"}
          {#if editing === i}
            <!-- svelte-ignore a11y_autofocus (the learner just pressed Edit) -->
            <textarea class="edit" bind:value={editText} autofocus aria-label="Edit your message"
              onkeydown={e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); resend(i, editText); } else if (e.key === "Escape") editing = -1; }}></textarea>
            <div class="acts on"><button type="button" class="quiet tiny" onclick={() => (editing = -1)}>Cancel</button><button type="button" class="primary tiny" disabled={!editText.trim()} onclick={() => resend(i, editText)}>Send edit</button></div>
          {:else}
            <div class="bubble">{t.text}</div>
            <div class="acts"><button type="button" class="quiet tiny" onclick={() => copy(i, t.text)}>{copied === i ? "Copied" : "Copy"}</button>
              {#if tab?.kind === "chat" && !tab.busy}<button type="button" class="quiet tiny" title="Edit your message and get a new reply" onclick={() => { editText = t.text; editing = i; }}>Edit</button>{/if}</div>
          {/if}{:else}<Md text={t.text} />
          <!-- The maker asked (ask_learner): a press answers with that option; typing an answer works too. -->
          {#if t.options?.length && i === tab!.turns.length - 1 && !tab!.busy}
            <div class="answers" role="group" aria-label="Answers">{#each t.options as o}<button type="button" class="small" onclick={() => void store.sideChat({ text: o, tab: tab!.id })}>{o}</button>{/each}</div>
          {/if}
          <div class="acts">{#if !t.error}<button type="button" class="quiet tiny" onclick={() => copy(i, t.text)}>{copied === i ? "Copied" : "Copy"}</button><button type="button" class="quiet tiny" title="Put this in your message to the main chat" onclick={() => quoteMain(t.text)}>Quote in main chat</button>{/if}
            {#if tab?.kind === "chat" && !tab.busy && i === tab.turns.length - 1 && lastUser >= 0}<button type="button" class="quiet tiny" title="Ask again and get a new reply in place of this one" onclick={() => resend(lastUser, tab!.turns[lastUser]!.text)}>Retry</button>{/if}</div>{/if}</div>
      {/if}
    {/each}
    {#if tab?.busy}
      {#if tab.live?.trim()}<div class="assistant live"><Md text={tab.live} /></div>{/if}
      <div class="row thinking"><span class="spin" aria-hidden="true"></span><span class="tiny muted">{tab.step ?? (tab.live?.trim() ? "Writing…" : tab.kind === "task" ? "Working on it…" : "Thinking…")}</span>
        {#if tab.kind === "chat"}<button type="button" class="quiet tiny stop" onclick={() => void store.sideChat({ stop: tab!.id })}>Stop</button>{/if}</div>
    {/if}
  </div>
  <form onsubmit={send}>
    <textarea bind:this={input} bind:value={draft} rows="2" placeholder={tab?.kind === "task" ? "Ask about this task…" : "Ask on the side…"} aria-label="Message the side chat" onkeydown={keys}></textarea>
    <button class="primary small" disabled={!draft.trim() || tab?.busy}>Send</button>
  </form>
</section>

<style>
  .side { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: .5rem; padding: .25rem .75rem .75rem; }
  .tabs { display: flex; align-items: center; gap: .25rem; border-bottom: 1px solid var(--line); padding-bottom: .4rem; }
  .tablist { flex: 1; min-width: 0; display: flex; gap: .25rem; overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain; }
  .tab { flex: 0 1 11rem; min-width: 5.5rem; display: flex; align-items: center; max-width: 11rem; border: 1px solid transparent; border-radius: var(--r); transition: background .12s ease-out, border-color .12s ease-out; }
  .tab:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
  .tab.on { background: var(--raised); border-color: var(--line); }
  .tab > button[role="tab"] { min-width: 0; display: flex; align-items: center; gap: .35rem; padding: .3rem .2rem .3rem .55rem; border: 0; background: none; font-size: .8rem; color: var(--muted); }
  .tab.on > button[role="tab"] { color: var(--ink); font-weight: 600; }
  .tab > button[role="tab"]:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r); }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tab svg, .add svg { flex: none; width: .85rem; height: .85rem; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .task > button[role="tab"] svg { color: var(--accent); }
  .x { flex: none; display: grid; place-items: center; width: 1.4rem; height: 1.4rem; margin-right: .15rem; padding: 0; border: 0; border-radius: 999px; background: none; color: var(--muted); opacity: 0; transition: opacity .12s ease-out; }
  .tab:hover .x, .tab.on .x, .x:focus-visible { opacity: 1; }
  .x:hover:not(:disabled) { color: var(--ink); background: color-mix(in srgb, var(--ink) 8%, transparent); }
  .add { flex: none; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; padding: 0; border-radius: 999px; }
  .spin { flex: none; width: .7rem; height: .7rem; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--accent) 30%, transparent); border-top-color: var(--accent); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  :global([data-reduced-motion]) .spin { animation: none; }
  .log { flex: 1; min-height: 0; overflow-y: auto; display: grid; align-content: start; gap: .6rem; font-size: .92rem; }
  .empty { margin: .75rem 0; padding: 1rem; border: 1px dashed var(--line); border-radius: var(--r-lg); text-align: left; }
  .empty .lead { margin: 0 0 .25rem; font: 400 1.15rem/1.2 var(--serif); }
  .empty p { margin: 0 0 .35rem; }
  .empty ul { margin: 0 0 .5rem; padding-left: 1.1rem; }
  .brief { display: grid; gap: .2rem; padding: .55rem .7rem; border-left: 2px solid var(--accent); background: var(--accent-soft); border-radius: 0 var(--r) var(--r) 0; font-size: .86rem; }
  .brief :global(p:last-child) { margin-bottom: 0; }
  .brief summary { cursor: pointer; }
  .request { display: grid; gap: .35rem; padding: .6rem .75rem; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); font-size: .86rem; }
  .request dl { display: grid; grid-template-columns: max-content 1fr; gap: .15rem .75rem; margin: 0; }
  .request dt { color: var(--muted); }
  .request dd { margin: 0; overflow-wrap: anywhere; }
  .request summary { cursor: pointer; color: var(--muted); }
  .request pre { margin: .35rem 0 0; max-height: 16rem; overflow: auto; white-space: pre-wrap; font: .75rem/1.45 var(--mono); color: var(--muted); }
  .answers { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .4rem; }
  .user { justify-self: end; max-width: 88%; }
  .bubble { padding: .4rem .75rem; border-radius: 14px 14px 4px 14px; background: var(--accent-soft); white-space: pre-wrap; overflow-wrap: anywhere; }
  .assistant { min-width: 0; overflow-wrap: anywhere; }
  .assistant :global(p:first-child) { margin-top: 0; }
  .err { color: var(--block); }
  .thinking { margin: 0; gap: .45rem; align-items: center; }
  .stop { margin-left: auto; }
  .acts { display: flex; gap: .2rem; margin-top: .2rem; opacity: 0; transition: opacity .12s ease-out; }
  .assistant:hover .acts, .user:hover .acts, .acts:focus-within, .acts.on { opacity: 1; }
  .user .acts { justify-content: flex-end; }
  .edit { width: 100%; min-height: 3.2rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); padding: .4rem .6rem; font: inherit; font-size: .9rem; }
  .meta { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .meta select { max-width: 100%; }
  .acts button { color: var(--muted); padding: .15rem .5rem; }
  .acts .primary { color: var(--on-accent); }
  form { display: flex; align-items: flex-end; gap: .4rem; padding: .35rem; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--surface); }
  form:focus-within { border-color: color-mix(in srgb, var(--accent) 70%, var(--line)); }
  textarea { flex: 1; min-width: 0; resize: none; border: none; background: transparent; padding: .3rem .4rem; font: inherit; font-size: .9rem; outline: none; box-shadow: none; }
</style>
