<script lang="ts">
  import { store } from "../lib/store.svelte.ts";
  import { allThemes, applyLayout, applyTheme, contrast, type Theme } from "../lib/themes.ts";
  import { LAYOUT_DEFAULTS, type MemoryName, type TtsPrefs, type TutorSettings } from "../lib/store.svelte.ts";
  import { tts, TTS_PRESETS, KOKORO_VOICES } from "../lib/tts.svelte.ts";
  import VoicePicker from "./VoicePicker.svelte";
  import { openPath, openUrl, sageCli } from "../lib/os.ts";
  import { isTauri } from "../lib/pi.ts";
  import { usageConsent } from "../lib/telemetry.svelte.ts";
  import ExtensionHub from "./ExtensionHub.svelte";
  import Dock from "./Dock.svelte";
  import MdEditor from "./MdEditor.svelte";

  let out = $state(""), working = $state(false), pkg = $state(""), piArgs = $state("");
  let memTab = $state<MemoryName>("brain");
  // [file, name on disk, short label, what it is]
  const MEM_TABS: [MemoryName, string, string, string][] = [
    ["brain", "brain.md", "Your preferences", "Your goals and how you want to be taught, in your own words. Sage reads it before every reply. It always wins over the guide."],
    ["guide", "guide.md", "Teaching guide", "How Sage teaches you, built from its notes, your mistakes and brain.md. Edit it freely: Sage keeps your changes when it rebuilds it."],
    ["learner", "learner.md", "How you learn", "Sage's dated notes on how you learn best, across all lessons. Every 5 notes it rebuilds the guide. Forget any note you disagree with."],
    ["progress", "progress.md", "Mistakes", "Sage's notes on your mistakes and misconceptions in the material."],
  ];

  let promptName = $state("tutor");
  const prompt = $derived(store.config?.prompts.find(p => p.name === promptName));
  const saveTeaching = (v: Partial<TutorSettings>) => { if (store.config) void store.saveTutorSettings({ ...store.config.settings, ...v }); };
  // Accounts: Pi's sign-in, run inside Sage (apps/sage/accounts.ts). Its prompts show here; the sign-in page opens once.
  let find = $state(""), keyFor = $state(""), keyText = $state(""), opened = "";
  const providers = $derived((store.auth?.providers ?? []).filter(p => !find.trim() || `${p.name} ${p.id}`.toLowerCase().includes(find.trim().toLowerCase())));
  const signing = $derived(store.auth?.providers.find(p => p.id === store.auth?.busy));
  const authDialog = $derived(store.dialogs.find(d => d.auth));
  $effect(() => { const u = store.auth?.step.url; if (u && u !== opened) { opened = u; void openUrl(u); } });
  // An empty key still starts the login: some services ask for other things or take no key (llama.cpp: a server URL).
  function saveKey(id: string) { store.login(id, "api_key", keyText.trim()); keyText = ""; keyFor = ""; }
  // A custom endpoint: any OpenAI-, Anthropic- or Google-compatible server (Ollama, LM Studio, vLLM, a proxy).
  const API_TYPES = [["openai-completions", "OpenAI chat completions (Ollama, LM Studio, vLLM…)"], ["openai-responses", "OpenAI responses"], ["anthropic-messages", "Anthropic messages"], ["google-generative-ai", "Google Gemini"]] as const;
  let ep = $state({ open: false, name: "", baseUrl: "", api: "openai-completions", apiKey: "", models: "" });
  const epModels = $derived(ep.models.split(/[\n,]/).map(m => m.trim()).filter(Boolean));
  function addEndpoint() {
    void store.saveEndpoint({ name: ep.name.trim(), baseUrl: ep.baseUrl.trim(), api: ep.api, apiKey: ep.apiKey.trim() || undefined, models: epModels });
    ep = { open: false, name: "", baseUrl: "", api: "openai-completions", apiKey: "", models: "" };
  }
  // Sections in page order, grouped as the side list shows them.
  const TOC = [
    ["accounts", "Accounts", "login sign in sign out api key model service provider", "Account"],
    ["models", "Models", "tutor helper grader model ai llm", "Account"],
    ["privacy", "Privacy", "usage reporting telemetry anonymous active study time completed lesson counts", "Account"],
    ["memory", "Brain and memory", "brain.md guide.md learner.md progress.md teaching guide learner brain progress mistakes notes markdown edit", "Learning"],
    ["prompts", "System prompts", "edit reset instructions tutor prompts markdown", "Learning"],
    ["teaching", "Teaching", "lesson detail tone examples language learning guide", "Learning"],
    ["look", "Theme", "colour color contrast dark light mode", "Appearance"],
    ["layout", "Layout and text", "font text size width line height accent panel sidebar", "Appearance"],
    ["shows", "What Sage shows", "tool details thinking correct verdict questions motion", "Appearance"],
    ["board", "Whiteboard", "board narration voice pause step view stage prompt", "Voice"],
    ["voice", "Read aloud", "tts speech audio voice speed pronunciation", "Voice"],
    ["mic", "Voice input", "microphone speech to text stt dictation whisper speak", "Voice"],
    ["hub", "Extension hub", "install package skills template tools", "Advanced"],
    ["pi", "Pi", "packages update terminal extensions commands", "Advanced"],
    ["files", "Your files", "folder data location sources resources sessions", "Advanced"],
    ["keys", "Keys", "keyboard shortcuts hotkeys zoom", "Advanced"],
  ] as const;
  let page: HTMLDivElement | undefined = $state(), search: HTMLInputElement | undefined = $state();
  let query = $state(""), active = $state("accounts");
  // Opened from elsewhere at a section (store.settingsAt), for example the new session page's "Your teaching guide".
  $effect(() => { if (page && store.settingsAt) { const id = store.settingsAt; store.settingsAt = ""; void Promise.resolve().then(() => jump(id)); } });
  const hits = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return TOC.filter(([, label, terms]) => words.every(word => `${label.toLowerCase()} ${terms}`.includes(word)));
  });
  const shown = $derived(new Set<string>(hits.map(([id]) => id)));
  const current = $derived(shown.has(active) ? active : hits[0]?.[0]);
  function track() {
    if (!page) return;
    const top = page.getBoundingClientRect().top + 90;
    for (const [id] of hits) {
      const section = document.getElementById(id);
      if (section && section.getBoundingClientRect().top <= top) active = id;
    }
  }
  function jump(id: string) {
    if (!shown.has(id)) return;
    const section = document.getElementById(id);
    if (!section) return;
    section.querySelector("h2")?.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start" });
    active = id;
  }
  function clearSearch() { query = ""; search?.focus(); }
  function searchKey(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Escape" && query) {
      event.preventDefault();
      event.stopPropagation();
      clearSearch();
    } else if (event.key === "Enter" && hits[0]) {
      event.preventDefault();
      jump(hits[0][0]);
    }
  }
  // Settings → Models: "" = the tutor's own model.
  const modelKey = (m: { provider?: string; id?: string }) => `${m.provider}/${m.id}`;
  const setRole = (role: string, v: string) => saveTeaching({ models: { ...store.config!.settings.models, [role]: v } });
  const ROLES: [string, string, string][] = [
    ["helper", "Helper", "Writes Generate items, side answers, whiteboards, visuals and research. A fast, cheap model is often enough."],
    ["grader", "Grader", "Checks your open answers. A strong model grades more fairly."],
    ["advisor", "Advisor", "Gives Sage a second opinion on hard calls, such as whether your plan covers the exam. A strong model helps most."],
  ];
  // Settings → Extension hub → Make your own: each starts a builder session with the sentence ready to finish.
  const MAKE: [string, string][] = [["An extension (a tool or /command)", "/build I want a Pi extension that "], ["An app theme", "/build I want an app theme that looks like "], ["A skill", "/build I want a skill that "], ["A prompt template", "/build I want a /command prompt that "]];
  const canBuild = $derived(store.opening === null && store.status.state === "ready" && !!store.auth?.providers.some(p => p.ready));
  const buildWhy = $derived(store.status.state !== "ready" ? "Sage is starting. Try again in a moment." : !store.auth?.providers.some(p => p.ready) ? "Sign in to a model service under Accounts first: Sage builds it with a model." : "");
  const build = async (text: string) => { if (await store.newSession()) { store.draft = text; document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus(); } };
  const CHOICES: ["detail" | "tone" | "examples", string][] = [["detail", "Lesson detail"], ["tone", "Tone"], ["examples", "Examples"]];
  const CHOICE_LABELS: Record<string, Record<string, string>> = {
    detail: { brief: "Brief", normal: "Normal", thorough: "Thorough" },
    tone: { warm: "Warm", neutral: "Neutral", direct: "Direct" },
    examples: { first: "Example first", after: "Rule first", either: "Sage decides" },
  };
  const sep = $derived(store.home.includes("\\") ? "\\" : "/");
  const at = (...p: string[]) => [store.home, ...p].join(sep);
  const save = () => { store.savePrefs(); applyTheme(store.prefs.theme); applyLayout(store.prefs); document.documentElement.toggleAttribute("data-reduced-motion", store.prefs.reducedMotion); };
  const pickTheme = (id: string) => { store.prefs.theme = id; save(); };
  // A custom accent that is hard to read on the theme's page: its contrast ratio, else 0.
  const accentLow = $derived.by(() => {
    void store.prefs.theme;
    const a = store.prefs.accent, paper = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
    if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(paper)) return 0;
    const c = contrast(a, paper);
    return c < 3 ? c : 0;
  });
  const tts_ = $derived(store.prefs.tts);
  const setTts = (v: Partial<TtsPrefs>) => { Object.assign(store.prefs.tts, v); store.savePrefs(); tts.retune(); };

  // Swatch colours: a theme's own tokens, else warm paper.
  const sw = (th: Theme, k: string, light: string, dark: string) => th.tokens?.[k] ?? (th.mode === "dark" ? dark : light);

  // What Pi loaded into this session, grouped by where it came from (your extensions, skills, prompt templates).
  const loaded = $derived.by(() => {
    const groups = new Map<string, { kind: string; names: string[] }>();
    for (const c of store.commands) {
      const where = c.sourceInfo?.baseDir ?? c.sourceInfo?.path ?? "(built in)";
      const g = groups.get(where) ?? { kind: String(c.source), names: [] as string[] };
      g.names.push(`/${c.name}`); groups.set(where, g);
    }
    return [...groups].map(([where, g]) => ({ where, short: where.split(/[\\/]/).filter(Boolean).slice(-2).join("/"), ...g }));
  });

  async function cli(args: string[], restart = false) {
    working = true; out = `$ sage ${args.join(" ")}\n`;
    const r = await sageCli(args);
    working = false;
    if (!r) out += "Could not run the command. Wait until Sage is ready, then try again.";
    else { out += r.output.trim() || (r.ok ? "Done." : "Failed."); if (r.ok && restart) { out += "\nRestarting Sage to load the change…"; await store.pi.restart(); } }
  }
  const splitArgs = (s: string) => (s.match(/"[^"]*"|\S+/g) ?? []).map(a => a.replace(/^"|"$/g, ""));
  async function terminal() {
    if (!isTauri()) return store.toast("Run in a terminal: sage pi");
    const { invoke } = await import("@tauri-apps/api/core");
    await store.run(invoke("open_pi_terminal"));
  }
</script>

<div class="settings">
<div class="settings-layout">
<div class="page stack" bind:this={page} onscroll={track}>
  <header class="settings-head stack">
    <div class="title-row">
      <h1 id="settings-title" tabindex="-1">Settings</h1>
      <button type="button" class="back" title="Back to the chat (Ctrl+,)" onclick={() => (store.view = "chat")}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m11.5 5-5 5 5 5" /></svg>Back to chat</button>
    </div>
    <div class="search-row">
      <input type="search" bind:this={search} bind:value={query} placeholder="Search settings" aria-label="Search settings" onkeydown={searchKey} />
      {#if query}<button type="button" class="quiet small" onclick={clearSearch}>Clear search</button>{/if}
    </div>
    <p class="search-status small muted" role="status">{query.trim() ? hits.length ? `${hits.length} matching ${hits.length === 1 ? "section" : "sections"}` : "No matching settings. Try another word or clear search." : ""}</p>
    {#if hits.length}
      <label class="section-picker small">Jump to section
        <select value={current} onchange={e => jump(e.currentTarget.value)}>
          {#each hits as [id, label] (id)}<option value={id}>{label}</option>{/each}
        </select>
      </label>
    {/if}
  </header>

  <section class="card stack" id="accounts" hidden={!shown.has("accounts")}>
    <h2 tabindex="-1">Accounts</h2>
    <p class="small muted">Sign in with your subscription (Claude, ChatGPT, GitHub Copilot…) or paste an API key. Your login stays on this computer.</p>
    {#if signing}
      <div class="signin stack" role="status" aria-live="polite">
        <strong>Signing in to {signing.name}…</strong>
        {#if store.auth?.step.code}
          <div class="row"><span class="code">{store.auth.step.code}</span>
            <button class="small" onclick={() => navigator.clipboard?.writeText(store.auth!.step.code!).then(() => store.toast("Code copied."))}>Copy code</button></div>
        {/if}
        {#if store.auth?.step.text}<p class="small" style="white-space:pre-wrap">{store.auth.step.text}</p>{/if}
        {#if store.auth?.step.url}
          <p class="small muted">The sign-in page opened in your browser. Finish there, then come back.
            <button class="quiet tiny" onclick={() => openUrl(store.auth!.step.url!)}>Open it again</button>
            <button class="quiet tiny" onclick={() => navigator.clipboard?.writeText(store.auth!.step.url!).then(() => store.toast("Link copied."))}>Copy the link</button></p>
        {/if}
        {#if authDialog}<Dock d={authDialog} />{/if}
        <div class="row"><button class="small quiet" onclick={() => store.cancelLogin()}>Cancel</button></div>
      </div>
    {/if}
    {#if !store.auth}<p class="tiny muted">{store.status.state === "ready" ? "Loading the list of services…" : "Sage is starting…"}</p>
    {:else}
      <input bind:value={find} placeholder="Find a service (Anthropic, OpenAI, Google, OpenRouter…)" aria-label="Find a model service" />
      <ul class="providers">
        {#each providers as p (p.id)}
          <li>
            <span class="pname">{p.name}</span>
            {#if p.custom}<span class="tag ok">Custom endpoint</span>{:else if p.saved === "oauth"}<span class="tag ok">Signed in</span>{:else if p.saved}<span class="tag ok">{p.id === "llama.cpp" ? "Connected" : "API key saved"}</span>{:else if p.ready}<span class="tag" title="Found in an environment variable or another tool's settings">Set up outside Sage</span>{/if}
            <span class="spacer"></span>
            {#if p.account && p.saved !== "oauth"}<button class="small" class:primary={!p.ready} disabled={!!store.auth.busy} title={p.account} onclick={() => store.login(p.id, "oauth")}>Sign in</button>{/if}
            {#if p.key && !p.saved}<button class="small quiet" disabled={!!store.auth.busy} onclick={() => { keyFor = keyFor === p.id ? "" : p.id; keyText = ""; }}>{p.id === "llama.cpp" ? "Connect" : "API key"}</button>{/if}
            {#if p.saved}<button class="small quiet" disabled={!!store.auth.busy} onclick={() => store.logout(p.id)}>{p.id === "llama.cpp" ? "Disconnect" : "Sign out"}</button>{/if}
            {#if p.custom}<button class="small quiet danger" disabled={!!store.auth.busy} onclick={() => store.removeEndpoint(p.id)}>Remove</button>{/if}
            {#if keyFor === p.id}
              <form class="row keyrow" onsubmit={e => { e.preventDefault(); saveKey(p.id); }}>
                <input type="password" bind:value={keyText} placeholder={p.id === "llama.cpp" ? "API key, if your server uses one" : `Paste your ${p.name} API key`} aria-label="{p.name} API key" autocomplete="off" style="flex:1" />
                <button class="small primary">{p.id === "llama.cpp" ? "Connect" : "Save"}</button>
              </form>
              {#if p.id === "llama.cpp"}<p class="tiny muted keyrow">Start the llama.cpp server (<code>llama serve</code>) first. Sage then asks for its address; leave it empty for http://127.0.0.1:9931.</p>{/if}
            {/if}
          </li>
        {:else}<li class="tiny muted">No service matches "{find}".</li>{/each}
      </ul>
      {#if !ep.open}
        <button class="small quiet" style="align-self:flex-start" onclick={() => (ep.open = true)}>Add a custom endpoint…</button>
      {:else}
        <form class="stack endpoint" onsubmit={e => { e.preventDefault(); addEndpoint(); }}>
          <strong class="small">Custom endpoint</strong>
          <p class="tiny muted">Any server that speaks an OpenAI-, Anthropic- or Google-style API: Ollama, LM Studio, vLLM, a proxy.</p>
          <label class="field"><span class="label">Name</span><input bind:value={ep.name} placeholder="My Ollama" required /></label>
          <label class="field"><span class="label">Server URL</span><input bind:value={ep.baseUrl} placeholder="http://localhost:11434/v1" inputmode="url" required /></label>
          <label class="field"><span class="label">API type</span>
            <select bind:value={ep.api}>{#each API_TYPES as [v, label] (v)}<option value={v}>{label}</option>{/each}</select></label>
          <label class="field"><span class="label">API key (optional)</span><input type="password" bind:value={ep.apiKey} autocomplete="off" placeholder="Leave empty for a local server" /></label>
          <label class="field"><span class="label">Model IDs (one per line or comma-separated)</span><textarea bind:value={ep.models} rows="2" placeholder="qwen3:8b" required></textarea></label>
          <div class="row">
            <button class="small primary" disabled={!ep.name.trim() || !ep.baseUrl.trim() || !epModels.length}>Add endpoint</button>
            <button type="button" class="small quiet" onclick={() => (ep.open = false)}>Cancel</button>
          </div>
        </form>
      {/if}
    {/if}
  </section>

  <section class="card stack" id="models" hidden={!shown.has("models")}>
    <h2 tabindex="-1">Models</h2>
    <p class="small muted">The tutor teaches in the chat. Helpers do side work. If a model is not available, Sage uses the tutor's.</p>
    {#if store.config}
      {@const st = store.config.settings}
      <div class="field">
        <label class="label" for="model-tutor">Tutor</label>
        <select id="model-tutor" value={store.state.model ? modelKey(store.state.model) : ""} disabled={!store.models.length}
          onchange={e => { const [p, ...id] = e.currentTarget.value.split("/"); void store.setModel(p!, id.join("/")); }}>
          {#if !store.state.model}<option value="">Pick a model</option>{/if}
          {#each store.models as m (modelKey(m))}<option value={modelKey(m)}>{m.name ?? m.id} · {m.provider}</option>{/each}
        </select>
      </div>
      {#each ROLES as [role, label, about] (role)}
        <div class="field">
          <label class="label" for="model-{role}">{label}</label>
          <div class="stack" style="gap:.2rem">
            <select id="model-{role}" value={st.models?.[role] ?? ""} onchange={e => setRole(role, e.currentTarget.value)}>
              <option value="">Same as the tutor</option>
              {#each store.models as m (modelKey(m))}<option value={modelKey(m)}>{m.name ?? m.id} · {m.provider}</option>{/each}
            </select>
            <span class="tiny muted">{about}</span>
          </div>
        </div>
      {/each}
      {#if !store.models.length}<p class="tiny muted">Sign in under Accounts to see your models.</p>{/if}
    {:else}<p class="tiny muted">Model settings open when Sage is ready.</p>{/if}
  </section>

  <section class="card stack" id="privacy" hidden={!shown.has("privacy")}>
    <h2 tabindex="-1">Privacy</h2>
    <label class="check"><input type="checkbox" checked={usageConsent.enabled} onchange={e => usageConsent.set(e.currentTarget.checked)} disabled={!usageConsent.available} aria-describedby="usage-details" /> Share anonymous usage totals</label>
    <p class="small muted" id="usage-details">Only anonymous totals: study time and lessons finished. Never your chats, files or account.</p>
    {#if !usageConsent.available}<p class="small muted">Usage reporting is not available in this build.</p>{/if}
  </section>

  <section class="card stack" id="memory" hidden={!shown.has("memory")}>
    <h2 tabindex="-1">Brain and memory</h2>
    <p class="small muted">Sage reads these files before every reply. Click anywhere in a file to edit it. Your changes save by themselves.</p>
    {#if store.memory}
      <div class="filetabs" role="tablist" aria-label="Memory files">
        {#each MEM_TABS as [id, file, label] (id)}
          <button role="tab" class="filetab" id="mt-{id}" aria-controls="mp-{id}" aria-selected={memTab === id} class:on={memTab === id} onclick={() => (memTab = id)}>
            {label}<span class="ext">{file}</span></button>
        {/each}
      </div>
      {#each MEM_TABS as [id, file, , about] (id)}
        <div class="pane" role="tabpanel" id="mp-{id}" aria-labelledby="mt-{id}" hidden={memTab !== id}>
          <p class="small muted">{about}{#if id === "learner" && store.config && !store.config.settings.observe} Learning notes are off: turn on “Let Sage learn how I learn” under Teaching.{/if}</p>
          <MdEditor label={file} text={store.memory[id] ?? ""} onsave={t => store.saveMemory(id, t)}
            placeholder={id === "brain" ? "Write your goals and how you like to be taught. Or use “How I learn” on the new session page." : "Nothing here yet."} />
          {#if id === "guide" || id === "learner"}
            <div class="actions"><button class="link" disabled={store.status.state !== "ready"} title="Rewrite the guide now from Sage's notes, brain.md and progress.md" onclick={() => store.rebuildGuide()}>Rebuild the guide from notes</button></div>
          {/if}
        </div>
      {/each}
      <div class="actions end"><button class="link danger" disabled={store.status.state !== "ready"} onclick={() => store.forgetMemory()}>Forget everything Sage learned…</button></div>
    {:else}<p class="tiny muted">{store.status.state === "ready" ? "Loading…" : "Memory opens when Sage is ready."}</p>{/if}
  </section>

  <section class="card stack" id="prompts" hidden={!shown.has("prompts")}>
    <h2 tabindex="-1">System prompts</h2>
    <p class="small muted">What Sage and its helpers are told to do. Changes apply from the next reply.</p>
    {#if store.config}
      <div class="prompt-head">
        <select bind:value={promptName} aria-label="System prompt">
          {#each store.config.prompts as p (p.name)}<option value={p.name}>{p.label}{p.custom ? " · changed" : ""}</option>{/each}
        </select>
        {#if prompt?.custom}<button class="link danger" title="Bring back the original prompt, so you also get Sage's future improvements" onclick={() => store.savePrompt(prompt.name, "")}>Restore built-in</button>{/if}
      </div>
      {#if prompt}<p class="small muted">{prompt.about}</p>{/if}
      {#each store.config.prompts as p (p.name)}
        <div class="pane" hidden={p.name !== promptName}>
          <MdEditor label={p.label} text={p.current} allowEmpty={false} onsave={t => store.savePrompt(p.name, t)} />
        </div>
      {/each}
    {:else}<p class="tiny muted">The prompts open when Sage is ready.</p>{/if}
  </section>

  <section class="card stack" id="teaching" hidden={!shown.has("teaching")}>
    <h2 tabindex="-1">Teaching</h2>
    <p class="small muted">How Sage teaches in every lesson.</p>
    {#if store.config}
      {@const st = store.config.settings}
      {#each CHOICES as [key, label] (key)}
        <div class="field">
          <span class="label">{label}</span>
          <div class="seg" role="radiogroup" aria-label={label}>
            {#each store.config.choices[key] ?? [] as v (v)}
              <button role="radio" class="small" aria-checked={st[key] === v} class:on={st[key] === v} onclick={() => saveTeaching({ [key]: v })}>{CHOICE_LABELS[key]?.[v] ?? v}</button>
            {/each}
          </div>
        </div>
      {/each}
      <div class="field">
        <label class="label" for="reply-lang">Reply language</label>
        <input id="reply-lang" value={st.language} placeholder="Same as mine" maxlength="40" onchange={e => saveTeaching({ language: e.currentTarget.value.trim() })} style="max-width:14rem" />
      </div>
      <label class="check"><input type="checkbox" checked={st.observe} onchange={e => saveTeaching({ observe: e.currentTarget.checked })} /> Let Sage learn how I learn (it keeps notes and builds my teaching guide)</label>
      <label class="check"><input type="checkbox" checked={!!st.profileCheck} onchange={e => saveTeaching({ profileCheck: e.currentTarget.checked })} /> Check whether my How I learn profile helps (new lessons take turns: with it, then without it; Sage compares reviews a day or more later)</label>
      {#if st.profileCheck && store.config.profileCheck}<p class="small muted" style="white-space:pre-line">{store.config.profileCheck}</p>{/if}
    {:else}<p class="tiny muted">Teaching settings open when Sage is ready.</p>{/if}
  </section>

  <section class="card stack" id="look" hidden={!shown.has("look")}>
    <h2 tabindex="-1">Theme</h2>
    <div class="row">
      <button class="small" disabled={!canBuild} title={buildWhy || "Describe a look; Sage makes the theme in a new chat"} onclick={() => build("/build I want an app theme that looks like ")}>Make your own theme</button>
      <button class="small quiet" title="Load themes you made or added to the Themes folder" onclick={() => store.pi.restart()}>Reload themes</button>
      {#if buildWhy}<span class="tiny muted">{buildWhy}</span>{/if}
    </div>
    <div class="themes" role="radiogroup" aria-label="Theme">
      {#each allThemes() as th (th.id)}
        <button role="radio" aria-checked={store.prefs.theme === th.id} class="theme" class:on={store.prefs.theme === th.id} onclick={() => pickTheme(th.id)}>
          <span class="swatch" style="background:{sw(th, '--paper', '#f4efe3', '#161513')}; border-color:{sw(th, '--line', '#d8cfba', '#34312b')}">
            <span style="background:{sw(th, '--surface', '#fbf8f1', '#1e1d1a')}"></span>
            <span style="background:{sw(th, '--accent', '#1f4fa0', '#8fb0ea')}"></span>
            <span style="background:{sw(th, '--ink', '#1c1b18', '#ece6d8')}"></span>
          </span>
          <span class="small">{th.label}</span>
        </button>
      {/each}
    </div>
    <div class="row">
      <label class="row small" style="font-weight:600">Accent colour
        <input type="color" value={store.prefs.accent || getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#1f4fa0"}
          oninput={e => { store.prefs.accent = e.currentTarget.value; save(); }} /></label>
      {#if store.prefs.accent}<button class="small quiet" onclick={() => { store.prefs.accent = ""; save(); }}>Use the theme's colour</button>{/if}
    </div>
    {#if accentLow}<p class="tiny warn" role="status">This colour is hard to read on this theme's page (contrast {accentLow.toFixed(1)}:1; 3:1 or more is easy to read). Links and highlights may be hard to see.</p>{/if}
    <label class="check"><input type="checkbox" bind:checked={store.prefs.reducedMotion} onchange={save} /> Reduce motion</label>
    <label class="check" title="Flashcards, recall drills and practice pages Sage makes use this theme's colours. Off: their own light look, as printed."><input type="checkbox" bind:checked={store.prefs.themedPages} onchange={save} /> Study pages use this theme</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.focusTimer} onchange={save} /> Focus timer in the sidebar: focus blocks with planned short breaks (25/5, 50/10, 15/3 or 90/20; a long break after every 4), with small games for the breaks</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.focusSounds} onchange={save} /> Focus sounds player in the sidebar (brown noise, pink noise, 40 Hz beats)</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.enterSends} onchange={save} /> Enter sends (Shift+Enter adds a line)</label>
  </section>

  <section class="card stack" id="layout" hidden={!shown.has("layout")}>
    <h2 tabindex="-1">Layout and text</h2>
    <div class="grid2">
      <label>Chat width
        <select bind:value={store.prefs.chatWidth} onchange={save}>
          <option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option><option value="full">Full width</option>
        </select></label>
      <label>Text size <span class="muted small">{store.prefs.textSize}px</span>
        <input type="range" min="12" max="22" step="1" bind:value={store.prefs.textSize} oninput={save} /></label>
      <label>Line spacing
        <select bind:value={store.prefs.lineHeight} onchange={save}>
          <option value="compact">Compact</option><option value="normal">Normal</option><option value="relaxed">Relaxed</option>
        </select></label>
      <label>Interface font
        <select bind:value={store.prefs.font} onchange={save}>
          <option value="theme">Theme's font</option><option value="sans">Sans serif</option><option value="serif">Serif (bookish)</option><option value="mono">Monospace</option>
        </select></label>
      <label>Sage's replies
        <select bind:value={store.prefs.replyFont} onchange={save}>
          <option value="theme">Theme's font</option><option value="sans">Sans serif</option><option value="serif">Serif (bookish)</option><option value="mono">Monospace</option>
        </select></label>
    </div>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.sideHidden} onchange={save} /> Hide the sessions sidebar (Ctrl+B)</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.paneWidthPerTab} onchange={save} /> Make the side panel wider for web pages (each kind of tab keeps its own width)</label>
    <p class="tiny muted">Drag the edges between the sidebar, the chat and the side panel to resize them; double-click an edge to reset it.</p>
    <div class="row"><button class="small quiet" onclick={() => { Object.assign(store.prefs, LAYOUT_DEFAULTS); save(); }}>Reset layout and text</button></div>
  </section>

  <section class="card stack" id="shows" hidden={!shown.has("shows")}>
    <h2 tabindex="-1">What Sage shows</h2>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.showTools} onchange={save} /> Open tool details while they run (commands, files, searches)</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.showThinking} onchange={save} /> Show the model's thinking</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.showVerdict} onchange={save} /> Show a big "Correct!" / "Not quite" after each answer (it fades by itself)</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.holdQuestions} onchange={save} /> Hold each question behind a Start button, so I can read the lesson first</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.eyeRest} onchange={save} /> Eye rest: every 20 minutes, remind me to look about 20 feet away for 20 seconds</label>
  </section>

  <section class="card stack" id="board" hidden={!shown.has("board")}>
    <h2 tabindex="-1">Whiteboard</h2>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.boardView} onchange={save} /> Whiteboard view: each teaching reply plays on the whiteboard by itself (Ctrl+Shift+W). An open whiteboard always fills the chat area; “Show chat” or Close brings the chat back.</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.boardPause} onchange={save} /> Pause after each step until I press Play or →</label>
    <div class="row">Narration voice <VoicePicker /></div>
    <p class="tiny muted">The board speaks with your Read aloud voice and speed.
      <button class="link" onclick={() => jump("voice")}>Voice source and speed</button> · <button class="link" onclick={() => jump("prompts")}>How Sage draws boards (System prompts)</button></p>
  </section>

  <section class="card stack" id="voice" hidden={!shown.has("voice")}>
    <h2 tabindex="-1">Read aloud</h2>
    <p class="small muted">Press <strong>Read aloud</strong> under any reply. Right-click a paragraph to start there. Words in another language (Spanish, French, Japanese…) are read with a voice for that language.</p>
    <div class="row tabs" role="radiogroup" aria-label="Voice source">
      <button role="radio" class="small" aria-checked={tts_.engine === "system"} class:on={tts_.engine === "system"} onclick={() => setTts({ engine: "system" })}>This computer's voices (free, offline)</button>
      <button role="radio" class="small" aria-checked={tts_.engine === "kokoro"} class:on={tts_.engine === "kokoro"} onclick={() => setTts({ engine: "kokoro" })}>Kokoro, built in (natural, free)</button>
      <button role="radio" class="small" aria-checked={tts_.engine === "api"} class:on={tts_.engine === "api"} onclick={() => setTts({ engine: "api" })}>Speech API</button>
    </div>
    {#if tts_.engine === "kokoro"}
      <label class="grid2" style="font-weight:600">Voice
        <select value={tts_.kokoroVoice} onchange={e => setTts({ kokoroVoice: e.currentTarget.value })}>
          {#each KOKORO_VOICES as [id, name] (id)}<option value={id}>{name}</option>{/each}
        </select></label>
      <p class="tiny muted">Runs on this computer, free and offline. The first use downloads the voice once (about 90 MB).{#if tts.loading} <strong>{tts.loading}</strong>{/if}</p>
    {:else if tts_.engine === "system"}
      <div class="grid2">
        <label>Voice
          <select value={tts_.voice || tts.voices[0]?.voiceURI || ""} onchange={e => setTts({ voice: e.currentTarget.value })}>
            {#each tts.voices as v (v.voiceURI)}<option value={v.voiceURI}>{v.name} ({v.lang})</option>{:else}<option value="">No voices found</option>{/each}
          </select></label>
        <label>Pitch <span class="muted small">{tts_.pitch.toFixed(2)}</span>
          <input type="range" min="0.5" max="1.5" step="0.05" value={tts_.pitch} oninput={e => setTts({ pitch: +e.currentTarget.value })} /></label>
      </div>
      <p class="tiny muted">Voices named "Natural" sound best.</p>
    {:else}
      <div class="row">
        {#each TTS_PRESETS as p (p.label)}<button class="small" onclick={() => setTts({ url: p.url, model: p.model, apiVoice: p.apiVoice })}>{p.label}</button>{/each}
      </div>
      <div class="grid2">
        <label>Address <input type="url" value={tts_.url} onchange={e => setTts({ url: e.currentTarget.value })} placeholder="https://api.openai.com/v1" /></label>
        <label>API key <input type="password" value={tts_.key} onchange={e => setTts({ key: e.currentTarget.value })} placeholder="Not needed for a local server" autocomplete="off" /></label>
        <label>Model <input value={tts_.model} onchange={e => setTts({ model: e.currentTarget.value })} /></label>
        <label>Voice <input value={tts_.apiVoice} list="tts-voices" onchange={e => setTts({ apiVoice: e.currentTarget.value })} />
          <datalist id="tts-voices">{#each TTS_PRESETS.flatMap(p => p.voices) as v}<option value={v}></option>{/each}</datalist></label>
      </div>
      <p class="tiny muted">Any OpenAI-compatible <code>/audio/speech</code> service works. The key is saved on this computer only.</p>
    {/if}
    <div class="grid2">
      <label>Speed <span class="muted small">{tts_.rate.toFixed(2)}×</span>
        <input type="range" min="0.5" max="2.5" step="0.05" value={tts_.rate} oninput={e => setTts({ rate: +e.currentTarget.value })} /></label>
      <label>Volume <span class="muted small">{Math.round(tts_.volume * 100)}%</span>
        <input type="range" min="0" max="1" step="0.05" value={tts_.volume} oninput={e => setTts({ volume: +e.currentTarget.value })} /></label>
    </div>
    <div class="row"><button class="small" onclick={() => tts.preview("Hi, I'm Sage. Let's learn something together, one step at a time.")}>Try this voice</button></div>
  </section>

  <section class="card stack" id="mic" hidden={!shown.has("mic")}>
    <h2 tabindex="-1">Voice input</h2>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.stt} onchange={save} /> Show a microphone in the message box</label>
    <p class="small muted">Speech becomes text on this computer, so your voice never leaves it. The first use downloads about 80 MB.</p>
  </section>

  <section class="card stack" id="hub" hidden={!shown.has("hub")}>
    <h2 tabindex="-1">Extension hub</h2>
    <p class="small muted">Add tools from Pi's package library. Installing restarts Sage.</p>
    <h3>Make your own</h3>
    <p class="small muted">Describe it and Sage builds it in a new chat.</p>
    <div class="row">
      {#each MAKE as [label, text] (label)}
        <button class="small" disabled={!canBuild} title={buildWhy} onclick={() => build(text)}>{label}</button>
      {/each}
      <button class="small quiet" disabled={!store.home} onclick={() => openPath(at("themes"))}>Themes folder</button>
      <button class="small quiet" title="Load new or changed themes and extensions" onclick={() => store.pi.restart()}>Reload (restart Sage)</button>
    </div>
    {#if buildWhy}<p class="tiny muted">{buildWhy}</p>{/if}
    <h3>Pi package library</h3>
    <ExtensionHub />
  </section>

  <section class="card stack" id="pi" hidden={!shown.has("pi")}>
    <h2 tabindex="-1">Pi</h2>
    <p class="small muted">The engine under Sage. Install only extensions you trust: they run with your permissions.</p>

    <div class="row">
      <button class="primary" disabled={working} onclick={() => cli(["update"], true)} title="Updates Pi to the newest version (rolls back if it fails to start), then your Pi packages and the model list">Update Pi and packages</button>
      <button disabled={working} onclick={() => cli(["pi", "update", "--extensions"], true)}>Update extensions only</button>
      <button disabled={working} onclick={() => cli(["pi", "--version"])}>Pi version</button>
      <button disabled={working} onclick={terminal} title="Pi's own terminal app on Sage's settings, for its built-in commands. Not needed to sign in: use Accounts above.">Open Pi terminal (advanced)</button>
    </div>

    <h3>Packages</h3>
    <form class="row" onsubmit={e => { e.preventDefault(); if (pkg.trim() && confirm(`Install ${pkg.trim()}? It runs with your permissions. Sage restarts after the install.`)) void cli(["pi", "install", pkg.trim()], true); }}>
      <input bind:value={pkg} placeholder="npm:package, git:github.com/user/repo or a local folder" aria-label="Package to install or remove" style="flex:1" />
      <button disabled={working || !pkg.trim()}>Install</button>
      <button type="button" class="danger" disabled={working || !pkg.trim()} onclick={() => cli(["pi", "remove", pkg.trim()], true)}>Remove</button>
    </form>
    <div class="row">
      <button class="small" disabled={working} onclick={() => cli(["pi", "list"])}>List installed</button>
      <button class="small quiet" disabled={!store.home} onclick={() => openPath(at("agent", "extensions"))}>Extensions folder</button>
      <button class="small quiet" disabled={!store.home} onclick={() => openPath(at("agent"))}>Pi folder</button>
      <button class="small quiet" onclick={() => store.pi.restart()}>Restart Sage</button>
    </div>

    <h3>Any Pi command</h3>
    <form class="row" onsubmit={e => { e.preventDefault(); if (piArgs.trim()) void cli(["pi", ...splitArgs(piArgs)]); }}>
      <code class="muted">sage pi</code><input bind:value={piArgs} placeholder="config · update --models · --help" aria-label="Pi command arguments" style="flex:1" />
      <button disabled={working || !piArgs.trim()}>Run</button>
    </form>
    {#if out}<pre class="tiny out" aria-live="polite">{out}{working ? "\nWorking…" : ""}</pre>{/if}

    <h3>Loaded in this session</h3>
    {#if loaded.length}
      <ul class="loaded small">
        {#each loaded as g (g.where)}
          <li><span class="tag">{g.kind}</span> <strong title={g.where}>{g.short}</strong><span class="muted"> {g.names.join(" ")}</span></li>
        {/each}
      </ul>
    {:else}<p class="tiny muted">No extension commands, skills or prompt templates loaded.</p>{/if}
  </section>

  <section class="card stack" id="files" hidden={!shown.has("files")}>
    <h2 tabindex="-1">Your files</h2>
    <p class="small muted">Everything is plain files on this computer: lessons, your memory (brain.md, guide.md, learner.md, progress.md: edit them under Brain and memory), your own prompts (study/prompts), activities, visuals and sessions.</p>
    <div class="row">
      <button class="small" disabled={!store.home} onclick={() => openPath(at("study"))}>Study folder</button>
      <button class="small" disabled={!store.home} onclick={() => openPath(at("sources"))}>Sources</button>
      <button class="small" disabled={!store.home} onclick={() => openPath(at("study", "progress.md"))}>progress.md</button>
    </div>
  </section>

  <section class="card" id="keys" hidden={!shown.has("keys")}>
    <h2 tabindex="-1">Keys</h2>
    <ul class="small keys">
      <li><kbd>Enter</kbd> send · <kbd>Shift+Enter</kbd> new line · <kbd>/</kbd> commands (<kbd>Tab</kbd> completes)</li>
      <li><kbd>Esc</kbd> stop Sage, or skip a question · <kbd>1</kbd>–<kbd>9</kbd> pick an option · <kbd>↑</kbd><kbd>↓</kbd> move</li>
      <li><kbd>Ctrl+K</kbd> commands · <kbd>Ctrl+N</kbd> new session · <kbd>Ctrl+L</kbd> message box · <kbd>Ctrl+B</kbd> sessions list · <kbd>Ctrl+\</kbd> side panel · <kbd>Ctrl+,</kbd> settings · <kbd>Ctrl+/</kbd> this list</li>
      <li><kbd>Ctrl+Shift+P</kbd> practice · <kbd>Ctrl+Shift+M</kbd> lesson map · <kbd>Ctrl+Shift+G</kbd> lesson report · <kbd>Ctrl+Shift+W</kbd> whiteboard view · <kbd>Ctrl+Shift+D</kbd> light or dark</li>
      <li><kbd>Ctrl+F</kbd> find in the chat · <kbd>Ctrl+Shift+F</kbd> start or pause the focus timer · <kbd>Ctrl+=</kbd> zoom in · <kbd>Ctrl+-</kbd> zoom out · <kbd>Ctrl+0</kbd> actual size · <kbd>F11</kbd> full screen</li>
      <li><kbd>Alt+←</kbd> <kbd>Alt+→</kbd> back and forward · right-click for more</li>
      <li>Read aloud: <kbd>Alt+Shift+←</kbd> <kbd>Alt+Shift+→</kbd> skip a word · <kbd>Alt+Shift+↑</kbd> <kbd>Alt+Shift+↓</kbd> skip a sentence · click a word to read from there</li>
    </ul>
  </section>
</div>
<nav class="toc" aria-label="Settings sections">
  <button type="button" class="quiet toc-back" title="Back to the chat (Ctrl+,)" onclick={() => (store.view = "chat")}>
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m11.5 5-5 5 5 5" /></svg>Back to chat</button>
  {#each hits as [id, label, , group], i (id)}
    {#if group !== hits[i - 1]?.[3]}<p class="toc-label">{group}</p>{/if}
    <a href="#{id}" class:on={current === id} aria-current={current === id ? "location" : undefined}
      onclick={e => { e.preventDefault(); jump(id); }}>{label}</a>
  {/each}
</nav>
</div>
</div>

<style>
  /* Swiss layout: numbered sections on hairline rules instead of boxed cards. */
  .settings { container: settings / inline-size; height: 100%; min-height: 0; }
  .settings-layout { display: grid; grid-template: "toc page" minmax(0, 1fr) / 18rem minmax(0, 1fr); height: 100%; }
  .page { grid-area: page; }
  .page { overflow-y: auto; overflow-x: hidden; height: 100%; min-width: 0; max-width: none; margin-inline: 0; padding-inline: 1.25rem; }
  .page > :global(*) { max-width: 48rem; margin-inline: auto; }
  .title-row { display: flex; align-items: center; gap: .75rem; padding: 1.25rem 0 .7rem; border-bottom: 1px solid var(--line); }
  .settings-head h1 { flex: 1; margin: 0; font: 400 2.5rem/1.1 var(--serif); letter-spacing: -.015em; }
  .back { display: none; gap: .35rem; font-size: .82rem; color: var(--muted); }
  .back:hover:not(:disabled) { color: var(--ink); }
  .search-row { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
  .search-row input { flex: 1 1 12rem; min-width: 0; border-color: color-mix(in srgb, var(--accent) 25%, var(--line)); background: color-mix(in srgb, var(--accent) 3%, var(--surface)); }
  .search-status:empty { margin: 0; }
  .section-picker { display: none; }
  .search-row input:focus-visible, .section-picker select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .page :is(h1, h2)[tabindex="-1"]:focus { outline: none; } /* focused only so screen readers land there */
  section.card { border: none; border-top: 1px solid var(--line); border-radius: 0; background: transparent; padding: 1.2rem 0 .4rem; }
  section > h2 { display: flex; align-items: baseline; gap: .7rem; font: 400 1.6rem/1.2 var(--serif); letter-spacing: -.01em; }
  h3 { font: 400 .74rem/1.2 var(--mono); color: var(--muted); margin: 1.2rem 0 .3rem; }
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: .5rem; }
  .theme { flex-direction: column; align-items: stretch; gap: .35rem; padding: .45rem; font-weight: 500; text-align: left; }
  .theme { border-radius: var(--r-md); }
  .theme.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .swatch { display: flex; gap: .3rem; padding: .45rem; border: 1px solid; border-radius: var(--r); height: 2.6rem; align-items: stretch; }
  .swatch span { flex: 1; border-radius: 999px; }
  .swatch span:first-child { flex: 2; }
  .signin { border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line)); background: var(--accent-soft); border-radius: var(--r-lg); padding: .8rem 1rem; }
  .code { font: 500 1.4rem var(--mono); letter-spacing: .15em; padding: .2rem .6rem; border: 1px dashed var(--accent); border-radius: var(--r-md); }
  .endpoint { padding: .75rem; border: 1px solid var(--line); border-radius: 10px; }
  .providers { list-style: none; margin: 0; padding: 0; max-height: 24rem; overflow-y: auto; }
  .providers li { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; padding: .4rem 0; border-bottom: 1px solid var(--line); }
  .pname { min-width: 0; overflow-wrap: anywhere; font-weight: 600; }
  .tag.ok { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); background: var(--ok-soft); }
  .keyrow { flex-basis: 100%; }
  .out { background: var(--paper); border: 1px solid var(--line); border-radius: 8px; padding: .5rem; max-height: 16rem; overflow: auto; white-space: pre-wrap; }
  .tabs button.on { background: var(--accent-soft); border-color: var(--ink); }
  .filetabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--line); }
  .filetab { border: none; border-bottom: 2px solid transparent; border-radius: 0; margin-bottom: -1px; background: none; padding: 8px 12px; color: var(--muted); font-size: .9rem; }
  .filetab:hover:not(:disabled) { background: none; border-color: transparent; border-bottom-color: var(--line); color: var(--ink); }
  .filetab.on, .filetab.on:hover { color: var(--ink); border-bottom-color: var(--accent); }
  .filetab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .ext { font: .72rem var(--mono); color: var(--muted); }
  .pane { display: grid; gap: 12px; padding-top: 4px; }
  .pane p { margin: 0; }
  .actions { display: flex; gap: 16px; }
  .actions.end { justify-content: flex-end; padding-top: 8px; }
  .link { border: none; background: none; border-radius: 4px; padding: 2px 0; color: var(--muted); font-size: .85rem; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 35%, transparent); text-underline-offset: 3px; }
  .link:hover:not(:disabled) { background: none; color: var(--ink); text-decoration-color: currentColor; }
  .link.danger { color: var(--block); }
  .link.danger:hover:not(:disabled) { color: var(--block); border-color: transparent; }
  .prompt-head { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  .prompt-head select { width: auto; min-width: 16rem; max-width: 24rem; }
  .danger { color: var(--bad, #b42318); border-color: currentColor; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .75rem 1rem; }
  .grid2 label { display: grid; gap: .3rem; font-weight: 600; font-size: .9rem; }
  .loaded { list-style: none; padding: 0; margin: 0; display: grid; gap: .3rem; }
  .keys { padding-left: 1rem; line-height: 2; }
  /* Section jump links: stay at the top while the page scrolls. */
  /* The section list stands where the sidebar was, in the same place and style, so the switch is calm. */
  .warn { margin: 0; color: var(--block); }
  .toc { grid-area: toc; display: flex; flex-direction: column; gap: .1rem; padding: .85rem .7rem 1rem; overflow-y: auto; background: var(--side); border-right: 1px solid var(--line); }
  .toc-back { justify-content: flex-start; gap: .45rem; padding: .45rem .75rem; margin-bottom: .4rem; font-weight: 600; font-size: .86rem; border: 1px solid var(--line); }
  .toc-back svg, .back svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .toc-label { margin: 1.1rem .75rem .3rem; font-size: .72rem; font-weight: 600; letter-spacing: .02em; color: color-mix(in srgb, var(--muted) 80%, transparent); }
  .toc-back + .toc-label { margin-top: .5rem; }
  .toc a { color: var(--muted); text-decoration: none; font-weight: 500; font-size: .86rem; padding: .42rem .75rem; border-radius: var(--r-md); border: 1px solid transparent; }
  .toc a:hover, .toc a:focus-visible { color: var(--ink); background: color-mix(in srgb, var(--ink) 5%, transparent); }
  .toc a.on { color: var(--ink); background: var(--raised); border-color: var(--line); border-left: 3px solid var(--accent); padding-left: calc(.8rem - 2px); }
  section { scroll-margin-top: 1rem; }
  @container settings (max-width: 44rem) {
    .settings-layout { grid-template: "page" minmax(0, 1fr) / minmax(0, 1fr); }
    .toc { display: none; }
    .back { display: inline-flex; }
    .section-picker { display: grid; gap: .25rem; }
    .section-picker select { width: 100%; }
  }
  .field { display: flex; align-items: center; gap: .5rem 1rem; flex-wrap: wrap; }
  .field .label { min-width: 8rem; font-weight: 600; font-size: .9rem; }
  .field > select, .field > .stack { flex: 1 1 18rem; max-width: 26rem; }
  .field > .stack select { width: 100%; }
  .field:has(> .stack) { align-items: flex-start; }
  .field:has(> .stack) > .label { padding-top: .45rem; }
  /* Segmented choice: one bordered strip, the chosen part filled. */
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; }
  .seg button { border: none; border-radius: 0; background: transparent; padding: .3rem .8rem; }
  .seg button + button { border-left: 1px solid var(--line); }
  .seg button.on { background: var(--primary); color: var(--on-primary); }
</style>
