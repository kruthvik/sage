// Global learner memory, shared by every lesson and session:
// - learner.md: Sage's dated notes on HOW the learner learns: the habit observer adds them after each finished topic
//   (a repeat raises a note's count), and the tutor can add one with note_learner. Settings → Memory edits or forgets them.
// - guide.md: a short teaching guide distilled from those notes, brain.md and progress.md. Rebuilt every 5 notes or on /guide.
// - settings.json: tutor settings the learner picks in Settings → Teaching.
// brain.md stays the learner's own file; progress.md stays Sage's notes on their mistakes in the material.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { definePrompt } from "./prompts.ts";
import { subagent } from "./tools.ts";
import { lessonStore, text, type Lesson } from "./lesson.ts";

export const learnerFile = (study: string) => join(study, "learner.md");
export const guideFile = (study: string) => join(study, "guide.md");
const settingsFile = (study: string) => join(study, "settings.json");
/** Files the app shows and edits in Settings → Memory. */
export const memoryFiles = (study: string) => ({ brain: join(study, "brain.md"), guide: guideFile(study), learner: learnerFile(study), progress: join(study, "progress.md") });

const LEARNER_START = `# How I learn (Sage's notes)

Sage adds a dated note here when it sees how you learn best. Every 5 notes it rebuilds your teaching guide (guide.md).
Edit or delete any note. Your own preferences belong in brain.md, which always wins.

## Notes
`;
const GUIDE_START = `# Teaching guide

Sage builds this guide from what it learns about how you learn. Edit it freely: Sage keeps your changes when it rebuilds it.

- No notes yet.
`;
export const REBUILD_EVERY = 5;
// shortcut: oldest notes are dropped past this; the guide keeps what they taught. Raise it if guides lose detail.
const MAX_NOTES = 80;
// One note per line: "- 2026-11-30 (slips, seen 2×, Calc › Limits): text". Notes from before had no "(…)" part.
const NOTE = /^- (\d{4}-\d{2}-\d{2})(?: \(([^)]*)\))?: (.+)$/;
export const CATEGORIES = ["explaining", "practice", "feedback", "pace", "focus", "slips", "preferences"] as const;
export interface LearnerNote { date: string; category: string; seen: number; from: string; text: string }

export function ensureLearner(study: string) {
  if (!existsSync(learnerFile(study))) writeFileSync(learnerFile(study), LEARNER_START);
  if (!existsSync(guideFile(study))) writeFileSync(guideFile(study), GUIDE_START);
}
const read = (f: string) => existsSync(f) ? readFileSync(f, "utf8") : "";
export const learnerNotes = (study: string) => read(learnerFile(study)).split("\n").filter(l => NOTE.test(l));
const clean = (s: string) => s.replace(/[()\n]+/g, " ").replace(/\s+/g, " ").trim();

export function parseNote(line: string): LearnerNote | undefined {
  const m = line.match(NOTE);
  if (!m) return undefined;
  const meta = (m[2] ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const seen = Number(meta.find(s => /^seen \d+×?$/.test(s))?.match(/\d+/)?.[0] ?? 1);
  const category = meta.find(s => (CATEGORIES as readonly string[]).includes(s)) ?? "";
  const from = meta.filter(s => s !== category && !/^seen \d+×?$/.test(s)).join(", ");
  return { date: m[1]!, category, seen, from, text: m[3]!.trim() };
}
export const formatNote = (n: LearnerNote) => {
  const meta = [n.category, n.seen > 1 ? `seen ${n.seen}×` : "", clean(n.from)].filter(Boolean).join(", ");
  return `- ${n.date}${meta ? ` (${meta})` : ""}: ${n.text.replace(/\s+/g, " ").trim()}`;
};
export const parsedNotes = (study: string) => learnerNotes(study).map(parseNote).filter((n): n is LearnerNote => !!n);

/** Rewrite the notes in learner.md, keeping everything else in the file (the heading, the learner's own lines). */
export function writeNotes(study: string, notes: LearnerNote[]) {
  ensureLearner(study);
  const kept = read(learnerFile(study)).replace(/\s*$/, "").split("\n").filter(l => !NOTE.test(l));
  writeFileSync(learnerFile(study), [...kept, ...notes.slice(-MAX_NOTES).map(formatNote)].join("\n") + "\n");
}

/** Append one dated note; returns how many notes there are now. */
export function addNote(study: string, note: string, at = new Date(), meta: { category?: string; from?: string } = {}) {
  const notes = parsedNotes(study);
  notes.push({ date: at.toISOString().slice(0, 10), category: meta.category ?? "", seen: 1, from: meta.from ?? "", text: note });
  writeNotes(study, notes);
  return Math.min(notes.length, MAX_NOTES);
}

/** Observations from the habit observer: a repeat raises a note's count (and its date); anything new is added once. */
export function mergeObservations(study: string, found: { category: string; note: string; same?: number | null }[], from: string, at = new Date()) {
  const notes = parsedNotes(study), date = at.toISOString().slice(0, 10);
  let changed = 0;
  for (const o of found.slice(0, 3)) {
    const old = o.same ? notes[o.same - 1] : undefined;
    if (old) { old.seen++; old.date = date; changed++; continue; }
    const text = String(o.note ?? "").trim().slice(0, 300);
    if (!text) continue;
    notes.push({ date, category: (CATEGORIES as readonly string[]).includes(o.category) ? o.category : "", seen: 1, from, text });
    changed++;
  }
  if (changed) writeNotes(study, notes);
  return changed;
}

// ---- Tutor settings (Settings → Teaching) ----
export const SETTING_CHOICES = {
  detail: ["brief", "normal", "thorough"],
  tone: ["warm", "neutral", "direct"],
  examples: ["first", "after", "either"],
  // Lesson panel → Generate: a new chat where you say what you want first (studio.ts), a helper in the background,
  // or the tutor in the lesson chat. The first is the default.
  maker: ["chat", "helper", "tutor"],
} as const;
/** models: per side-work role (tools.ts HelperRole), "provider/modelId"; missing or "" = the tutor's model. */
export interface TutorSettings { detail: string; tone: string; examples: string; maker: string; language: string; observe: boolean; models: Record<string, string> }
export const SETTINGS_DEFAULTS: TutorSettings = { detail: "normal", tone: "warm", examples: "either", maker: "chat", language: "", observe: true, models: {} };

export function loadSettings(study: string): TutorSettings {
  try { return cleanSettings(JSON.parse(read(settingsFile(study)) || "{}")); } catch { return { ...SETTINGS_DEFAULTS }; }
}
/** Keep only known keys with allowed values: the file and the app's JSON are untrusted. */
export function cleanSettings(raw: unknown): TutorSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, s = { ...SETTINGS_DEFAULTS, models: {} as Record<string, string> };
  if (r.models && typeof r.models === "object") for (const role of ["helper", "grader"]) {
    const v = (r.models as Record<string, unknown>)[role];
    if (typeof v === "string" && /^[\w.@-]+\/\S+$/.test(v) && v.length <= 200) s.models[role] = v;
  }
  for (const [k, allowed] of Object.entries(SETTING_CHOICES)) if ((allowed as readonly unknown[]).includes(r[k])) (s as any)[k] = r[k];
  if (typeof r.language === "string") s.language = r.language.slice(0, 40).trim();
  if (typeof r.observe === "boolean") s.observe = r.observe;
  return s;
}
export function saveSettings(study: string, raw: unknown) {
  const s = cleanSettings(raw);
  writeFileSync(settingsFile(study), JSON.stringify(s, null, 2) + "\n");
  return s;
}
export function settingsText(s: TutorSettings) {
  const detail = { brief: "Keep lesson sections short: the key idea, one example, then the check.", normal: "Lesson sections of normal length.", thorough: "Give thorough lesson sections: more steps, a second example, and the common traps." }[s.detail];
  const tone = { warm: "Warm and encouraging, never gushing.", neutral: "Calm and neutral.", direct: "Direct and brief: no praise words, just what is right or wrong." }[s.tone];
  const examples = { first: "Show a worked example before the rule.", after: "State the rule or definition first, then the example.", either: "Pick example-first or rule-first to suit the idea." }[s.examples];
  return [`- Detail: ${detail}`, `- Tone: ${tone}`, `- Examples: ${examples}`, `- Reply language: ${s.language || "the learner's language"}.`,
    s.observe ? "- Learning notes: ON (use note_learner)." : "- Learning notes: OFF (do not call note_learner)."].join("\n");
}

// ---- Teaching guide ----
const guidePrompt = definePrompt("guide", "Teaching-guide builder",
  "Rewrites guide.md from brain.md, learner.md and progress.md every few notes, or when you press Rebuild.",
  `You write a short teaching guide that one tutor follows for one learner. You get:
- brain.md: the learner's own goals and preferences. These always win.
- learner.md: the tutor's dated notes on how this learner learns.
- progress.md: the tutor's notes on their mistakes in the material.
- The current guide. The learner may have edited it: keep their edits unless newer notes clearly contradict them.

Write Markdown, at most 350 words, with exactly these headings:
# Teaching guide
## In short
## Explaining
## Checks and practice
## Feedback
## Pace and motivation
## Avoid

Write each point as one short, direct instruction to the tutor ("Start with a worked example."). Base every point on the inputs; never invent. Prefer patterns seen more than once and mark a single observation "(tentative)". Under a heading with no evidence, write "- No notes yet." Reply with the guide only.`);

export type GuideBuilder = (ctx: ExtensionContext, system: string, input: string, signal?: AbortSignal) => Promise<string>;

/** Rebuild guide.md. Returns false (and keeps the old guide) when the reply is not a usable guide. */
export async function rebuildGuide(ctx: ExtensionContext, study: string, build: GuideBuilder, signal?: AbortSignal) {
  ensureLearner(study);
  const f = memoryFiles(study);
  const input = (["brain", "learner", "progress", "guide"] as const).map(k => `### ${k}.md\n${read(f[k]).slice(0, 6000) || "(empty)"}`).join("\n\n");
  const reply = (await build(ctx, guidePrompt(study), input, signal)).replace(/^```\w*\n?|\n?```\s*$/g, "").trim();
  if (!reply.startsWith("#") || reply.length < 40) return false;
  writeFileSync(f.guide, reply + "\n");
  return true;
}

// ---- Habit observer ----
const observerPrompt = definePrompt("observer", "Learning-habit observer",
  "Reviews each finished topic in the background and records how you learn in learner.md, and misconceptions in progress.md.",
  `You review one stretch of a tutoring lesson and record what it shows about HOW this learner learns. You get the lesson and topic, the graded answers (task, kind, the learner's answer, score, the grader's reason), the "are you following?" checks, some of the learner's own chat messages, and the current notes, numbered.
Record patterns about the learner, never facts about the subject: an explanation style that worked or failed, formats they do well or badly with, recurring kinds of slip (units, signs, skipped steps, misreading the task), pace, focus, how they take feedback, confidence against accuracy. At most 2 notes, each one specific sentence, and only what the evidence shows: no notes is a fine answer. If a pattern is already in the notes, give its number in "same" and repeat its text, instead of writing it again.
Also list at most 3 misconceptions about the material that the answers show, one line each.
Reply with JSON only: {"notes":[{"category":"explaining|practice|feedback|pace|focus|slips|preferences","note":"…","same":null}],"mistakes":["…"]}`);

/** Parse the observer's reply; anything unreadable is "nothing found". */
export function parseObservation(reply: string): { notes: { category: string; note: string; same?: number | null }[]; mistakes: string[] } {
  try {
    const j = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
    return { notes: Array.isArray(j.notes) ? j.notes.filter((n: any) => n && typeof n.note === "string") : [], mistakes: Array.isArray(j.mistakes) ? j.mistakes.filter((m: unknown) => typeof m === "string").slice(0, 3) : [] };
  } catch { return { notes: [], mistakes: [] }; }
}

// ENGINEERING_DEFAULT: a long topic is also reviewed every this many new answers, not only when it ends.
export const OBSERVE_EVERY = 10;
/** What the observer should look at now, or nothing: a taught topic finished, or enough new answers since last time.
 *  Skipped and tested-out topics were never taught, so their answers say nothing about how the learner learns. */
export function observationDue(lesson: Lesson) {
  const finished = lesson.nodes.filter(n => n.taughtAt && (n.done || n.shortTermAt)).length;
  const fresh = lesson.attempts.slice(lesson.observedAttempts ?? 0).filter(a => lesson.nodes[a.node]?.taughtAt && a.score !== undefined);
  if (finished <= (lesson.observedNodes ?? 0) && fresh.length < OBSERVE_EVERY) return undefined;
  return { finished, attempts: fresh };
}

/** The note_learner tool and the /guide command. `onMemory` redraws the app's Memory view after a change. */
export function learnerFeatures(study: string, agentDir: string, onMemory: (ctx: ExtensionContext) => void,
  build: GuideBuilder = (ctx, system, input, signal) => subagent(ctx, agentDir, study, system, input, signal, [])) {
  return (api: ExtensionAPI) => {
    let building = false, observing = false;
    const rebuild = async (ctx: ExtensionContext, signal?: AbortSignal) => {
      if (building) return null;
      building = true; ctx.ui.setStatus("sage-guide", "Updating your teaching guide…");
      try { const ok = await rebuildGuide(ctx, study, build, signal); if (ok) onMemory(ctx); return ok; }
      catch { return false; }
      finally { building = false; ctx.ui.setStatus("sage-guide", undefined); }
    };
    // After a reply settles: review a finished topic in the background (the lesson never waits for it).
    api.on("agent_settled", (_e, ctx) => {
      if (observing || !loadSettings(study).observe) return;
      const store = lessonStore(study), lesson = store.load();
      const due = lesson && observationDue(lesson);
      if (!lesson || !due) return;
      lesson.observedNodes = due.finished; lesson.observedAttempts = lesson.attempts.length;
      store.save(lesson);
      if (!due.attempts.length) return;
      const nodes = [...new Set(due.attempts.map(a => a.node))];
      const from = `${lesson.topic} › ${nodes.map(i => lesson.nodes[i]!.title).join(", ")}`.slice(0, 80);
      const answers = due.attempts.map(a => `- [${a.activity}${a.supported ? ", after a hint" : ""}] ${a.question.slice(0, 160)}\n  answer: ${a.answer.slice(0, 200)}\n  score ${a.score}${a.graded ? `: ${a.graded.slice(0, 160)}` : ""}`).join("\n");
      const checks = nodes.flatMap(i => (lesson.nodes[i]!.checks ?? []).map(c => `- ${c.followed ? "followed" : "NOT followed"}: ${c.question.slice(0, 120)} → ${c.reason.slice(0, 120)}`)).join("\n");
      const said = (ctx.sessionManager.getBranch() as any[]).flatMap(e => e.type === "message" && e.message?.role === "user" && typeof e.message.content === "string" ? [e.message.content.trim()] : e.type === "message" && e.message?.role === "user" && Array.isArray(e.message.content) ? [e.message.content.filter((p: any) => p?.type === "text").map((p: any) => p.text).join(" ").trim()] : [])
        .filter(t => t.length > 3 && !t.startsWith("/")).slice(-8).map(t => `- ${t.slice(0, 300)}`).join("\n");
      const current = parsedNotes(study).map((n, i) => `${i + 1}. ${n.category ? `[${n.category}] ` : ""}${n.text}`).join("\n");
      const input = `Lesson: ${lesson.topic}. Topics reviewed: ${from}.\n\nGraded answers:\n${answers}\n\nAre-you-following checks:\n${checks || "(none)"}\n\nThe learner's own messages:\n${said || "(none)"}\n\nCurrent notes:\n${current || "(none yet)"}`;
      observing = true;
      void build(ctx, observerPrompt(study), input).then(reply => {
        const found = parseObservation(reply), date = new Date().toISOString().slice(0, 10);
        const changed = mergeObservations(study, found.notes, from);
        if (found.mistakes.length) {
          const progress = join(study, "progress.md");
          writeFileSync(progress, `${read(progress).replace(/\s*$/, "") || "# Notes"}\n${found.mistakes.map(m => `- ${date} (${from}): ${clean(m)}`).join("\n")}\n`);
        }
        if (changed || found.mistakes.length) { onMemory(ctx); void rebuild(ctx); }
      }, () => {}).finally(() => { observing = false; });
    });
    // Settings → Memory: edit or forget one note, or forget everything Sage learned (brain.md is the learner's own: kept).
    api.registerCommand("sage-memory-note", { description: "(desktop app) edit or forget one learning note", handler: async (args, ctx) => {
      let p: { action?: unknown; index?: unknown; text?: unknown };
      try { p = JSON.parse(args); } catch { return; }
      const notes = parsedNotes(study), i = Number(p.index);
      if (!Number.isInteger(i) || !notes[i]) return;
      if (p.action === "forget") notes.splice(i, 1);
      else if (p.action === "edit" && typeof p.text === "string" && p.text.trim()) notes[i]!.text = p.text.trim().slice(0, 300);
      else return;
      writeNotes(study, notes); onMemory(ctx);
    } });
    api.registerCommand("sage-memory-forget-all", { description: "(desktop app) forget everything Sage learned about how you learn", handler: async (_args, ctx) => {
      writeFileSync(learnerFile(study), LEARNER_START); writeFileSync(guideFile(study), GUIDE_START); writeFileSync(join(study, "progress.md"), "# Notes\n");
      onMemory(ctx); ctx.ui.notify("Sage forgot its notes, your teaching guide and your mistakes. brain.md is unchanged.", "info");
    } });
    api.registerTool({
      name: "note_learner", label: "Note how they learn",
      description: "Save one observation about HOW this learner learns to learner.md, their global memory across all lessons: an explanation style that worked or failed, a format they prefer, their pace, when they lose focus, how they react to feedback, a recurring kind of slip. Not facts about the material (those go in progress.md) and not their stated wishes (those are in brain.md). Only for a real, specific observation; at most one every few turns. Say nothing about it to the learner.",
      parameters: Type.Object({ note: Type.String({ description: "one specific sentence, e.g. 'Got recursion only after a traced call stack; the analogy did not help.'" }),
        category: Type.Optional(Type.Union(CATEGORIES.map(c => Type.Literal(c)))) }),
      async execute(_id, { note, category }, _signal, _update, ctx) {
        if (!loadSettings(study).observe) return text("Learning notes are off (Settings → Teaching). Nothing saved.");
        if (!note.trim()) return text("Empty note: nothing saved.");
        const lesson = lessonStore(study).load(), node = lesson?.nodes[lesson.current];
        const count = addNote(study, note.slice(0, 400), new Date(), { category, from: lesson ? `${lesson.topic}${node ? ` › ${node.title}` : ""}`.slice(0, 80) : "" });
        onMemory(ctx);
        // In the background, so the lesson never waits for it.
        if (count % REBUILD_EVERY === 0) void rebuild(ctx);
        return text("Saved to learner.md. Carry on with the lesson.");
      },
    });
    api.registerCommand("guide", { description: "Rebuild your teaching guide from what Sage has learned about you", handler: async (_args, ctx) => {
      const ok = await rebuild(ctx);
      ctx.ui.notify(ok === null ? "The guide is already being updated." : ok ? "Teaching guide updated. See Settings → Memory." : "Could not rebuild the guide. Your old guide is unchanged.", ok === false ? "error" : "info");
    } });
  };
}
