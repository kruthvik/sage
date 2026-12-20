// Global learner memory, shared by every lesson and session:
// - learner.md: Sage's dated notes on HOW the learner learns: the habit observer adds them after each finished topic
//   (a repeat raises a note's count), and the tutor can add one with note_learner. Settings → Memory edits or forgets them.
// - guide.md: a short teaching guide distilled from those notes, brain.md and progress.md. Rebuilt every 5 notes or on /guide.
// - settings.json: tutor settings the learner picks in Settings → Teaching.
// brain.md stays the learner's own file; progress.md stays Sage's notes on their mistakes in the material.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { definePrompt } from "./prompts.ts";
import { subagent } from "./tools.ts";
import { lessonStore, text, type Lesson } from "./lesson.ts";

export const learnerFile = (study: string) => join(study, "learner.md");
export const guideFile = (study: string) => join(study, "guide.md");
const settingsFile = (study: string) => join(study, "settings.json");
/** The next-day recall check that /how-i-learn leaves behind; an empty file means done. */
export const followupFile = (study: string) => join(study, "how-i-learn-check.md");
// Retention needs a real delay (RESEARCH_MAP RM-15 / ED-19: 1 day); 20 h lets "tomorrow, same time minus a bit" count.
const FOLLOWUP_AFTER_MS = 20 * 3600_000;
/** The follow-up check's text once it is due, else "". */
export function followupDue(study: string, now = Date.now()) {
  const f = followupFile(study);
  if (!existsSync(f)) return "";
  const body = readFileSync(f, "utf8").trim();
  return body && now - statSync(f).mtimeMs >= FOLLOWUP_AFTER_MS ? body.slice(0, 2000) : "";
}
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
// The last four match the How I learn facets, so lesson evidence can confirm or overturn what the short trial found.
export const CATEGORIES = ["explaining", "practice", "feedback", "pace", "focus", "slips", "preferences", "calibration", "memory", "transfer", "strategy"] as const;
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
} as const;
/** models: per side-work role (tools.ts HelperRole), "provider/modelId"; missing or "" = the tutor's model. */
/** profileCheck: opt-in A/B check of the How I learn profile (see profileComparison). */
export interface TutorSettings { detail: string; tone: string; examples: string; language: string; observe: boolean; profileCheck: boolean; models: Record<string, string> }
export const SETTINGS_DEFAULTS: TutorSettings = { detail: "normal", tone: "warm", examples: "either", language: "", observe: true, profileCheck: false, models: {} };

export function loadSettings(study: string): TutorSettings {
  try { return cleanSettings(JSON.parse(read(settingsFile(study)) || "{}")); } catch { return { ...SETTINGS_DEFAULTS }; }
}
/** Keep only known keys with allowed values: the file and the app's JSON are untrusted. */
export function cleanSettings(raw: unknown): TutorSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, s = { ...SETTINGS_DEFAULTS, models: {} as Record<string, string> };
  if (r.models && typeof r.models === "object") for (const role of ["helper", "grader", "advisor"]) {
    const v = (r.models as Record<string, unknown>)[role];
    if (typeof v === "string" && /^[\w.@-]+\/\S+$/.test(v) && v.length <= 200) s.models[role] = v;
  }
  for (const [k, allowed] of Object.entries(SETTING_CHOICES)) if ((allowed as readonly unknown[]).includes(r[k])) (s as any)[k] = r[k];
  if (typeof r.language === "string") s.language = r.language.slice(0, 40).trim();
  if (typeof r.observe === "boolean") s.observe = r.observe;
  if (typeof r.profileCheck === "boolean") s.profileCheck = r.profileCheck;
  return s;
}

// ---- Profile check (Settings → Teaching, opt-in) ----
// The research says to keep an adaptation only when it beats a fixed policy on delayed tests at equal time
// (RESEARCH_MAP RM-21; learning-science-final "Simple baseline"). With the check on, new lessons alternate between
// teaching with the How I learn profile and without it, and reviews a day or more later are compared.
/** The arm for a new lesson: the opposite of the latest lesson that has one, "on" first. */
export function profileArm(lessons: Pick<Lesson, "profile" | "attempts">[]): "on" | "off" {
  const latest = lessons.filter(l => l.profile).sort((a, b) => (a.attempts[0]?.at ?? "9").localeCompare(b.attempts[0]?.at ?? "9")).at(-1);
  return latest?.profile === "on" ? "off" : "on";
}
/** brain.md without what How I learn wrote (its section and its "(from one short test)" lines); the learner's own lines stay. */
export function withoutProfile(brain: string) {
  return brain.replace(/^## How Sage saw me learn\n[\s\S]*?(?=^## |(?![\s\S]))/m, "").split("\n").filter(l => !l.includes("(from one short test)")).join("\n");
}
// ENGINEERING_DEFAULT: below this many delayed reviews per side, the difference is noise; say so instead of a verdict.
export const PROFILE_MIN_REVIEWS = 10;
/** Delayed reviews (right without help / all) and minutes per mastered topic, per arm, as one short Markdown text. */
export function profileComparison(lessons: Lesson[]) {
  const arm = (p: "on" | "off") => {
    const ls = lessons.filter(l => l.profile === p);
    const reviews = ls.flatMap(l => l.attempts.filter(a => a.review && !a.exit && a.score !== undefined));
    const right = reviews.filter(a => !a.supported && a.score! >= 80).length;
    return { lessons: ls.length, reviews: reviews.length, right };
  };
  const on = arm("on"), off = arm("off");
  if (!on.lessons && !off.lessons) return "No lessons in the check yet. Start a new lesson: they alternate with and without your profile.";
  const line = (name: string, a: typeof on) => `- ${name}: ${a.lessons} lesson${a.lessons === 1 ? "" : "s"}, ${a.reviews ? `${a.right}/${a.reviews} reviews right a day or more later (${Math.round(100 * a.right / a.reviews)}%)` : "no delayed reviews yet"}`;
  const enough = on.reviews >= PROFILE_MIN_REVIEWS && off.reviews >= PROFILE_MIN_REVIEWS;
  return [line("With your profile", on), line("Without it", off),
    enough ? "Compare the two rates. Different topics differ in difficulty, so read a small gap as no difference."
      : `Too few delayed reviews to compare yet (${PROFILE_MIN_REVIEWS} or more on each side).`].join("\n");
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

// ---- How I learn (/how-i-learn): a short trial that writes or tunes brain.md ----
// It tests how the learner learns instead of asking: learning-style labels do not predict what works (Pashler et al.
// 2008), and learners often judge the method that feels easier as the one that teaches more (Bjork; Kornell & Bjork 2008;
// Deslauriers et al. 2019). So it watches facets that do bear on teaching choices, on ideas new to everyone
// (docs/RESEARCH_MAP.md row in brackets):
// - order: example-first vs try-first (worked examples, Sweller [RM-06]; productive failure, Kapur [RM-08]);
// - explaining: right answers vs a right "why" (explanation ≠ procedural accuracy [RM-18]; self-explanation is conditional [RM-19]);
// - telling apart: two look-alike ideas in one mixed set (interleaving helps selection, Rohrer; Samani & Pan 2021 [RM-09]);
// - changed cases: the same idea in a new-looking task (comparison + named invariant, Gentner et al. 2003; Alfieri et al. 2013 [RM-10, RM-20]);
// - confidence against accuracy (calibration; hypercorrection, Butterfield & Metcalfe [RM-17]);
// - study choices: reread vs self-test beliefs (Karpicke 2009; Kornell & Son 2009, R07);
// - memory: recall the next day, not minutes later (retention needs a delay [RM-15]; Roediger & Karpicke 2006);
// - practical needs, the only things it asks: session length, accessibility, and who picks the next step
//   (honoring study choices can help memory, Tullis, Fiechter & Benjamin 2018, R07).
// One short test is thin evidence, so every line is marked tentative and lesson notes confirm or overturn it (S15:
// avoid early over-personalization). Diagnose by doing, one step a turn: Anthropic's learning-mode skill. It starts at once and every turn ends on a form, so
// it never stalls waiting for a typed reply; about five minutes, like the popular "interview me, then summarize in five
// lines and confirm" prompts. The
// draft-then-approve step is adapted from Ethan and Lilach Mollick's AI tutor prompts (More Useful Things, CC BY 4.0).
export const howILearnPrompt = definePrompt("how-i-learn", "How I learn",
  "About five minutes: watches how you learn on two tiny made-up ideas, asks a few practical questions, then writes or tunes your brain.md and leaves a one-minute memory check for the next day (/how-i-learn, or Tell Sage how you learn on the new session page).",
  `Pause the lesson (if one is running) and find out HOW I learn in about five minutes, mostly by watching me learn, not by asking me. Then write it into my brain.md: the file you read before every reply. Do not ask what I study, my goals, my exams or my classes; the lessons ask that. Do not ask how I think I learn best either: people misjudge it.

Rules for the whole interview:
- Start at once: your first reply is Step 1, with its form. Never end a reply waiting for me to type: every reply up to Step 5 ends with a survey or choose call.
- Use two small ideas that are new to almost everyone, from no school subject, and easy to mix up, so what I already know does not skew the result: e.g. two rules of one made-up mini-language that both change a word ending, two steps of a simple cipher. Never use my lessons.
- Every task goes on a survey form (ungraded), and each task is followed by a pick item "How sure are you?" (guess / unsure / fairly sure / certain). Judge each answer yourself, privately: right, partly right or wrong. No feedback on answers until Step 4.
- Keep every teaching text under 60 words and every reply short. Three forms in all. If I stop early, go to Step 5 with what you have and leave out what you did not test.

1. One line: "About five minutes: two tiny made-up ideas, three short forms, nothing graded, stop any time." Then teach idea 1 as a worked example, then its rule. Then a survey titled "1 of 3": one task that applies idea 1 to a new case (text), the confidence item, and "In one line, why is that the answer?" (text).
2. Try first: before teaching idea 2, a survey titled "2 of 3": a task on idea 2 that I can guess at but not yet solve (text: "a guess is fine"), plus the confidence item.
3. Teach idea 2 in a few lines, starting from my guess. Then a survey titled "3 of 3", with no rule repeated: a task that applies idea 2 to a new case (text) plus the confidence item; a task that needs idea 1 but looks different from anything taught (other words, reversed direction or another format) (text), "Which idea did you use?" (pick: idea 1 / idea 2 / not sure) and the confidence item; "You want to remember these two rules a week from now. What would you do first?" (pick: read them again / copy them out / test myself without looking / explain them to someone / nothing); "How long is a good study session for you?" (pick: under 15 min / 15–30 min / 30–60 min / over an hour); "After each part, should Sage pick what comes next, or give you two options?" (pick: Sage picks / give me options); "Anything that makes learning harder, such as dyslexia, ADHD, a screen reader or a second language? (optional)" (text).
4. Review in a few lines: each answer, right or not, and for each miss one line on why the right answer is right. Then ask with choose which felt easier: idea 1 (example first) or idea 2 (try first), or no difference.
5. Draft brain.md from what I DID, not what I said. One instruction per tested facet, concrete, with when, how much and what instead; leave a facet out when the evidence says nothing:
   - Order (new-case answers on idea 1 vs idea 2): the better one sets "for new ideas, example before rule" or "for new ideas, let me try a step first, then explain". Both right or both wrong → "either; mix them". If what felt easier differs from what worked, follow what worked and add one line that says so: harder often teaches more.
   - Explaining (form 1 "why"): right answer but weak why → "now and then after I get one right, ask me why". Good why → "skip why-questions on routine steps".
   - Telling apart and changed cases (form 3 idea 1 task): wrong idea or "not sure" → "when two ideas look alike, mix them in practice and ask which applies before I solve". Right idea but wrong answer on the new look → "show each idea in two different-looking cases, name what they share, then test me on a new-looking one". Right → nothing.
   - Confidence (all forms): sure but wrong at least once → "ask how sure I am, and when I am sure and wrong, show the belief behind it". Unsure but right → "tell me why I am right, so I trust it". Matched → nothing.
   - Study choices: read again or copy out → "when I review, quiz me from memory before showing notes; testing beats re-reading even though it feels worse". Test myself or explain → nothing.
   - Practical: session length → "keep sessions to about N minutes; suggest a break after that". Any need I wrote → one concrete accommodation (e.g. shorter paragraphs, read-aloud friendly text, plain words). "Give me options" → "after each part, offer me two next steps".
   Mark each facet line "(from one short test)": the evidence is small, and the learning notes will confirm or change it. Put them under the heading "## How Sage saw me learn" (create it after "How to teach me" if missing; replace what an earlier run put there, and drop older "(from one short test)" lines found under other headings). Never write a learning-style label such as "visual learner". Keep every other heading, my Goals, my own lines and everything under "Notes to remember" exactly as they are. Under 300 words.
   Show me a summary in at most five lines, each a finding plus what I did that led to it, and ask with choose: save it, or change something. Save only when I agree: write the whole file to {brain}. Then write the memory check to {followup}: a short Markdown note with idea 1 and idea 2 as you taught them, and one new task for each with its answer. Say in one line that you follow brain.md from your next reply, that a one-minute memory check comes in your first chat a day from now, and that /how-i-learn tunes it any time. If a lesson was paused, go back to it.

My current brain.md:
{current}`);

// ---- Teaching guide ----
const guidePrompt = definePrompt("guide", "Teaching-guide builder",
  "Rewrites guide.md from brain.md, learner.md and progress.md every few notes, or when you press Rebuild.",
  `You write a short teaching guide that one tutor follows for one learner. You get:
- brain.md: the learner's own goals and preferences. These always win.
- learner.md: the tutor's dated notes on how this learner learns.
- progress.md: the tutor's notes on their mistakes in the material.
- The current guide. The learner may have edited it: keep their edits unless newer notes clearly contradict them.
Exception: brain.md lines marked "(from one short test)" come from a five-minute trial, not from the learner's wishes. Treat them as tentative evidence: two or more learner.md notes that contradict one outweigh it, and the guide says so in one line.

Write Markdown, at most 480 words, with exactly these headings:
# Teaching guide
## In short
## Explaining
## Checks and practice
## Feedback
## Confidence and memory
## Pace and motivation
## Avoid
## How I learn: test vs lessons

Write each point as one short, direct instruction to the tutor ("Start with a worked example."). Base every point on the inputs; never invent. Prefer patterns seen more than once and mark a single observation "(tentative)". Under a heading with no evidence, write "- No notes yet."
Under "How I learn: test vs lessons", list each brain.md line marked "(from one short test)", shortened, then exactly one verdict: "confirmed by lessons", "contradicted by lessons", "mixed" or "no lesson evidence yet", and after a dash the learner.md notes behind it, quoted in a few words each. This part is for the learner: plain words. With no such lines, write "- No How I learn test yet." Reply with the guide only.`);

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
Record patterns about the learner, never facts about the subject: an explanation style that worked or failed, formats they do well or badly with, recurring kinds of slip (units, signs, skipped steps, misreading the task), pace, focus, how they take feedback, confidence against accuracy (calibration), what they still recall on reviews after a day or more (memory), how they do when a task looks different from the taught ones or when two look-alike ideas are mixed (transfer), and how they choose to study, e.g. asking to re-read instead of being quizzed (strategy). At most 2 notes, each one specific sentence, and only what the evidence shows: no notes is a fine answer. If a pattern is already in the notes, give its number in "same" and repeat its text, instead of writing it again.
Also list at most 3 misconceptions about the material that the answers show, one line each.
Reply with JSON only: {"notes":[{"category":"${CATEGORIES.join("|")}","note":"…","same":null}],"mistakes":["…"]}`);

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
    let building = false, observing = false, triedBrain = 0; // triedBrain: brain.md's time at the last rebuild it caused (one try each)
    const rebuild = async (ctx: ExtensionContext, signal?: AbortSignal) => {
      if (building) return null;
      building = true; ctx.ui.setStatus("sage-guide", "Updating your teaching guide…");
      try { const ok = await rebuildGuide(ctx, study, build, signal); if (ok) onMemory(ctx); return ok; }
      catch { return false; }
      finally { building = false; ctx.ui.setStatus("sage-guide", undefined); }
    };
    // After a reply settles: review a finished topic in the background (the lesson never waits for it).
    api.on("agent_settled", (_e, ctx) => {
      // A new How I learn result in brain.md: rebuild the guide so "test vs lessons" lists it.
      const brain = memoryFiles(study).brain, guide = guideFile(study);
      const changedAt = existsSync(brain) && existsSync(guide) ? statSync(brain).mtimeMs : 0;
      if (changedAt && changedAt !== triedBrain && changedAt > statSync(guide).mtimeMs && readFileSync(brain, "utf8").includes("(from one short test)")) { triedBrain = changedAt; void rebuild(ctx); }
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
    api.registerCommand("how-i-learn", { description: "Let Sage see how you learn: a few tiny tasks that write or tune your brain.md", handler: async () => {
      const brain = memoryFiles(study).brain;
      const current = existsSync(brain) ? readFileSync(brain, "utf8").trim().slice(0, 4000) : "";
      // Hidden: the chat shows the interview, not the instructions behind it.
      api.sendMessage({ customType: "sage-how-i-learn", display: false,
        content: howILearnPrompt(study).replaceAll("{brain}", brain).replaceAll("{followup}", followupFile(study)).replaceAll("{current}", current || "(empty)") }, { triggerTurn: true });
    } });
    api.registerCommand("guide", { description: "Rebuild your teaching guide from what Sage has learned about you", handler: async (_args, ctx) => {
      const ok = await rebuild(ctx);
      ctx.ui.notify(ok === null ? "The guide is already being updated." : ok ? "Teaching guide updated. See Settings → Brain and memory." : "Could not rebuild the guide. Your old guide is unchanged.", ok === false ? "error" : "info");
    } });
  };
}
