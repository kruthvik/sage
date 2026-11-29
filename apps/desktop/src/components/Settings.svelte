<script lang="ts">
  import { store } from "../lib/store.svelte.ts";
  import { allThemes, applyLayout, applyTheme, type Theme } from "../lib/themes.ts";
  import { LAYOUT_DEFAULTS, type MemoryName, type TtsPrefs, type TutorSettings } from "../lib/store.svelte.ts";
  import { tts, TTS_PRESETS, KOKORO_VOICES } from "../lib/tts.svelte.ts";
  import { openPath, openUrl, sageCli } from "../lib/os.ts";
  import { isTauri } from "../lib/pi.ts";
  import { usageConsent } from "../lib/telemetry.svelte.ts";
  import ExtensionHub from "./ExtensionHub.svelte";
  import Dock from "./Dock.svelte";

  let out = $state(""), working = $state(false), pkg = $state(""), piArgs = $state("");
  let memTab = $state<MemoryName>("guide"), memText = $state("");
  const MEM_TABS: [MemoryName, string, string][] = [
    ["guide", "Teaching guide", "How Sage teaches you, built from its notes and brain.md. Edit it freely: Sage keeps your changes when it rebuilds it."],
    ["learner", "How you learn", "Sage's dated notes on how you learn best, across all lessons. Every 5 notes it rebuilds the guide. Delete any note you disagree with."],
    ["brain", "brain.md (yours)", "Your goals and how you want to be taught. Sage reads it before every reply. It always wins over the guide."],
    ["progress", "Mistakes (progress.md)", "Sage's notes on your mistakes and misconceptions in the material."],
  ];
  const pickMem = (t: MemoryName) => { memTab = t; memText = store.memory?.[t] ?? ""; };
  // Fresh text from Sage (open, or after a save) replaces the editor's copy.
  $effect(() => { if (store.memory) memText = store.memory[memTab] ?? ""; });

  let promptName = $state("tutor"), promptText = $state("");
  const prompt = $derived(store.config?.prompts.find(p => p.name === promptName));
  $effect(() => { if (prompt) promptText = prompt.current; });
  const saveTeaching = (v: Partial<TutorSettings>) => { if (store.config) void store.saveTutorSettings({ ...store.config.settings, ...v }); };
  // Accounts: Pi's sign-in, run inside Sage (apps/sage/accounts.ts). Its prompts show here; the sign-in page opens once.
  let find = $state(""), keyFor = $state(""), keyText = $state(""), opened = "";
  const providers = $derived((store.auth?.providers ?? []).filter(p => !find.trim() || `${p.name} ${p.id}`.toLowerCase().includes(find.trim().toLowerCase())));
  const signing = $derived(store.auth?.providers.find(p => p.id === store.auth?.busy));
  const authDialog = $derived(store.dialogs.find(d => d.auth));
  $effect(() => { const u = store.auth?.step.url; if (u && u !== opened) { opened = u; void openUrl(u); } });
  function saveKey(id: string) { if (keyText.trim()) store.login(id, "api_key", keyText.trim()); keyText = ""; keyFor = ""; }
  const TOC: [string, string][] = [["accounts", "Accounts"], ["privacy", "Privacy"], ["teaching", "Teaching"], ["memory", "Memory"], ["prompts", "System prompts"], ["look", "Theme"], ["layout", "Layout and text"], ["shows", "What Sage shows"], ["voice", "Read aloud"], ["pi", "Pi"], ["hub", "Extension hub"], ["files", "Your files"], ["keys", "Keys"]];
  // The contents list marks the section at the top of the page.
  let page: HTMLDivElement | undefined = $state(), active = $state("accounts");
  const track = () => {
    if (!page) return;
    const top = page.getBoundingClientRect().top + 90;
    for (const [id] of TOC) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top <= top) active = id; }
  };
  // Settings → Extension hub → Make your own: each starts a builder session with the sentence ready to finish.
  const MAKE: [string, string][] = [["An extension (a tool or /command)", "/build I want a Pi extension that "], ["An app theme", "/build I want an app theme that looks like "], ["A skill", "/build I want a skill that "], ["A prompt template", "/build I want a /command prompt that "]];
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
    if (r) { out += r.output.trim() || (r.ok ? "Done." : "Failed."); if (r.ok && restart) { out += "\nRestarting Sage to load the change…"; await store.pi.restart(); } }
  }
  const splitArgs = (s: string) => (s.match(/"[^"]*"|\S+/g) ?? []).map(a => a.replace(/^"|"$/g, ""));
  async function terminal() {
    if (!isTauri()) return store.toast("Run in a terminal: sage pi");
    const { invoke } = await import("@tauri-apps/api/core");
    await store.run(invoke("open_pi_terminal"));
  }
</script>

<div class="settings">
<nav class="toc" aria-label="Settings sections">
  <p class="toc-title">Settings</p>
  {#each TOC as [id, label] (id)}
    <a href="#{id}" class:on={active === id} aria-current={active === id ? "true" : undefined}
      onclick={e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: store.prefs.reducedMotion ? "auto" : "smooth" }); }}>{label}</a>
  {/each}
</nav>
<div class="page stack" bind:this={page} onscroll={track}>
  <h1>Settings</h1>

  <section class="card stack" id="accounts">
    <h2>Accounts</h2>
    <p class="small muted">Sign in to the model service Sage uses. Use your subscription account (for example Claude, ChatGPT or GitHub Copilot) or paste an API key. You do not need a terminal. The login stays on this computer, in Pi's own login file{#if store.auth?.file} (<code>{store.auth.file}</code>){/if}, so Pi and Sage share it: sign in once, in either one.</p>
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
            {#if p.saved === "oauth"}<span class="tag ok">Signed in</span>{:else if p.saved}<span class="tag ok">API key saved</span>{:else if p.ready}<span class="tag" title="Found in an environment variable or another tool's settings">Set up outside Sage</span>{/if}
            <span class="spacer"></span>
            {#if p.account && p.saved !== "oauth"}<button class="small" class:primary={!p.ready} disabled={!!store.auth.busy} title={p.account} onclick={() => store.login(p.id, "oauth")}>Sign in</button>{/if}
            {#if p.key && !p.saved}<button class="small quiet" disabled={!!store.auth.busy} onclick={() => { keyFor = keyFor === p.id ? "" : p.id; keyText = ""; }}>API key</button>{/if}
            {#if p.saved}<button class="small quiet" disabled={!!store.auth.busy} onclick={() => store.logout(p.id)}>Sign out</button>{/if}
            {#if keyFor === p.id}
              <form class="row keyrow" onsubmit={e => { e.preventDefault(); saveKey(p.id); }}>
                <input type="password" bind:value={keyText} placeholder="Paste your {p.name} API key" aria-label="{p.name} API key" autocomplete="off" style="flex:1" />
                <button class="small primary" disabled={!keyText.trim()}>Save</button>
              </form>
            {/if}
          </li>
        {:else}<li class="tiny muted">No service matches "{find}".</li>{/each}
      </ul>
    {/if}
  </section>

  <section class="card stack" id="privacy">
    <h2>Privacy</h2>
    <label class="check"><input type="checkbox" checked={usageConsent.enabled} onchange={e => usageConsent.set(e.currentTarget.checked)} disabled={!usageConsent.available} aria-describedby="usage-details" /> Share anonymous usage totals</label>
    <p class="small muted" id="usage-details">On by default in supported desktop builds. Turn this off to stop sharing active study time and completed lesson counts. Sage does not send chats, lesson titles, files, accounts, or device identifiers. Cloudflare receives the connection’s IP address to deliver the report, but Sage does not store it.</p>
    {#if !usageConsent.available}<p class="small muted">Usage reporting is not available in this build.</p>{/if}
  </section>

  <section class="card stack" id="teaching">
    <h2>Teaching</h2>
    <p class="small muted">How Sage teaches you in every lesson. Your teaching guide and brain.md (under Memory) add the details.</p>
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
    {:else}<p class="tiny muted">Teaching settings open when Sage is ready.</p>{/if}
  </section>

  <section class="card stack" id="memory">
    <h2>Memory</h2>
    <p class="small muted">Sage remembers how you learn across every lesson and session. It keeps notes, turns them into a teaching guide, and reads both before every reply. Everything here is yours to read and change.</p>
    {#if store.memory}
      <div class="row tabs" role="tablist" aria-label="Memory files">
        {#each MEM_TABS as [id, label] (id)}
          <button role="tab" class="small" aria-selected={memTab === id} class:on={memTab === id} onclick={() => pickMem(id)}>{label}</button>
        {/each}
      </div>
      <p class="tiny muted">{MEM_TABS.find(t => t[0] === memTab)?.[2]}</p>
      <textarea class="mem" rows="14" bind:value={memText} aria-label={MEM_TABS.find(t => t[0] === memTab)?.[1]}></textarea>
      <div class="row">
        <button class="primary small" disabled={memText === store.memory[memTab]} onclick={() => store.saveMemory(memTab, memText)}>Save</button>
        <button class="small quiet" disabled={memText === store.memory[memTab]} onclick={() => (memText = store.memory![memTab])}>Undo changes</button>
        {#if memTab === "guide" || memTab === "learner"}
          <span class="grow"></span>
          <button class="small" disabled={store.status.state !== "ready"} title="Rewrite the guide now from Sage's notes, brain.md and progress.md" onclick={() => store.rebuildGuide()}>Rebuild guide from notes</button>
        {/if}
      </div>
    {:else}<p class="tiny muted">{store.status.state === "ready" ? "Loading…" : "Memory opens when Sage is ready."}</p>{/if}
  </section>

  <section class="card stack" id="prompts">
    <h2>System prompts</h2>
    <p class="small muted">The instructions Sage and its helpers follow. A change applies from the next reply. Sage still enforces plan order, practice gates and grading in code, whatever a prompt says. <strong>Restore built-in</strong> brings back the original, so you also get Sage's future improvements.</p>
    {#if store.config}
      <div class="prompt-list" role="tablist" aria-label="System prompts">
        {#each store.config.prompts as p (p.name)}
          <button role="tab" class="small" aria-selected={promptName === p.name} class:on={promptName === p.name} onclick={() => (promptName = p.name)}>
            {p.label}{#if p.custom}<span class="dot" title="Changed by you" aria-label="changed"></span>{/if}
          </button>
        {/each}
      </div>
      {#if prompt}
        <p class="tiny muted">{prompt.about}{#if prompt.custom} <strong>You changed this prompt.</strong>{/if}</p>
        <textarea class="mem" rows="16" bind:value={promptText} aria-label={prompt.label} spellcheck="false"></textarea>
        <div class="row">
          <button class="primary small" disabled={promptText === prompt.current || !promptText.trim()} onclick={() => store.savePrompt(prompt.name, promptText)}>Save</button>
          <button class="small quiet" disabled={promptText === prompt.current} onclick={() => (promptText = prompt.current)}>Undo changes</button>
          <span class="grow"></span>
          <button class="small danger" disabled={!prompt.custom} onclick={() => store.savePrompt(prompt.name, "")}>Restore built-in</button>
        </div>
      {/if}
    {:else}<p class="tiny muted">The prompts open when Sage is ready.</p>{/if}
  </section>

  <section class="card stack" id="look">
    <h2>Theme</h2>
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
    <label class="check"><input type="checkbox" bind:checked={store.prefs.reducedMotion} onchange={save} /> Reduce motion</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.enterSends} onchange={save} /> Enter sends (Shift+Enter adds a line)</label>
  </section>

  <section class="card stack" id="layout">
    <h2>Layout and text</h2>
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

  <section class="card stack" id="shows">
    <h2>What Sage shows</h2>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.showTools} onchange={save} /> Open tool details while they run (commands, files, searches)</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.showThinking} onchange={save} /> Show the model's thinking</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.showVerdict} onchange={save} /> Show a big "Correct!" / "Not quite" after each answer (it fades by itself)</label>
    <label class="check"><input type="checkbox" bind:checked={store.prefs.holdQuestions} onchange={save} /> Hold each question behind a Start button, so I can read the lesson first</label>
  </section>

  <section class="card stack" id="voice">
    <h2>Read aloud</h2>
    <p class="small muted">Press <strong>Read aloud</strong> on any reply. Reading starts while Sage is still writing and carries on into its next replies. Pause, skip, or drag to any sentence; right-click a paragraph to read from there.</p>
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
      <p class="tiny muted">Kokoro runs inside Sage, with no server and no account. The first use downloads the voice once (about 90 MB, or about 330 MB when your graphics chip can speed it up). After that it works offline. It loads only while Sage reads aloud and frees its memory when reading stops.{#if tts.loading} <strong>{tts.loading}</strong>{/if}</p>
    {:else if tts_.engine === "system"}
      <div class="grid2">
        <label>Voice
          <select value={tts_.voice || tts.voices[0]?.voiceURI || ""} onchange={e => setTts({ voice: e.currentTarget.value })}>
            {#each tts.voices as v (v.voiceURI)}<option value={v.voiceURI}>{v.name} ({v.lang})</option>{:else}<option value="">No voices found</option>{/each}
          </select></label>
        <label>Pitch <span class="muted small">{tts_.pitch.toFixed(2)}</span>
          <input type="range" min="0.5" max="1.5" step="0.05" value={tts_.pitch} oninput={e => setTts({ pitch: +e.currentTarget.value })} /></label>
      </div>
      <p class="tiny muted">Voices with "Natural" or "Online" in the name sound best; they are listed first. Windows adds voices in Settings → Time &amp; language → Speech.</p>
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

  <section class="card stack" id="pi">
    <h2>Pi</h2>
    <p class="small muted">Sage runs on Pi. Everything Pi can do is here: models and login, packages, extensions, skills and updates. Extensions run with your user's permissions. Install only ones you trust.</p>

    <div class="row">
      <button class="primary" disabled={working} onclick={() => cli(["update"], true)} title="Updates Pi to the newest version (rolls back if it fails to start), then your Pi packages and the model list">Update Pi and packages</button>
      <button disabled={working} onclick={() => cli(["pi", "update", "--extensions"], true)}>Update extensions only</button>
      <button disabled={working} onclick={() => cli(["pi", "--version"])}>Pi version</button>
      <button disabled={working} onclick={terminal} title="Pi's own terminal app on Sage's settings, for its built-in commands. Not needed to sign in: use Accounts above.">Open Pi terminal (advanced)</button>
    </div>

    <h3>Packages</h3>
    <form class="row" onsubmit={e => { e.preventDefault(); if (pkg.trim()) void cli(["pi", "install", pkg.trim()], true); }}>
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

  <section class="card stack" id="hub">
    <h2>Extension hub</h2>
    <p class="small muted">Add tools to Sage from Pi's package library: web search, MCP servers, voice, themes and more. Installing restarts Sage so the package loads.</p>
    <h3>Make your own</h3>
    <p class="small muted">Describe it and Sage builds it in a new session, with no teaching: it writes the files into ~/.sage, checks them, and tells you when to restart. Your own themes appear under Theme.</p>
    <div class="row">
      {#each MAKE as [label, text] (label)}
        <button class="small" disabled={store.status.state !== "ready"} onclick={async () => { await store.newSession(); store.draft = text; }}>{label}</button>
      {/each}
      <button class="small quiet" disabled={!store.home} onclick={() => openPath(at("themes"))}>Themes folder</button>
    </div>
    <h3>Pi package library</h3>
    <ExtensionHub />
  </section>

  <section class="card stack" id="files">
    <h2>Your files</h2>
    <p class="small muted">Everything is plain files on this computer: lessons, your memory (guide.md, learner.md, brain.md, progress.md), your own prompts (study/prompts), activities, visuals and sessions.</p>
    <div class="row">
      <button class="small" disabled={!store.home} onclick={() => openPath(at("study"))}>Study folder</button>
      <button class="small" disabled={!store.home} onclick={() => openPath(at("sources"))}>Sources</button>
      <button class="small" disabled={!store.home} onclick={() => openPath(at("study", "progress.md"))}>progress.md</button>
    </div>
  </section>

  <section class="card" id="keys">
    <h2>Keys</h2>
    <ul class="small keys">
      <li><kbd>Enter</kbd> send · <kbd>Shift+Enter</kbd> new line · <kbd>/</kbd> commands (<kbd>Tab</kbd> completes)</li>
      <li><kbd>Esc</kbd> stop Sage, or skip a question · <kbd>1</kbd>–<kbd>9</kbd> pick an option · <kbd>↑</kbd><kbd>↓</kbd> move</li>
      <li><kbd>Ctrl+K</kbd> commands · <kbd>Ctrl+N</kbd> new session ·<kbd>Ctrl+\</kbd> side panel · <kbd>Ctrl+,</kbd> settings · right-click for more</li>
    </ul>
  </section>
</div>
</div>

<style>
  /* Swiss layout: numbered sections on hairline rules instead of boxed cards. */
  /* Contents on the left, sections scrolling on the right. Narrow windows: the contents become a row on top. */
  .settings { display: grid; grid-template-columns: 12rem minmax(0, 1fr); height: 100%; min-height: 0; }
  .page { overflow-y: auto; overflow-x: hidden; height: 100%; min-width: 0; max-width: none; margin-inline: 0; counter-reset: sec; padding-inline: 1.25rem; }
  .page::-webkit-scrollbar { width: 16px; }
  .page > :global(*) { max-width: 48rem; margin-inline: auto; }
  .page > h1 { font-size: 2rem; padding-bottom: .6rem; border-bottom: 3px solid var(--ink); }
  section.card { border: none; border-top: 1px solid var(--line); border-radius: 0; background: transparent; padding: 1.2rem 0 .4rem; }
  section > h2 { display: flex; align-items: baseline; gap: .7rem; font-size: 1.2rem; }
  section > h2::before { counter-increment: sec; content: counter(sec, decimal-leading-zero); font: 600 .78rem var(--display); color: var(--block); letter-spacing: .08em; }
  h3 { font: 600 .7rem/1.2 var(--display); text-transform: uppercase; letter-spacing: .14em; color: var(--muted); margin: 1.2rem 0 .2rem; }
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: .5rem; }
  .theme { flex-direction: column; align-items: stretch; gap: .35rem; padding: .45rem; font-weight: 500; text-align: left; }
  .theme.on { border-color: var(--ink); box-shadow: var(--lift); }
  .swatch { display: flex; gap: .3rem; padding: .45rem; border: 1px solid; border-radius: .2rem; height: 2.6rem; align-items: stretch; }
  .swatch span { flex: 1; border-radius: .15rem; }
  .swatch span:first-child { flex: 2; }
  .signin { border: 1.5px solid var(--ink); border-top: 4px solid var(--accent); border-radius: var(--r); padding: .7rem .9rem; }
  .code { font: 700 1.4rem var(--mono); letter-spacing: .15em; padding: .2rem .6rem; border: 1px dashed var(--ink); border-radius: var(--r); }
  .providers { list-style: none; margin: 0; padding: 0; max-height: 24rem; overflow-y: auto; }
  .providers li { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; padding: .4rem 0; border-bottom: 1px solid var(--line); }
  .pname { font-weight: 600; }
  .tag.ok { color: var(--on-accent, var(--ink)); background: var(--accent); }
  .keyrow { flex-basis: 100%; }
  .out { background: var(--paper); border: 1px solid var(--line); border-left: 3px solid var(--ink); border-radius: .2rem; padding: .5rem; max-height: 16rem; overflow: auto; white-space: pre-wrap; }
  .tabs button.on { background: var(--accent-soft); border-color: var(--ink); }
  .mem { font-family: var(--mono, ui-monospace, monospace); font-size: .85rem; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .75rem 1rem; }
  .grid2 label { display: grid; gap: .3rem; font-weight: 600; font-size: .9rem; }
  .loaded { list-style: none; padding: 0; margin: 0; display: grid; gap: .3rem; }
  .keys { padding-left: 1rem; line-height: 2; }
  /* Section jump links: stay at the top while the page scrolls. */
  .toc { display: flex; flex-direction: column; gap: .1rem; padding: 1.4rem .9rem 1rem 0; overflow-y: auto; border-right: 1px solid var(--line); margin-right: 1.5rem; }
  .toc-title { font: 600 .7rem/1.2 var(--display); text-transform: uppercase; letter-spacing: .14em; color: var(--muted); margin: 0 0 .6rem .6rem; }
  .toc a { color: var(--muted); text-decoration: none; font-weight: 500; font-size: .9rem; padding: .32rem .6rem; border-radius: var(--r); border-left: 3px solid transparent; }
  .toc a:hover, .toc a:focus-visible { color: var(--ink); background: var(--accent-soft); }
  .toc a.on { color: var(--ink); font-weight: 600; border-left-color: var(--accent); background: var(--accent-soft); }
  section { scroll-margin-top: 1rem; }
  @media (max-width: 760px) {
    .settings { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
    .toc { flex-direction: row; flex-wrap: wrap; border-right: none; border-bottom: 1px solid var(--line); margin: 0; padding: .5rem 0; }
    .toc-title { display: none; }
  }
  .field { display: flex; align-items: center; gap: .5rem 1rem; flex-wrap: wrap; }
  .field .label { min-width: 8rem; font-weight: 600; font-size: .9rem; }
  /* Segmented choice: one bordered strip, the chosen part filled. */
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; }
  .seg button { border: none; border-radius: 0; background: transparent; padding: .3rem .8rem; }
  .seg button + button { border-left: 1px solid var(--line); }
  .seg button.on { background: var(--primary); color: var(--on-primary); }
  .prompt-list { display: flex; flex-wrap: wrap; gap: .35rem; }
  .prompt-list button.on { background: var(--accent-soft); border-color: var(--ink); }
  .dot { display: inline-block; width: .45rem; height: .45rem; margin-left: .4rem; border-radius: 50%; background: var(--accent); vertical-align: middle; }
  .grow { flex: 1; }
</style>
