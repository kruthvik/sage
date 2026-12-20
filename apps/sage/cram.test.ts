// One-time exam lessons (cram, and learn for a test in days): the exam tools, no later reviews, re-tests of confident
// misses, cues after two misses, the fix after the exit check, time off, and the written-exam estimate.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Attempt } from "./mastery.ts";
import type { Lesson } from "./lesson.ts";
import { cueNote, examSoon, fixNote, exitCount, exitStartText, lessonReport, nodePrior, NODE_MIN_PRIOR, over, paceNote, retestNudge, retests, reviewsOf, showsClock } from "./cram.ts";
import { master } from "./mastery.ts";
import { hiddenTools, reviewNudge, reviewsDue } from "./lesson.ts";

const home = mkdtempSync(join(tmpdir(), "sage-cram-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));
const lessonOf = (over: Partial<Lesson> = {}): Lesson => ({ topic: "Bio", why: "Course / homework", level: "", minutes: "", files: [], longTerm: false, current: 0, attempts: [],
  nodes: [{ title: "Cells" }, { title: "Energy" }, { title: "DNA" }], ...over });
let n = 0;
const attempt = (over: Partial<Attempt>): Attempt => ({ id: `a${n++}`, node: 0, activity: "apply", question: `q${n}`, answer: "x", at: new Date(Date.UTC(2026, 11, 8, 10, n)).toISOString(), score: 90, ...over });

test("examSoon: cram, or learn/pretest for an exam in days; never drill, a long-term lesson, or one not for an exam", () => {
  expect(examSoon(lessonOf({ mode: "cram" }))).toBe(true);
  expect(examSoon(lessonOf({ why: "Exam or test: Friday 9am" }))).toBe(true);
  expect(examSoon(lessonOf({ why: "Exam or test", method: "ptasd" }))).toBe(true);
  expect(examSoon(lessonOf({ why: "Exam or test", longTerm: true }))).toBe(false);
  expect(examSoon(lessonOf({ why: "Exam or test", method: "drill" }))).toBe(false);
  expect(examSoon(lessonOf())).toBe(false);
  // Its exam tools: the exit check tool and the clock, and the exit check is offered once every node is done.
  const soon = lessonOf({ why: "Exam or test: essays", startedAt: new Date().toISOString() });
  expect(hiddenTools(soon).has("exit_check")).toBe(false);
  expect(hiddenTools(lessonOf()).has("exit_check")).toBe(true);
  expect(showsClock(soon)).toBe(true);
  soon.nodes.forEach(x => (x.done = true));
  expect(paceNote(soon)).toContain("offer the exit check");
});

test("a one-time exam lesson schedules no reviews, and older scheduled reviews never come due", () => {
  const soon = lessonOf({ why: "Exam or test" }), weeks = lessonOf({ why: "Exam or test", longTerm: true }), course = lessonOf();
  expect([reviewsOf(soon), reviewsOf(weeks), reviewsOf(course)]).toEqual(["none", "fsrs", "fixed"]);
  expect(master(soon.nodes[0]!, "2026-12-01T10:00:00Z", reviewsOf(soon))).not.toContain("review");
  expect(soon.nodes[0]!.review).toBeUndefined();
  master(course.nodes[0]!, "2026-12-01T10:00:00Z", reviewsOf(course));
  expect(course.nodes[0]!.review?.due.slice(0, 10)).toBe("2026-12-02");
  // A cram lesson saved before this change still holds a review: it is not listed as due.
  const old = lessonOf({ mode: "cram" });
  old.nodes[0]!.review = { due: "2026-12-02T10:00:00Z", step: 0, passes: 0 };
  expect(reviewsDue([old, course], new Date("2026-12-09"))).toEqual([{ lesson: "Bio", node: 1, title: "Cells" }]);
  expect(reviewsDue([old], new Date("2026-12-09"))).toEqual([]);
});

test("time off: no clock, no estimate and no time to the tutor; the exit check is still offered", () => {
  const start = new Date("2026-12-08T10:00:00Z"), later = new Date("2026-12-08T12:00:00Z");
  const lesson = lessonOf({ mode: "cram", budget: 60, startedAt: start.toISOString(), time: "off" });
  expect(showsClock(lesson)).toBe(false);
  expect(over(lesson, later)).toBe(false);
  expect(paceNote(lesson, later)).toBe("");
  lesson.nodes.forEach(x => (x.done = true));
  expect(paceNote(lesson, later)).toBe("\nEvery node is done: offer the exit check.");
  delete lesson.time;
  expect(paceNote({ ...lesson, nodes: lessonOf().nodes }, later)).toContain("Time (info only)");
});

test("time estimate: about an hour a topic for essays or long written answers, until the learner's own pace replaces it", () => {
  expect(nodePrior(lessonOf({ why: "Exam or test: Friday, MCQ and journal entries" }))).toBe(NODE_MIN_PRIOR);
  expect(nodePrior(lessonOf({ why: "Exam or test: two essays and a DBQ" }))).toBe(63);
  expect(nodePrior(lessonOf({ why: "Exam or test: long written answers" }))).toBe(63);
});

test("the exit check asks nodes + 2 questions (5–12) on one form, and the prompt no longer says otherwise", () => {
  expect(exitCount(lessonOf())).toBe(5);
  expect(exitCount(lessonOf({ nodes: Array.from({ length: 7 }, (_, i) => ({ title: `t${i}` })) }))).toBe(9);
  expect(exitStartText(lessonOf())).toContain("Ask 5 UNSEEN questions");
  expect(exitStartText(lessonOf())).toContain("one question_set form");
  const prompt = readFileSync(join(import.meta.dir, "tutor.md"), "utf8");
  expect(prompt).not.toContain("one unseen question per node");
});

test("re-tests: a confident miss and a lucky guess come back after a gap, in a new form, until a re-test is right unaided", () => {
  const lesson = lessonOf({ mode: "cram", current: 1 });
  const wrong = attempt({ score: 30, confidence: "90% sure (certain)" });
  const lucky = attempt({ node: 1, score: 100, confidence: "20% sure (a guess)" });
  const fine = attempt({ score: 95, confidence: "90% sure (certain)" });
  lesson.attempts.push(wrong, lucky);
  expect(retestNudge(lesson)).toBe(""); // too soon: other answers come first
  lesson.attempts.push(fine, attempt({ score: 30, confidence: "unsure", supported: true }));
  expect(retests(lesson).map(r => [r.attempt.id, r.why])).toEqual([[wrong.id, "sure but wrong"], [lucky.id, "right but unsure"]]);
  expect(retestNudge(lesson)).toBe(""); // the latest answer was a miss: its repair comes first
  lesson.attempts.push(attempt({ node: 1 }));
  const nudge = retestNudge(lesson);
  expect(nudge).toContain(`retest="${wrong.id}"`);
  expect(nudge).toContain("review_node=1"); // node 1 is not the current one
  // A missed re-test keeps it on the list; a right unaided one takes it off.
  lesson.attempts.push(attempt({ score: 40, retestOf: wrong.id }));
  expect(retests(lesson).map(r => r.attempt.id)).toContain(wrong.id);
  lesson.attempts.push(attempt({ score: 90, retestOf: wrong.id }));
  expect(retests(lesson).map(r => r.attempt.id)).toEqual([lucky.id]);
  // Not in a learn lesson that is not for an exam soon, and never once the exit check has begun.
  expect(retests({ ...lesson, mode: undefined })).toEqual([]);
  expect(retestNudge({ ...lesson, exit: { startedAt: "2026-12-08T11:00:00Z" } })).toBe("");
});

test("cues: two blind misses in a row on a node step down through cues; cued (supported) answers end the streak", () => {
  const lesson = lessonOf({ mode: "cram" });
  lesson.attempts.push(attempt({ score: 30 }));
  expect(cueNote(lesson, 0)).toBe("");
  lesson.attempts.push(attempt({ score: 20 }));
  expect(cueNote(lesson, 0)).toContain("do not ask another blind question");
  lesson.attempts.push(attempt({ score: 40, supported: true }));
  expect(cueNote(lesson, 0)).toBe("");
  expect(cueNote({ ...lesson, mode: undefined, attempts: lesson.attempts.slice(0, 2) }, 0)).toBe(""); // learn lessons: rule 5 in the prompt
});

test("report: the fresh question after each exit-check miss has its own column and never changes the exit result", () => {
  const lesson = lessonOf({ mode: "cram", exit: { startedAt: "2026-12-08T10:30:00Z", done: "2026-12-08T10:40:00Z" } });
  lesson.attempts.push(attempt({ exit: true, score: 20, at: "2026-12-08T10:35:00Z" }), attempt({ score: 95, at: "2026-12-08T10:45:00Z" }));
  const report = lessonReport(lesson);
  expect(report).toContain("| 1. Cells | 0 | 0 | not taken | 0/1 right | 1/1 right |");
  expect(report).not.toContain("Reviews a day or more later");
  expect(lessonReport(lessonOf())).toContain("Reviews a day or more later");
});

test("after the exit check: one fresh question per miss, a missed one is not retried, then the morning check", () => {
  const lesson = lessonOf({ mode: "cram", current: 3, exit: { startedAt: "2026-12-08T10:30:00Z", done: "2026-12-08T10:40:00Z" } });
  lesson.attempts.push(attempt({ exit: true, score: 20, at: "2026-12-08T10:31:00Z" }), attempt({ exit: true, node: 1, score: 0, at: "2026-12-08T10:32:00Z" }),
    attempt({ exit: true, node: 2, score: 100, at: "2026-12-08T10:33:00Z" }));
  expect(fixNote(lessonOf())).toBe("");
  lesson.attempts.push(attempt({ score: 10, at: "2026-12-08T10:45:00Z" }), attempt({ score: 10, at: "2026-12-08T10:46:00Z" }));
  expect(reviewNudge(lesson)).toContain("do not ask this point again"); // the miss is not retried, and no cues take over
  expect(reviewNudge(lesson)).toContain("go to step 3");
  expect(cueNote(lesson, 0)).toBe("");
  lesson.attempts.pop();
  expect(reviewNudge(lesson)).toContain("(1 left)");
});
