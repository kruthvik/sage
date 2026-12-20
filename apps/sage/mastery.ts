// Node mastery from real learner attempts. Pure functions: no I/O, no model calls.
// Rules follow learning-science/main.md: independent + varied evidence for short-term mastery,
// delayed unannounced retrieval for long-term, fixed transparent schedule by default, FSRS opt-in.
import { createEmptyCard, fsrs, Rating, type Card } from "ts-fsrs";

// error = find and fix a mistake; compare = tell two similar cases apart; example = make up your own correct example.
/** Open-answer kinds (ask_question and activity). Each tests a different facet; see KIND_HELP. */
export const OPEN_KINDS = ["recall", "apply", "why", "error", "compare", "example", "predict", "sequence", "classify", "cloze", "transfer", "estimate", "diagram", "solve_step"] as const;
export type OpenKind = typeof OPEN_KINDS[number];
export type Activity = "mcq" | "teach_back" | OpenKind;
export const ACTIVITIES: Activity[] = ["mcq", ...OPEN_KINDS, "teach_back"];
export const KIND_HELP: Record<OpenKind, string> = {
  recall: "state or define it from memory", apply: "solve a new problem or case", why: "explain why or how it works",
  error: "a worked answer with one planted mistake: find and fix it", compare: "two look-alike cases: what differs and when each applies",
  example: "invent their own correct example and say why it fits", predict: "predict what happens (before a demo, a change of a value, the next step) and justify it",
  sequence: "put the steps of a process or proof in order", classify: "sort cases into categories (which rule or method applies)",
  cloze: "fill the key gaps in a statement, derivation or passage", transfer: "use the idea in an unfamiliar context or another subject",
  estimate: "a quick estimate or sanity check without exact working", diagram: "draw, label or read a diagram or graph",
  solve_step: "do the one hardest step of a multi-step problem",
};
export type Strictness = "lenient" | "normal" | "strict";
// ENGINEERING_DEFAULT: what short-term mastery demands at each level (the learner picks; strict is the cram default).
// The final test: `finalQuestions` unseen questions on the node, unaided, at least `finalRight` right at `score`+.
export const RULES: Record<Strictness, { passes: number; kinds: number; score: number; discriminate: boolean; lastRight: number; finalQuestions: number; finalRight: number }> = {
  lenient: { passes: 2, kinds: 2, score: 70, discriminate: false, lastRight: 1, finalQuestions: 3, finalRight: 2 },
  normal: { passes: 3, kinds: 2, score: 80, discriminate: false, lastRight: 1, finalQuestions: 3, finalRight: 3 },
  strict: { passes: 5, kinds: 3, score: 90, discriminate: true, lastRight: 2, finalQuestions: 4, finalRight: 4 },
};
export interface Attempt {
  id: string; node: number; activity: Activity; question: string; answer: string;
  at: string;              // ISO time the learner answered
  score?: number;          // 0-100; undefined = not graded yet
  supported?: boolean;     // a hint or the answer was shown first: not independent evidence
  review?: boolean;        // delayed review (counts toward long-term, not short-term)
  exit?: boolean;          // cram exit check: reported separately, never changes mastery
  final?: string;          // id of the node final test this answer belongs to: judged as a test, not practice
  expected?: string;       // the rubric the tutor committed to before the answer
  graded?: string;         // the independent grader's one-line reason
  confidence?: string;     // how sure the learner said they were (the answer box's meter)
  retestOf?: string;       // id of the confident miss or lucky guess this question re-tests (cram.ts retests)
  concepts?: string[];     // the ideas it tests ("2.1" = topic 2, idea 1; graph.ts): the map's per-idea estimate
}
/** How a node is studied. teach: lesson → practice → final test. ptasd: preread → pretest → study the gaps → test again.
 *  drill: questions only, mistakes explained after each round, until the learner stops or reaches the goal accuracy.
 *  cram: taught first, but only what the exam tests, in its format.
 *  selfpaced: the learner reads their own material, section by section; Sage asks closed-book questions on each section
 *  and teaches only what they miss. */
export type Method = "teach" | "ptasd" | "drill" | "cram" | "selfpaced";
export const METHODS: Method[] = ["teach", "ptasd", "drill", "cram", "selfpaced"];
export interface Node {
  method?: Method;         // this node only; default: the lesson's method
  title: string; needs?: number[]; done?: boolean;  // done = learner moved on (mastered or with gaps)
  subtopics?: string[];                              // what the node covers, shown in the plan and on its map
  shortTermAt?: string;                              // when short-term mastery was first reached
  finalPassedAt?: string; finalFailedAt?: string;    // latest final-test outcome
  // Lesson checks ("are you following?"): not mastery evidence; `followed` is an independent judge's verdict against key points set beforehand.
  checks?: { question: string; expected: string; answer: string; at: string; followed: boolean; reason: string }[];
  taughtAt?: string;                                 // the lesson was given and followed: practice may start
  // PTASD lessons only: the unaided pretest before studying (never mastery evidence; it decides what to study).
  pretest?: { at: string; right: number; total: number; missed: string[] };
  review?: { due: string; step: number; passes: number; card?: Card };
}
export const PASS = 80;
// ENGINEERING_DEFAULT: fixed expanding baseline; research favours transparent schedules over fitted ones.
export const BASELINE_DAYS = [1, 3, 7, 14, 30, 60];
const DAY = 86_400_000;
const GENERATIVE: Activity[] = ["recall", "apply", "example", "predict", "cloze", "transfer", "estimate", "diagram", "solve_step"];
const EXPLAIN: Activity[] = ["why", "teach_back", "error", "predict"];
const DISCRIMINATE: Activity[] = ["mcq", "compare", "error", "classify", "sequence"];

/** What short-term mastery still needs, as plain-language gaps (empty = mastered). */
export function shortTermGaps(attempts: Attempt[], node: number, strictness: Strictness = "normal"): string[] {
  const r = RULES[strictness];
  const pass = (a: Attempt) => !a.supported && !a.review && a.score !== undefined && a.score >= r.score;
  const own = attempts.filter(a => a.node === node && !a.review && !a.exit && !a.final && a.score !== undefined);
  const passes = own.filter(pass);
  const gaps: string[] = [];
  if (passes.length < r.passes) gaps.push(`${r.passes - passes.length} more independent correct answer${r.passes - passes.length === 1 ? "" : "s"} (${r.score}+)`);
  if (!passes.some(a => GENERATIVE.includes(a.activity))) gaps.push("produce it without options (recall, apply, predict, transfer, own example…)");
  if (!passes.some(a => EXPLAIN.includes(a.activity))) gaps.push("explain it (why, predict-and-justify, teach-back or find-the-error)");
  if (r.discriminate && !passes.some(a => DISCRIMINATE.includes(a.activity))) gaps.push("tell it apart from look-alikes (compare, classify, sequence, find-the-error or multiple choice)");
  const kinds = new Set(passes.map(a => a.activity)).size;
  if (kinds < r.kinds) gaps.push(`show it in ${r.kinds - kinds} more kind${r.kinds - kinds === 1 ? "" : "s"} of activity`);
  const recent = own.slice(-r.lastRight);
  if (recent.length && !recent.every(pass)) gaps.push(r.lastRight > 1 ? `get the last ${r.lastRight} right in a row without help` : "get the latest one right without help");
  return gaps;
}

/** Practice gaps, then the final test: a node is mastered only when both are done. */
export const FINAL_GAP = "pass the node's final test (final_test)";
export function nodeGaps(node: Node, attempts: Attempt[], index: number, strictness: Strictness = "normal") {
  if (node.shortTermAt) return [];
  const gaps = shortTermGaps(attempts, index, strictness);
  return gaps.length || node.finalPassedAt ? gaps : [FINAL_GAP];
}

/** How a lesson's mastered nodes come back later: FSRS (remember for weeks), the fixed 1/3/7… schedule, or not at all
 *  (a one-time lesson for an exam in days: a review after the exam is useless; cram.ts examSoon). */
export type Reviews = "fsrs" | "fixed" | "none";

/** Mark a node mastered (short-term) and schedule its first delayed review, if the lesson has reviews. */
export function master(node: Node, at: string, reviews: Reviews) {
  node.shortTermAt = at;
  if (reviews === "none") { delete node.review; return `Short-term mastery reached for "${node.title}".`; }
  node.review = schedule(undefined, true, new Date(at), reviews === "fsrs");
  return `Short-term mastery reached for "${node.title}". First review on ${node.review.due.slice(0, 10)}.`;
}

/** Long-term: two passed delayed reviews, the last ≥6 days after short-term mastery. */
export function longTermMastered(node: Node, attempts: Attempt[], index: number) {
  if (!node.shortTermAt || !node.review) return false;
  const start = Date.parse(node.shortTermAt);
  const passed = attempts.filter(a => a.node === index && a.review && !a.supported && (a.score ?? 0) >= PASS);
  return node.review.passes >= 2 && passed.some(a => Date.parse(a.at) - start >= 6 * DAY);
}

export type Level = "new" | "learning" | "short_term" | "long_term";
export function level(node: Node, attempts: Attempt[], index: number): Level {
  if (longTermMastered(node, attempts, index)) return "long_term";
  if (node.shortTermAt) return "short_term";
  return attempts.some(a => a.node === index) ? "learning" : "new";
}

/** Called after every graded attempt. Mutates the node; returns a note for the tutor when something changed. */
export function update(node: Node, attempts: Attempt[], index: number, attempt: Attempt, reviews: Reviews, strictness: Strictness = "normal"): string | undefined {
  const now = new Date(attempt.at);
  if (!node.shortTermAt) {
    if (shortTermGaps(attempts, index, strictness).length) return undefined;
    return node.finalPassedAt ? master(node, attempt.at, reviews) : `Practice evidence for "${node.title}" is complete: run its final test now (final_test action=start).`;
  }
  if (!attempt.review || !node.review || reviews === "none") return undefined;
  const passed = !attempt.supported && (attempt.score ?? 0) >= PASS;
  node.review = schedule(node.review, passed, now, reviews === "fsrs");
  if (!passed) return `Review missed on "${node.title}": long-term progress reset, next review ${node.review.due.slice(0, 10)}. Briefly re-teach the gap.`;
  return longTermMastered(node, attempts, index) ? `Long-term mastery reached for "${node.title}".` : `Review passed on "${node.title}"; next review ${node.review.due.slice(0, 10)}.`;
}

export function schedule(prev: Node["review"], passed: boolean, now: Date, useFsrs: boolean): NonNullable<Node["review"]> {
  if (useFsrs) {
    // shortcut: binary Good/Again rating; map scores to Hard/Easy if learners want finer control.
    const f = fsrs({ enable_short_term: false });
    const card = f.next(prev?.card ?? createEmptyCard(now), now, passed ? Rating.Good : Rating.Again).card;
    return { due: new Date(card.due).toISOString(), step: 0, passes: passed && prev ? prev.passes + 1 : 0, card };
  }
  const step = !prev ? 0 : passed ? Math.min(prev.step + 1, BASELINE_DAYS.length - 1) : 0;
  return { due: new Date(now.getTime() + BASELINE_DAYS[step]! * DAY).toISOString(), step, passes: passed && prev ? prev.passes + 1 : 0 };
}

/** Delayed reviews require a real gap since the node was last practised. */
export function isDelayed(attempts: Attempt[], node: number, now: Date) {
  const last = attempts.filter(a => a.node === node).at(-1);
  return !last || now.getTime() - Date.parse(last.at) >= DAY;
}

export function dueNodes(nodes: Node[], now: Date) {
  return nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.review && Date.parse(n.review.due) <= now.getTime());
}

/** The next node to teach: strictly in plan order, the first not-done node after `after`, then any earlier one left undone. */
export function nextNode(nodes: Node[], after: number) {
  const open = [...nodes.keys()].filter(i => !nodes[i]!.done && i !== after);
  return open.find(i => i > after) ?? open[0] ?? -1;
}
