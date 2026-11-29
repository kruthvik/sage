// All GUI state, built from Pi RPC records (docs: json.md, rpc-extension-ui.md). No Sage-specific protocol: the lesson
// panel reads the "sage-lesson" widget that apps/sage/sage.ts pushes in RPC mode.
import { Pi, isTauri, type Rec, type Status } from "./pi.ts";
import { telemetry, usageConsent } from "./telemetry.svelte.ts";
import { browser } from "./browser.svelte.ts";
import { applyLayout, applyTheme, registerTheme, type Theme } from "./themes.ts";

export interface Dialog { id: string; method: "select" | "confirm" | "input" | "editor"; title: string; message?: string; options?: string[]; placeholder?: string; prefill?: string; held?: boolean; ask?: boolean;
  tool?: string;  // the question tool call it belongs to: the card shows inside that reply
  page?: Rec;     // an activity's page: it opens in the side pane when the learner starts the question
  auth?: boolean } // a sign-in prompt (apps/sage/accounts.ts): Settings → Accounts shows it
/** Settings → Accounts (apps/sage/accounts.ts "sage-auth"). */
export interface AuthProvider { id: string; name: string; account: string; key: boolean; saved: string; ready: boolean }
export interface AuthView { providers: AuthProvider[]; busy: string; step: { url?: string; code?: string; text?: string }; file?: string }
/** A whiteboard walkthrough of one reply (apps/sage/board.ts): loading until board or error arrives. */
export interface BoardState { board?: import("./board.ts").Board; error?: string; open: boolean; text: string; asks: Side[] }
/** A side question asked while a question waits (apps/sage activities.ts "sage-side"); a is undefined while Sage thinks. */
export interface Side { id: string; q: string; a?: string; error?: boolean }
export interface Toast { id: number; text: string; kind: "info" | "warning" | "error" }
export interface ToolRun { id: string; name: string; args: Rec; running: boolean; partial?: Rec; result?: Rec; isError?: boolean }
export interface SessionRow { path: string; modified: number; title: string }
export interface LessonView { lesson: any | null; due: { lesson: string; node: number; title: string }[]; sources: string[]; resources?: { file: string; name: string }[]; home: string }
export interface Prefs {
  theme: string; showTools: boolean; showThinking: boolean; reducedMotion: boolean; enterSends: boolean; holdQuestions: boolean; showVerdict: boolean;
  // Layout and text (applyLayout in themes.ts). Widths in px; the drag handles in App.svelte change them.
  sideW: number; lessonW: number; browserW: number; sideHidden: boolean;
  paneWidthPerTab: boolean; // false: the side panel keeps one width (lessonW); true: web tabs use browserW
  chatWidth: "narrow" | "normal" | "wide" | "full"; textSize: number; lineHeight: "compact" | "normal" | "relaxed"; font: Font; replyFont: Font;
  accent: string; // "" = the theme's accent, else a #rrggbb colour
  boardPause: boolean; // whiteboard: stop after each step until Play or →
  boardView: boolean;  // whiteboard view: the board fills most of the chat and teaching replies play on it (Chat.svelte)
  tts: TtsPrefs;
}
type Font = "theme" | "sans" | "serif" | "mono";
/** Memory files (apps/sage/learner.ts memoryFiles). */
export type MemoryName = "brain" | "guide" | "learner" | "progress";
/** Tutor settings and editable prompts (apps/sage/learner.ts, prompts.ts). */
export interface TutorSettings { detail: string; tone: string; examples: string; language: string; observe: boolean }
export interface SagePrompt { name: string; label: string; about: string; text: string; current: string; custom: boolean }
export interface SageConfig { settings: TutorSettings; choices: Record<"detail" | "tone" | "examples", string[]>; prompts: SagePrompt[]; themes?: Theme[] }
/** Read aloud (lib/tts.svelte.ts). system = this computer's voices; kokoro = the Kokoro model inside the app; api = an OpenAI-compatible /audio/speech endpoint. */
export interface TtsPrefs { engine: "system" | "kokoro" | "api"; voice: string; kokoroVoice: string; rate: number; pitch: number; volume: number; url: string; key: string; model: string; apiVoice: string }
export const TTS_DEFAULTS: TtsPrefs = { engine: "system", voice: "", kokoroVoice: "af_heart", rate: 1, pitch: 1, volume: 1, url: "http://localhost:8880/v1", key: "", model: "kokoro", apiVoice: "af_heart" };

const PREFS_KEY = "sage.prefs";
export const LAYOUT_DEFAULTS = { sideW: 248, lessonW: 304, browserW: 640, paneWidthPerTab: false, sideHidden: false, chatWidth: "normal", textSize: 15, lineHeight: "normal", font: "theme", replyFont: "theme", accent: "" } as const;
const DEFAULT_PREFS: Prefs = { theme: "warm-paper", showTools: false, showThinking: false, reducedMotion: false, enterSends: true, holdQuestions: true, showVerdict: false, // the inline chip under the answer shows the result; the big overlay is opt-in
  boardPause: false, boardView: false, ...LAYOUT_DEFAULTS, tts: TTS_DEFAULTS };
// Tutor tools whose first dialog is a question: it waits behind a Start button so the learner reads the lesson first.
const QUESTION_TOOLS = ["quiz", "ask_question", "activity", "teach_back", "lesson_check"];
function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return { ...DEFAULT_PREFS, ...saved, tts: { ...TTS_DEFAULTS, ...saved.tts } };
  } catch { return { ...DEFAULT_PREFS, tts: { ...TTS_DEFAULTS } }; }
}

export const textOf = (content: unknown): string =>
  typeof content === "string" ? content : Array.isArray(content) ? content.filter((b: any) => b?.type === "text").map((b: any) => b.text).join("\n") : "";

class Store {
  pi = new Pi();
  status = $state<Status>({ state: "starting" });
  messages = $state<Rec[]>([]);
  live = $state<Rec | null>(null);          // the assistant message while it streams
  tools = $state<Record<string, ToolRun>>({});
  busy = $state(false);
  dialogs = $state<Dialog[]>([]);
  // What you sent for each question (by its tool call), shown in the chat like a message.
  // shortcut: kept in memory only, so a reopened session shows the grade but not the answer card; persist if missed.
  sent = $state<Record<string, { text: string; images: string[]; files: string[] }>>({});
  toasts = $state<Toast[]>([]);
  statuses = $state<Record<string, string>>({});
  widgets = $state<Record<string, string[]>>({});
  lesson = $state<LessonView | null>(null);
  state = $state<Rec>({});                  // get_state: model, thinkingLevel, sessionFile, sessionName …
  models = $state<Rec[]>([]);
  commands = $state<Rec[]>([]);
  sessions = $state<SessionRow[]>([]);
  queue = $state<{ steering: string[]; followUp: string[] }>({ steering: [], followUp: [] });
  draft = $state("");
  notice = $state("");                      // retry / compaction line
  prefs = $state<Prefs>(loadPrefs());
  view = $state<"chat" | "settings">("chat");
  preview = $state<string | null>(null);    // an image shown full size (App.svelte)
  dropSources = $state(false);              // a file drag is over the Sources list
  verdict = $state<{ n: number; right: boolean; score: number; label: "correct" | "partly" | "wrong"; why?: string } | null>(null);
  private verdictN = 0;
  side = $state<Side[]>([]);
  get sideBusy() { return this.side.some(s => s.a === undefined); }
  private sideN = 0;
  loaded = $state(false);                   // the first refresh finished: messages, commands and sessions are in
  sessionsLoading = $state(true);
  memory = $state<Record<MemoryName, string> | null>(null); // Settings → Memory (apps/sage/sage.ts guiState)
  config = $state<SageConfig | null>(null);  // Settings → Teaching and System prompts
  auth = $state<AuthView | null>(null);      // Settings → Accounts
  boards = $state<Record<string, BoardState>>({}); // whiteboards by reply key (its timestamp)
  stage = $state("");                       // whiteboard view: the board on screen (a key of boards)
  gens = $state<{ id: string; title: string; busy: boolean; file?: string; error?: string; note?: string }[]>([]); // lesson panel → Generate, newest first
  private page: Rec | null = null;           // an activity's page, waiting for its question
  private toastN = 0;
  private asked = new Set<string>();         // tool calls whose question was already held once
  private resuming = false;                  // /sage-resume is running: its first dialog is a restored question

  get cost() { return this.messages.reduce((s, m) => s + (m.role === "assistant" ? m.usage?.cost?.total ?? 0 : 0), 0); }
  get home() { return this.lesson?.home ?? ""; }

  savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch { /* private window */ } }

  constructor() { this.pi.onRecord = r => this.apply(r); }

  async start() {
    this.pi.onStatus = s => { this.status = s; if (s.state === "ready") void this.refresh(); };
    try { await this.pi.connect(); } catch (e) { this.status = { state: "exited", log: String(e) }; }
  }

  private refreshing?: Promise<void>;
  /** Re-read everything Pi knows. Cheap; called on connect and after a session switch. Overlapping calls share one run. */
  refresh() { return this.refreshing ??= this.load().finally(() => { this.refreshing = undefined; }); }
  private async load() {
    // Sage may still be loading its extensions right after start: retry quietly before showing an error.
    for (let tryNo = 1; ; tryNo++) {
      try { await this.loadOnce(); this.loaded = true; return; }
      catch (e) {
        if (tryNo >= 4 || this.status.state === "exited") { this.loaded = true; this.sessionsLoading = false; this.toast(`Could not load your session: ${e instanceof Error ? e.message : e}. Try Restart Sage in Settings.`, "error"); return; }
        await new Promise(r => setTimeout(r, 600 * tryNo));
      }
    }
  }
  private async loadOnce() {
    {
      const [state, msgs] = await Promise.all([this.pi.call({ type: "get_state" }), this.pi.call({ type: "get_messages" })]);
      // Dialogs and side questions belong to the session that was open: Pi ended its turn when it switched.
      this.state = state; this.messages = msgs.messages ?? []; this.live = null; this.tools = {}; this.busy = !!state.isStreaming; this.dialogs = []; this.side = [];
      const [, cmds] = await Promise.all([this.loadModels(), this.pi.call({ type: "get_commands" })]);
      this.commands = (cmds.commands ?? []).filter((c: Rec) => !c.name.startsWith("sage-"));
      await this.pi.call({ type: "prompt", message: "/sage-state" }); // re-push the lesson view (see apps/sage/sage.ts guiState)
      void this.pi.call({ type: "prompt", message: "/sage-auth" }).catch(() => undefined); // sign-in list (apps/sage/accounts.ts)
      // A question was waiting when this session was left: Sage asks it again (apps/sage/activities.ts waitingQuestion).
      // Not awaited: the command waits for the learner's answer. Its first dialog is that question (held like any other).
      if (!state.isStreaming && (cmds.commands ?? []).some((c: Rec) => c.name === "sage-resume")) {
        this.resuming = true;
        void this.pi.call({ type: "prompt", message: "/sage-resume" }).catch(() => undefined).finally(() => { this.resuming = false; });
      }
      void this.loadSessions();
    }
  }

  /** Pi refreshes its model catalog from pi.dev in the background after start, so the picker re-reads the list when opened. */
  async loadModels() {
    try { this.models = (await this.pi.call({ type: "get_available_models" })).models ?? []; } catch { /* keep the old list */ }
  }

  /** Memory files, tutor settings and prompts go through hidden tutor commands, so the app needs no file access of its own. */
  rebuildGuide() { return this.run(this.pi.call({ type: "prompt", message: "/guide" })); }
  saveTutorSettings(s: TutorSettings) { return this.run(this.pi.call({ type: "prompt", message: `/sage-settings-save ${JSON.stringify(s)}` })); }
  /** An empty text restores the built-in prompt. */
  savePrompt(name: string, text: string) { return this.run(this.pi.call({ type: "prompt", message: `/sage-prompt-save ${name}\n${text}` })); }
  saveMemory(name: MemoryName, text: string) { return this.run(this.pi.call({ type: "prompt", message: `/sage-memory-save ${name}\n${text}` })); }
  /** Sign in inside the app (apps/sage/accounts.ts). Not awaited: the command waits for the browser sign-in. */
  login(provider: string, type: "oauth" | "api_key", key = "") {
    void this.run(this.pi.call({ type: "prompt", message: `/sage-login ${JSON.stringify({ provider, type, ...(key ? { key } : {}) })}` }));
  }
  cancelLogin() { return this.run(this.pi.call({ type: "prompt", message: "/sage-login-cancel" })); }
  logout(provider: string) { return this.run(this.pi.call({ type: "prompt", message: `/sage-logout ${provider}` })); }
  /** Whiteboard walkthrough of reply `key`: opens at once, the board arrives through the "sage-board" widget. */
  walk(key: string, text: string) {
    const b = this.boards[key];
    if (this.prefs.boardView) this.stage = key; // whiteboard view: the button puts that board on the stage, it never hides it
    if (b && !b.error) { b.open = this.prefs.boardView || !b.open; return; }
    this.boards[key] = { open: true, text, asks: b?.asks ?? [] };
    void this.run(this.pi.call({ type: "prompt", message: `/sage-board ${JSON.stringify({ id: key, text })}` }));
  }
  /** Lesson panel → Generate: a helper makes a review resource outside the chat; the result arrives through "sage-generate". */
  generate(type: string, label: string, focus: string, pdf = false) {
    const id = `g${++this.sideN}`;
    this.gens.unshift({ id, title: type === "other" ? focus : focus ? `${label}: ${focus}` : label, busy: true });
    void this.run(this.pi.call({ type: "prompt", message: `/sage-generate ${JSON.stringify({ id, type, focus, pdf })}` }));
  }
  /** A question typed under whiteboard `key` (at: the step on screen); the answer arrives through "sage-board-ask". */
  askBoard(key: string, q: string, at: string) {
    const b = this.boards[key];
    if (!b || !q.trim()) return;
    const id = `b${++this.sideN}`;
    b.asks.push({ id, q: q.trim() });
    void this.run(this.pi.call({ type: "prompt", message: `/sage-board-ask ${JSON.stringify({ id, q: q.trim(), text: b.text, at })}` }));
  }
  /** Start a held question: an activity's page opens now, not before. */
  startQuestion(d: Dialog) { d.held = false; if (d.page) void browser.open(d.page); }

  async loadSessions() {
    if (!isTauri() || !this.home) { this.sessionsLoading = false; return; }
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      this.sessions = await invoke<SessionRow[]>("list_sessions", { dir: `${this.home}/study-sessions` });
    } catch (e) { this.toast(`Could not list your sessions: ${e instanceof Error ? e.message : e}`, "warning"); }
    finally { this.sessionsLoading = false; }
  }

  /** Resolves once Sage is running (at most 30 s), so a message typed during start-up is sent, not lost. */
  private async ready() {
    for (let i = 0; this.status.state !== "ready" && i < 150; i++) await new Promise(r => setTimeout(r, 200));
    return this.status.state === "ready";
  }

  toast(text: string, kind: Toast["kind"] = "info") {
    const id = ++this.toastN;
    this.toasts.push({ id, text, kind });
    setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, kind === "error" ? 9000 : 5000);
  }

  async run<T>(p: Promise<T>): Promise<T | undefined> {
    try { return await p; } catch (e) { this.toast(e instanceof Error ? e.message : String(e), "error"); return undefined; }
  }

  // ---- actions -------------------------------------------------------------------------------------------------
  /** Send learner text (and pasted images). While Sage works, the text steers the current run. */
  /** Files dropped on the Sources list: Sage copies each into the sources folder, then the lesson view refreshes. */
  async addSources(paths: string[]) {
    for (const p of paths) await this.send(`/add-source "${p}"`);
    await this.send("/sage-state");
  }

  async send(text: string, images: { data: string; mimeType: string }[] = []) {
    const msg = text.trim();
    if (!msg && !images.length) return;
    if (this.status.state !== "ready") {
      if (this.status.state === "exited") { this.toast("Sage has stopped. Restart it first (the button above).", "warning"); return; }
      this.notice = "Sage is still starting. Your message is sent as soon as it's ready.";
      const ok = await this.ready(); this.notice = "";
      if (!ok) { this.toast("Sage did not start in time. Try again, or Restart Sage in Settings.", "error"); return; }
    }
    // A question is waiting: plain messages go to Sage on the side; the question stays open until they start it.
    const waiting = this.dialogs.find(d => d.ask);
    if (waiting && msg && !msg.startsWith("/") && !images.length) {
      const id = `s${++this.sideN}`;
      this.side.push({ id, q: msg });
      const pending = [waiting.title, ...(waiting.options ?? []).map((o, i) => `${i + 1}. ${o}`)].join("\n");
      await this.run(this.pi.call({ type: "prompt", message: `/sage-side ${JSON.stringify({ id, q: msg, pending })}` }));
      return;
    }
    const cmd: Rec = { type: "prompt", message: msg, ...(images.length ? { images: images.map(i => ({ type: "image", ...i })) } : {}) };
    if (this.busy && !msg.startsWith("/")) cmd.streamingBehavior = "steer";
    await this.run(this.pi.call(cmd));
  }
  async stop() {
    const q = await this.run(this.pi.call({ type: "clear_queue" }));
    if (q) this.draft = [...q.steering, ...q.followUp, this.draft].filter(Boolean).join("\n");
    await this.run(this.pi.call({ type: "abort" }));
  }
  answer(d: Dialog, value: { value?: string; confirmed?: boolean; cancelled?: boolean }) {
    this.dialogs = this.dialogs.filter(x => x.id !== d.id);
    // Side answers stay on screen until they come back as chat messages (message_end, customType "sage-side").
    void this.run(this.pi.send({ type: "extension_ui_response", id: d.id, ...value }));
  }
  async newSession() { const r = await this.run(this.pi.call({ type: "new_session" })); if (r && !r.cancelled) await this.refresh(); this.view = "chat"; }
  /** Right-click a session (ContextMenu): rename, duplicate or delete it without opening it. */
  renaming = $state("");
  async sessionAction(action: "rename" | "clone", path: string, name = "") {
    await this.run(this.pi.call({ type: "prompt", message: `/sage-session ${JSON.stringify({ action, path, name })}` }));
    await this.loadSessions();
    if (action === "rename" && path === this.state.sessionFile) this.state = { ...this.state, sessionName: name };
  }
  async deleteSession(path: string, title: string) {
    const { ask } = await import("@tauri-apps/plugin-dialog");
    if (!await ask(`Delete "${title}"? This cannot be undone.`, { title: "Delete session", kind: "warning", okLabel: "Delete" })) return;
    if (path === this.state.sessionFile) await this.newSession();
    const { invoke } = await import("@tauri-apps/api/core");
    await this.run(invoke("delete_session", { path }));
    await this.loadSessions();
  }
  async openSession(path: string) { const r = await this.run(this.pi.call({ type: "switch_session", sessionPath: path })); if (r && !r.cancelled) await this.refresh(); this.view = "chat"; }
  async setModel(provider: string, modelId: string) { if (await this.run(this.pi.call({ type: "set_model", provider, modelId }))) this.state = await this.pi.call({ type: "get_state" }); }
  async setThinking(level: string) { if (await this.run(this.pi.call({ type: "set_thinking_level", level })) !== undefined) this.state = { ...this.state, thinkingLevel: level }; }

  // ---- Pi records → state ---------------------------------------------------------------------------------------
  apply(r: Rec) {
    switch (r.type) {
      case "agent_start": this.busy = true; break;
      case "agent_settled":
        this.busy = false; this.notice = ""; void this.loadSessions();
        if (!this.dialogs.some(d => d.ask)) this.side = this.side.filter(s => s.a === undefined); // already in the chat as messages
        break;
      case "message_start":
        if (r.message?.role === "assistant") this.live = { ...r.message, content: [] };
        break;
      case "message_update": this.delta(r.assistantMessageEvent); break;
      case "message_end":
        if (r.message?.role === "assistant") this.live = null;
        if (r.message) this.messages.push(r.message);
        if (r.message?.customType === "sage-side") this.side = this.side.filter(s => s.q !== r.message.details?.q);
        break;
      case "tool_execution_start": this.tools[r.toolCallId] = { id: r.toolCallId, name: r.toolName, args: r.args ?? {}, running: true }; break;
      case "tool_execution_update": if (this.tools[r.toolCallId]) this.tools[r.toolCallId]!.partial = r.partialResult; break;
      case "tool_execution_end":
        this.tools[r.toolCallId] = { ...(this.tools[r.toolCallId] ?? { id: r.toolCallId, name: r.toolName, args: {} }), running: false, result: r.result, isError: r.isError };
        if (r.result?.details?.verdict && this.prefs.showVerdict) this.verdict = { ...r.result.details.verdict, n: ++this.verdictN };
        break;
      case "queue_update": this.queue = { steering: r.steering ?? [], followUp: r.followUp ?? [] }; break;
      case "session_info_changed": this.state = { ...this.state, sessionName: r.name }; break;
      case "thinking_level_changed": this.state = { ...this.state, thinkingLevel: r.level }; break;
      case "auto_retry_start": this.notice = `The model service failed (${r.errorMessage}). Retry ${r.attempt} of ${r.maxAttempts}…`; break;
      case "auto_retry_end": this.notice = r.success ? "" : `The model service failed: ${r.finalError ?? "unknown error"}`; break;
      case "compaction_start": this.notice = "Summarizing older messages to free up context…"; break;
      case "compaction_end": this.notice = r.errorMessage ? `Summary failed: ${r.errorMessage}` : ""; break;
      case "extension_error": this.toast(`An extension failed (${r.event}): ${r.error}`, "error"); break;
      case "extension_ui_request": this.ui(r); break;
    }
  }

  private delta(e: Rec | undefined) {
    const m = this.live;
    if (!e || !m) return;
    const c = m.content as Rec[], i = e.contentIndex as number;
    switch (e.type) {
      case "text_start": c[i] = { type: "text", text: "" }; break;
      case "text_delta": if (c[i]) c[i]!.text += e.delta; break;
      case "text_end": c[i] = { type: "text", text: e.content }; break;
      case "thinking_start": c[i] = { type: "thinking", thinking: "" }; break;
      case "thinking_delta": if (c[i]) c[i]!.thinking += e.delta; break;
      case "thinking_end": c[i] = { type: "thinking", thinking: e.content }; break;
      case "toolcall_start": c[i] = { type: "toolCall", id: e.id, name: e.toolName, arguments: {} }; break;
      case "toolcall_end": c[i] = e.toolCall; break;
    }
  }

  private ui(r: Rec) {
    switch (r.method) {
      case "select": case "confirm": case "input": case "editor":
      {
        const call = Object.values(this.tools).find(t => t.running && QUESTION_TOOLS.includes(t.name) && !this.asked.has(t.id));
        if (call) this.asked.add(call.id);
        const question = !!call || this.resuming; // a question restored by /sage-resume runs outside a tool call
        this.resuming = false;
        const held = question && this.prefs.holdQuestions, page = call?.name === "activity" ? this.page ?? undefined : undefined;
        if (page) { this.page = null; if (!held) void browser.open(page); }
        this.dialogs.push({ id: r.id, method: r.method, title: r.title ?? "", message: r.message, options: r.options, placeholder: r.placeholder, prefill: r.prefill,
          held, ask: question, tool: call?.id, page, auth: String(r.title ?? "").startsWith("Sign in · ") });
        break;
      }
      case "notify": this.toast(r.message ?? "", r.notifyType ?? "info"); break;
      case "setStatus":
        if (r.statusText) this.statuses[r.statusKey] = r.statusText; else delete this.statuses[r.statusKey];
        break;
      case "setWidget":
        if (r.widgetKey === "sage-browser") {
          try {
            const page = JSON.parse(r.widgetLines?.[0] ?? "{}");
            // An activity's page waits for its question (it opens on Start), so the pane never jumps open mid-read.
            if (Object.values(this.tools).some(t => t.running && t.name === "activity")) this.page = page; else void browser.open(page);
          } catch { /* malformed: ignore */ }
        }
        else if (r.widgetKey === "sage-board") {
          try { const v = JSON.parse(r.widgetLines?.[0] ?? "null"); const b = this.boards[v?.id]; if (b) { b.board = v.board; b.error = v.error; } } catch { /* malformed: keep */ }
        }
        else if (r.widgetKey === "sage-auth") {
          try {
            this.auth = JSON.parse(r.widgetLines?.[0] ?? "null");
            // A finished sign-in leaves no prompt behind (a pasted-code prompt the browser callback made needless).
            if (!this.auth?.busy) { this.dialogs = this.dialogs.filter(d => !d.auth); void this.loadModels(); this.pi.call({ type: "get_state" }).then(s => (this.state = s), () => {}); }
          } catch { /* malformed: keep */ }
        }
        else if (r.widgetKey === "sage-generate") {
          try { const v = JSON.parse(r.widgetLines?.[0] ?? "null"); const g = this.gens.find(x => x.id === v?.id); if (g) { g.busy = false; g.file = v.file; g.title = v.title ?? g.title; g.error = v.error; g.note = v.note; } } catch { /* malformed: keep */ }
        }
        else if (r.widgetKey === "sage-board-ask") {
          try { const v = JSON.parse(r.widgetLines?.[0] ?? "null"); const s = Object.values(this.boards).flatMap(b => b.asks).find(x => x.id === v?.id); if (s) { s.a = String(v.a ?? ""); s.error = !!v.error; } } catch { /* malformed: keep */ }
        }
        else if (r.widgetKey === "sage-side") {
          try { const v = JSON.parse(r.widgetLines?.[0] ?? "null"); const s = this.side.find(x => x.id === v?.id); if (s) { s.a = String(v.a ?? ""); s.error = !!v.error; } } catch { /* malformed: keep */ }
        }
        else if (r.widgetKey === "sage-config") {
          try { this.config = JSON.parse(r.widgetLines?.[0] ?? "null"); } catch { /* malformed: keep */ }
          // Your own themes (~/.sage/themes/*.json): add them, and redraw if one of them is in use.
          for (const th of this.config?.themes ?? []) registerTheme(th);
          if (this.config?.themes?.some(th => th.id === this.prefs.theme)) { applyTheme(this.prefs.theme); applyLayout(this.prefs); }
        }
        else if (r.widgetKey === "sage-memory") { try { this.memory = JSON.parse(r.widgetLines?.[0] ?? "null"); } catch { /* malformed: keep */ } }
        else if (r.widgetKey === "sage-lesson-completed") {
          if (isTauri() && usageConsent.enabled && r.widgetLines?.[0] === "1") telemetry.lessonCompleted();
        }
        else if (r.widgetKey === "sage-lesson") { try { this.lesson = JSON.parse(r.widgetLines?.[0] ?? "null"); } catch { /* malformed: keep the last view */ } }
        else if (r.widgetLines?.length) this.widgets[r.widgetKey] = r.widgetLines; else delete this.widgets[r.widgetKey];
        break;
      case "setTitle": document.title = r.title ? `Sage · ${r.title}` : "Sage"; break;
      case "set_editor_text": this.draft = r.text ?? ""; break;
    }
  }
}

export const store = new Store();
