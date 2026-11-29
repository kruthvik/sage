#!/usr/bin/env bun
// Sage: Pi chat + tutoring prompt. Lesson nodes/menus in lesson.ts, mastery rules in mastery.ts,
// activities (evidence) in activities.ts, subagent tools in tools.ts. lessons/*.json + progress.md are the memory.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import * as pi from "@earendil-works/pi-coding-agent";
import { registerBunOAuthFlows } from "@earendil-works/pi-ai/bun-oauth";
import { bedrockProviderModule } from "@earendil-works/pi-ai/bedrock-provider";
import { setBedrockProviderModule } from "@earendil-works/pi-ai/compat";
// Text imports are embedded in the bundle, so the app needs no files beside it.
import tutorText from "./tutor.md" with { type: "text" };
import brainTemplateText from "./brain-template.md" with { type: "text" };
import { sessionModels, tutorTools } from "./tools.ts";
import { level, nodeGaps } from "./mastery.ts";
import { activityTools, variety } from "./activities.ts";
import { listResources, resourceFeatures } from "./resources.ts";
import { ensureLearner, learnerFeatures, learnerNotes, loadSettings, memoryFiles, saveSettings, SETTING_CHOICES, settingsText } from "./learner.ts";
import { definePrompt, promptFile, PROMPTS } from "./prompts.ts";
import { accountFeatures, type AuthServices } from "./accounts.ts";
import { boardFeatures } from "./board.ts";
import { builder, builderFeatures, builderPrompt, loadThemes, themesDir } from "./builder.ts";
import { lessonChanged, lessonFeatures, lessonStore, listSources, planText, PTASD_START, reviewsDue, sourcesDir, strictnessOf } from "./lesson.ts";

// Pi loads its login flows and the Bedrock provider from files beside its own code. The desktop app runs Sage as one
// bundle (sage.min.js), so embed them (as Pi's own binary does), or logins fail with
// "Cannot find module ...openai-chatgpt.js".
registerBunOAuthFlows();
setBedrockProviderModule(bedrockProviderModule);
const isMain = import.meta.main;

/** Everything Sage keeps (Pi settings, lessons, sessions, sources) lives in ~/.sage. Only the login file is Pi's own. */
const home = process.env.SAGE_HOME ?? join(homedir(), ".sage");
const agentDir = join(home, "agent"); // Pi's models, settings and your extensions
/** Pi's login file (~/.pi/agent/auth.json): a sign-in in the app works in Pi, and one in Pi works in the app.
 *  A custom SAGE_HOME (tests, a trial copy) keeps its own logins unless PI_CODING_AGENT_DIR names Pi's folder. */
// SAGE_PI_AUTH carries it to helper sessions (tools.ts subagent) and to Sage's own child processes.
export const piAuth = process.env.SAGE_PI_AUTH ??= join(process.env.PI_CODING_AGENT_DIR ?? (process.env.SAGE_HOME ? agentDir : join(homedir(), ".pi", "agent")), "auth.json");

/** Logins in Sage's own file (from before it shared Pi's, or `sage pi login`) move to Pi's file; Pi's own login for the
 *  same service wins. The old file stays as auth.json.moved. */
export function shareLogins(from = join(agentDir, "auth.json"), to = piAuth) {
  if (resolve(from) === resolve(to) || !existsSync(from)) return;
  let mine: Record<string, unknown>, theirs: Record<string, unknown> = {};
  try { mine = JSON.parse(readFileSync(from, "utf8")); if (existsSync(to)) theirs = JSON.parse(readFileSync(to, "utf8")); }
  catch { return; } // unreadable: change nothing
  const add = Object.entries(mine).filter(([id]) => !(id in theirs));
  // shortcut: a plain write, not Pi's file lock; it runs once per start and only when Sage's file has logins to move.
  if (add.length) { mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, JSON.stringify({ ...theirs, ...Object.fromEntries(add) }, null, 2), { mode: 0o600 }); }
  renameSync(from, `${from}.moved`);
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
export const TOOLS = ["codemode", "note_learner", "read", "write", "edit", "bash", "visual", "map", "browse", "web", "delegate", "quiz", "ask_question", "activity", "teach_back", "lesson_check", "start_practice", "pretest", "final_test", "exit_check", "set_plan", "checkpoint", "make_resource"];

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
    : node && lesson.method === "ptasd" && !node.pretest && !node.taughtAt && !node.shortTermAt ? `You are on node ${lesson.current + 1} of ${lesson.nodes.length}: "${node.title}" (PTASD). ${PTASD_START}`
    : node && lesson.method === "ptasd" && !node.taughtAt && !node.shortTermAt ? `You are on node ${lesson.current + 1} of ${lesson.nodes.length}: "${node.title}" (PTASD). Pretest: ${node.pretest!.right}/${node.pretest!.total}. STUDY now: teach only what it showed is missing or shaky (${node.pretest!.missed.join("; ") || "nothing missed: one short section on the finer points"}), each part checked with lesson_check, then start_practice.`
    : node ? `You are on node ${lesson.current + 1} of ${lesson.nodes.length}: "${node.title}". Teach and test ONLY this node. Do not start another node, even if this one feels finished: call checkpoint, and the host moves you on (next: ${after ? `"${after.title}"` : "the end"}). Mastery level: ${strictnessOf(lesson)}. ${!node.taughtAt && !node.shortTermAt
      ? "Its lesson is not finished: teach it in sections with lesson_check, then start_practice."
      : `Still needed on this node: ${nodeGaps(node, lesson.attempts, lesson.current, strictnessOf(lesson)).join("; ") || "nothing: call checkpoint"}. Aim your next activity at one of these.${variety(lesson, lesson.current)}`}`
    : "Every node is done.";
  return `${tutorBase(dir)}

## Where you are now
${focus}

## Learner's sources (${sourcesDir(dir)})
${sources.length ? sources.map(f => `- ${f}`).join("\n") : "(none yet: they can add some with /add-source or /sources)"}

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
  for (const dir of [agentDir, join(agentDir, "extensions"), study, sourcesDir(study), sessions, themesDir(home)]) mkdirSync(dir, { recursive: true });
  if (!existsSync(join(study, "progress.md"))) writeFileSync(join(study, "progress.md"), "# Notes\n");
  if (!existsSync(brainFile())) writeFileSync(brainFile(), brainTemplateText);
  ensureLearner(study);
  process.env.PI_CODING_AGENT_DIR = agentDir;
  process.env.PI_SKIP_VERSION_CHECK = "1"; // Pi's notice says "pi update"; Sage shows its own (updateNotice)
  shareLogins();
  let catalogRefreshed = false;
  let current: AuthServices | undefined; // the open session's services: Settings → Accounts signs in through them
  return pi.createAgentSessionRuntime(async ({ cwd, sessionManager, sessionStartEvent }) => {
    // Pi discovers your extensions, skills, prompt templates, themes and installed packages as usual; only AGENTS.md files stay off.
    const modelRuntime = await pi.ModelRuntime.create({ authPath: piAuth, modelsPath: join(agentDir, "models.json") });
    const services = await pi.createAgentSessionServices({ cwd, agentDir, modelRuntime, resourceLoaderOptions: {
      systemPrompt: tutorPrompt(), appendSystemPromptOverride: () => [], noContextFiles: true,
      extensionFactories: [
        { name: "sage-lesson", factory: lessonFeatures(study) },
        { name: "sage-activities", factory: activityTools(study, agentDir) },
        { name: "sage-tools", factory: tutorTools(agentDir, study) },
        { name: "sage-resources", factory: resourceFeatures(study, agentDir) },
        { name: "sage-learner", factory: learnerFeatures(study, agentDir, sendMemory) },
        { name: "sage-updates", factory: updateNotice },
        // Rebuild the prompt every turn so the tutor always sees the current node, mastery and sources, never a stale copy.
        // In builder mode (/build) the same session gets the builder prompt instead of the tutor's.
        { name: "sage-state", factory: (api: pi.ExtensionAPI) => { api.on("before_agent_start", () => ({ systemPrompt: builder.on ? builderVars() : tutorPrompt() })); } },
        { name: "sage-builder", factory: builderFeatures(home) },
        // codemode: one script calls many tools and returns only what matters, so big reads and searches cost few tokens.
        // Pi's CLI loads it built in; SDK apps like Sage add it, and it starts inactive, so it is switched on below.
        { name: "codemode", factory: pi.createCodemodeExtension() },
        { name: "sage-gui", factory: guiState },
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
    // codemode is registered inactive; every new, resumed or forked session switches it on.
    if (!result.session.getActiveToolNames().includes("codemode")) result.session.setActiveToolsByName([...result.session.getActiveToolNames(), "codemode"]);
    return { ...result, services, diagnostics: services.diagnostics };
  }, { cwd: study, agentDir, sessionManager: pi.SessionManager.create(study, sessions) });
}

/** Desktop app only: push every memory file as one JSON widget line (Settings → Memory). */
function sendMemory(ctx: pi.ExtensionContext) {
  if (ctx.mode !== "rpc") return;
  ctx.ui.setWidget("sage-memory", [JSON.stringify(Object.fromEntries(Object.entries(memoryFiles(study)).map(([k, f]) => [k, existsSync(f) ? readFileSync(f, "utf8") : ""])))]);
}

/** Desktop app only (RPC mode): push the current lesson as one JSON widget line whenever it may have changed. */
export function guiState(api: pi.ExtensionAPI) {
  const push = (_e: unknown, ctx: pi.ExtensionContext) => {
    if (ctx.mode !== "rpc") return;
    const lesson = lessonStore(study).load();
    // The GUI shows mastery with the same rules the tutor uses, so it never re-derives them.
    const view = lesson && { ...lesson, attempts: undefined, answered: lesson.attempts.length,
      nodes: lesson.nodes.map((n, i) => ({ title: n.title, done: !!n.done, level: level(n, lesson.attempts, i), due: n.review?.due,
        gaps: i !== lesson.current ? [] : lesson.method === "ptasd" && !n.taughtAt && !n.shortTermAt
          ? (n.pretest ? [`study what the pretest missed (${n.pretest.right}/${n.pretest.total} right)`, ...n.pretest.missed] : ["preread, then the pretest"])
          : nodeGaps(n, lesson.attempts, i, strictnessOf(lesson)) })) };
    ctx.ui.setWidget("sage-lesson", [JSON.stringify({ lesson: view ?? null, due: reviewsDue(lessonStore(study).all()), sources: listSources(study), resources: listResources(study, lesson), home })]);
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
  else { process.exitCode = run(piCmd(args)) ? 0 : 1; shareLogins(); } // Pi's CLI signs in to Sage's folder: move it to Pi's file
}
else if (isMain) {
  const runtime = await createRuntime();
  if (process.argv.includes("--smoke")) { console.log("ok", runtime.session.sessionId); await runtime.dispose(); process.exit(0); }
  // --rpc: the desktop app drives Pi's own JSONL protocol on stdio (docs: pi-coding-agent/docs/rpc.md). No extra API layer.
  if (process.argv.includes("--rpc")) await pi.runRpcMode(runtime);
  else try { await new pi.InteractiveMode(runtime, { verbose: false }).run(); } finally { await runtime.dispose(); }
}
