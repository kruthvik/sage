// Cram: one exam, a few hours, ending with a protected, unaided exit check. Time is information only: pacing follows
// the learner's own speed, never a countdown. Pure functions over a Lesson; /cram intake is in lesson.ts, exit_check in activities.ts.
import { PASS, type Attempt } from "./mastery.ts";
import type { Lesson } from "./lesson.ts";

const MIN = 60_000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const hm = (minutes: number) => { const m = Math.max(0, Math.floor(minutes)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
export const elapsed = (lesson: Lesson, now = new Date()) => lesson.startedAt ? (now.getTime() - Date.parse(lesson.startedAt)) / MIN : 0;

export function clockText(lesson: Lesson, now = new Date()) {
  return `⏱ ${hm(elapsed(lesson, now))}${lesson.budget ? ` (planned ~${hm(lesson.budget)})` : ""}${lesson.exit?.done ? " · exit check done" : lesson.exit ? " · exit check" : ""}`;
}

/** The learner's own pace this sitting: minutes per mastered node, and what the remaining nodes would take at that pace. */
export function pace(lesson: Lesson, now = new Date()) {
  const start = lesson.startedAt ?? "";
  const mastered = lesson.nodes.filter(n => n.shortTermAt && n.shortTermAt >= start).length;
  const todo = lesson.nodes.filter(n => !n.done).length;
  const perNode = mastered ? Math.round(elapsed(lesson, now) / mastered) : undefined;
  return { mastered, todo, perNode, rest: perNode === undefined ? undefined : perNode * todo };
}

/** Pace, appended to tool results. Information for the tutor, never an instruction to hurry. */
export function cramNote(lesson: Lesson, now = new Date()) {
  if (lesson.mode !== "cram" || !lesson.nodes.length || lesson.exit?.done) return "";
  if (lesson.exit) return "\nExit check in progress: no hints, teaching or feedback until exit_check(action=\"finish\").";
  const { mastered, todo, perNode, rest } = pace(lesson, now);
  const parts = [`Pace (info only): ${hm(elapsed(lesson, now))} this sitting, ${mastered} node${mastered === 1 ? "" : "s"} mastered${perNode === undefined ? "" : `, ~${perNode} min each; the ${todo} left would take ~${rest} min at this pace`}${lesson.budget ? ` (they planned ~${hm(lesson.budget)})` : ""}. Go at the learner's pace: don't rush, cut teaching or bring up time unless they do.`];
  if (!todo) parts.push("Every node is done: offer the exit check.");
  // Skipping is always allowed; running over the planned time is one moment worth reminding them of it, once.
  else if (lesson.budget && rest !== undefined && elapsed(lesson, now) + rest > lesson.budget * 1.1)
    parts.push("At the next topic boundary, if you haven't already, mention once that they can test out of, or skip, a topic they already know (they just say so). Never push it.");
  return `\n${parts.join(" ")}`;
}

export function exitStartText(lesson: Lesson) {
  const count = clamp(lesson.nodes.length + 2, 5, 12);
  return `Exit check started. Ask about ${count} UNSEEN questions in the real exam's format and difficulty, one at a time, weighted toward the exam's priorities and covering as many nodes as possible. Pass review_node for each question's node. Exam details (allow only the aids they permit): ${lesson.why}. Do NOT hint, teach, confirm or correct anything until exit_check(action="finish"); just record and ask the next one.`;
}

/** What the learner showed today, per node. Deliberately no overall readiness score: nothing here is validated to predict one. */
export function cramReport(lesson: Lesson) {
  const right = (a: Attempt) => !a.supported && (a.score ?? 0) >= PASS;
  const missed: string[] = [], unassessed: string[] = [];
  const rows = lesson.nodes.map((n, i) => {
    const own = lesson.attempts.filter(a => a.node === i && a.score !== undefined);
    const practice = own.filter(a => !a.exit), exit = own.filter(a => a.exit);
    for (const a of exit) if (!right(a)) missed.push(`- Node ${i + 1}: ${a.question}`);
    if (!exit.length) unassessed.push(`${i + 1}. ${n.title}${practice.length ? "" : " (not practised either)"}`);
    const result = exit.length ? `${exit.filter(right).length}/${exit.length} right` : "not assessed";
    return `| ${i + 1}. ${n.title} | ${practice.filter(right).length} | ${practice.filter(a => a.supported).length} | ${result} |`;
  });
  return [`# Cram report: ${lesson.topic}`, "",
    "| Node | Practice: right without help | Practice: needed help | Exit check (unaided) |", "|---|---|---|---|", ...rows, "",
    missed.length ? `**Missed in the exit check**\n${missed.join("\n")}` : "**Missed in the exit check:** none",
    `**Not assessed in the exit check:** ${unassessed.length ? unassessed.join("; ") : "none"}`, "",
    "This shows what you did today, with and without help. It is not a predicted exam score."].join("\n");
}
