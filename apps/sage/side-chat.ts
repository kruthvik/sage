// The side chat: conversations in the app's right pane that run beside the lesson, so the lesson never stops or
// switches. Each tab is one task: the learner opens a tab with + (named from its first message), and Sage's own side
// work (a delegated job, a visual, a resource it makes) goes into one shared "Sage's work" tab (WORK_TAB), showing each
// job's brief and result, where the learner can ask about it. A tab answers anything about the lesson and its sources and can make resources
// (make_resource), but it never changes the plan or records answers. One child session per tab (tools.ts childSession),
// kept in memory; the tabs are saved, so after a restart a tab's new child session starts with its earlier turns.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as pi from "@earendil-works/pi-coding-agent";
import type { AgentSession, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { lessonStore, sessionKey, sourcesDir } from "./lesson.ts";
import { RESOURCES, brainDump, makeResourceTool, makeTask, missesText, rememberPageTheme, type ResourceType } from "./resources.ts";
import { childSession, lastReply, sessionModels } from "./tools.ts";
import { WRITING } from "./prompts.ts";
import { MAKER_RULES, POSTER_GUIDE } from "./resource-prompts.ts";

/** request: a resource request's choices, shown as a card instead of a chat bubble, and brief: the exact text the maker
 *  got (2026-12-14: "I can't tell if that's genuinely what you're sending it"). options: answers to a maker's question
 *  (ask_learner), shown as buttons; a press sends that answer as the next message. */
export type SideTurn = { role: "user" | "assistant"; text: string; error?: boolean; request?: [string, string][]; brief?: string; options?: string[]; task?: string };
/** A tab: a chat the learner opened, or a task Sage ran on the side. */
export type SideTab = { id: string; title: string; kind: "chat" | "task"; turns: SideTurn[]; model?: string; make?: boolean };
const MAX_TURNS = 200, MAX_TABS = 12, MAX_TASKS = 6;
/** The one tab where Sage's own side work shows. task on a turn: the job it belongs to (its brief, or what came back). */
export const WORK_TAB = "work";

/** Sage's side work that gets its own tab: the brief it gave, as the tab's first line. */
const TASKS: Record<string, (a: any) => { title: string; brief: string } | undefined> = {
  delegate: a => typeof a?.task === "string" ? { title: titleOf(a.task), brief: a.task } : undefined,
  visual: a => typeof a?.brief === "string" ? { title: `Visual: ${String(a.name ?? "").replace(/[-_]+/g, " ").trim() || "demo"}`, brief: a.brief } : undefined,
  make_resource: a => typeof a?.title === "string" ? { title: a.title, brief: `Make a ${a.type ?? "resource"}: ${a.title}${typeof a.focus === "string" ? `\n\n${a.focus}` : ""}` } : undefined,
};

/** A tab's name from its first message: its opening words, cut at a word. */
export function titleOf(text: string) {
  const t = text.replace(/[#*_`>\[\]]/g, "").replace(/\s+/g, " ").trim();
  if (t.length <= 36) return t || "New chat";
  const cut = t.slice(0, 36), sp = cut.lastIndexOf(" ");
  return `${sp > 18 ? cut.slice(0, sp) : cut}…`;
}

/** "/make <kind> [focus] [{options}]": a request to make a resource. The options are an optional trailing JSON object
 *  ({scope, length, level, interactive, pdf, theme}); text that is not valid JSON stays part of the focus. */
export function parseMake(text: string) {
  let rest = text.replace(/^\/make\b/, "").trim(), opts: Record<string, unknown> = {};
  const j = rest.match(/\s*(\{[^{}]*\})$/);
  if (j) { try { opts = JSON.parse(j[1]!); rest = rest.slice(0, j.index).trim(); } catch { /* not options */ } }
  const [first = "", ...more] = rest.split(/\s+/);
  return { type: first.toLowerCase() as ResourceType, focus: more.join(" ").trim().slice(0, 500), opts };
}
const KIND_KEYS = (Object.keys(RESOURCES) as ResourceType[]).filter(k => RESOURCES[k][1] === "file");
type Make = ReturnType<typeof parseMake>;
const makeProblem = (m: Make) => !KIND_KEYS.includes(m.type) ? `Say what to make: /make ${KIND_KEYS.join(" | ")} [focus]` : m.type === "other" && !m.focus ? "Say what to make after \"other\"." : "";
const SCOPE_WORDS: Record<string, string> = { node: "the current topic", mistakes: "my mistakes", sources: "my sources" };
/** What the learner sees as their message: a plain line, not the long brief the model gets. */
const makeLine = (m: Make) => `${m.type === "other" ? `Make: ${m.focus}` : `Make a ${RESOURCES[m.type][0].toLowerCase()} on ${m.focus || SCOPE_WORDS[String(m.opts.scope)] || "the whole lesson"}`}${m.opts.pdf ? " (PDF)" : ""}`;
const makeTitle = (m: Make) => titleOf(`${RESOURCES[m.type][0]}: ${m.focus || "whole lesson"}`);
// An app theme comes with its colours (palette, dark); one Sage cannot use falls back to the default page theme.
function makeAsk(study: string, m: Make) {
  let theme = String(m.opts.theme ?? "");
  if (m.opts.palette !== undefined && !rememberPageTheme(study, theme, m.opts.palette, m.opts.dark === true)) theme = "";
  return { type: m.type, focus: m.focus, scope: String(m.opts.scope ?? ""), about: typeof m.opts.about === "string" ? m.opts.about : "", length: String(m.opts.length ?? ""), level: String(m.opts.level ?? ""), theme, interactive: !!m.opts.interactive, pdf: !!m.opts.pdf };
}

export function sidePrompt(study: string) {
  const lesson = lessonStore(study).load();
  return `You are Sage's side chat. The learner talks to you in a panel beside their lesson, while the lesson waits; you are not the tutor running it.
- Answer anything about the lesson, its topics and their source files: explain, look things up in the sources (read_source for PDFs: scanned pages come back as pictures, so read them yourself and never rely on OCR text; read, grep and find for other files), compare, plan their study. Clear, direct, short unless they ask for depth. Markdown and LaTeX ($…$) are fine.
- When they want a resource (cheat sheet, practice questions, a study guide, flashcards, an interactive page, anything), ask only what really changes the result, then make it with make_resource (pdf: true for a PDF; html for an interactive page). Read the sources you need first.
- You cannot change the lesson plan, grade answers or record progress. If they want that, tell them to say it in the main chat.
- Cite the source file (and page) for facts from their sources.
- ${WRITING}

${lesson ? `The lesson: "${lesson.topic}"\nNodes:\n${lesson.nodes.map((n, i) => `${i + 1}. ${n.title}${n.shortTermAt ? " (mastered)" : i === lesson.current ? " (current)" : ""}`).join("\n")}${lesson.target ? `\nWhat the exam tests:\n${lesson.target}` : ""}\n\nThe learner's graded misses:\n${missesText(lesson)}` : "There is no lesson in this session yet."}

Their source files are in ${sourcesDir(study)}.`;
}
/** A make tab: the side chat, whose job is one resource. It fixes what make_resource reports and revises on request. */
const makePrompt = (study: string) => `${sidePrompt(study)}\n- This tab makes resources: your first message is the brief. Make the resource with make_resource and fix whatever it reports; when the learner asks for a change, call make_resource again with the same title.
- A big job ("every Wiley question", "the whole chapter") is still yours to do now, in this reply: never answer that it cannot be done in one response, never offer to do it later or in batches the learner must ask for. Read every page it needs, build it section by section and save with make_resource after each section (same title), so the work is kept. End by saying exactly what is in and, only if something is truly missing, what and why.\n\n${MAKER_RULES}\n\n${POSTER_GUIDE}`;

/** Where a lesson session's side tabs are kept. */
const tabsFile = (study: string, key: string) => join(study, "lessons", "sessions", `${key}.side.json`);
const turnsOf = (t: unknown): SideTurn[] => Array.isArray(t) ? t.filter(x => x && (x.role === "user" || x.role === "assistant") && typeof x.text === "string") : [];
const SCOPE_NAMES: Record<string, string> = { node: "This idea", mistakes: "My mistakes", sources: "My sources" };
const LEVELS: Record<string, string> = { short: "Short", long: "Long", easier: "Easier", harder: "Harder" };
/** The request card: what the learner picked, one row per choice they made. */
export function requestRows(m: Make): [string, string][] {
  const o = m.opts, about = typeof o.about === "string" ? o.about.trim() : "";
  return ([["Make", RESOURCES[m.type][0]], ["From", about || SCOPE_NAMES[String(o.scope)] || "Whole lesson"],
    ["Length", LEVELS[String(o.length)] ?? ""], ["Level", LEVELS[String(o.level)] ?? ""],
    ["Theme", typeof o.theme === "string" && o.theme ? o.theme.replace(/^app-/, "app: ") : ""], ["PDF", o.pdf ? "Yes" : ""],
    ["Your words", m.type === "other" ? "" : m.focus]] as [string, string][]).filter(([, v]) => v);
}
/** The maker's question to the learner: one short question and 2-4 answers as buttons in the tab. It returns at once,
 *  so no model call waits on the learner; their answer arrives as the next message (cheap: one short turn). */
function askTool(onAsk: (question: string, options: string[]) => void) {
  return pi.defineTool({
    name: "ask_learner", label: "Ask the learner",
    description: "Ask the learner ONE short question with 2-4 answers, shown as buttons (they can also type their own). Only when the answer really changes the resource: an unclear request, two readings that give clearly different results, or a request that conflicts with the kind's goal. Then end your reply at once: their answer comes as the next message.",
    parameters: Type.Object({ question: Type.String(), options: Type.Array(Type.String(), { minItems: 2, maxItems: 4 }) }),
    async execute(_id, { question, options }) {
      onAsk(question.trim(), options.map(o => o.trim()).filter(Boolean).slice(0, 4));
      return { content: [{ type: "text" as const, text: "Shown to the learner with the answer buttons. End your reply now: write nothing more." }], details: undefined };
    },
  });
}
export function loadTabs(study: string, key: string): SideTab[] {
  try {
    const raw = JSON.parse(readFileSync(tabsFile(study, key), "utf8"));
    // Before tabs, the file was one chat's turns.
    if (Array.isArray(raw)) { const turns = turnsOf(raw); return turns.length ? [{ id: "chat-1", title: titleOf(turns[0]!.text), kind: "chat", turns }] : []; }
    return Array.isArray(raw?.tabs) ? raw.tabs.filter((t: any) => typeof t?.id === "string" && typeof t.title === "string")
      .map((t: any) => ({ id: t.id, title: t.title, kind: t.kind === "task" ? "task" : "chat", turns: turnsOf(t.turns), ...(typeof t.model === "string" && t.model ? { model: t.model } : {}), ...(t.make === true ? { make: true } : {}) })) : [];
  } catch { return []; }
}
function saveTabs(study: string, key: string, tabs: SideTab[]) {
  mkdirSync(join(study, "lessons", "sessions"), { recursive: true });
  writeFileSync(tabsFile(study, key), JSON.stringify({ tabs: tabs.map(t => ({ id: t.id, title: t.title, kind: t.kind, turns: t.turns.slice(-MAX_TURNS), ...(t.model ? { model: t.model } : {}), ...(t.make ? { make: true } : {}) })) }));
}
/** The earlier turns as context for a new child session (after a restart), newest kept when it is long. */
export function earlier(turns: SideTurn[], max = 8000) {
  let out = "";
  for (const t of [...turns].reverse()) {
    const line = `${t.role === "user" ? "Learner" : "You"}: ${t.text}\n\n`;
    if (out.length + line.length > max) break;
    out = line + out;
  }
  return out;
}
/** Room for a new tab: the oldest task tabs go first; the learner's own chats stay until they close them. */
function makeRoom(tabs: Tab[]) {
  const tasks = () => tabs.filter(t => t.kind === "task" && !t.busy);
  while (tasks().length >= MAX_TASKS || (tabs.length >= MAX_TABS && tasks().length)) {
    const old = tasks()[0]!; old.session?.dispose(); tabs.splice(tabs.indexOf(old), 1);
  }
}

/** live: the reply as it streams in; step: what it is doing right now ("Reading notes.pdf…"); used: the model the session
 *  runs; usage: its context fill. Shown, never saved. */
type Tab = SideTab & { busy: boolean; jobs?: number; talking?: boolean; session?: AgentSession; live?: string; step?: string; used?: string; usage?: { tokens: number | null; window: number }; asked?: { question: string; options: string[] } };
/** A side reply that runs this long is stopped, so a tab never thinks for ever. */
const SIDE_LIMIT_MS = 6 * 60_000;
/** A make tab reads sources and writes a whole resource, so it gets longer. */
const MAKE_LIMIT_MS = 15 * 60_000;
const STEP: Record<string, string> = { read: "Reading", grep: "Searching for", find: "Looking for", ls: "Listing", run: "Working it out", make_resource: "Making" };
/** One line on a tool step the side chat takes, shown in the tab while it works. */
export function stepLine(tool: string, args: any) {
  const what = typeof args?.path === "string" ? args.path.split(/[\\/]/).pop() : typeof args?.pattern === "string" ? `"${args.pattern}"` : typeof args?.title === "string" ? args.title : "";
  return `${STEP[tool] ?? `Using ${tool}`}${what ? ` ${what}` : ""}…`;
}
type Chat = { key: string; tabs: Tab[]; ctx: ExtensionContext };

export function sideChatFeatures(study: string, agentDir: string, open = childSession) {
  const chats = new Map<string, Chat>();
  return (api: ExtensionAPI) => {
    const publish = (c: Chat) => { if (c.ctx.mode === "rpc") c.ctx.ui.setWidget("sage-side", [JSON.stringify({ key: c.key, tabs: c.tabs.map(({ session: _, ...t }) => t) })]); };
    // Streaming publishes at most every 250 ms, so a fast reply does not flood the app.
    const soon = new Map<string, ReturnType<typeof setTimeout>>();
    const publishSoon = (c: Chat) => { if (!soon.has(c.key)) soon.set(c.key, setTimeout(() => { soon.delete(c.key); publish(c); }, 250)); };
    const save = (c: Chat) => saveTabs(study, c.key, c.tabs);
    const chatOf = (ctx: ExtensionContext) => {
      const key = sessionKey() || "none";
      let c = chats.get(key);
      if (!c) chats.set(key, c = { key, tabs: loadTabs(study, key).map(t => ({ ...t, busy: false })), ctx });
      c.ctx = ctx;
      return c;
    };
    const close = (c: Chat, t: Tab) => { t.session?.dispose(); c.tabs.splice(c.tabs.indexOf(t), 1); };

    // JSON: {text, tab?, model?, from?} sends a message (to that tab; a new tab is made when it does not exist); model
    // ("provider/id") is that tab's own model; from is the index of an earlier learner turn to edit or retry: it and every
    // later turn are dropped first. {model, tab} alone changes a tab's model. {load: true} shows the tabs, {close: id} closes a tab, {clear: id} empties one ({clear: true}: every tab). Returns at once: the reply
    // arrives through the "sage-side" widget, so the lesson's own turn is never held up.
    type Send = { text?: unknown; tab?: unknown; load?: unknown; clear?: unknown; close?: unknown; stop?: unknown; model?: unknown; from?: unknown };
    const send = async (p: Send, ctx: ExtensionContext) => {
      const c = chatOf(ctx);
      const find = (id: unknown) => typeof id === "string" ? c.tabs.find(t => t.id === id) : undefined;
      const halt = find(p.stop);
      if (halt?.busy) { void halt.session?.abort().catch(() => undefined); return; }
      const shut = find(p.close);
      if (shut && !shut.busy) { close(c, shut); save(c); }
      if (p.clear === true) { for (const t of [...c.tabs]) if (!t.busy) close(c, t); save(c); }
      const wipe = find(p.clear);
      if (wipe && !wipe.busy) { wipe.session?.dispose(); wipe.session = undefined; wipe.turns = []; save(c); }
      const text = typeof p.text === "string" ? p.text.trim().slice(0, 20_000) : "";
      const mk = /^\/make(\s|$)/.test(text) ? parseMake(text) : undefined, bad = mk ? makeProblem(mk) : "";
      // No tab named: a new tab (2026-12-08: every resource request went into one shared chat).
      let t = find(p.tab);
      const model = typeof p.model === "string" && /^[^/]+\/./.test(p.model) ? p.model.slice(0, 200) : undefined;
      if (t && !t.busy && model && model !== t.model) {
        // A live session moves to the new model with its history; when that is not possible it restarts from the turns.
        t.model = model;
        const [prov = "", ...id] = model.split("/"), next = sessionModels.get(ctx.sessionManager)?.getModel(prov, id.join("/"));
        if (t.session && !(next && await t.session.setModel(next).then(() => true, () => false))) { t.session.dispose(); t.session = undefined; }
        t.used = undefined; save(c);
      }
      if (!text || t?.busy) return publish(c);
      if (t?.kind === "chat" && Number.isInteger(p.from) && t.turns[p.from as number]?.role === "user") {
        t.turns.length = p.from as number; t.session?.dispose(); t.session = undefined; t.usage = undefined;
      }
      if (!t) {
        makeRoom(c.tabs);
        c.tabs.push(t = { id: typeof p.tab === "string" && p.tab ? p.tab.slice(0, 60) : `chat-${Date.now()}`, title: mk && !bad ? makeTitle(mk) : titleOf(text), kind: "chat", turns: [], busy: false, ...(model ? { model } : {}) });
      }
      const tab = t, before = earlier(tab.turns);
      if (!tab.turns.length) tab.title = mk && !bad ? makeTitle(mk) : titleOf(text);
      if (bad) { tab.turns.push({ role: "user", text }, { role: "assistant", text: bad }); save(c); return publish(c); }
      if (mk) tab.make = true;
      const prompt = mk ? makeTask(study, makeAsk(study, mk)) : text;
      tab.turns.push(mk ? { role: "user", text: makeLine(mk), request: requestRows(mk), brief: prompt } : { role: "user", text }); tab.busy = tab.talking = true; save(c); publish(c);
      void (async () => {
        try {
          // Resources it makes show in the lesson session's pane, not as a new window.
          tab.session ??= await open(ctx, agentDir, study, tab.make ? makePrompt(study) : sidePrompt(study), ["read", "read_source", "ls", "grep", "find", "run"], "helper",
            [makeResourceTool(study, () => c.ctx), askTool((question, options) => { tab.asked = { question, options }; })], tab.model);
          tab.asked = undefined;
          const session = tab.session;
          tab.used = session.model ? `${session.model.provider}/${session.model.id}` : undefined;
          // Stream the reply and its steps to the tab, so the learner sees it work instead of "Thinking…" for minutes.
          const off = session.subscribe((ev: any) => {
            const m = ev.type === "message_update" ? ev.message ?? ev.assistantMessageEvent?.partial : undefined;
            if (m?.role === "assistant") {
              tab.live = (m.content ?? []).filter((x: any) => x?.type === "text").map((x: any) => x.text).join("\n");
              publishSoon(c);
            } else if (ev.type === "tool_execution_start") { tab.step = stepLine(ev.toolName, ev.args); publishSoon(c); }
            else if (ev.type === "tool_execution_end") { tab.step = undefined; publishSoon(c); }
          });
          const timer = setTimeout(() => void session.abort().catch(() => undefined), tab.make ? MAKE_LIMIT_MS : SIDE_LIMIT_MS);
          try { await session.prompt(before && session.messages.length === 0 ? `Earlier in this side chat:\n\n${before}---\n\n${prompt}` : prompt, { expandPromptTemplates: false }); }
          finally { clearTimeout(timer); off(); }
          const last = session.messages.filter(m => m.role === "assistant").at(-1);
          const asked = tab.asked as Tab["asked"]; tab.asked = undefined; // set by ask_learner during the prompt (TS cannot see that)
          tab.turns.push(last?.stopReason === "aborted" ? { role: "assistant", text: `${tab.live?.trim() ? `${tab.live.trim()}\n\n` : ""}*Stopped.*` }
            : asked ? { role: "assistant", text: [lastReply(session).trim(), asked.question].filter(Boolean).join("\n\n"), options: asked.options }
            : { role: "assistant", text: lastReply(session) });
          if (tab.make && c.ctx.mode !== "rpc") c.ctx.ui.notify(tab.turns.at(-1)!.text.slice(0, 500), "info"); // no app tab to read it in
          const u = session.getContextUsage?.();
          tab.usage = u ? { tokens: u.tokens, window: u.contextWindow } : undefined;
        } catch (e) {
          tab.turns.push({ role: "assistant", text: `The side chat could not answer: ${(e as Error).message}`, error: true });
        } finally { tab.talking = false; tab.busy = !!tab.jobs; tab.live = tab.step = undefined; save(c); publish(c); }
      })();
    };
    api.registerCommand("sage-side", { description: "(desktop app) the side chat tabs beside the lesson", handler: (args, ctx) => {
      let p: Send;
      try { p = JSON.parse(args); } catch { return Promise.resolve(); }
      return send(p, ctx);
    } });
    // /make <kind> [focus] [{options}]: every resource is made in a make tab (the desktop app's tab, or headless in the TUI).
    api.registerCommand("make", { description: `Make a study resource: /make ${KIND_KEYS.join("|")} [focus]`, handler: async (args, ctx) => {
      const mk = parseMake(`/make ${args}`);
      if (mk.type === "braindump") return brainDump(study, api, ctx, mk.focus);
      const bad = makeProblem(mk);
      if (bad) return ctx.ui.notify(bad, "warning");
      ctx.ui.notify(`Making your ${RESOURCES[mk.type][0].toLowerCase()}. It opens when it is ready.`, "info");
      await send({ text: `/make ${args}` }, ctx);
    } });

    // Sage's own side work, all in ONE "Sage's work" tab (2026-12-15: a tab per job was confusing): each job's brief while
    // it runs, then what came back, both named after the job. Jobs can overlap, so the tab is busy while any job runs.
    const started = new Map<string, string>(); // toolCallId → job title
    api.on("tool_execution_start", (e, ctx) => {
      const task = TASKS[e.toolName]?.(e.args);
      if (!task) return;
      const c = chatOf(ctx);
      let t = c.tabs.find(x => x.id === WORK_TAB);
      if (!t) { makeRoom(c.tabs); c.tabs.push(t = { id: WORK_TAB, title: "Sage's work", kind: "task", turns: [], busy: false }); }
      started.set(e.toolCallId, task.title);
      t.jobs = (t.jobs ?? 0) + 1; t.busy = true;
      t.turns.push({ role: "user", text: task.brief.slice(0, 6000), task: task.title });
      save(c); publish(c);
    });
    api.on("tool_execution_end", (e, ctx) => {
      const title = started.get(e.toolCallId);
      if (!TASKS[e.toolName] || title === undefined) return;
      started.delete(e.toolCallId);
      const c = chatOf(ctx), t = c.tabs.find(x => x.id === WORK_TAB);
      if (!t) return;
      const out = (Array.isArray(e.result?.content) ? e.result.content : []).map((x: { type?: string; text?: string }) => x?.type === "text" ? x.text ?? "" : "").join("\n").trim();
      t.turns.push({ role: "assistant", text: out.slice(0, 12_000) || (e.isError ? "It did not finish." : "Done."), task: title, ...(e.isError ? { error: true } : {}) });
      t.jobs = Math.max(0, (t.jobs ?? 1) - 1); t.busy = t.jobs > 0 || !!t.talking;
      save(c); publish(c);
    });
  };
}
