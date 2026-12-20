// Time and pace for every lesson, and Cram's protected, unaided exit check. Time is information only: the learner sets
// the time for a sitting and the pace; Sage shows time used, time left and its estimate for the rest, and never speeds up
// or slows down by itself. Pure functions over a Lesson; /cram intake is in lesson.ts, exit_check in activities.ts.
import { PASS, type Attempt, type Method, type Reviews } from "./mastery.ts";
import type { Lesson } from "./lesson.ts";

const MIN = 60_000;
const DAY = 86_400_000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A one-time lesson for an exam in days: a cram lesson, or a learn or pretest lesson for "An exam or test" that only has
 *  to stick "Until a test soon (days)". It keeps its own way of teaching and adds the exam tools (the clock, the protected
 *  exit check, the report's exit-check column). It schedules no delayed reviews: the first would fall after the exam.
 *  Drill intake never asks how long it should stick, so a drill lesson keeps its reviews. */
export const examSoon = (lesson: Lesson) => lesson.mode === "cram" || (lesson.why.startsWith("Exam or test") && !lesson.longTerm && lesson.method !== "drill");
/** How mastered nodes come back later (mastery.ts master). */
export const reviewsOf = (lesson: Lesson): Reviews => examSoon(lesson) ? "none" : lesson.longTerm ? "fsrs" : "fixed";
/** The learner turned time off (Lesson settings, or cram intake): no clock, no estimate, no time to the tutor. */
export const timeOff = (lesson: Lesson) => lesson.time === "off";

export const hm = (minutes: number) => { const m = Math.max(0, Math.floor(minutes)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
export const elapsed = (lesson: Lesson, now = new Date()) => lesson.startedAt ? (now.getTime() - Date.parse(lesson.startedAt)) / MIN : 0;

/** The learner's pace choice (Lesson settings). Only the learner changes it. */
export type Pace = "slower" | "steady" | "faster";
export const PACES: Pace[] = ["slower", "steady", "faster"];
export const paceOf = (lesson: Lesson): Pace => lesson.pace ?? "steady";
const PACE_TEXT: Record<Pace, string> = {
  slower: "SLOWER: smaller steps, an extra worked example, and an \"are you following?\" check after each part.",
  steady: "",
  faster: "FASTER: shorter sections, one example each, fewer follow-checks, and offer a test-out on topics they seem to know.",
};
/** For the tutor prompt: how to teach at the learner's chosen pace ("" at the default). */
export function paceLine(lesson: Lesson) {
  const p = paceOf(lesson);
  return p === "steady" ? "" : `\nPace (the learner chose it): ${PACE_TEXT[p]} The mastery rules stay the same. Only the learner changes the pace (Lesson settings): never change it yourself.`;
}

/** The learner's lesson focus (Lesson settings, 2026-12-13): where a cram or learn lesson puts its weight. The host's
 *  lesson-check gate follows it too (activities.ts checksNeeded). Only the learner changes it. */
export type Focus = "lesson" | "normal" | "activity";
export const FOCUSES: Focus[] = ["lesson", "normal", "activity"];
export const focusOf = (lesson: Lesson): Focus => lesson.focus ?? "normal";
const FOCUS_TEXT: Record<Focus, string> = {
  lesson: "LESSON-DIRECTED: teaching and understanding come first, one subtopic per step, explained in depth. Activities are few, sharp and diagnostic: each aims at a gap the teaching may have left, and a miss goes back to teaching.",
  normal: "",
  activity: "ACTIVITY-DIRECTED: short lessons (the core rule, one worked example, the main trap), then plenty of applied practice in the exam's format; teach more only where an answer shows a gap.",
};
/** What the focus means in the methods that have no lesson of their own (2026-12-14: "add the focuses to most modes,
 *  including self-paced"). Teach and cram use FOCUS_TEXT. */
const FOCUS_BY_METHOD: Partial<Record<Method, Record<"lesson" | "activity", string>>> = {
  selfpaced: { lesson: "LESSON-DIRECTED: after each section, 2 deeper questions (why, compare, predict); every miss gets a full re-teach with a worked example and a visual before the next section.", activity: "ACTIVITY-DIRECTED: after each section, 4-5 applied questions in the exam's or homework's format; a miss gets the exact error and a new question, not a long re-teach." },
  drill: { lesson: "LESSON-DIRECTED: shorter rounds; each review re-teaches every missed idea in full, with a worked example, before the next round.", activity: "ACTIVITY-DIRECTED: longer rounds; each review keeps to the error, the right method and a one-line rule." },
  ptasd: { lesson: "LESSON-DIRECTED: the preread and the study step go deep (every missed point with its reason and a worked example); fewer, sharper test rounds.", activity: "ACTIVITY-DIRECTED: a short preread and study step; more test rounds in the exam's format." },
};
/** For the tutor prompt: the learner's focus, as it applies to the current method ("" at the default). */
export function focusLine(lesson: Lesson, method: Method = "teach") {
  const f = focusOf(lesson);
  return f === "normal" ? "" : `\nFocus (the learner chose it): ${FOCUS_BY_METHOD[method]?.[f] ?? FOCUS_TEXT[f]} The mastery rules stay the same. Only the learner changes it (Lesson settings).`;
}

// ENGINEERING_DEFAULT (ED-30, recalibrated 2026-12-05): minutes per topic until the learner has mastered one this sitting.
// From the one fully timed topic in the owner's own lessons (23 min, 15 answers) and the engine's ED-30 gate estimate with
// RETRY_FACTOR 1.9 (~23–37 min a node).
export const NODE_MIN_PRIOR = 25;
// ED-30 (cramming-report §3.2): essay, history and long-form written subjects took 2.5–4 times longer than maths.
export const WRITTEN_FACTOR = 2.5;
const WRITTEN = /\b(essays?|DBQs?|LEQs?|long[- ](written )?(answers?|responses?)|extended[- ](answers?|responses?|writing))\b/i;
/** Minutes per topic before the learner has timed one: about an hour when the exam is essays or long written answers.
 *  shortcut: read from the exam details the learner typed; split by subject once more lessons are timed. */
export const nodePrior = (lesson: Lesson) => WRITTEN.test(lesson.why) ? Math.round(NODE_MIN_PRIOR * WRITTEN_FACTOR) : NODE_MIN_PRIOR;

/** Time this sitting: used, left of the learner's own budget, and the estimate for the topics not done yet.
 *  The estimate is the learner's own minutes per mastered topic once there is one, else nodePrior. */
export function pace(lesson: Lesson, now = new Date()) {
  const start = lesson.startedAt ?? "";
  const used = elapsed(lesson, now);
  const mastered = lesson.nodes.filter(n => n.shortTermAt && n.shortTermAt >= start).length;
  const todo = lesson.nodes.filter(n => !n.done).length;
  const perNode = mastered ? Math.round(used / mastered) : undefined;
  const rest = Math.round((perNode ?? nodePrior(lesson)) * todo);
  return { used, mastered, todo, perNode, rest, measured: perNode !== undefined, left: lesson.budget ? lesson.budget - used : undefined };
}
/** Over the learner's time at the current estimate (10% grace, ED-14). Never with time off. */
export const over = (lesson: Lesson, now: Date) => { if (timeOff(lesson)) return false; const p = pace(lesson, now); return p.left !== undefined && p.todo > 0 && p.rest > p.left * 1.1 + 0.5; };

/** One line for the status bar and the lesson panel, when the learner set a time or is cramming. */
export function clockText(lesson: Lesson, now = new Date()) {
  const p = pace(lesson, now);
  const time = lesson.budget ? `⏱ ${hm(p.used)} of ${hm(lesson.budget)} · ${p.left! >= 0 ? `${hm(p.left!)} left` : `${hm(-p.left!)} over`}` : `⏱ ${hm(p.used)}`;
  const est = p.todo && !lesson.exit ? ` · rest ~${hm(p.rest)} (${p.measured ? "at your pace" : "Sage's estimate"})` : "";
  return `${time}${est}${lesson.exit?.done ? " · exit check done" : lesson.exit ? " · exit check" : ""}`;
}
export const showsClock = (lesson: Lesson) => !timeOff(lesson) && (!!lesson.budget || examSoon(lesson));

/** Time, appended to tool results. Information for the tutor and the learner, never an instruction to hurry. With time
 *  off the tutor gets no time information at all; the pace choice (paceLine) still applies. */
export function paceNote(lesson: Lesson, now = new Date()) {
  if (!lesson.nodes.length || lesson.exit?.done) return "";
  if (lesson.exit) return "\nExit check in progress: no hints, teaching or feedback until exit_check(action=\"finish\").";
  const todo = lesson.nodes.some(n => !n.done);
  const exitNext = !todo && examSoon(lesson) ? " Every node is done: offer the exit check." : "";
  if (!showsClock(lesson)) return exitNext && `\n${exitNext.trim()}`;
  const p = pace(lesson, now);
  const parts = [`Time (info only): ${hm(p.used)} this sitting${lesson.budget ? ` of the ${hm(lesson.budget)} they set (${p.left! >= 0 ? `${hm(p.left!)} left` : `${hm(-p.left!)} over`})` : ""}, ${p.mastered} node${p.mastered === 1 ? "" : "s"} mastered${p.perNode === undefined ? "" : `, ~${p.perNode} min each`}; the ${p.todo} left would take ~${p.rest} min ${p.measured ? "at this pace" : "(Sage's estimate: nothing mastered yet this sitting)"}. Pace: ${paceOf(lesson)}, the learner's choice. Go at the learner's pace: don't rush, cut teaching or bring up time unless they do, except the one reminder below.${exitNext}`];
  // The learner decides: tell them the numbers once, at a boundary, and leave the choice to them.
  if (!exitNext && over(lesson, now))
    parts.push(`At the next topic boundary, if you haven't already this sitting, tell the learner once, in one line: about ${hm(Math.max(0, p.left!))} of their time left and about ${hm(p.rest)} for the rest${p.measured ? " at their pace" : " by Sage's estimate"}. Then say it is their call: keep going as is, pick a faster or slower pace or more time in Lesson settings, or test out of or skip a topic they know. Never change the pace, cut teaching or skip anything yourself.`);
  return `\n${parts.join(" ")}`;
}

// ENGINEERING_DEFAULT: other graded answers between a confident miss (or a lucky guess) and its re-test.
export const RETEST_GAP = 3;
// ENGINEERING_DEFAULT: re-tests per item before it leaves the list (a second miss goes to teaching, not a third try).
export const RETEST_TRIES = 2;
const sure = (a: Attempt) => /certain|fairly/.test(a.confidence ?? ""), unsure = (a: Attempt) => /guess|unsure/.test(a.confidence ?? "");
const unaided = (a: Attempt) => !a.supported && (a.score ?? 0) >= PASS;
/** Answers to ask again in a one-time exam lesson (cramming-report §2.5): sure but wrong (hypercorrection: confident
 *  errors often come back; Butler, Fazio & Marsh 2011) and right but unsure (Butler et al. 2008). Each comes back after a
 *  gap, in a new form, closed-book. It leaves the list once a re-test of it is right without help, or after RETEST_TRIES.
 *  Exit-check answers are not here: they get their own fix after the check. Newest last. */
export function retests(lesson: Lesson) {
  if (!examSoon(lesson)) return [];
  const graded = lesson.attempts.filter(a => a.score !== undefined && !a.exit);
  return graded.flatMap((a, k) => {
    if (a.supported || a.retestOf || !((sure(a) && !unaided(a)) || (unsure(a) && unaided(a)))) return [];
    const tries = graded.filter(r => r.retestOf === a.id);
    return tries.some(unaided) || tries.length >= RETEST_TRIES ? [] : [{ attempt: a, why: sure(a) ? "sure but wrong" : "right but unsure", since: graded.length - 1 - k }];
  });
}
/** The re-test to ask now, if one has waited long enough: never during a test or once the exit check has begun. */
export function retestNudge(lesson: Lesson) {
  if (lesson.exit || (lesson.test && !lesson.test.done)) return "";
  // Not while a miss is being repaired (feedback, then cues): a re-test on another point would cut into it.
  const last = lesson.attempts.findLast(a => a.score !== undefined && !a.exit);
  if (last && !unaided(last)) return "";
  const r = retests(lesson).find(x => x.since >= RETEST_GAP && lesson.nodes[x.attempt.node]);
  if (!r) return "";
  const a = r.attempt, other = a.node !== lesson.current;
  return `\nRe-test (${r.why}: they said "${a.confidence}"): after this question is wrapped up, ask ONE new question on exactly the point of "${a.question.replace(/\s+/g, " ").slice(0, 160)}" (node ${a.node + 1}). A new form and a new case, closed-book, no hint or cue; pass retest="${a.id}"${other ? ` and review_node=${a.node + 1}` : ""}. It passes only if right without help. Then return to where you were.`;
}
/** Two blind misses in a row on a node of a one-time exam lesson: guessing again teaches little below ~50% success
 *  (Fiechter & Benjamin 2017; cramming-report §2.2), so the tutor steps down through cues instead. "" otherwise. */
export function cueNote(lesson: Lesson, node: number) {
  if (!examSoon(lesson) || lesson.exit?.done) return ""; // after the exit check, fixNote leads
  const own = lesson.attempts.filter(a => a.node === node && a.score !== undefined && !a.exit && !a.final && !a.review);
  const last = own.slice(-2);
  if (last.length < 2 || last.some(a => a.supported || unaided(a))) return "";
  return `\n2 misses in a row on node ${node + 1} without help: do not ask another blind question. In this order: a worked example of exactly this point (or re-teach it from a new angle), then a question with a strong cue (name the rule, or give the first step), then one with a smaller cue, then a fresh question with no cue. Cued answers are supported=true: they never count toward mastery. Every answer still gets feedback that explains why the right answer works and why the wrong idea fails.`;
}

/** After the exit check: ONE fresh question per missed exit question (exitFinishText step 2), then the morning check.
 *  A missed fresh question gets its solution, not a retry, so one hard point never blocks the rest (live run 2026-12-08). */
export function fixNote(lesson: Lesson) {
  const done = lesson.exit?.done;
  if (!done) return "";
  const misses = lesson.attempts.filter(a => a.exit && (a.score ?? 0) < PASS).length;
  const left = misses - lesson.attempts.filter(a => !a.exit && a.score !== undefined && a.at > done).length;
  return `\nAfter the exit check, this replaces any retry above: if it was missed, show the full solution, and do not ask this point again. ${left > 0 ? `When they press Next, review the next missed exit-check question and ask its ONE fresh question (${left} left).` : "Each miss has had its fresh question: when they press Next, go to step 3 (ask with choose about the morning check), then step 4."}`;
}

/** How many questions the exit check asks: about 1–2 per major topic, 5 to 12 (cramming-report §3.4). */
export const exitCount = (lesson: Lesson) => clamp(lesson.nodes.length + 2, 5, 12);
export function exitStartText(lesson: Lesson) {
  return `Exit check started. Ask ${exitCount(lesson)} UNSEEN questions in the real exam's format and difficulty, ALL on one question_set form, weighted toward the exam's priorities and covering every node (two on the topics that carry the most marks). Pass review_node for each question's node. Exam details (allow only the aids they permit): ${lesson.why}. Do NOT hint, teach, confirm or correct anything until exit_check(action="finish"); just record.`;
}

/** What the learner showed, per node, with today kept apart from what lasted (RESEARCH_MAP RM-13: practice accuracy is
 *  not learning). Deliberately no overall readiness score: nothing here is validated to predict one. A one-time exam
 *  lesson has no reviews, so its report has no "later" part; after its exit check, each miss gets one fresh unaided
 *  question (the "fixed after" column), kept apart so it never changes the exit check's own result. */
export function lessonReport(lesson: Lesson, now = new Date()) {
  const right = (a: Attempt) => !a.supported && (a.score ?? 0) >= PASS;
  const exam = examSoon(lesson), reviews = !exam, fixes = !!lesson.exit?.done;
  const missed: string[] = [], unassessed: string[] = [];
  const rows = lesson.nodes.map((n, i) => {
    const own = lesson.attempts.filter(a => a.node === i && a.score !== undefined);
    const after = (a: Attempt) => fixes && !a.exit && a.at > lesson.exit!.done!;
    const practice = own.filter(a => !a.exit && !a.review && !a.final && !after(a)), finals = own.filter(a => a.final), exit = own.filter(a => a.exit);
    const fixed = own.filter(after);
    // A review only counts as delayed when it came a day or more after the topic was mastered (RM-15).
    const delayed = own.filter(a => a.review && !a.exit && n.shortTermAt && Date.parse(a.at) - Date.parse(n.shortTermAt) >= DAY);
    for (const a of exit) if (!right(a)) missed.push(`- Node ${i + 1}: ${a.question}`);
    if (exam && !exit.length) unassessed.push(`${i + 1}. ${n.title}${practice.length ? "" : " (not practised either)"}`);
    const final = finals.length ? `${finals.filter(right).length}/${finals.length} right` : "not taken";
    const later = delayed.length ? `${delayed.filter(right).length}/${delayed.length} right` : n.review ? `first one ${n.review.due.slice(0, 10)}` : "none yet";
    const cells = [`${i + 1}. ${n.title}`, practice.filter(right).length, practice.filter(a => a.supported).length, final,
      ...(exam ? [exit.length ? `${exit.filter(right).length}/${exit.length} right` : "not assessed"] : []),
      ...(exam && fixes ? [fixed.length ? `${fixed.filter(right).length}/${fixed.length} right` : "—"] : []),
      ...(reviews ? [later] : [])];
    return `| ${cells.join(" | ")} |`;
  });
  const head = ["Node", "Practice: right without help", "Practice: needed help", "Final test", ...(exam ? ["Exit check (unaided)"] : []),
    ...(exam && fixes ? ["Fixed after the exit check (fresh question, unaided)"] : []), ...(reviews ? ["Reviews a day or more later"] : [])];
  return [`# ${lesson.mode === "cram" ? "Cram" : "Lesson"} report: ${lesson.topic}`, `(${now.toISOString().slice(0, 10)})`, "",
    "## Short term: what you showed while studying",
    "The first columns are today's performance. They do not show what you will remember.", "",
    `| ${head.join(" | ")} |`, `|${head.map(() => "---|").join("")}`, ...rows, "",
    ...(reviews ? ["## Later: what lasted",
      "Only the last column shows what you still knew a day or more later. Topics without reviews have no evidence yet.", ""] : []),
    ...(exam ? [missed.length ? `**Missed in the exit check**\n${missed.join("\n")}` : "**Missed in the exit check:** none",
      `**Not assessed in the exit check:** ${unassessed.length ? unassessed.join("; ") : "none"}`, ""] : []),
    `This shows what you did, with and without help. It is not a predicted ${exam ? "exam " : ""}score.`].join("\n");
}
