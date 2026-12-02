#!/usr/bin/env bun
// Sage: Pi chat + tutoring prompt. Lesson nodes/menus in lesson.ts, mastery rules in mastery.ts,
// activities (evidence) in activities.ts, subagent tools in tools.ts. lessons/*.json + progress.md are the memory.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import * as pi from "@earendil-works/pi-coding-agent";
import { registerBunOAuthFlows } from "@earendil-works/pi-ai/bun-oauth";
import { bedrockProviderModule } from "@earendil-works/pi-ai/bedrock-provider";
import { setBedrockProviderModule } from "@earendil-works/pi-ai/compat";
// Text imports are embedded in the bundle, so the app needs no files beside it.
import tutorText from "./tutor.md" with { type: "text" };
import brainTemplateText from "./brain-template.md" with { type: "text" };
import { sessionModels, setRoleModel, shellTool, subagent, tutorTools } from "./tools.ts";
import { ensureGuides, readGuides, sourceTools } from "./sources.ts";
import { studioFeatures, studioPrompt } from "./studio.ts";
import { WidgetParameters, studyWidgetResult } from "./study-widgets.ts";
const LESSON_TOOLS = [...STAGE_TOOLS, "set_plan", "set_method"];
import { level, nodeGaps } from "./mastery.ts";
import { activityTools, drillStatus, variety } from "./activities.ts";
/** The drill node's accuracy against the learner's goal, for the tutor and the lesson panel. */
const drillLine = (l: Lesson) => { const d = drillStatus(l, l.current); return `Accuracy ${d.accuracy}% over the last ${d.answers} answers; goal ${d.goal}%${d.reached ? " (reached: they may keep drilling)" : d.answers < 8 ? " (needs 8+ answers)" : ""}.`; };
import { listResources, resourceFeatures } from "./resources.ts";
import { ensureLearner, learnerFeatures, learnerNotes, loadSettings, memoryFiles, parsedNotes, saveSettings, SETTING_CHOICES, settingsText } from "./learner.ts";
import { definePrompt, promptFile, PROMPTS } from "./prompts.ts";
import { accountFeatures, type AuthServices } from "./accounts.ts";
import { boardFeatures } from "./board.ts";
import { builder, builderFeatures, builderPrompt, loadThemes, themesDir } from "./builder.ts";
import { DIFFICULTY, difficultyOf, DRILL_START, methodOf, hiddenTools, lessonChanged, lessonFeatures, lessonStore, listSources, planText, PTASD_START, reviewsDue, setSourcesSession, sourcesDir, STAGE_TOOLS, studioOf, strictnessOf, type Lesson } from "./lesson.ts";

// Pi loads its login flows and the Bedrock provider from files beside its own code. The desktop app runs Sage as one
// bundle (sage.min.js), so embed them (as Pi's own binary does), or logins fail with
// "Cannot find module ...openai-chatgpt.js".
registerBunOAuthFlows();
setBedrockProviderModule(bedrockProviderModule);
const isMain = import.meta.main;

/** Everything Sage keeps (Pi settings, logins, lessons, sessions, sources) lives in ~/.sage. Sage never reads a Pi
 *  install (~/.pi): it runs on a computer without Pi, and Pi's logins do not show up in Sage. */
const home = process.env.SAGE_HOME ?? join(homedir(), ".sage");
const agentDir = join(home, "agent"); // Pi's models, settings and your extensions
/** Sage's own login file. */
export const authFile = join(agentDir, "auth.json");

/** An earlier Sage moved its logins into Pi's file and kept them as auth.json.moved: take them back once. */
export function restoreLogins(file = authFile) {
  if (!existsSync(file) && existsSync(`${file}.moved`)) renameSync(`${file}.moved`, file);
}
const study = join(home, "study"); // lessons, progress notes, visuals; drop your notes/PDFs here too
const sessions = join(home, "study-sessions");
const tutorBase = definePrompt("tutor", "Tutor (main)", "Sage's main teaching prompt. The host adds the current lesson, your guide, settings and notes below it every turn.", tutorText);
/** The learner's own notes on how to teach them (study/brain.md); progress.md holds Sage's notes on them. */
export const brainFile = (dir = study) => join(dir, "brain.md");
// bun.lock: beside this file in the installed app (~/.sage/runtime), at the workspace root in the repo.
const root = existsSync(join(import.meta.dir, "bun.lock")) ? import.meta.dir : join(import.meta.dir, "../..");
const PI = "@earendil-works/pi-coding-agent";
/** Pi's CLI, run by the same Bun. */
const piCmd = (args: string[]) => [process.execPath, join(dirname(Bun.resolveSync(PI, import.meta.dir)), "bundle/cli.js"), ...args];
/** Tools Sage always has. Your own extensions (in ~/.sage/agent/extensions or installed with `sage pi install`) add theirs. */
export const TOOLS = ["codemode", "note_learner", "read", "read_source", "save_pdf", "write", "edit", "bash", "visual", "map", "browse", "web", "delegate", "quiz", "ask_question", "activity", "teach_back", "lesson_check", "start_practice", "pretest", "final_test", "exit_check", "set_plan", "checkpoint", "make_resource", "test_out", "skip_node"];
// Images above this (as base64) are shrunk before the model sees them; ~1 MB of image data.
const IMAGE_MAX_BYTES = 1024 * 1024, IMAGE_MAX_B64 = Math.ceil(IMAGE_MAX_BYTES * 4 / 3);

/** Sections of the tutor prompt that apply to one kind of lesson only, left out of every other prompt (the learner's own
 *  edited prompt too, when it keeps these headings). */
const MODE_SECTIONS: [string, (lesson?: Lesson) => boolean][] = [["## PTASD", l => !!l?.nodes.some((_, i) => methodOf(l, i) === "ptasd") || l?.method === "ptasd"], ["## Drill", l => !!l?.nodes.some((_, i) => methodOf(l, i) === "drill") || l?.method === "drill"], ["## Cram lessons", l => l?.mode === "cram" || !!l?.nodes.some((_, i) => methodOf(l, i) === "cram")]];
export const scopePrompt = (prompt: string, lesson?: Lesson) => MODE_SECTIONS.reduce((p, [heading, keep]) => {
  const at = keep(lesson) ? -1 : p.indexOf(`\n${heading}`);
  if (at < 0) return p;
  const end = p.indexOf("\n## ", at + 1);
  return p.slice(0, at) + (end < 0 ? "" : p.slice(end));
}, prompt);

export function tutorPrompt(dir = study) {
  const progress = join(dir, "progress.md");
  const notes = existsSync(progress) ? readFileSync(progress, "utf8").slice(0, 6000) : "(no notes yet: first session)";
  const brain = existsSync(brainFile(dir)) ? readFileSync(brainFile(dir), "utf8").slice(0, 4000) : "(none)";
  const guide = existsSync(memoryFiles(dir).guide) ? readFileSync(memoryFiles(dir).guide, "utf8").slice(0, 4000) : "(none yet)";
  const howTheyLearn = learnerNotes(dir).slice(-15);
  const store = lessonStore(dir), lesson = store.load(), due = reviewsDue(store.all());
  const sources = listSources(dir);
  const node = lesson?.nodes[lesson.current];
  const after = lesson && node ? lesson.nodes.slice(lesson.current + 1).find(n => !n.done) : undefined;
  const focus = !lesson || !lesson.nodes.length ? "No plan yet."
    : lesson.planDraft ? "The plan is a DRAFT under discussion with the learner. Teach nothing yet: revise it with set_plan when they ask for changes, or call set_plan with agreed: true once they agree in any words."
    : lesson.test?.out && !lesson.test.done && node ? `A test-out on node ${lesson.current + 1} "${node.title}" is running: call test_out with a short mixed quiz on it (no teaching first).`
    : node && methodOf(lesson) === "drill" && !node.shortTermAt ? `You are on node ${lesson.current + 1} of ${lesson.nodes.length}: "${node.title}" (DRILL). ${DRILL_START} ${drillLine(lesson)}`
    : node && methodOf(lesson) === "ptasd" && !node.pretest && !node.taughtAt && !node.shortTermAt ? `You are on node ${lesson.current + 1} of ${lesson.nodes.length}: "${node.title}" (PTASD). ${PTASD_START}`
    : node && methodOf(lesson) === "ptasd" && !node.taughtAt && !node.shortTermAt ? `You are on node ${lesson.current + 1} of ${lesson.nodes.length}: "${node.title}" (PTASD). Pretest: ${node.pretest!.right}/${node.pretest!.total}. STUDY now: teach only what it showed is missing or shaky (${node.pretest!.missed.join("; ") || "nothing missed: one short section on the finer points"}), each part checked with lesson_check, then start_practice. After that, TEST AGAIN as real tests: whole question_set rounds reviewed only at the end of each round.`
    : node ? `You are on node ${lesson.current + 1} of ${lesson.nodes.length}: "${node.title}". Teach and test ONLY this node. Do not start another node, even if this one feels finished: call checkpoint, and the host moves you on (next: ${after ? `"${after.title}"` : "the end"}). Mastery level: ${strictnessOf(lesson)}. ${!node.taughtAt && !node.shortTermAt
      ? "Its lesson is not finished: teach it in sections with lesson_check, then start_practice. While teaching, reach for map when the links between ideas are the point, visual for anything spatial, dynamic or 3D, and browse for a strong reference, simulator or video."
      : `Still needed on this node: ${nodeGaps(node, lesson.attempts, lesson.current, strictnessOf(lesson)).join("; ") || "nothing: call checkpoint"}. Aim your next activity at one of these.${variety(lesson, lesson.current)}`}`
    : "Every node is done.";
  const hardness = lesson?.nodes.length ? `
Difficulty (the learner set it; aim every question and explanation here): ${DIFFICULTY[difficultyOf(lesson)]}` : "";
  return `${scopePrompt(tutorBase(dir), lesson)}

## Where you are now
${focus}${hardness}

## This session's sources folder (${sourcesDir(dir)})
${sources.length ? sources.map(f => `- ${f}`).join("\n") : "(none yet: they can drop files on the lesson panel, or use /add-source)"}
Only this session sees this folder. Read PDFs with read_source and other files with read. You may add files yourself with write: a page you found with web, notes the learner dictates, a worked solution. Make any PDF with save_pdf.

## Current lesson
${lesson ? planText(lesson) : "(none yet: the learner can start one with /learn or just by asking)"}

## Reviews due (long-term mastery)
${due.length ? due.map(d => `- ${d.lesson}: node ${d.node} "${d.title}"`).join("\n") : "(none)"}

## Tutor settings (the learner chose these in Settings; brain.md wins if they disagree)
${settingsText(loadSettings(dir))}

## brain.md (the learner's own instructions: follow them; they never override the mastery rules)
${brain}

## guide.md (your teaching guide for this learner, built from learner.md; follow it unless brain.md disagrees)
${guide}

## learner.md (latest notes on how they learn)
${howTheyLearn.length ? howTheyLearn.join("\n") : "(none yet)"}

## progress.md (your notes on this learner)
${notes}

Today is ${new Date().toISOString().slice(0, 10)}.`;
}

/** The builder prompt with real paths: where extensions, skills, templates and themes go, Pi's docs, and a bun command. */
function builderVars() {
  const docs = join(dirname(Bun.resolveSync(PI, import.meta.dir)), "../docs");
  const bun = `"${process.execPath}"`;
  return builderPrompt({ study, home, docs, bun, themes: themesDir(home), extensions: join(agentDir, "extensions"), skills: join(agentDir, "skills"), prompts: join(agentDir, "prompts") });
}

export async function createRuntime() {
  // Pi loads its login flows from files beside its own code; the desktop app runs one bundled file (sage.min.js),
  // so embed them, or refreshing a login fails with "Cannot find module ...openai-chatgpt.js".
  for (const dir of [agentDir, join(agentDir, "extensions"), study, sessions, themesDir(home)]) mkdirSync(dir, { recursive: true });
  if (!existsSync(join(study, "progress.md"))) writeFileSync(join(study, "progress.md"), "# Notes\n");
  if (!existsSync(brainFile())) writeFileSync(brainFile(), brainTemplateText);
  ensureLearner(study);
  process.env.PI_CODING_AGENT_DIR = agentDir;
  process.env.PI_SKIP_VERSION_CHECK = "1"; // Pi's notice says "pi update"; Sage shows its own (updateNotice)
  restoreLogins();
  setRoleModel(role => loadSettings(study).models[role] ?? ""); // Settings → Models: read per call, so a change applies at once
  let catalogRefreshed = false;
  let current: AuthServices | undefined; // the open session's services: Settings → Accounts signs in through them
  return pi.createAgentSessionRuntime(async ({ cwd, sessionManager, sessionStartEvent }) => {
    setSourcesSession(sessionManager.getSessionId()); // before any handler runs: every source path below is this session's
    mkdirSync(sourcesDir(study), { recursive: true });
    // Pi discovers your extensions, skills, prompt templates, themes and installed packages as usual; only AGENTS.md files stay off.
    const modelRuntime = await pi.ModelRuntime.create({ authPath: authFile, modelsPath: join(agentDir, "models.json") });
    const services = await pi.createAgentSessionServices({ cwd, agentDir, modelRuntime, resourceLoaderOptions: {
      systemPrompt: tutorPrompt(), appendSystemPromptOverride: () => [], noContextFiles: true,
      extensionFactories: [
        { name: "sage-lesson", factory: lessonFeatures(study) },
        { name: "sage-activities", factory: activityTools(study, agentDir) },
        { name: "sage-tools", factory: tutorTools(agentDir, study) },
        { name: "sage-resources", factory: resourceFeatures(study, agentDir) },
        { name: "sage-sources", factory: sourceTools(study) },
        { name: "sage-studio", factory: studioFeatures(study) },
        { name: "sage-study-widgets", factory: api => {
          api.registerTool({ name: "show_study_widget", label: "Show an interactive example",
            description: "Show an inline teaching widget only when adjusting a value or changing viewpoint helps. Use a linear or quadratic plot or a 3D solid cross-section. Explain the takeaway in summary and continue teaching in your reply. Do not use for grading.",
            parameters: WidgetParameters,
            async execute(id, params) { return studyWidgetResult(id, params); },
          });
        } },
        { name: "sage-learner", factory: learnerFeatures(study, agentDir, sendMemory) },
        { name: "sage-updates", factory: updateNotice },
        // Rebuild the prompt every turn so the tutor always sees the current node, mastery and sources, never a stale copy.
        // In builder mode (/build) the same session gets the builder prompt instead of the tutor's.
        { name: "sage-state", factory: (api: pi.ExtensionAPI) => {
          // Lesson tools follow the lesson's stage; checked before each run and after each step, so a stage change inside
          // one run (the plan agreed, a test-out started) reaches the next model call.
          const syncTools = () => {
            // A resource chat (studio.ts) is a plain conversation: no lesson tools at all.
            const hidden = builder.on ? new Set<string>() : studioOf(study) ? new Set(LESSON_TOOLS) : hiddenTools(lessonStore(study).load());
            const known = new Set(api.getAllTools().map(t => t.name)), active = new Set(api.getActiveTools());
            for (const name of LESSON_TOOLS) if (hidden.has(name)) active.delete(name); else if (known.has(name)) active.add(name);
            const next = [...active];
            if (next.length !== api.getActiveTools().length || next.some(n => !api.getActiveTools().includes(n))) api.setActiveTools(next);
          };
          api.on("turn_end", syncTools);
          api.on("before_agent_start", () => { syncTools(); const studio = studioOf(study); return { systemPrompt: builder.on ? builderVars() : studio ? studioPrompt(study, studio) : tutorPrompt() }; });
        } },
        // Images reach the model at most ~1600 px on the long side: big photos and scans fill the context for no gain.
        { name: "sage-images", factory: (api: pi.ExtensionAPI) => { api.on("tool_result", async e => {
          if (!e.content.some(c => c.type === "image" && c.data.length > IMAGE_MAX_B64)) return;
          const content = await Promise.all(e.content.map(async c => {
            if (c.type !== "image" || c.data.length <= IMAGE_MAX_B64) return c;
            const small = await pi.resizeImage(Buffer.from(c.data, "base64"), c.mimeType, { maxWidth: 1600, maxHeight: 1600, maxBytes: IMAGE_MAX_BYTES }).catch(() => null);
            return small ? { ...c, data: small.data, mimeType: small.mimeType } : c;
          }));
          return { content };
        }); } },
        { name: "sage-builder", factory: builderFeatures(home) },
        // codemode: one script calls many tools and returns only what matters, so big reads and searches cost few tokens.
        // Pi's CLI loads it built in; SDK apps like Sage add it, and it starts inactive, so it is switched on below.
        { name: "codemode", factory: pi.createCodemodeExtension() },
        { name: "sage-gui", factory: guiState },
        // Pi's RPC set_model changes only the open session; save the pick so new sessions start on it too.
        { name: "sage-default-model", factory: (api: pi.ExtensionAPI) => { api.on("model_select", e => { if (e.source === "set") services.settingsManager.setDefaultModelAndProvider(e.model.provider, e.model.id); }); } },
        { name: "sage-accounts", factory: accountFeatures(() => current) },
        { name: "sage-board", factory: boardFeatures(study, agentDir) },
      ],
    } });
    current = services;
    // Pi's own launcher refreshes the model catalog from pi.dev in the background; Sage builds the runtime itself, so it
    // must do the same, or new models (e.g. a new GPT release) never appear until `sage update`.
    if (!catalogRefreshed && !process.env.PI_OFFLINE) {
      catalogRefreshed = true;
      void services.modelRuntime.refresh({ signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
    }
    // No tool allowlist: an allowlist would switch off tools from your own extensions.
    sessionModels.set(sessionManager, modelRuntime);
    const result = await pi.createAgentSessionFromServices({ services, sessionManager, sessionStartEvent });
    // codemode is registered inactive; every new, resumed or forked session switches it on. bash stays when this computer
    // has a bash (Git Bash on Windows); without one it can only fail, so Pi's PowerShell tool takes its place.
    const names = new Set([...result.session.getActiveToolNames(), "codemode"]);
    if (shellTool() === "powershell" && names.delete("bash")) names.add("powershell");
    result.session.setActiveToolsByName([...names]);
    return { ...result, services, diagnostics: services.diagnostics };
  }, { cwd: study, agentDir, sessionManager: pi.SessionManager.create(study, sessions) });
}

/** Desktop app only: push every memory file as one JSON widget line (Settings → Memory). */
function sendMemory(ctx: pi.ExtensionContext) {
  if (ctx.mode !== "rpc") return;
  ctx.ui.setWidget("sage-memory", [JSON.stringify({ ...Object.fromEntries(Object.entries(memoryFiles(study)).map(([k, f]) => [k, existsSync(f) ? readFileSync(f, "utf8") : ""])), notes: parsedNotes(study) })]);
}

/** Desktop app only (RPC mode): push the current lesson as one JSON widget line whenever it may have changed. */
export function guiState(api: pi.ExtensionAPI) {
  const push = (_e: unknown, ctx: pi.ExtensionContext) => {
    if (ctx.mode !== "rpc") return;
    const lesson = lessonStore(study).load();
    // The GUI shows mastery with the same rules the tutor uses, so it never re-derives them.
    const view = lesson && { ...lesson, attempts: undefined, answered: lesson.attempts.length,
      nodes: lesson.nodes.map((n, i) => ({ title: n.title, done: !!n.done, level: level(n, lesson.attempts, i), due: n.review?.due,
        method: methodOf(lesson, i), ownMethod: !!n.method,
        gaps: i !== lesson.current ? [] : methodOf(lesson, i) === "drill" && !n.shortTermAt ? [drillLine(lesson)] : methodOf(lesson, i) === "ptasd" && !n.taughtAt && !n.shortTermAt
          ? (n.pretest ? [`study what the pretest missed (${n.pretest.right}/${n.pretest.total} right)`, ...n.pretest.missed] : ["preread, then the pretest"])
          : nodeGaps(n, lesson.attempts, i, strictnessOf(lesson)) })) };
    const sources = listSources(study);
    // A guide per source (summary, topics, questions to ask), built once in the background by the helper.
    ensureGuides(study, sources, (system, input) => subagent(ctx, agentDir, study, system, input, undefined, []), () => push(undefined, ctx));
    ctx.ui.setWidget("sage-lesson", [JSON.stringify({ lesson: view ?? null, due: reviewsDue(lessonStore(study).all()), sources, guides: readGuides(study, sources), sourcesPath: sourcesDir(study), resources: listResources(study, lesson), home })]);
  };
  // Settings data (memory files, tutor settings, prompts) rides along at session start and on the app's connect, so no command fetches it.
  const pushAll = (_e: unknown, ctx: pi.ExtensionContext) => { push(_e, ctx); sendMemory(ctx); sendConfig(ctx); };
  api.on("session_start", pushAll); api.on("agent_settled", push);
  lessonChanged.clear(); lessonChanged.add(ctx => push(undefined, ctx)); // one session at a time: drop the previous session's hook // every save (tools, /skip, /plan …) redraws the app's lesson view
  // The app sends this on connect: events from before it was listening are gone.
  api.registerCommand("sage-state", { description: "(desktop app) resend the lesson view", handler: async (_args, ctx) => pushAll(undefined, ctx) });
  // Settings → Memory: brain.md (yours), guide.md + learner.md (how you learn), progress.md (your mistakes). Plain files, read every turn.
  const memory = memoryFiles(study);
  api.registerCommand("sage-memory-save", { description: "(desktop app) save a memory file: first line is the name", handler: async (args, ctx) => {
    const [name, ...body] = args.split("\n"), key = name!.trim() as keyof typeof memory, file = memory[key];
    if (!file) { ctx.ui.notify(`Unknown memory file: ${name}`, "error"); return; }
    writeFileSync(file, body.join("\n").replace(/\s*$/, "\n")); sendMemory(ctx);
    ctx.ui.notify(`Saved ${key}.md. Sage uses it from the next reply.`, "info");
  } });
  // Settings → Teaching and System prompts: tutor settings, and every editable prompt with its built-in text and your override.
  function sendConfig(ctx: pi.ExtensionContext) {
    if (ctx.mode === "rpc") ctx.ui.setWidget("sage-config", [JSON.stringify({ settings: loadSettings(study), choices: SETTING_CHOICES, themes: loadThemes(home),
    prompts: [...PROMPTS.values()].map(p => { const own = existsSync(promptFile(study, p.name)) ? readFileSync(promptFile(study, p.name), "utf8") : ""; return { ...p, custom: !!own.trim(), current: own.trim() ? own : p.text }; }) })]);
  }
  api.registerCommand("sage-settings-save", { description: "(desktop app) save tutor settings (JSON)", handler: async (args, ctx) => {
    try { saveSettings(study, JSON.parse(args)); } catch { ctx.ui.notify("The settings were not valid JSON. Nothing saved.", "error"); return; }
    sendConfig(ctx);
  } });
  // An empty body, or the built-in text, removes your override, so the prompt follows Sage's own updates again.
  api.registerCommand("sage-prompt-save", { description: "(desktop app) save a system prompt: first line is the name", handler: async (args, ctx) => {
    const [name, ...body] = args.split("\n"), def = PROMPTS.get(name!.trim()), body_ = body.join("\n");
    if (!def) { ctx.ui.notify(`Unknown prompt: ${name}`, "error"); return; }
    const f = promptFile(study, def.name);
    if (!body_.trim() || body_.trim() === def.text.trim()) { rmSync(f, { force: true }); ctx.ui.notify(`${def.label}: back to the built-in prompt.`, "info"); }
    else { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body_.replace(/\s*$/, "\n")); ctx.ui.notify(`Saved ${def.label}. Sage uses it from the next reply.`, "info"); }
    sendConfig(ctx);
  } });
  // Session menu (right-click a session): rename or duplicate any session file without opening it.
  api.registerCommand("sage-session", { description: "(desktop app) rename or duplicate a session: JSON {action, path, name}", handler: async (args, ctx) => {
    let a: { action?: string; path?: string; name?: string };
    try { a = JSON.parse(args); } catch { return; }
    const path = a.path ?? "";
    if (!path.endsWith(".jsonl") || dirname(path).replace(/\\/g, "/") !== sessions.replace(/\\/g, "/") || !existsSync(path)) { ctx.ui.notify("That is not one of your sessions.", "error"); return; }
    const name = (a.name ?? "").trim().slice(0, 120);
    if (a.action === "rename" && name) {
      // The open session is written by Pi itself; a second writer on its file could lose entries.
      if (path === ctx.sessionManager.getSessionFile()) api.setSessionName(name);
      else pi.SessionManager.open(path, sessions).appendSessionInfo(name);
    } else if (a.action === "clone") {
      const copy = pi.SessionManager.forkFrom(path, study, sessions);
      if (name) copy.appendSessionInfo(name);
    }
  } });
  // Edit your last message: the session goes back to just before it (same file, so the lesson and sources stay) and the
  // new text is sent in its place. The old branch stays in the file's tree. JSON {text}.
  api.registerCommand("sage-edit", { description: "(desktop app) edit and resend your last message: JSON {text}", handler: async (args, ctx) => {
    let text = "";
    try { text = String(JSON.parse(args).text ?? "").trim(); } catch { return; }
    if (!text) return;
    await ctx.waitForIdle();
    const last = (ctx.sessionManager.getBranch() as any[]).filter(e => e.type === "message" && e.message?.role === "user").at(-1);
    if (!last?.parentId) { ctx.ui.notify("There is no earlier message to edit.", "info"); return; }
    if ((await ctx.navigateTree(last.parentId, { summarize: false })).cancelled) return;
    api.sendUserMessage(text);
  } });
}

/** Say once per new Pi release that it is out (not on every start). Skipped offline or when npm doesn't answer in 3 s. */
function updateNotice(api: pi.ExtensionAPI) {
  const seen = join(home, "pi-notified.txt");
  api.on("session_start", async (_e, ctx) => {
    if (!ctx.hasUI || process.env.PI_OFFLINE) return;
    try {
      const res = await fetch(`https://registry.npmjs.org/${PI}/latest`, { signal: AbortSignal.timeout(3000) });
      const { version } = await res.json() as { version: string };
      if (Bun.semver.order(version, pi.VERSION) <= 0 || (existsSync(seen) && readFileSync(seen, "utf8").trim() === version)) return;
      writeFileSync(seen, version);
      ctx.ui.notify(`Pi ${version} is out (you have ${pi.VERSION}). Settings → Pi → Update Pi and packages.`, "info");
    } catch { /* no network: stay quiet */ }
  });
}

const run = (cmd: string[], cwd = root) => Bun.spawnSync(cmd, { cwd, stdio: ["inherit", "inherit", "inherit"], env: { ...process.env, PI_CODING_AGENT_DIR: agentDir } }).exitCode === 0;

/** Update Pi to the latest release, then your Pi packages and the model list. A failed start-up check restores the previous Pi. */
async function update() {
  let latest = "";
  try { latest = ((await (await fetch(`https://registry.npmjs.org/${PI}/latest`, { signal: AbortSignal.timeout(10_000) })).json()) as { version: string }).version; }
  catch { console.log("Could not reach npm to check for a new Pi. Updating packages and models only."); }
  const steps = () => {
    console.log(run(piCmd(["update", "--extensions"])) ? "Pi packages: up to date." : "Pi packages: the update failed (see above).");
    console.log(run(piCmd(["update", "--models"])) ? "Model list: refreshed from pi.dev." : "Model list: the refresh failed (see above).");
  };
  if (!latest || Bun.semver.order(latest, pi.VERSION) <= 0) {
    if (latest) console.log(`Pi ${pi.VERSION} is the newest version.`);
    steps();
    return console.log("Done. Restart Sage to load any changes.");
  }
  console.log(`Updating Pi ${pi.VERSION} → ${latest}…`);
  const saved = [...new Set([join(import.meta.dir, "package.json"), join(root, "bun.lock")])].filter(f => existsSync(f)).map(f => [f, readFileSync(f, "utf8")] as const);
  if (run([process.execPath, "add", "--exact", `${PI}@${latest}`, `@earendil-works/pi-tui@${latest}`, `@earendil-works/pi-ai@${latest}`], import.meta.dir) && run([process.execPath, import.meta.path, "--smoke"])) {
    console.log(`Pi updated to ${latest}.`);
    steps();
    return console.log("Done. Restart Sage to load the new Pi.");
  }
  for (const [f, body] of saved) writeFileSync(f, body);
  run([process.execPath, "install"]);
  console.error("The new Pi did not start with Sage, so the previous version was restored. Nothing else changed.");
  process.exitCode = 1;
}

/** Installed app (SAGE_APP): Pi installs packages with the Bun the app ships (on PATH as "bun"), so no Node or npm is
 *  needed. Your own npmCommand wins; the old sage.exe wrapper is replaced. */
export function useBundledBun(settingsFile: string) {
  let s: Record<string, unknown> = {};
  try { s = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, "utf8")) : {}; } catch { return; } // unreadable: leave it alone
  const old = Array.isArray(s.npmCommand) && s.npmCommand.includes("bun-cli");
  if (Array.isArray(s.npmCommand) && !old) return;
  mkdirSync(dirname(settingsFile), { recursive: true });
  writeFileSync(settingsFile, JSON.stringify({ ...s, npmCommand: ["bun"] }, null, 2) + "\n");
}
if (isMain && process.env.SAGE_APP) useBundledBun(join(agentDir, "settings.json"));

if (isMain && process.argv[2] === "update") await update();
// `sage pi <args>` runs Pi's own CLI on Sage's settings: install/remove/list/update packages, etc.
else if (isMain && process.argv[2] === "pi") {
  const args = process.argv.slice(3);
  // Plain `pi update` tries to replace a global Pi; Sage's Pi lives in its own folder, so do Sage's full update instead.
  if (args.length === 1 && args[0] === "update") await update();
  else process.exitCode = run(piCmd(args)) ? 0 : 1;
}
else if (isMain) {
  const runtime = await createRuntime();
  if (process.argv.includes("--smoke")) { console.log("ok", runtime.session.sessionId); await runtime.dispose(); process.exit(0); }
  // --rpc: the desktop app drives Pi's own JSONL protocol on stdio (docs: pi-coding-agent/docs/rpc.md). No extra API layer.
  if (process.argv.includes("--rpc")) await pi.runRpcMode(runtime);
  else try { await new pi.InteractiveMode(runtime, { verbose: false }).run(); } finally { await runtime.dispose(); }
}
