// All GUI state, built from Pi RPC records (docs: json.md, rpc-extension-ui.md). No Sage-specific protocol: the lesson
// panel reads the "sage-lesson" widget that apps/sage/sage.ts pushes in RPC mode.
import { Pi, isTauri, type Rec, type Status } from "./pi.ts";
import { telemetry, usageConsent } from "./telemetry.svelte.ts";
import { browser } from "./browser.svelte.ts";
import { assessmentIdentity, draftKey, readAssessment, unconfirmedSubmissions, type AssessmentIdentity } from "./assessment.ts";
import { assessmentDelivery } from "./assessment-delivery.svelte.ts";
import { applyLayout, applyTheme, registerTheme, type Theme } from "./themes.ts";

export interface Dialog { id: string; method: "select" | "confirm" | "input" | "editor"; title: string; message?: string; options?: string[]; placeholder?: string; prefill?: string; held?: boolean; ask?: boolean;
  tool?: string;  // the question tool call it belongs to: the card shows inside that reply
  page?: Rec;     // an activity's page (code or the tutor's own HTML): it runs inside the question card
  auth?: boolean } // a sign-in prompt (apps/sage/accounts.ts): Settings → Accounts shows it
/** Settings → Accounts (apps/sage/accounts.ts "sage-auth"). */
export interface AuthProvider { id: string; name: string; account: string; key: boolean; saved: string; ready: boolean; custom?: boolean }
/** A custom model endpoint (apps/sage/accounts.ts saveEndpoint). */
export interface Endpoint { name: string; baseUrl: string; api: string; apiKey?: string; models: string[] }
export interface AuthView { providers: AuthProvider[]; busy: string; step: { url?: string; code?: string; text?: string }; file?: string }
/** A whiteboard walkthrough of one reply (apps/sage/board.ts): loading until board or error arrives. */
export interface BoardState { board?: import("./board.ts").Board; error?: string; open: boolean; text: string; asks: Side[] }
/** A question asked about a whiteboard (sage-board-ask); a is undefined while Sage thinks. */
export interface Side { id: string; q: string; a?: string; error?: boolean }
export interface SideTab { id: string; title: string; kind: "chat" | "task"; busy: boolean; turns: { role: "user" | "assistant"; text: string; error?: boolean; request?: [string, string][]; brief?: string; options?: string[]; task?: string }[]; live?: string; step?: string; model?: string; used?: string; usage?: { tokens: number | null; window: number } }
export interface Toast { id: number; text: string; kind: "info" | "warning" | "error" }
export interface ToolRun { id: string; name: string; args: Rec; running: boolean; partial?: Rec; result?: Rec; isError?: boolean }
export interface SessionRow { path: string; modified: number; title: string }
export interface LessonView { lesson: any | null; due: { lesson: string; node: number; title: string }[]; sources: string[]; guides?: Record<string, { summary: string; topics: string[]; questions: string[] }>; reading?: string[]; found?: { title: string; url: string; why: string }[]; finding?: boolean; drive?: string; sourcesPath?: string; resourcesPath?: string; resources?: { file: string; name: string }[]; home: string }
export interface Prefs {
  theme: string; showTools: boolean; showThinking: boolean; reducedMotion: boolean; focusSounds: boolean; focusTimer: boolean; enterSends: boolean; holdQuestions: boolean; showVerdict: boolean;
  // Layout and text (applyLayout in themes.ts). Widths in px; the drag handles in App.svelte change them.
  sideW: number; lessonW: number; browserW: number; sideHidden: boolean;
  paneWidthPerTab: boolean; // false: the side panel keeps one width (lessonW); true: web tabs use browserW
  chatWidth: "narrow" | "normal" | "wide" | "full"; textSize: number; lineHeight: "compact" | "normal" | "relaxed"; font: Font; replyFont: Font;
  accent: string; // "" = the theme's accent, else a #rrggbb colour
  eyeRest: boolean;    // every 20 minutes, a card says to look far away for 20 seconds (EyeRest.svelte)
  boardPause: boolean; // whiteboard: stop after each step until Play or →
  boardView: boolean;  // whiteboard view: the board fills most of the chat and teaching replies play on it (Chat.svelte)
  tts: TtsPrefs;
  stt: boolean; // the message box's microphone: Whisper on this computer (lib/stt.svelte.ts); off by default
  themedPages: boolean; // generated study pages (flashcards, drills, practice pages) take the app's colours; off = their own light look
}
type Font = "theme" | "sans" | "serif" | "mono";
/** Memory files (apps/sage/learner.ts memoryFiles). */
export type MemoryName = "brain" | "guide" | "learner" | "progress";
/** One line of learner.md, parsed by apps/sage/learner.ts parseNote. */
export interface LearnerNote { date: string; category: string; seen: number; from: string; text: string }
/** Tutor settings and editable prompts (apps/sage/learner.ts, prompts.ts). */
/** models: side-work role → "provider/modelId" ("" = the tutor's). */
export interface TutorSettings { detail: string; tone: string; examples: string; language: string; observe: boolean; profileCheck?: boolean; models: Record<string, string> }
export interface SagePrompt { name: string; label: string; about: string; text: string; current: string; custom: boolean }
export interface SageConfig { settings: TutorSettings; choices: Record<"detail" | "tone" | "examples", string[]>; prompts: SagePrompt[]; themes?: Theme[]; profileCheck?: string }
/** Read aloud (lib/tts.svelte.ts). system = this computer's voices; kokoro = the Kokoro model inside the app; api = an OpenAI-compatible /audio/speech endpoint. */
export interface TtsPrefs { engine: "system" | "kokoro" | "api"; voice: string; kokoroVoice: string; rate: number; pitch: number; volume: number; url: string; key: string; model: string; apiVoice: string }
export const TTS_DEFAULTS: TtsPrefs = { engine: "system", voice: "", kokoroVoice: "af_heart", rate: 1, pitch: 1, volume: 1, url: "http://localhost:8880/v1", key: "", model: "kokoro", apiVoice: "af_heart" };

const PREFS_KEY = "sage.prefs";
export const LAYOUT_DEFAULTS = { sideW: 288, lessonW: 340, browserW: 640, paneWidthPerTab: false, sideHidden: false, chatWidth: "normal", textSize: 15, lineHeight: "normal", font: "theme", replyFont: "theme", accent: "" } as const;
const DEFAULT_PREFS: Prefs = { theme: "warm-paper-dark", showTools: false, showThinking: false, reducedMotion: false, focusSounds: false, focusTimer: true, enterSends: true, holdQuestions: true, showVerdict: false, // the inline chip under the answer shows the result; the big overlay is opt-in
  eyeRest: true, boardPause: false, boardView: false, ...LAYOUT_DEFAULTS, tts: TTS_DEFAULTS, stt: false, themedPages: true };
// Tutor tools whose first dialog is a question: it waits behind a Start button so the learner reads the lesson first.
/** Plain words for the status line while a tool runs. */
const TOOL_WORDS: Record<string, string> = { read: "reading", read_source: "reading your sources", grep: "searching", bash: "running a command", powershell: "running a command", run: "running a script", web: "reading the web", browse: "opening a page", delegate: "a helper is working", visual: "drawing a visual", make_resource: "making a resource", map: "drawing a map", codemode: "running a script", checkpoint: "checking mastery", final_test: "the final test", set_plan: "saving the plan" };
/** A form that is a test (apps/sage/forms.ts askForm test): no help while it runs, so writing to Sage waits. */
const isTestForm = (prefill?: string) => { try { return JSON.parse(prefill ?? "{}")?.test === true; } catch { return false; } };
const QUESTION_TOOLS = ["quiz", "ask_question", "activity", "teach_back", "brain_dump", "lesson_check", "test_out", "question_set", "survey", "choose"];
function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return { ...DEFAULT_PREFS, ...saved, tts: { ...TTS_DEFAULTS, ...saved.tts } };
  } catch { return { ...DEFAULT_PREFS, tts: { ...TTS_DEFAULTS } }; }
}

export function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.filter((b: any) => b?.type === "text").map((b: any) => b.text).join("\n") : "";
}

class Store {
  pi = new Pi();
  status = $state<Status>({ state: "starting" });
  messages = $state<Rec[]>([]);
  live = $state<Rec | null>(null);          // the assistant message while it streams
  tools = $state<Record<string, ToolRun>>({});
  busy = $state(false);
  dialogs = $state<Dialog[]>([]);
  /** The message just sent, shown until Pi's copy arrives; starting: sent, Sage has not begun yet. */
  pending = $state<{ text: string; images: string[] } | null>(null);
  starting = $state(false);
  /** What Sage is doing, for the status line: working (thinking, writing or running a tool), waiting for you, or idle. */
  get activity(): { state: "working" | "waiting" | "idle"; label: string } {
    if (this.dialogs.some(d => d.ask)) return { state: "waiting", label: "Waiting for your answer" };
    if (!this.busy && !this.starting) return { state: "idle", label: "" };
    const tool = Object.values(this.tools).find(t => t.running);
    const live = this.live?.content?.at(-1);
    if (tool) return { state: "working", label: `Working: ${TOOL_WORDS[tool.name] ?? tool.name.replace(/_/g, " ")}…` };
    if (live?.type === "text") return { state: "working", label: "Writing…" };
    return { state: "working", label: this.starting ? "Starting…" : "Thinking…" };
  }
  // What you sent for each question (by its tool call), shown in the chat like a message.
  // shortcut: kept in memory only, so a reopened session shows the grade but not the answer card; persist if missed.
  sent = $state<Record<string, { text: string; images: string[]; files: string[] }>>({});
  toasts = $state<Toast[]>([]);
  statuses = $state<Record<string, string>>({});
  widgets = $state<Record<string, string[]>>({});
  lesson = $state<LessonView | null>(null);
  opening = $state<string | null>(null);    // null: idle; empty string: creating a new session
  state = $state<Rec>({});                  // get_state: model, thinkingLevel, sessionFile, sessionName …
  models = $state<Rec[]>([]);
  commands = $state<Rec[]>([]);
  sessions = $state<SessionRow[]>([]);
  queue = $state<{ steering: string[]; followUp: string[] }>({ steering: [], followUp: [] });
  draft = $state("");
  quote = $state("");                       // selected text the next message asks about (SelectionAsk → Composer)
  notice = $state("");                      // retry / compaction line
  prefs = $state<Prefs>(loadPrefs());
  view = $state<"chat" | "settings">("chat");
  settingsAt = $state("");                  // a Settings section to open at (Settings.svelte reads and clears it)
  preview = $state<string | null>(null);    // an image shown full size (App.svelte)
  widgetOpen = $state(false);               // an inline study widget shown expanded (StudyWidget.svelte)
  dropSources = $state(false);              // a file drag is over the Sources list
  dropChat = $state(false);                 // a file drag is over the chat: it attaches to the message (Composer.svelte)
  verdict = $state<{ n: number; right: boolean; score: number; label: "correct" | "partly" | "wrong"; why?: string } | null>(null);
  private verdictN = 0;
  private sideN = 0;
  loaded = $state(false);                   // the first refresh finished: messages, commands and sessions are in
  sessionsLoading = $state(true);
  sessionsFailed = $state(false);
  private sessionsScan?: Promise<void>;
  private sessionsDirty = false;
  /** The side chat in the right pane (apps/sage/side-chat.ts), for the open session's lesson. */
  /** The side chat tabs (apps/sage/side-chat.ts): the learner's chats and Sage's side tasks. */
  side = $state<{ key: string; tabs: SideTab[] } | null>(null);
  /** A side tab to show next (SideChat.svelte selects it): set when Sage opens a tab for the learner (a resource, a question). */
  sideFocus = $state<string | null>(null);
  /** Text to start a new side tab with (selected text to ask about): SideChat.svelte opens a fresh tab with it in the box. */
  sideDraft = $state<string | null>(null);
  memory = $state<(Record<MemoryName, string> & { notes?: LearnerNote[] }) | null>(null); // Settings → Memory (apps/sage/sage.ts guiState)
  config = $state<SageConfig | null>(null);  // Settings → Teaching and System prompts
  auth = $state<AuthView | null>(null);      // Settings → Accounts
  boards = $state<Record<string, BoardState>>({}); // whiteboards by reply key (its timestamp)
  stage = $state("");                       // whiteboard view: the board on screen (a key of boards)
  // lesson panel → Generate, newest first; ask: the request, so a failed or weak one can be made again
  private page: Rec | null = null;           // an activity's page, waiting for its question
  private toastN = 0;
  private asked = new Set<string>();         // tool calls whose question was already held once
  private resuming = false;                  // /sage-resume is running: its first dialog is a restored question

  get cost() { return this.messages.reduce((s, m) => s + (m.role === "assistant" ? m.usage?.cost?.total ?? 0 : 0), 0); }
  get home() { return this.lesson?.home ?? ""; }

  savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch { /* private window */ } }

  constructor() {
    this.pi.onRecord = r => this.apply(r);
    assessmentDelivery.connect({
      send: (id, value) => this.pi.send({ type: "extension_ui_response", id, value }),
      check: a => this.checkAssessment(a),
    });
  }

  async start() {
    this.pi.onStatus = s => {
      this.status = s;
      if (s.state === "ready") {
        if (s.notice) this.toast(s.notice, "warning");
        void this.refresh(); void this.loadSessions();
      }
    };
    try { await this.pi.connect(); } catch (e) { this.status = { state: "exited", log: String(e) }; }
  }

  private refreshing?: Promise<boolean>;
  private loadedSessionFile?: string;
  /** Re-read everything Pi knows. Cheap; called on connect and after a session switch. Overlapping calls share one run. */
  refresh() {
    this.refreshing ??= this.load().finally(() => { this.refreshing = undefined; });
    return this.refreshing;
  }
  private async load() {
    // Sage may still be loading its extensions right after start: retry quietly before showing an error.
    for (let tryNo = 1; ; tryNo++) {
      try { await this.loadOnce(); this.loaded = true; return true; }
      catch (e) {
        if (tryNo >= 4 || this.status.state === "exited") { this.loaded = true; this.toast(`Could not load your session: ${e instanceof Error ? e.message : e}. Try Restart Sage in Settings.`, "error"); return false; }
        await new Promise(r => setTimeout(r, 600 * tryNo));
      }
    }
  }
  private async loadOnce() {
    {
      const [state, msgs] = await Promise.all([this.pi.call({ type: "get_state" }), this.pi.call({ type: "get_messages" })]);
      // Dialogs and side questions belong to the session that was open: Pi ended its turn when it switched. A refresh of
      // the same session (a retry, a reconnect) keeps them: Pi still waits for those answers, and a live reply keeps streaming.
      // Account updates can arrive before this refresh and already contain the new session ID.
      const switched = state.sessionFile !== this.loadedSessionFile;
      this.loadedSessionFile = state.sessionFile;
      this.state = state; this.messages = msgs.messages ?? []; this.busy = !!state.isStreaming; this.pending = null;
      if (switched || !state.isStreaming) { this.live = null; this.tools = {}; }
      // The lesson view belongs to the old session until /sage-state pushes the new one: clear it now, or the new session
      // looks like it has a lesson for a moment (it would flash into the session list).
      if (switched) { this.dialogs = []; this.lesson = null; void browser.useSession(String(state.sessionFile ?? "")); }
      // The model list is read once (and again when the picker opens), not on every session switch.
      // These three are independent: run them together so a session switch waits for one round trip, not three.
      const [, cmds] = await Promise.all([this.models.length ? undefined : this.loadModels(), this.pi.call({ type: "get_commands" }),
        this.pi.call({ type: "prompt", message: "/sage-state" })]); // re-push the lesson view (see apps/sage/sage.ts guiState)
      this.commands = (cmds.commands ?? []).filter((c: Rec) => !c.name.startsWith("sage-"));
      void this.pi.call({ type: "prompt", message: "/sage-auth" }).catch(() => undefined); // sign-in list (apps/sage/accounts.ts)
      for (const a of unconfirmedSubmissions(state.sessionId)) void this.checkAssessment(a);
      // A question was waiting when this session was left: Sage asks it again (apps/sage/activities.ts waitingQuestion).
      // Not awaited: the command waits for the learner's answer. Its first dialog is that question (held like any other).
      if (!state.isStreaming && (cmds.commands ?? []).some((c: Rec) => c.name === "sage-resume")) {
        this.resuming = true;
        void this.pi.call({ type: "prompt", message: "/sage-resume" }).catch(() => undefined).finally(() => { this.resuming = false; });
      }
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
  async forgetMemory() {
    if (!await this.confirm("Forget everything Sage learned about how you learn: its notes, your teaching guide and your mistakes? brain.md stays. This cannot be undone.", "Forget everything", "Forget")) return;
    await this.run(this.pi.call({ type: "prompt", message: "/sage-memory-forget-all" }));
  }
  /** Sign in inside the app (apps/sage/accounts.ts). Not awaited: the command waits for the browser sign-in. */
  login(provider: string, type: "oauth" | "api_key", key = "") {
    void this.run(this.pi.call({ type: "prompt", message: `/sage-login ${JSON.stringify({ provider, type, ...(key ? { key } : {}) })}` }));
  }
  cancelLogin() { return this.run(this.pi.call({ type: "prompt", message: "/sage-login-cancel" })); }
  logout(provider: string) { return this.run(this.pi.call({ type: "prompt", message: `/sage-logout ${provider}` })); }
  saveEndpoint(e: Endpoint) { return this.run(this.pi.call({ type: "prompt", message: `/sage-endpoint ${JSON.stringify(e)}` })); }
  removeEndpoint(id: string) { return this.run(this.pi.call({ type: "prompt", message: `/sage-endpoint-remove ${id}` })); }
  /** Whiteboard walkthrough of reply `key`: opens at once, the board arrives through the "sage-board" widget. */
  walk(key: string, text: string) {
    // An open board always plays on the stage, which fills the chat area (Chat.svelte); closing it brings the chat back.
    const b = this.boards[key];
    this.stage = key;
    if (b && !b.error) { b.open = true; return; }
    this.boards[key] = { open: true, text, asks: b?.asks ?? [] };
    void this.run(this.pi.call({ type: "prompt", message: `/sage-board ${JSON.stringify({ id: key, text })}` }));
  }
  /** A question typed under whiteboard `key` (at: the step on screen); the answer arrives through "sage-board-ask". */
  askBoard(key: string, q: string, at: string) {
    const b = this.boards[key];
    if (!b || !q.trim()) return;
    const id = `b${++this.sideN}`;
    b.asks.push({ id, q: q.trim() });
    void this.run(this.pi.call({ type: "prompt", message: `/sage-board-ask ${JSON.stringify({ id, q: q.trim(), text: b.text, at })}` }));
  }
  /** Start a held question. */
  startQuestion(d: Dialog) { d.held = false; }

  loadSessions() {
    if (!isTauri()) { this.sessionsLoading = false; return; }
    this.sessionsDirty = true;
    this.sessionsScan ??= this.scanSessions();
    return this.sessionsScan;
  }

  private async scanSessions() {
    this.sessionsLoading = true;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      // If a session changed during a scan, scan again once. Never run two scans at the same time.
      while (this.sessionsDirty) {
        this.sessionsDirty = false;
        try {
          const rows = await invoke<SessionRow[]>("list_sessions");
          if (!this.sessionsDirty) { this.sessions = rows; this.sessionsFailed = false; }
        } catch {
          if (!this.sessionsDirty) this.sessionsFailed = true;
        }
      }
    } catch {
      this.sessionsFailed = true;
    } finally {
      this.sessionsScan = undefined;
      this.sessionsLoading = false;
    }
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

  /** Re-read the sources folder (files added in Explorer, Drive sync…): /sage-state re-lists it. Never touches the chat. */
  refreshSources() {
    if (this.status.state === "ready") void this.run(this.pi.call({ type: "prompt", message: "/sage-state" }));
  }

  async send(text: string, images: { data: string; mimeType: string }[] = []) {
    const msg = text.trim();
    if (!msg && !images.length) return;
    const chat = !msg.startsWith("/");
    // A message that is not sent goes back into the empty box, so the learner does not lose it.
    const keep = () => { if (chat && msg && !this.draft) this.draft = msg; };
    if (this.status.state !== "ready") {
      if (this.status.state === "exited") { this.toast("Sage has stopped. Restart it first (the button above).", "warning"); return keep(); }
      this.notice = "Sage is still starting. Your message is sent as soon as it's ready.";
      const ok = await this.ready(); this.notice = "";
      if (!ok) { this.toast("Sage did not start in time. Try again, or Restart Sage in Settings.", "error"); return keep(); }
    }
    // Writing to Sage while a question waits sets the question aside: the turn stops (the question ends "Operation
    // aborted": nothing recorded, never graded as empty), its card stays where it was, marked set aside (AskedCard), and
    // the message goes to the tutor as a normal turn. One rule, so the chat always reads in time order.
    // A practice question set is set aside the same way, but it is not lost: its answers stay saved as a draft, and
    // after the reply Chat shows Back to the questions (resumeSet; apps/sage/lesson.ts parkedSet). A test gives no help
    // while it runs, so its message waits in the box until the test is sent.
    if (chat && this.dialogs.some(d => d.ask && d.title.startsWith("Sage form\n") && isTestForm(d.prefill))) { this.toast("Finish the test first: no help while it runs. Your message stays in the box."); return keep(); }
    if (chat && (this.dialogs.some(d => d.ask) ||Object.values(this.tools).some(t => t.running && QUESTION_TOOLS.includes(t.name)))) await this.stop();
    const cmd: Rec = { type: "prompt", message: msg, ...(images.length ? { images: images.map(i => ({ type: "image", ...i })) } : {}) };
    if (this.busy && !msg.startsWith("/")) cmd.streamingBehavior = "steer";
    if (chat) { this.pending = { text: msg, images: images.map(i => `data:${i.mimeType};base64,${i.data}`) }; this.starting = true; }
    const ok = await this.run(this.pi.call(cmd));
    if (ok === undefined) { this.pending = null; this.starting = false; keep(); } // failed: the toast says why
  }
  /** Edit your last message: Sage goes back to just before it (same session, so the lesson stays) and answers the new text. */
  /** Ask again: your last message is sent once more and gets a new reply in place of the old one.
   *  shortcut: pictures attached to that message are not sent again; keep them if retry is used on picture questions. */
  retry() {
    const last = [...this.messages].reverse().find(m => m.role === "user" && !m.customType);
    const text = last ? textOf(last.content).trim() : "";
    if (text) return this.editLast(text);
  }
  async editLast(text: string) {
    if (this.busy) await this.stop();
    this.dialogs = []; this.pending = { text, images: [] };
    const cut = this.messages.map(m => m.role === "user" && !m.customType).lastIndexOf(true);
    if (cut >= 0) this.messages = this.messages.slice(0, cut); // the old message and its reply leave the screen at once
    if (await this.run(this.pi.call({ type: "prompt", message: `/sage-edit ${JSON.stringify({ text })}` })) === undefined) { this.pending = null; await this.refresh(); }
  }
  async stop() {
    const q = await this.run(this.pi.call({ type: "clear_queue" }));
    if (q) this.draft = [...q.steering, ...q.followUp, this.draft].filter(Boolean).join("\n");
    await this.run(this.pi.call({ type: "abort" }));
    this.dialogs = this.dialogs.filter(d => !d.tool); this.starting = false;
  }
  answer(d: Dialog, value: { value?: string; confirmed?: boolean; cancelled?: boolean }) {
    this.dialogs = this.dialogs.filter(x => x.id !== d.id);
    void this.run(this.pi.send({ type: "extension_ui_response", id: d.id, ...value }));
  }
  private gradeNotices = new Set<string>();

  private async checkAssessment(a: AssessmentIdentity) {
    if (a.sessionId !== this.state.sessionId || this.status.state !== "ready") return;
    await this.run(this.pi.call({ type: "prompt", message: `/sage-assessment-status ${JSON.stringify(a)}` }));
  }

  newSession() { return this.changeSession(""); }
  /** Right-click a session (ContextMenu): rename, duplicate or delete it without opening it. */
  renaming = $state("");
  async sessionAction(action: "rename" | "clone", path: string, name = "") {
    await this.run(this.pi.call({ type: "prompt", message: `/sage-session ${JSON.stringify({ action, path, name })}` }));
    await this.loadSessions();
    if (action === "rename" && path === this.state.sessionFile) this.state = { ...this.state, sessionName: name };
  }
  /** A native yes/no box. A failure (a missing permission, no Tauri) shows as an error instead of doing nothing. */
  async confirm(message: string, title: string, okLabel: string) {
    try { const { ask } = await import("@tauri-apps/plugin-dialog"); return await ask(message, { title, kind: "warning", okLabel }); }
    catch (e) { this.toast(`Could not ask to confirm: ${(e as Error).message ?? e}`, "error"); return false; }
  }
  async deleteSession(path: string, title: string) {
    if (!await this.confirm(`Delete "${title}"? This cannot be undone.`, "Delete session", "Delete")) return;
    if (path === this.state.sessionFile && !await this.newSession()) return;
    const { invoke } = await import("@tauri-apps/api/core");
    await this.run(invoke("delete_session", { path }));
    await this.loadSessions();
  }
  openSession(path: string) { return this.changeSession(path); }

  private async changeSession(path: string) {
    if (this.opening !== null || this.status.state !== "ready") return false;
    this.opening = path; this.view = "chat";
    try {
      // Finish any older snapshot before switching. Do not reuse it for the new session.
      await this.refreshing;
      const cmd = path ? { type: "switch_session", sessionPath: path } : { type: "new_session" };
      const r = await this.run(this.pi.call(cmd));
      if (!r || r.cancelled) return false;
      return await this.refresh();
    } finally { this.opening = null; }
  }
  async setModel(provider: string, modelId: string) { if (await this.run(this.pi.call({ type: "set_model", provider, modelId }))) this.state = await this.pi.call({ type: "get_state" }); }
  async setThinking(level: string) { if (await this.run(this.pi.call({ type: "set_thinking_level", level })) !== undefined) this.state = { ...this.state, thinkingLevel: level }; }

  // ---- Pi records → state ---------------------------------------------------------------------------------------
  apply(r: Rec) {
    switch (r.type) {
      case "agent_start": this.busy = true; this.starting = false; break;
      case "agent_settled":
        this.busy = false; this.starting = false; this.notice = ""; void this.loadSessions();
        this.dialogs = this.dialogs.filter(d => !d.tool); // the turn is over: no tool is waiting on these any more
        break;
      case "message_start":
        if (r.message?.role === "assistant") this.live = { ...r.message, content: [] };
        break;
      case "message_update": this.delta(r.assistantMessageEvent); break;
      case "message_end":
        if (r.message?.role === "assistant") this.live = null;
        if (r.message?.role === "user") this.pending = null;
        if (r.message) this.messages.push(r.message);
        break;
      case "tool_execution_start": this.tools[r.toolCallId] = { id: r.toolCallId, name: r.toolName, args: r.args ?? {}, running: true }; break;
      case "tool_execution_update": if (this.tools[r.toolCallId]) this.tools[r.toolCallId]!.partial = r.partialResult; break;
      case "tool_execution_end":
        this.tools[r.toolCallId] = { ...(this.tools[r.toolCallId] ?? { id: r.toolCallId, name: r.toolName, args: {} }), running: false, result: r.result, isError: r.isError };
        if (r.result?.details?.verdict && this.prefs.showVerdict) this.verdict = { ...r.result.details.verdict, n: ++this.verdictN };
        break;
      case "queue_update": this.queue = { steering: r.steering ?? [], followUp: r.followUp ?? [] }; break;
      case "session_info_changed": this.state = { ...this.state, sessionName: r.name }; void this.loadSessions(); break; // a new name shows in the list at once
      case "thinking_level_changed": this.state = { ...this.state, thinkingLevel: r.level }; break;
      case "auto_retry_start": this.notice = `The model service failed (${r.errorMessage}). Retry ${r.attempt} of ${r.maxAttempts}…`; break;
      case "auto_retry_end": this.notice = r.success ? "" : `The model service failed: ${r.finalError ?? "unknown error"}`; break;
      case "compaction_start": this.notice = "Summarizing older messages to free up context…"; break;
      case "compaction_end": this.notice = r.errorMessage ? `Summary failed: ${r.errorMessage}` : ""; break;
      // Pi runs a session's handlers in turn with one ctx. A slow one (often a user package) can outlive a session switch,
      // and every later handler then throws "ctx is stale". That session is gone and the new one runs its own handlers.
      case "extension_error": if (!String(r.error).includes("ctx is stale")) this.toast(`An extension failed (${String(r.extensionPath ?? "").replace(/^.*[\\/]|^<inline:|>$/g, "") || "?"}, ${r.event}): ${r.error}`, "error"); break;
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

  /** The question /sage-resume asks again: the last one Sage asked, with nothing from the learner after it (apps/sage/activities.ts waitingQuestion). */
  private lastQuestion(): string | undefined {
    for (let k = this.messages.length - 1; k >= 0; k--) {
      const m = this.messages[k]!;
      if (m.role === "user") return undefined;
      const call = m.role === "assistant" && Array.isArray(m.content) ? m.content.filter((c: Rec) => c?.type === "toolCall" && QUESTION_TOOLS.includes(c.name)).at(-1) : undefined;
      if (call) return call.id;
    }
  }

  private ui(r: Rec) {
    switch (r.method) {
      case "select": case "confirm": case "input": case "editor":
      {
        const running = Object.values(this.tools).filter(t => t.running && QUESTION_TOOLS.includes(t.name));
        const auth = String(r.title ?? "").startsWith("Sign in · ");
        const fresh = running.find(t => !this.asked.has(t.id)), call = auth ? undefined : fresh ?? running.at(-1);
        if (call) this.asked.add(call.id);
        const assessment = r.method === "input" && String(r.title ?? "").startsWith("Sage form\n");
        const question = assessment || !!call || this.resuming; // replay runs outside a tool call
        // A re-asked question goes back where it was asked (inside that reply), and writing to Sage sets it aside again.
        const resumed = !call && this.resuming ? this.lastQuestion() : undefined;
        this.resuming = false;
        const a = assessment ? readAssessment(r.placeholder) : undefined;
        if (a && a.sessionId !== this.state.sessionId) break;
        const key = a && draftKey(a);
        const prior = key ? this.dialogs.findIndex(d => {
          const previous = readAssessment(d.prefill);
          return previous && draftKey(previous) === key;
        }) : -1;
        if (a && prior >= 0) assessmentDelivery.retry(a);
        const held = prior < 0 && question && !!(fresh || !call) && this.prefs.holdQuestions;
        const tool = call?.id ?? resumed;
        const page = r.method === "editor" && tool && this.page?.toolCallId === tool ? this.page : undefined;
        if (page) this.page = null;
        const dialog: Dialog = { id: r.id, method: r.method, title: r.title ?? "", message: r.message, options: r.options, placeholder: assessment ? undefined : r.placeholder, prefill: assessment ? r.placeholder : r.prefill,
          held, ask: question, tool, page, auth };
        if (prior >= 0) this.dialogs[prior] = dialog; else this.dialogs.push(dialog);
        break;
      }
      case "notify": this.toast(r.message ?? "", r.notifyType ?? "info"); break;
      case "setStatus":
        if (r.statusText) this.statuses[r.statusKey] = r.statusText; else delete this.statuses[r.statusKey];
        break;
      case "setWidget": {
        // Sage's own widgets carry one JSON line each (apps/sage/*.ts); anything else is a user extension's widget.
        const handle = this.widgetHandlers[r.widgetKey as string];
        if (handle) { let v: any; try { v = JSON.parse(r.widgetLines?.[0] ?? "null"); } catch { break; } handle(v); }
        else if (r.widgetLines?.length) this.widgets[r.widgetKey] = r.widgetLines; else delete this.widgets[r.widgetKey];
        break;
      }
      case "setTitle": document.title = r.title ? `Sage · ${r.title}` : "Sage"; break;
      case "set_editor_text": this.draft = r.text ?? ""; break;
    }
  }

  /** What each of Sage's widgets does in the app. A malformed line is ignored and the last state kept. */
  private widgetHandlers: Record<string, (v: any) => void> = {
    // An activity's page belongs to its question card (ActivityFrame.svelte), never the side pane.
    "sage-browser": page => { if (!page) return; if (typeof page.activityId === "string") this.page = page; else void browser.open(page); },
    "sage-board": v => { const b = this.boards[v?.id]; if (b) { b.board = v.board; b.error = v.error; } },
    "sage-auth": v => {
      this.auth = v;
      // A finished sign-in leaves no prompt behind (a pasted-code prompt the browser callback made needless).
      if (!this.auth?.busy) {
        this.dialogs = this.dialogs.filter(d => !d.auth);
        void this.loadModels();
        this.pi.call({ type: "get_state" }).then(s => {
          if (s.sessionId === this.state.sessionId) this.state = s;
        }, () => {});
      }
    },
    "sage-board-ask": v => { const s = Object.values(this.boards).flatMap(b => b.asks).find(x => x.id === v?.id); if (s) { s.a = String(v.a ?? ""); s.error = !!v.error; } },
    "sage-config": v => {
      this.config = v;
      // Your own themes (~/.sage/themes/*.json): add them, and redraw if one of them is in use.
      for (const th of this.config?.themes ?? []) registerTheme(th);
      if (this.config?.themes?.some(th => th.id === this.prefs.theme)) { applyTheme(this.prefs.theme); applyLayout(this.prefs); }
    },
    "sage-memory": v => { this.memory = v; },
    "sage-side": v => { if (v && Array.isArray(v.tabs)) this.side = v; },
    "sage-lesson-completed": v => { if (isTauri() && usageConsent.enabled && v === 1) telemetry.lessonCompleted(); },
    "sage-lesson": v => { this.lesson = v; },
    "sage-assessment": v => {
      const a = assessmentIdentity(v);
      if (!a) return;
      const key = draftKey(a);
      if (v.status === "recorded") {
        assessmentDelivery.recorded(a);
        this.dialogs = this.dialogs.filter(d => {
          const current = readAssessment(d.prefill);
          return !current || draftKey(current) !== key;
        });
        if (this.state.sessionId === a.sessionId) this.toast("Assessment submission recorded.");
      } else if (v.status === "not-recorded") assessmentDelivery.retry(a);
    },
    "sage-assessment-grade": v => {
      const a = assessmentIdentity(v);
      if (!a || a.sessionId !== this.state.sessionId || (v.status !== "partial" && v.status !== "unavailable")) return;
      const key = draftKey(a);
      if (this.gradeNotices.has(key)) return;
      this.gradeNotices.add(key);
      this.toast(v.status === "partial" ? "Submission saved. Some answers could not be graded."
        : "Submission saved. Sage could not finish grading it.", "warning");
    },
    // A new lesson asked for in the middle of another (apps/sage/lesson.ts intake): its own session, same sources.
    "sage-new-session": v => { if (typeof v?.command === "string") void this.continueCourse(String(v.sourcesFrom ?? ""), v.command); },
  };

  /** Open a new session that uses another session's sources folder and run `command` there. */
  async continueCourse(sourcesFrom: string, command: string) {
    if (!await this.newSession()) return;
    if (sourcesFrom) await this.run(this.pi.call({ type: "prompt", message: `/sage-link-sources ${JSON.stringify({ from: sourcesFrom })}` }));
    await this.send(command);
  }

  /** The side chat (apps/sage/side-chat.ts): an extension command, so it runs at once, even while the tutor waits for
   *  an answer. The reply comes back through the "sage-side" widget. */
  /** After feedback the tutor waits (apps/sage/activities.ts AFTER_FEEDBACK): Next tells it to go on (lesson.ts sage-next). */
  next() { return this.run(this.pi.call({ type: "prompt", message: "/sage-next" })); }
  /** Back to a question set the learner set aside by writing to Sage: the same set, with the answers typed so far. */
  resumeSet() {
    this.resuming = true;
    void this.pi.call({ type: "prompt", message: "/sage-resume set" }).catch(() => undefined).finally(() => { this.resuming = false; });
  }
  /** A new side tab with its first message, shown at once in the side panel. Each request gets its own tab. */
  sideAsk(text: string) {
    const tab = `chat-${Date.now().toString(36)}`;
    this.sideFocus = tab;
    return this.sideChat({ text, tab });
  }
  sideChat(msg: { text?: string; tab?: string; model?: string; from?: number; load?: true; clear?: true | string; close?: string; stop?: string }) {
    return this.run(this.pi.call({ type: "prompt", message: `/sage-side ${JSON.stringify(msg)}` }));
  }
}

export const store = new Store();
