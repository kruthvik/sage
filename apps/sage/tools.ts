// Subagents: heavy side work (visuals, 3D demos, research, novice role-play) runs in a child Pi session
// so the lesson stays fast. Activities are in activities.ts, the lesson/nodes in lesson.ts.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Type } from "typebox";
import * as pi from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { show, text } from "./lesson.ts";
import { definePrompt } from "./prompts.ts";

export const sessionModels = new WeakMap<pi.ExtensionContext["sessionManager"], pi.ModelRuntime>();

/** Which kind of side work a child session does: Settings → Models can give each its own model. */
export type HelperRole = "helper" | "grader";
/** "provider/modelId" chosen for a role, or "" for the tutor's model. sage.ts points it at the tutor settings. */
export let roleModel = (_role: HelperRole) => "";
export const setRoleModel = (f: typeof roleModel) => { roleModel = f; };

/** Run one child Pi session with its own prompt and return its final reply. */
export async function subagent(ctx: ExtensionContext, agentDir: string, cwd: string, system: string, task: string, signal?: AbortSignal, tools = ["read", "write", "bash", "run"], images: { type: "image"; data: string; mimeType: string }[] = [], role: HelperRole = "helper") {
  if (!ctx.model) throw new Error("Pick a model with /model first");
  if (tools.includes("bash")) { const shell = shellTool(); tools = tools.map(t => (t === "bash" ? shell : t)); }
  const loader = new pi.DefaultResourceLoader({ cwd, agentDir, noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, systemPrompt: system, appendSystemPromptOverride: () => [] });
  await loader.reload();
  // Use the parent’s provider registry without loading its extensions into the child session.
  const modelRuntime = sessionModels.get(ctx.sessionManager) ?? await pi.ModelRuntime.create({ authPath: join(agentDir, "auth.json"), modelsPath: join(agentDir, "models.json") });
  const [provider = "", ...id] = roleModel(role).split("/");
  // A chosen model that is gone (signed out, removed) falls back to the tutor's, so side work never just stops.
  const model = (provider && modelRuntime.getModel(provider, id.join("/"))) || ctx.model;
  const { session } = await pi.createAgentSession({ cwd, agentDir, model, modelRuntime, sessionManager: pi.SessionManager.inMemory(cwd), resourceLoader: loader, tools, customTools: tools.includes("run") ? [runTool(cwd)] : [] });
  const stop = () => void session.abort().catch(() => undefined);
  signal?.addEventListener("abort", stop, { once: true });
  // shortcut: fixed 5-minute cap; make it configurable if real visuals need longer.
  const timer = setTimeout(stop, 300_000);
  try {
    await session.prompt(task, { expandPromptTemplates: false, ...(images.length ? { images } : {}) });
    const last = session.messages.filter(m => m.role === "assistant").at(-1);
    if (last?.stopReason === "error") throw new Error(last.errorMessage || "the model call failed"); // bad key, offline, rate limit
    return last?.content.filter(p => p.type === "text").map(p => (p as { text: string }).text).join("\n").trim() || "(no reply)";
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", stop); session.dispose(); }
}

const VISUAL_PROMPT = definePrompt("visual", "Visual builder", "Builds the diagrams, graphs and 3D demos that open in the side pane.", `You build one self-contained HTML teaching visual and save it with the write tool to the exact path given.
- Diagrams/flowcharts: Mermaid from https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js
- 3D demos: three.js from https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js (importmap; OrbitControls from three/addons/), so the learner can rotate/zoom.
- Graphs/simulations: plain canvas/SVG + JS, with sliders for the parameters that matter and live labels.
Make it correct first, then clear: large readable labels, a one-line caption explaining what to look at, works offline apart from the CDN. Reply with one sentence describing what you built.`);

const DELEGATE_PROMPT = definePrompt("delegate", "Helper (delegate)", "Runs research, scripts and other side tasks the tutor hands off.", "You are a careful assistant helping a tutor. Do the task, check your work, and reply concisely.");

/** Why a URL needs the learner's OK first, or "" when it is a plain public page. */
export function sensitive(url: URL) {
  const h = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (url.username || url.password) return "it carries a username or password";
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h === "::1" || h === "0.0.0.0" || /^(127|10)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^(fc|fd|fe80)[0-9a-f]*:/.test(h))
    return "it is on your computer or local network";
  // shortcut: keyword match on the path and query; add a per-site allow list if learners hit false alarms.
  if (/(?:^|[^a-z])(log-?in|sign-?in|o?auth|accounts?|checkout|payments?|billing|password|token|api[_-]?key|secret|session)(?:[^a-z]|$)/i.test(url.pathname + url.search))
    return "it looks like a sign-in, account or payment page";
  return "";
}

/** Ask the learner before a sensitive request. True when the request may go ahead. */
async function allowed(ctx: ExtensionContext, url: URL, what: string) {
  const why = sensitive(url);
  if (!why) return true;
  return ctx.hasUI && await ctx.ui.confirm("Allow this page?", `Sage wants to ${what} ${url.href}\nThis needs your OK because ${why}.`);
}

/** A web page as plain text: no scripts, styles or tags. */
export const pageText = (html: string) => html
  .replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|section|article)>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

/** The shell tool that works here: Pi's bash needs a bash (Git Bash on Windows); without one, Pi's PowerShell tool. */
export const shellTool = () => { try { pi.getShellConfig(); return "bash"; } catch { return "powershell"; } };

/** Python on PATH, skipping Windows' Microsoft Store stub (WindowsApps), which only opens the Store. */
const python = () => ["python", "python3", "py"].map(p => Bun.which(p)).find(p => p && !/WindowsApps/i.test(p));

/** Scripts on any computer: Pi's bash needs Git Bash on Windows, but the Bun that runs Sage is always there. */
export const runTool = (cwd: string) => pi.defineTool({
  name: "run", label: "Run a script",
  description: "Run a script in the study folder and get its output and exit code. ts (TypeScript/JavaScript on Bun: fetch, file access, npm imports) works on every computer; python only if it is installed. Use it freely to compute, check an answer or a worked example, test the learner's code, simulate, generate data or parse a file, instead of working anything out in your head. Print what you need with console.log / print.",
  parameters: Type.Object({
    language: Type.Union([Type.Literal("ts"), Type.Literal("python")]),
    code: Type.String(),
    timeout: Type.Optional(Type.Number({ description: "seconds, default 60, at most 300" })),
  }),
  async execute(_id, { language, code, timeout }, signal) {
    const exe = language === "python" ? python() : process.execPath;
    if (!exe) return text("Python is not installed on this computer. Write it in ts instead.");
    const tmp = mkdtempSync(join(tmpdir(), "sage-run-")), file = join(tmp, language === "python" ? "script.py" : "script.ts");
    writeFileSync(file, code);
    try {
      const p = Bun.spawn([exe, file], { cwd, stdout: "pipe", stderr: "pipe", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
      const kill = () => p.kill();
      signal?.addEventListener("abort", kill, { once: true });
      const timer = setTimeout(kill, Math.min(Math.max(timeout ?? 60, 1), 300) * 1000);
      const [out, err, code_] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
      clearTimeout(timer); signal?.removeEventListener("abort", kill);
      const all = [out.trim(), err.trim() && `stderr:\n${err.trim()}`].filter(Boolean).join("\n\n") || "(no output)";
      const shown = all.length > 20_000 ? `…(first ${all.length - 20_000} characters cut)\n${all.slice(-20_000)}` : all;
      return text(`${p.signalCode ? `Stopped (${signal?.aborted ? "cancelled" : "timed out"}).` : `Exit code ${code_}.`}\n${shown}`);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  },
});

export function tutorTools(agentDir: string, study: string) {
  return (api: ExtensionAPI) => {
    api.registerTool(runTool(study));
    api.registerTool({
      name: "visual", label: "Visual / 3D demo",
      description: "Have a subagent build an interactive visual (diagram, graph, simulation or rotatable 3D demo) as an HTML page and show it in the learner's browser pane. Use when a picture or something to play with beats words. Give a precise brief: what to show, values, what the learner should notice.",
      parameters: Type.Object({ name: Type.String({ description: "short file name, e.g. projectile-motion" }), brief: Type.String() }),
      async execute(_id, { name, brief }, signal, _update, ctx) {
        const dir = join(study, "visuals"); mkdirSync(dir, { recursive: true });
        const file = join(dir, `${name.replace(/[^\w-]+/g, "-").slice(0, 60) || "visual"}.html`);
        ctx.ui.setStatus("sage-work", "Building visual…");
        try {
          const reply = await subagent(ctx, agentDir, dir, VISUAL_PROMPT(study), `Path: ${file}\nBrief: ${brief}`, signal, ["write", "read"]);
          if (!existsSync(file) || !readFileSync(file, "utf8").includes("<")) return text(`The visual was not created. Subagent said: ${reply}`);
          show(ctx, { title: name, file });
          return text(`Showing ${file} to the learner. ${reply}`);
        } finally { ctx.ui.setStatus("sage-work", undefined); }
      },
    });
    api.registerTool({
      name: "browse", label: "Show a web page",
      description: "Open a web page in the learner's browser pane (a source, a simulator, a video, a past paper, an official spec or reference). Use it often: whenever a real page shows the idea better than words. Read the page with web first, then say what to look at.",
      parameters: Type.Object({ url: Type.String({ description: "http(s) URL" }), title: Type.Optional(Type.String()) }),
      async execute(_id, { url, title }, _signal, _update, ctx) {
        if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return text("Only http(s) URLs can be shown.");
        if (!await allowed(ctx, new URL(url), "show you")) return text("The learner did not allow this page. Don't open it again; carry on without it.");
        show(ctx, { title: title ?? url, url });
        return text(`Showing ${url} to the learner. Some sites refuse to load inside the app; the learner can open those in their own window.`);
      },
    });
    api.registerTool({
      name: "web", label: "Read a web page",
      description: "Read a web page yourself (as plain text) to research, check a fact or find a good source, past paper, video or simulator. Use it whenever the learner's sources and your memory are not enough or may be out of date. Cite what you used. Sign-in, account, payment and local-network pages need the learner's OK.",
      parameters: Type.Object({ url: Type.String({ description: "http(s) URL" }) }),
      async execute(_id, { url }, signal, _update, ctx) {
        if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return text("Only http(s) URLs can be read.");
        if (!await allowed(ctx, new URL(url), "read")) return text("The learner did not allow this page. Don't request it again; carry on without it.");
        ctx.ui.setStatus("sage-work", "Reading a web page…");
        try {
          const res = await fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(signal ? [signal] : [])]), headers: { "user-agent": "Mozilla/5.0 (Sage tutor)" } });
          const body = await res.text(), type = res.headers.get("content-type") ?? "";
          if (!res.ok) return text(`The page answered ${res.status} ${res.statusText}.`);
          const page = /html/i.test(type) ? pageText(body) : /text|json|xml/i.test(type) ? body : `(${type || "binary"} content: download it with bash if you need it)`;
          return text(`${res.url}\n\n${page.length > 20_000 ? `${page.slice(0, 20_000)}\n…(cut at 20,000 characters)` : page}`);
        } catch (e) { return text(`Could not read ${url}: ${e instanceof Error ? e.message : String(e)}`); }
        finally { ctx.ui.setStatus("sage-work", undefined); }
      },
    });
    api.registerTool({
      name: "delegate", label: "Subagent",
      description: "Hand a self-contained side job to a subagent: read/summarise long files or past papers, draft a practice set, check a long calculation, prepare a cheat sheet. It cannot see this chat, so include everything it needs. Returns its answer.",
      parameters: Type.Object({ task: Type.String() }),
      async execute(_id, { task }, signal, _update, ctx) {
        ctx.ui.setStatus("sage-work", "Subagent working…");
        try { return text(await subagent(ctx, agentDir, study, DELEGATE_PROMPT(study), task, signal)); }
        finally { ctx.ui.setStatus("sage-work", undefined); }
      },
    });
  };
}
