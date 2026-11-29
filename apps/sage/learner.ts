// Global learner memory, shared by every lesson and session:
// - learner.md: Sage's dated notes on HOW the learner learns (the note_learner tool adds them).
// - guide.md: a short teaching guide distilled from those notes, brain.md and progress.md. Rebuilt every 5 notes or on /guide.
// - settings.json: tutor settings the learner picks in Settings → Teaching.
// brain.md stays the learner's own file; progress.md stays Sage's notes on their mistakes in the material.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { definePrompt } from "./prompts.ts";
import { subagent } from "./tools.ts";
import { text } from "./lesson.ts";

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
const NOTE = /^- \d{4}-\d{2}-\d{2}: /;

export function ensureLearner(study: string) {
  if (!existsSync(learnerFile(study))) writeFileSync(learnerFile(study), LEARNER_START);
  if (!existsSync(guideFile(study))) writeFileSync(guideFile(study), GUIDE_START);
}
const read = (f: string) => existsSync(f) ? readFileSync(f, "utf8") : "";
export const learnerNotes = (study: string) => read(learnerFile(study)).split("\n").filter(l => NOTE.test(l));

/** Append one dated note; returns how many notes there are now. */
export function addNote(study: string, note: string, at = new Date()) {
  ensureLearner(study);
  const line = `- ${at.toISOString().slice(0, 10)}: ${note.replace(/\s+/g, " ").trim()}`;
  let lines = read(learnerFile(study)).replace(/\s*$/, "").split("\n");
  lines.push(line);
  const notes = lines.filter(l => NOTE.test(l));
  if (notes.length > MAX_NOTES) { const drop = new Set(notes.slice(0, notes.length - MAX_NOTES)); lines = lines.filter(l => !drop.has(l)); }
  writeFileSync(learnerFile(study), lines.join("\n") + "\n");
  return Math.min(notes.length, MAX_NOTES);
}

// ---- Tutor settings (Settings → Teaching) ----
export const SETTING_CHOICES = {
  detail: ["brief", "normal", "thorough"],
  tone: ["warm", "neutral", "direct"],
  examples: ["first", "after", "either"],
} as const;
export interface TutorSettings { detail: string; tone: string; examples: string; language: string; observe: boolean }
export const SETTINGS_DEFAULTS: TutorSettings = { detail: "normal", tone: "warm", examples: "either", language: "", observe: true };

export function loadSettings(study: string): TutorSettings {
  try { return cleanSettings(JSON.parse(read(settingsFile(study)) || "{}")); } catch { return { ...SETTINGS_DEFAULTS }; }
}
/** Keep only known keys with allowed values: the file and the app's JSON are untrusted. */
export function cleanSettings(raw: unknown): TutorSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, s = { ...SETTINGS_DEFAULTS };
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

/** The note_learner tool and the /guide command. `onMemory` redraws the app's Memory view after a change. */
export function learnerFeatures(study: string, agentDir: string, onMemory: (ctx: ExtensionContext) => void,
  build: GuideBuilder = (ctx, system, input, signal) => subagent(ctx, agentDir, study, system, input, signal, [])) {
  return (api: ExtensionAPI) => {
    let building = false;
    const rebuild = async (ctx: ExtensionContext, signal?: AbortSignal) => {
      if (building) return null;
      building = true; ctx.ui.setStatus("sage-guide", "Updating your teaching guide…");
      try { const ok = await rebuildGuide(ctx, study, build, signal); if (ok) onMemory(ctx); return ok; }
      catch { return false; }
      finally { building = false; ctx.ui.setStatus("sage-guide", undefined); }
    };
    api.registerTool({
      name: "note_learner", label: "Note how they learn",
      description: "Save one observation about HOW this learner learns to learner.md, their global memory across all lessons: an explanation style that worked or failed, a format they prefer, their pace, when they lose focus, how they react to feedback, a recurring kind of slip. Not facts about the material (those go in progress.md) and not their stated wishes (those are in brain.md). Only for a real, specific observation; at most one every few turns. Say nothing about it to the learner.",
      parameters: Type.Object({ note: Type.String({ description: "one specific sentence, e.g. 'Got recursion only after a traced call stack; the analogy did not help.'" }) }),
      async execute(_id, { note }, _signal, _update, ctx) {
        if (!loadSettings(study).observe) return text("Learning notes are off (Settings → Teaching). Nothing saved.");
        if (!note.trim()) return text("Empty note: nothing saved.");
        const count = addNote(study, note.slice(0, 400));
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
