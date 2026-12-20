import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Attempt } from "./mastery.ts";
import type { Lesson } from "./lesson.ts";

const home = mkdtempSync(join(tmpdir(), "sage-simple-"));
process.env.SAGE_HOME = home;
afterAll(() => rmSync(home, { recursive: true, force: true }));
const DAY = 86_400_000;
const lessonOf = (titles: string[], longTerm = false): Lesson => ({ topic: "Calc", why: "Exam", level: "", minutes: "", files: [], longTerm, current: 0, attempts: [], nodes: titles.map(title => ({ title })) });
let n = 0;
// Stand-in for the independent grader: full marks only when the answer contains the rubric.
const fakeGrader = async (_c: any, _q: string, expected: string, answer: string) => answer.includes(expected) ? "SCORE: 95\nWHY: has every point" : "SCORE: 40\nWHY: missing the key point";
/** Run and pass the current node's final test (all answers right), finishing at `at`. */
async function passFinal(lesson: Lesson, at = new Date()) {
  const { startFinal, finishFinal, startAttempt, scoreAttempt } = await import("./activities.ts");
  const { RULES } = await import("./mastery.ts");
  const { strictnessOf } = await import("./lesson.ts");
  expect(startFinal(lesson, at)).toContain("Final test on node");
  for (let i = 0; i < RULES[strictnessOf(lesson)].finalQuestions; i++) scoreAttempt(lesson, startAttempt(lesson, "apply", `final ${i}`, "a", undefined, at), 100, false);
  return finishFinal(lesson, at);
}
test("reports a newly mastered lesson once, without lesson content", async () => {
  const { lessonStore } = await import("./lesson.ts");
  const dir = mkdtempSync(join(home, "completion-"));
  const store = lessonStore(dir);
  const events: unknown[][] = [];
  const ctx = { mode: "rpc", ui: { setWidget: (...args: unknown[]) => events.push(args) } } as unknown as NonNullable<Parameters<typeof store.save>[1]>;
  const lesson = lessonOf(["Orbits", "Phases"]);
  store.save(lesson);
  lesson.nodes[0]!.done = true;
  store.save(lesson, ctx);
  lesson.nodes[1]!.done = true;
  lesson.nodes[1]!.shortTermAt = new Date(0).toISOString();
  store.save(lesson, ctx);
  expect(events).toHaveLength(0);
  lesson.nodes[0]!.shortTermAt = new Date(0).toISOString();
  store.save(lesson, ctx);
  store.save(lesson, ctx);
  store.save({ ...lesson, masteryReported: undefined }, ctx);
  expect(events).toEqual([["sage-lesson-completed", ["1"]]]);
});

const att = (over: Partial<Attempt>): Attempt => ({ id: `a${n++}`, node: 0, activity: "recall", question: "q", answer: "a", at: new Date(0).toISOString(), score: 100, ...over });

test("short-term mastery needs 3 independent passes, 2 activity kinds, generation, explanation and a passing latest", async () => {
  const { shortTermGaps } = await import("./mastery.ts");
  expect(shortTermGaps([], 0)).toHaveLength(4);
  const mcqOnly = [att({ activity: "mcq" }), att({ activity: "mcq" }), att({ activity: "mcq" })];
  expect(shortTermGaps(mcqOnly, 0)).toEqual(["produce it without options (recall, apply, predict, transfer, own example…)", "explain it (why, predict-and-justify, teach-back or find-the-error)", "show it in 1 more kind of activity"]);
  const good = [att({ activity: "mcq" }), att({ activity: "apply" }), att({ activity: "teach_back" })];
  expect(shortTermGaps(good, 0)).toEqual([]);
  expect(shortTermGaps([...good.slice(0, 2), att({ activity: "teach_back", supported: true })], 0)).toContain("explain it (why, predict-and-justify, teach-back or find-the-error)");
  expect(shortTermGaps([...good, att({ activity: "apply", score: 40 })], 0)).toEqual(["get the latest one right without help"]);
});

test("strict mastery: 5 passes at 90+, 3 kinds, a discrimination task and the last 2 right; lenient is lighter", async () => {
  const { shortTermGaps } = await import("./mastery.ts");
  const normalOk = [att({ activity: "mcq" }), att({ activity: "apply" }), att({ activity: "teach_back" })];
  expect(shortTermGaps(normalOk, 0, "strict")).toEqual(["2 more independent correct answers (90+)"]);
  const strictOk = [...normalOk, att({ activity: "compare", score: 95 }), att({ activity: "example", score: 92 })];
  expect(shortTermGaps(strictOk, 0, "strict")).toEqual([]);
  expect(shortTermGaps([...strictOk.slice(0, 4), att({ activity: "example", score: 85 })], 0, "strict")).toContain("get the last 2 right in a row without help");
  expect(shortTermGaps([att({ activity: "why", score: 75 }), att({ activity: "apply", score: 75 })], 0, "lenient")).toEqual([]);
});

test("nodes go strictly in plan order, whatever the prerequisites say", async () => {
  const { nextNode } = await import("./mastery.ts");
  const nodes = [{ title: "a", done: true }, { title: "b", needs: [] }, { title: "c", needs: [] }, { title: "d" }];
  expect(nextNode(nodes, 0)).toBe(1);
  nodes[1]!.done = true;
  expect(nextNode(nodes, 1)).toBe(2);
  expect(nextNode([{ title: "a" }, { title: "b", done: true }, { title: "c" }], 2)).toBe(0); // an earlier node left open comes back last
});

test("variety: no counts or quota; repeated ideas are listed, and only a long run of one format gets a gentle note", async () => {
  const { startAttempt, scoreAttempt, formatOf, nextFormat } = await import("./activities.ts");
  const lesson = lessonOf(["Limits"]);
  expect(formatOf({ activity: "sequence", question: "Order the steps [interactive: Steps]" })).toBe("activity");
  expect(formatOf({ activity: "mcq", question: "?" })).toBe("quiz");
  const first = scoreAttempt(lesson, startAttempt(lesson, "why", "Why does the limit exist?", "both sides agree"), 65, false);
  expect(first).toContain('Already asked on node 1 (test a new facet; do not reuse these ideas): "Why does the limit exist?"');
  expect(first).not.toMatch(/×\d|Suggested next|one in three/);
  expect(scoreAttempt(lesson, startAttempt(lesson, "apply", "Find the limit at 2", "4"), 90, false)).not.toContain("The last");
  // A third typed answer in a row: a note that another format may fit, never an order.
  const third = scoreAttempt(lesson, startAttempt(lesson, "compare", "Limit vs value?", "may differ"), 90, false);
  expect(third).toContain("The last 3 on node 1 were all ask_question (typed answer)");
  expect(third).toContain("if this format is still the best test, keep it");
  expect(nextFormat(lesson, 0)).toBe("quiz");
  // The same note is in the tutor's prompt every turn, not only after an answer.
  const { lessonStore } = await import("./lesson.ts");
  const { tutorPrompt } = await import("./sage.ts");
  const study = join(home, "variety-study");
  lesson.nodes[0]!.taughtAt = new Date().toISOString();
  lessonStore(study).save(lesson);
  expect(tutorPrompt(study)).toContain("The last 3 on node 1");
});

test("prompt: cram and PTASD sections only in those lessons, stage hints, and lesson tools follow the stage", async () => {
  const { scopePrompt, tutorPrompt } = await import("./sage.ts");
  const { hiddenTools, lessonStore } = await import("./lesson.ts");
  const base = "intro\n## Teaching\nteach\n## PTASD lessons (`/ptasd`)\nptasd rules\n## Cram lessons (`/cram`)\ncram rules\n## Tools\ntools";
  expect(scopePrompt(base)).toBe("intro\n## Teaching\nteach\n## Tools\ntools");
  expect(scopePrompt(base, { ...lessonOf(["a"]), mode: "cram" })).toContain("cram rules");
  expect(scopePrompt(base, { ...lessonOf(["a"]), mode: "cram" })).not.toContain("ptasd rules");
  // The real prompt: a normal lesson carries neither mode's section, and the size stays in check.
  const study = join(home, "scope-study");
  lessonStore(study).save(lessonOf(["Limits", "Derivatives"]));
  const prompt = tutorPrompt(study);
  expect(prompt).not.toContain("## Cram lessons");
  expect(prompt).not.toContain("## PTASD lessons");
  expect(prompt).toContain("reach for map");                // teaching stage: the tools that help while teaching
  expect(prompt.length).toBeLessThan(42_000); // detailed on purpose (+ graded-work and pushback rules); mode sections still drop out
  // Stage tools: none before a plan or while it is a draft; pretest / exit_check / test_out only where they apply.
  expect(hiddenTools(undefined).has("quiz")).toBe(true);
  expect(hiddenTools({ ...lessonOf(["a"]), planDraft: true }).has("lesson_check")).toBe(true);
  const running = hiddenTools(lessonOf(["a"]));
  expect([...running].sort()).toEqual(["exit_check", "pretest", "test_out"]);
  expect(hiddenTools({ ...lessonOf(["a"]), test: { id: "t", node: 0, startedAt: "", out: true } }).has("test_out")).toBe(false);
  lessonStore(study).save({ ...lessonOf(["Limits"]), planDraft: true });
  expect(tutorPrompt(study)).toContain("DRAFT under discussion");
});

test("final test: needs complete practice, stays silent, a fail keeps the node open and blocks a quick retake", async () => {
  const { startFinal, finishFinal, startAttempt, scoreAttempt } = await import("./activities.ts");
  const { reviewNudge } = await import("./lesson.ts");
  const lesson = lessonOf(["Gerundio", "Perfecto"]);
  expect(startFinal(lesson)).toContain("Not yet: practice still needs");
  for (const activity of ["mcq", "apply", "why"] as const) scoreAttempt(lesson, startAttempt(lesson, activity, "q", "a"), 90, false);
  expect(startFinal(lesson)).toContain("Ask exactly 3 NEW questions");
  expect(reviewNudge(lesson)).toBe(""); // no mix-ins or reviews during a test
  const q1 = startAttempt(lesson, "apply", "estar + gerundio?", "estoy comiendo");
  expect(q1.final).toBeDefined();
  expect(scoreAttempt(lesson, q1, 100, false)).toContain("Say nothing");
  expect(finishFinal(lesson)).toContain("Only 1 of 3");
  scoreAttempt(lesson, startAttempt(lesson, "compare", "leyendo vs leiendo?", "leiendo"), 30, false);
  scoreAttempt(lesson, startAttempt(lesson, "why", "why durmiendo?", "o to u"), 95, false);
  const result = finishFinal(lesson);
  expect(result).toContain("NOT passed (2/3; needs 3)");
  expect(result).toContain('"leyendo vs leiendo?"');
  expect(lesson.nodes[0]!.shortTermAt).toBeUndefined();
  expect(startFinal(lesson)).toContain("needs 2 more correct practice answers");
  for (const activity of ["compare", "error"] as const) scoreAttempt(lesson, startAttempt(lesson, activity, "new q", "a"), 90, false);
  expect(startFinal(lesson)).toContain("Final test on node 1");
});

test("old topics keep coming back: least recently asked mastered node, sooner after a miss", async () => {
  const { mixDue, reviewNudge, MIX_GAP } = await import("./lesson.ts");
  const lesson = lessonOf(["A", "B", "C"]);
  lesson.nodes[0]!.shortTermAt = lesson.nodes[1]!.shortTermAt = new Date(0).toISOString();
  lesson.current = 2;
  lesson.attempts.push(att({ node: 0 }), att({ node: 1 }));
  expect(mixDue(lesson)).toBeUndefined();
  for (let i = 0; i < MIX_GAP; i++) lesson.attempts.push(att({ node: 2 }));
  expect(mixDue(lesson)).toBe(0); // A was asked longest ago
  expect(reviewNudge(lesson)).toContain("Mix in an earlier topic");
  lesson.attempts.push(att({ node: 0 }));
  expect(mixDue(lesson)).toBe(1);   // then B
  lesson.attempts.push(att({ node: 1, score: 20 }), att({ node: 2 }), att({ node: 2 }));
  expect(mixDue(lesson)).toBe(1);   // a missed one comes back after 2 answers
});

test("an extension's dependencies find Sage's own Pi packages, not an older copy higher up", async () => {
  const { linkHostPackages } = await import("./host-packages.ts");
  const agent = join(home, "host-agent");
  mkdirSync(join(agent, "node_modules/@earendil-works/pi-tui"), { recursive: true }); // a stale copy is replaced
  linkHostPackages(agent);
  linkHostPackages(agent); // again: already right, nothing changes
  const dep = join(agent, "npm/node_modules/some-kit/index.js");
  mkdirSync(join(dep, ".."), { recursive: true });
  for (const name of ["@earendil-works/pi-tui", "@earendil-works/pi-agent-core", "@mariozechner/pi-tui"]) {
    const { renderFakeCursor } = await import(Bun.resolveSync(name, join(dep, "..")));
    if (name.endsWith("pi-tui")) expect(typeof renderFakeCursor).toBe("function");
  }
});

test("survey: one ungraded form about the learner; multi-select and their own words come back as they are", async () => {
  const { activityTools } = await import("./activities.ts");
  const tools = new Map<string, any>();
  activityTools(join(home, "survey-study"), home, fakeGrader, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  let asked: any, status: any;
  const ctx = { hasUI: true, mode: "rpc", sessionManager: { getSessionId: () => "s" },
    ui: { setWidget: (key: string, lines: string[]) => { if (key === "sage-assessment") status = JSON.parse(lines[0]!); }, input: async (_title: string, prefill: string) => { asked = JSON.parse(prefill); return JSON.stringify({ answers: ["Examples first\nOther: videos", "", "Walls of text"] }); } } };
  const res = await tools.get("survey").execute("sv1", { title: "How you learn", questions: [
    { type: "pick", question: "What helps?", options: ["Examples first", "Pictures"], multi: true },
    { type: "pick", question: "Pace?", options: ["Slow", "Fast"] },
    { type: "text", question: "What made it hard?" },
  ] }, undefined, undefined, ctx);
  expect(asked.survey).toBe(true);
  expect(status).toMatchObject({ sessionId: "s", attemptId: "sv1", status: "recorded" }); // the app stops waiting
  expect(asked.questions).toEqual([
    { type: "multi", question: "What helps?", options: ["Examples first", "Pictures"], other: true },
    { type: "mcq", question: "Pace?", options: ["Slow", "Fast"], other: true },
    { type: "open", question: "What made it hard?" },
  ]);
  const out = res.content[0].text as string;
  expect(out).toContain("→ Examples first; Other: videos");
  expect(out).toContain("2. Pace?\n   → (skipped)");
  expect(out).toContain("→ Walls of text");
});

test("an open question with no answer key is graded on its merits", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "nokey-study");
  const tools = new Map<string, any>();
  const rubrics: string[] = [];
  const grader = async (_c: any, _q: string, expected: string) => { rubrics.push(expected); return "SCORE: 85\nWHY: a well-supported view"; };
  activityTools(study, home, fakeGrader, grader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const lesson = lessonOf(["Essays"]); lesson.nodes[0]!.taughtAt = new Date().toISOString(); lessonStore(study).save(lesson);
  const ctx = { hasUI: true, ui: { editor: async () => "I think the ending is hopeful, because…", select: async () => "a", setStatus: () => {}, notify: () => {} } };
  const res = await tools.get("ask_question").execute("1", { kind: "why", question: "Is the ending hopeful? Argue your view." }, undefined, undefined, ctx);
  expect(res.content[0].text).toContain("85");
  expect(rubrics).toEqual([""]); // no key was given, and none was invented
});

test("lesson gate: practice waits for 2 checks an independent judge marks followed, the latest one included", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "gate-study");
  const tools = new Map<string, any>();
  const judged: string[] = [];
  // Stand-in judge: follows only if the answer mentions the committed key point.
  const judge = async (_ctx: any, _q: string, expected: string, answer: string) => { judged.push(expected); return answer.includes(expected) ? "FOLLOWED: has it" : `NOT FOLLOWED: missing "${expected}"`; };
  activityTools(study, home, judge, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const typed: (string | undefined)[] = []; // undefined = the card was skipped
  const ctx = { hasUI: true, ui: { select: async () => "a", input: async () => "", editor: async () => typed.length ? typed.shift() : "", setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  const lesson = lessonOf(["Gerundio", "Perfecto"]); lesson.nodes[0]!.shortTermAt = new Date().toISOString(); lesson.current = 1;
  lessonStore(study).save(lesson);
  expect(await run("ask_question", { kind: "apply", question: "x" })).toContain('Not yet: teach node 2 "Perfecto" fully first');
  typed.push("ok");
  expect(await run("ask_question", { kind: "apply", question: "mix-in", review_node: 1 })).toContain("counts for node 1"); // earlier node: allowed
  expect(await run("start_practice", { summary: "s" })).toContain("only 0 of 2");
  typed.push("");
  expect(await run("lesson_check", { question: "what is haber?", expected: "helper" })).toContain("isn't following");
  typed.push(undefined); // skipped: not "not following", and never re-explained
  expect(await run("lesson_check", { question: "what is haber?", expected: "helper" })).toContain("skipped this check (nothing recorded). Do not re-explain");
  typed.push("it's a helper verb", "he comido", "no idea");
  expect(await run("lesson_check", { question: "q1", expected: "helper" })).toContain("Independent check: FOLLOWED");
  await run("lesson_check", { question: "q2", expected: "comido" });
  const failed = await run("lesson_check", { question: "q3", expected: "-ido" });
  expect(failed).toContain('NOT FOLLOWED: missing "-ido"');
  expect(failed).toContain("check again with a NEW question");
  expect(judged).toEqual(["helper", "comido", "-ido"]); // key points were committed with each question
  expect(await run("start_practice", { summary: "s" })).toContain("latest check was not followed");
  typed.push("ends in -ido");
  await run("lesson_check", { question: "q4", expected: "-ido" });
  expect(await run("start_practice", { summary: "covered haber + participle" })).toContain("Practice unlocked");
  typed.push("he hablado");
  expect(await run("ask_question", { kind: "apply", question: "now?" })).toContain("counts for node 2");
});

test("a taught node needs one followed lesson check per subtopic; cram keeps two", async () => {
  const { checksNeeded, LESSON_CHECKS } = await import("./activities.ts");
  const lesson = lessonOf(["Pronouns"]), node = lesson.nodes[0]!;
  expect(checksNeeded(lesson, node)).toBe(LESSON_CHECKS); // no subtopics: the floor
  node.subtopics = ["direct", "indirect", "both", "placement", "dialogue"];
  expect(checksNeeded(lesson, node)).toBe(5);
  lesson.focus = "activity"; // activity-directed: short lessons
  expect(checksNeeded(lesson, node)).toBe(LESSON_CHECKS);
  lesson.mode = "cram"; delete lesson.focus;
  expect(checksNeeded(lesson, node)).toBe(LESSON_CHECKS);
  lesson.focus = "lesson"; // lesson-directed: cram teaches every subtopic too
  expect(checksNeeded(lesson, node)).toBe(5);
  const { focusLine } = await import("./cram.ts");
  expect(focusLine(lesson)).toContain("LESSON-DIRECTED");
  expect(focusLine({ ...lesson, focus: undefined })).toBe("");
  // Every method gets its own meaning of the focus: self-paced asks more or deeper section questions.
  expect(focusLine({ ...lesson, focus: "activity" }, "selfpaced")).toContain("4-5 applied questions");
  expect(focusLine({ ...lesson, focus: "lesson" }, "drill")).toContain("shorter rounds");
});

test("variety reminds the tutor of teach_back (Feynman inversion) once a node has practice without one", async () => {
  const { variety } = await import("./activities.ts");
  const lesson = lessonOf(["Pronouns"]);
  const at = (activity: string, question = "q") => ({ id: crypto.randomUUID(), node: 0, activity, question, score: 80, at: new Date().toISOString() }) as any;
  lesson.nodes[0]!.taughtAt = new Date().toISOString();
  lesson.attempts = [at("open", "a"), at("open", "b")];
  expect(variety(lesson, 0)).toContain("No teach_back yet on node 1");
  lesson.attempts.push(at("teach_back", "explain it"));
  expect(variety(lesson, 0)).not.toContain("No teach_back");
});

test("judge verdicts: only a clear FOLLOWED counts", async () => {
  const { parseVerdict } = await import("./activities.ts");
  expect(parseVerdict("FOLLOWED: names haber as helper")).toEqual({ followed: true, reason: "names haber as helper" });
  expect(parseVerdict("**NOT FOLLOWED** - missed the -ido ending")).toEqual({ followed: false, reason: "missed the -ido ending" });
  expect(parseVerdict("Looks good to me!").followed).toBe(false);
});

test("baseline schedule expands on success, resets on failure; FSRS schedules further out after Good", async () => {
  const { schedule } = await import("./mastery.ts");
  const now = new Date("2026-11-13T10:00:00Z");
  const first = schedule(undefined, true, now, false);
  expect(first).toMatchObject({ due: "2026-11-14T10:00:00.000Z", step: 0, passes: 0 });
  const second = schedule(first, true, now, false);
  expect(second).toMatchObject({ due: "2026-11-16T10:00:00.000Z", step: 1, passes: 1 });
  expect(schedule(second, false, now, false)).toMatchObject({ due: "2026-11-14T10:00:00.000Z", step: 0, passes: 0 });
  const f1 = schedule(undefined, true, now, true), f2 = schedule(f1, true, new Date(f1.due), true);
  expect(Date.parse(f1.due)).toBeGreaterThan(now.getTime());
  expect(Date.parse(f2.due) - Date.parse(f1.due)).toBeGreaterThan(Date.parse(f1.due) - now.getTime());
});

test("node flow: short-term mastery schedules a review; delayed unannounced reviews build long-term mastery", async () => {
  const { startAttempt, scoreAttempt } = await import("./activities.ts");
  const { level } = await import("./mastery.ts");
  const lesson = lessonOf(["Limits", "Power rule"]);
  const t0 = new Date("2026-11-01T10:00:00Z");
  for (const activity of ["mcq", "apply", "why"] as const) scoreAttempt(lesson, startAttempt(lesson, activity, "q", "a", undefined, t0), 90, false);
  expect(lesson.nodes[0]!.shortTermAt).toBeUndefined(); // practice alone is not mastery
  expect(await passFinal(lesson, t0)).toContain("Final test PASSED");
  expect(lesson.nodes[0]!.shortTermAt).toBe(t0.toISOString());
  expect(lesson.nodes[0]!.review!.due).toBe("2026-11-02T10:00:00.000Z");
  lesson.current = 1;
  // Same-day "review" is not delayed, so it does not count as a review.
  expect(startAttempt(lesson, "recall", "q", "a", 1, new Date(t0.getTime() + 3600_000)).review).toBeUndefined();
  lesson.attempts.pop();
  const r1 = startAttempt(lesson, "recall", "q", "a", 1, new Date(t0.getTime() + 2 * DAY));
  expect(r1.review).toBe(true);
  expect(scoreAttempt(lesson, r1, 85, false)).toContain("Review passed");
  const r2 = startAttempt(lesson, "apply", "q", "a", 1, new Date(t0.getTime() + 7 * DAY));
  expect(scoreAttempt(lesson, r2, 85, false)).toContain("Long-term mastery reached");
  expect(level(lesson.nodes[0]!, lesson.attempts, 0)).toBe("long_term");
  const r3 = startAttempt(lesson, "recall", "q", "a", 1, new Date(t0.getTime() + 20 * DAY));
  expect(scoreAttempt(lesson, r3, 30, false)).toContain("Review missed");
  expect(lesson.nodes[0]!.review).toMatchObject({ passes: 0, step: 0 });
});

test("Skip is not I don't know: skip moves on untaught; a skipped question on an earlier topic can switch those off", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore, reviewNudge, mixDue } = await import("./lesson.ts");
  const { IDK } = await import("./practice.ts");
  const study = join(home, "skip-study");
  const tools = new Map<string, any>();
  activityTools(study, home, undefined, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, on: () => () => {} } as any);
  const l = lessonOf(["Limits", "Power rule"]); l.nodes[0]!.taughtAt = l.nodes[0]!.shortTermAt = l.nodes[1]!.taughtAt = new Date().toISOString(); l.current = 1;
  lessonStore(study).save(l);
  const asked: string[] = [];
  const ctx = (typed: string | undefined, pick = "Only this one") => ({ hasUI: true, ui: { select: async (t: string) => (asked.push(t), pick), editor: async () => typed, setStatus: () => {}, notify: () => {} } });
  const run = async (args: any, c: any) => (await tools.get("ask_question").execute("1", args, undefined, undefined, c)).content[0].text as string;
  const q = { kind: "recall", question: "Define a limit.", expected: "approach" };
  expect(await run(q, ctx(IDK))).toContain("Teach it");
  const skip = await run(q, ctx(undefined));
  expect(skip).toContain("not \"I don't know\"");
  expect(skip).not.toContain("Teach it");
  expect(asked).toEqual([]); // a question on the current topic: nothing more to ask
  expect(await run({ ...q, review_node: 1 }, ctx(undefined, "Skip them for the rest of this lesson"))).toContain("skip every question on earlier topics");
  expect(asked).toEqual(["Skip questions on earlier topics?"]);
  const saved = lessonStore(study).load()!;
  expect(saved.reviews).toBe("off");
  expect(saved.attempts).toHaveLength(0); // neither a skip nor "I don't know" is graded as a miss
  expect(mixDue({ ...saved, attempts: Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, node: 1, activity: "recall" as const, question: "q", answer: "a", at: "", score: 90 })) }, 0)).toBeUndefined();
  expect(reviewNudge(saved)).not.toContain("review_node");
});

test("tools: MCQ graded by host, grade only accepts real ungraded open answers, set_plan keeps mastery by title", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonFeatures, lessonStore, planMermaid } = await import("./lesson.ts");
  const study = join(home, "tools-study");
  const tools = new Map<string, any>();
  const api = { registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, on: () => () => {}, sendUserMessage: () => {} } as any;
  activityTools(study, home, undefined, fakeGrader)(api); lessonFeatures(study)(api);
  const ui = (pick: string, typed = "") => ({ hasUI: true, ui: { select: async () => pick, input: async () => typed, editor: async () => typed, setStatus: () => {}, notify: () => {} } });
  const run = async (name: string, args: any, ctx: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  const taught = lessonOf(["Limits", "Power rule"]); taught.nodes[0]!.taughtAt = new Date().toISOString();
  lessonStore(study).save(taught);
  expect(await run("quiz", { question: "2+2?", options: ["3", "4"], correct: 1 }, ui("3", "sure"))).toContain('wrong (right answer: "4"). Their reasoning/confidence: "sure"');
  expect(await run("quiz", { question: "x?", options: ["a", "b"], correct: 0 }, ui("I don't know"))).toContain("teach it");
  // open answers are graded by the independent grader against the rubric, never by the tutor's own number
  const asked = await run("ask_question", { kind: "apply", question: "d/dx x^3?", expected: "3x^2" }, ui("", "it is 3x^2"));
  expect(asked).toContain("Independent grade: 95/100");
  expect(asked).toContain("still needed");
  expect(await run("ask_question", { kind: "why", question: "why?", expected: "power rule" }, ui("", "dunno, maths"))).toContain("Independent grade: 40/100");
  const broken = new Map<string, any>();
  activityTools(study, home, undefined, async () => "looks fine")({ registerTool: (t: any) => broken.set(t.name, t), registerCommand: () => {} } as any);
  const before = lessonStore(study).load()!.attempts.length;
  expect((await broken.get("ask_question").execute("1", { kind: "recall", question: "q?", expected: "k" }, undefined, undefined, ui("", "k"))).content[0].text).toContain("nothing was recorded");
  expect(lessonStore(study).load()!.attempts.length).toBe(before); // an unclear grade never counts
  expect(await run("ask_question", { kind: "recall", question: "?" }, ui("", ""))).toContain("nothing was recorded");
  // activity: page goes to the app's browser pane with the submit helper; the answer becomes a gradable attempt
  const shown: string[] = [];
  const rpc = { ...ui("", "x^3 → 3x^2"), mode: "rpc" }; rpc.ui = { ...rpc.ui, setWidget: (k: string, l: string[]) => shown.push(k, l[0]!) } as any;
  const act = await run("activity", { kind: "classify", title: "Match derivatives", question: "Match each f to f'", expected: "3x^2", html: "<html><head></head><body>x</body></html>" }, rpc);
  expect(act).toContain("x^3 → 3x^2");
  expect(shown[0]).toBe("sage-browser");
  expect(readFileSync(JSON.parse(shown[1]!).file, "utf8")).toContain("window.sage={submit");
  expect(act).toContain("Independent grade: 95/100");
  const tpl = await run("activity", { kind: "apply", title: "Sum", question: "Write sum", expected: "", template: "code", data: { starter: "</script>" } }, { ...rpc, ui: { ...rpc.ui, editor: async () => "Code: x" } });
  expect(tpl).toContain("Independent grade");
  const code = readFileSync(JSON.parse(shown.at(-1)!).file, "utf8");
  expect(code).toContain("Submit to Sage");
  expect(code).not.toContain("</script></textarea>"); // the starter is escaped
  // the other templates are drawn in the card (practice.ts): no page, the same grading, and checked data first
  const pages = shown.length, prompts: string[] = [];
  const inline = { ...rpc, ui: { ...rpc.ui, editor: async (p: string) => { prompts.push(p); return "1. a\n2. b"; } } };
  const order = { kind: "sequence", title: "Order the steps", question: "Order", expected: "a then b", template: "order", data: { items: ["a", "b"] } };
  expect(await run("activity", order, inline)).toContain("Independent grade");
  expect(shown.length).toBe(pages);
  expect(prompts[0]).toContain("in this card");
  const attempts = lessonStore(study).load()!.attempts.length;
  expect(await run("activity", { ...order, data: { items: ["only one"] } }, inline)).toContain("was not shown");
  expect(prompts).toHaveLength(1); // an invalid revision never replaces the working one with a waiting question
  expect(await run("activity", order, { ...inline, ui: { ...inline.ui, editor: async () => "[revise activity] make it harder" } })).toContain('asked to change this activity: "make it harder"');
  expect(lessonStore(study).load()!.attempts.length).toBe(attempts); // a change request is never graded
  await run("set_plan", { nodes: ["Intro", "Limits", "Power rule"] }, ui("Looks good, start"));
  const saved = lessonStore(study).load()!;
  expect(saved.nodes.map(x => x.title)).toEqual(["Intro", "Limits", "Power rule"]);
  expect(saved.attempts.every(a => a.node === 1)).toBe(true); // Limits' attempts moved with it
  expect(planMermaid(saved)).toContain("s1 --> s2");
});

test("cram: pace from the learner's own speed, and a protected exit check that never changes mastery", async () => {
  const { paceNote, clockText, paceLine } = await import("./cram.ts");
  const { startAttempt, scoreAttempt } = await import("./activities.ts");
  const { shortTermGaps } = await import("./mastery.ts");
  const t0 = new Date("2026-11-17T09:00:00Z"), at = (min: number) => new Date(t0.getTime() + min * 60_000);
  const lesson: Lesson = { ...lessonOf(["Graphs", "Kinematics", "Forces"]), mode: "cram", budget: 180, startedAt: t0.toISOString(), strictness: "normal" };
  const first = paceNote(lesson, at(30));
  expect(first).toContain("0 nodes mastered");
  expect(first).toContain("~75 min (Sage's estimate"); // nothing mastered yet: 3 topics × the 25-min prior
  expect(first).not.toContain("tell the learner once"); // 30 + 75 fits in 180
  expect(clockText(lesson, at(30))).toBe("⏱ 0:30 of 3:00 · 2:30 left · rest ~1:15 (Sage's estimate)");
  for (const activity of ["mcq", "apply", "why"] as const) scoreAttempt(lesson, startAttempt(lesson, activity, "q", "a", undefined, at(40)), 90, false);
  await passFinal(lesson, at(40));
  lesson.nodes[0]!.done = true; lesson.current = 1;
  const note = paceNote(lesson, at(400)); // way past the planned time: still only information
  expect(note).toContain("~400 min each; the 2 left would take ~800 min");
  expect(note).toContain("don't rush");
  expect(note).toContain("it is their call"); // the numbers once; the learner decides
  expect(note).toContain("Never change the pace");
  expect(paceLine(lesson)).toBe(""); // steady by default
  expect(paceLine({ ...lesson, pace: "faster" })).toContain("never change it yourself");
  expect(note).not.toMatch(/exit check/i);
  lesson.exit = { startedAt: at(160).toISOString() };
  const miss = startAttempt(lesson, "apply", "exit q", "wrong", 3, at(161));
  expect(miss.exit).toBe(true);
  expect(scoreAttempt(lesson, miss, 20, false)).toContain("Say nothing");
  expect(lesson.nodes[2]!.shortTermAt).toBeUndefined();
  expect(shortTermGaps(lesson.attempts, 2)).toHaveLength(4); // exit answers are not practice evidence
});

test("cram tools: exit_check records unanswered questions as misses and reports without a readiness score", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const { existsSync, readFileSync } = await import("node:fs");
  const study = join(home, "cram-study");
  const tools = new Map<string, any>();
  activityTools(study, home, undefined, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const ui = (pick: string, typed = "") => ({ hasUI: true, ui: { select: async () => pick, input: async () => typed, editor: async () => typed, setStatus: () => {}, notify: () => {} } });
  const run = async (name: string, args: any, ctx: any = ui("")) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  lessonStore(study).save({ ...lessonOf(["Graphs", "Kinematics", "Forces"]), mode: "cram", budget: 60, startedAt: new Date().toISOString() });
  expect(await run("exit_check", { action: "finish" })).toContain("No exit check is running");
  expect(await run("exit_check", { action: "start" })).toContain("UNSEEN");
  expect(await run("quiz", { question: "slope?", options: ["v", "a"], correct: 0 }, ui("v"))).toContain("Say nothing");
  expect(await run("ask_question", { kind: "apply", question: "F=ma?", review_node: 3 }, ui("", ""))).toContain("Exit check answer recorded");
  const report = await run("exit_check", { action: "finish" });
  expect(report).toContain("| 1. Graphs | 0 | 0 | not taken | 1/1 right | — |"); // one-time exam lesson: no review column; the fix column after the check
  expect(report).toContain("- Node 3: F=ma?");
  expect(report).toContain("2. Kinematics (not practised either)");
  expect(report.split("Now, in this order")[0]).not.toMatch(/\d+%/); // the report, not the cheat sheet brief after it
  expect(existsSync(join(study, "report-calc.md")) && readFileSync(join(study, "report-calc.md"), "utf8")).toContain("Cram report");
});

test("lesson report (any mode) keeps today apart from reviews a day or more later", async () => {
  const { lessonReport } = await import("./cram.ts");
  const lesson: Lesson = { ...lessonOf(["Graphs", "Forces"]) };
  const base = { activity: "apply" as const, question: "q", answer: "a" };
  lesson.nodes[0]!.shortTermAt = "2026-11-01T10:00:00Z";
  lesson.attempts = [
    { ...base, id: "1", node: 0, at: "2026-11-01T09:00:00Z", score: 90 },
    { ...base, id: "2", node: 0, at: "2026-11-01T09:10:00Z", score: 90, supported: true },
    { ...base, id: "3", node: 0, at: "2026-11-01T12:00:00Z", score: 90, review: true },   // same day: not delayed
    { ...base, id: "4", node: 0, at: "2026-11-03T10:00:00Z", score: 90, review: true },
    { ...base, id: "5", node: 0, at: "2026-11-08T10:00:00Z", score: 40, review: true },
  ];
  const r = lessonReport(lesson);
  expect(r).toContain("# Lesson report: Calc");
  expect(r).toContain("| 1. Graphs | 1 | 1 | not taken | 1/2 right |");
  expect(r).toContain("| 2. Forces | 0 | 0 | not taken | none yet |");
  expect(r).not.toContain("Exit check");
});

test("profile check: lessons alternate arms, an off lesson drops only what How I learn wrote, and too few reviews give no verdict", async () => {
  const { profileArm, profileComparison, withoutProfile } = await import("./learner.ts");
  expect(profileArm([])).toBe("on");
  expect(profileArm([{ profile: "on", attempts: [] }])).toBe("off");
  expect(profileArm([{ profile: "on", attempts: [{ at: "2026-11-01" } as any] }, { profile: "off", attempts: [{ at: "2026-11-02" } as any] }])).toBe("on");
  const brain = "# brain\n## Goals\n- Pass\n## How to teach me\n- Use units (from one short test)\n- Short paragraphs\n## How Sage saw me learn\n- Example first (from one short test)\n- Ask why\n## Notes to remember\n- Exam Friday";
  const plain = withoutProfile(brain);
  expect(plain).not.toContain("How Sage saw me learn");
  expect(plain).not.toContain("Ask why");
  expect(plain).not.toContain("Use units");
  expect(plain).toContain("- Short paragraphs");
  expect(plain).toContain("- Exam Friday");
  expect(profileComparison([])).toContain("No lessons in the check yet");
  const review = (score: number) => ({ id: "r", node: 0, activity: "recall" as const, question: "q", answer: "a", at: "2026-11-05", score, review: true });
  const text = profileComparison([{ ...lessonOf(["A"]), profile: "on", attempts: [review(90), review(40)] }, { ...lessonOf(["B"]), profile: "off", attempts: [] }]);
  expect(text).toContain("With your profile: 1 lesson, 1/2 reviews right");
  expect(text).toContain("Without it: 1 lesson, no delayed reviews yet");
  expect(text).toContain("Too few delayed reviews");
});

test("in a running lesson the tutor is made to continue instead of stopping after teaching or feedback", async () => {
  const { lessonFeatures, lessonStore, CONTINUE_NOTE } = await import("./lesson.ts");
  const study = join(home, "continue-study");
  const on = new Map<string, (e: any, ctx?: any) => any>();
  lessonFeatures(study)({ on: (name: string, fn: any) => on.set(name, fn), registerCommand: () => {}, registerTool: () => {} } as any);
  const settle = (said = "Correct!") => on.get("agent_before_settle")!({ entries: [], outcome: "completed", context: { canContinue: true, llmMessages: [{ role: "assistant", content: [{ type: "text", text: said }] }] } });
  const nudged = { continue: true, entries: [{ content: CONTINUE_NOTE, display: false }] };
  expect(settle()).toBeUndefined();                                         // no lesson: plain chat ends normally
  const lesson = lessonOf(["Gerundio", "Ser y estar"]);
  lessonStore(study).save(lesson);
  expect(settle("So the gerund ends in -ando or -iendo.")).toMatchObject(nudged); // taught, then stopped: nudge, even with no tool called
  expect(settle()).toMatchObject(nudged);
  expect(settle()).toMatchObject(nudged);
  expect(settle()).toBeUndefined();                                         // capped, so it can't loop forever
  on.get("tool_execution_start")!({ toolName: "ask_question" });            // progress resets the cap
  expect(settle()).toMatchObject(nudged);
  on.get("input")!({});                                                     // so does a new learner message
  expect(settle()).toMatchObject(nudged);
  expect(settle("Now: why does the limit exist?")?.entries.at(-1).content).toContain("goes through a tool"); // a question typed into the chat: ask it with a tool
  // Typed tasks with no question mark are questions too (seen in a real session: the lesson stopped on them).
  expect(settle("Cash goes down.\n\nTry the same purchase for **$90 cash**: write the two account names.")?.entries.at(-1).content).toContain("goes through a tool");
  on.get("input")!({});
  expect(settle("Fill in just these two lines:\n\n```text\nDebit:  __________  $90\nCredit: __________  $90\n```")?.entries.at(-1).content).toContain("goes through a tool");
  expect(settle("So we try the cheaper method first.")?.entries.at(-1).content).toBe(CONTINUE_NOTE);
  lessonStore(study).save({ ...lesson, nodes: lesson.nodes.map(n => ({ ...n, done: true })) });
  expect(settle("You finished the plan.")).toBeUndefined();                 // lesson over: nothing to continue
});

test("sage-active: checkpoint advances by itself when mastered and names the gaps when not, with no menu", async () => {
  const { activityTools, startAttempt, scoreAttempt } = await import("./activities.ts");
  const { lessonFeatures, lessonStore } = await import("./lesson.ts");
  const study = join(home, "active-study");
  const tools = new Map<string, any>();
  const api = { registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, on: () => () => {}, sendUserMessage: () => {} } as any;
  activityTools(study, home)(api); lessonFeatures(study)(api);
  const ctx = { hasUI: true, ui: { select: async () => { throw new Error("no menus in a sage-active lesson"); }, notify: () => {}, setStatus: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  lessonStore(study).save(lessonOf(["Gerundio", "Ser y estar"]));
  expect(await run("set_plan", { nodes: ["Gerundio", "Ser y estar"], agreed: true })).toContain("start straight away");
  expect(await run("checkpoint", { summary: "ok" })).toContain("Still needed");
  const lesson = lessonStore(study).load()!;
  for (const activity of ["mcq", "apply", "why"] as const) scoreAttempt(lesson, startAttempt(lesson, activity, "q", "a"), 90, false);
  lessonStore(study).save(lesson);
  expect(await run("checkpoint", { summary: "solid" })).toContain('final_test(action="start")');
  await passFinal(lesson); lessonStore(study).save(lesson);
  const advanced = await run("checkpoint", { summary: "solid" });
  expect(advanced).toContain("Now on node 2: Ser y estar");
  expect(advanced).toContain('Open the node with ONE quick question on earlier node 1 ("Gerundio")');
  expect(lessonStore(study).load()!.current).toBe(1);
});

test("plan review: a first plan is a draft discussed in chat, and starts only once the learner agrees", async () => {
  const { lessonFeatures, lessonStore } = await import("./lesson.ts");
  const study = join(home, "review-study");
  const tools = new Map<string, any>();
  let settle: any;
  lessonFeatures(study)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, sendUserMessage: () => {},
    on: (e: string, h: any) => { if (e === "agent_before_settle") settle = h; return () => {}; } } as any);
  const ctx = { hasUI: true, ui: { select: async () => { throw new Error("the plan is discussed in chat, not in a menu"); }, notify: () => {}, setStatus: () => {} } };
  const setPlan = async (args: any) => (await tools.get("set_plan").execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  lessonStore(study).save(lessonOf(["Derivatives", "Limits"]));
  const draft = await setPlan({ nodes: ["Derivatives", "Limits"] });
  expect(draft).toContain("nothing is taught yet");
  expect(draft).not.toContain("Now on node");
  expect(lessonStore(study).load()!.planDraft).toBe(true);
  // The reply that shows the plan may end without a question mark: no nudge to start teaching.
  const reply = { role: "assistant", content: [{ type: "text", text: "Here is the plan. Tell me what to change." }] };
  expect(settle({ outcome: "completed", entries: [], context: { canContinue: true, llmMessages: [reply] } })).toBeUndefined();
  expect(await setPlan({ nodes: ["Limits", "Derivatives"] })).toContain("nothing is taught yet"); // revised: still a draft
  const go = await setPlan({ nodes: ["Limits", "Derivatives"], agreed: true });
  expect(go).toContain("start straight away");
  expect(lessonStore(study).load()!.planDraft).toBeUndefined();
});

test("one lesson per session: a new session starts with no lesson and its own resources", async () => {
  const { lessonStore, setSourcesSession } = await import("./lesson.ts");
  const { listResources } = await import("./resources.ts");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const study = join(home, "per-session-study");
  try {
    setSourcesSession("session-a");
    lessonStore(study).save(lessonOf(["Limits"]));
    mkdirSync(join(study, "resources", "sessions", "session-a"), { recursive: true });
    writeFileSync(join(study, "resources", "sessions", "session-a", "notes.md"), "x");
    expect(listResources(study, lessonStore(study).load()).map(r => r.name)).toEqual(["notes"]); // made before the lesson: still shown
    setSourcesSession("session-b");
    expect(lessonStore(study).load()).toBeUndefined();
    expect(listResources(study, undefined)).toEqual([]);
    setSourcesSession("session-a");
    expect(lessonStore(study).load()?.nodes[0]?.title).toBe("Limits");
  } finally { setSourcesSession(""); }
});

test("sources: /add-source copies a source file or saves pasted text into ~/.sage/sources", async () => {
  const { lessonFeatures, listSources, sourcesDir } = await import("./lesson.ts");
  const { writeFileSync } = await import("node:fs");
  const study = join(home, "src-home", "study");
  const commands = new Map<string, any>();
  lessonFeatures(study)({ on: () => {}, registerCommand: (name: string, c: any) => commands.set(name, c), registerTool: () => {} } as any);
  const notes: string[] = [];
  const ctx = { hasUI: true, ui: { input: async () => "chapter 3 vocab", editor: async () => "hablar = to speak", confirm: async () => true, notify: (m: string) => notes.push(m) } };
  const outside = join(home, "verbs.txt"); writeFileSync(outside, "ser, estar");
  await commands.get("add-source").handler(`"${outside}"`, ctx);
  await commands.get("add-source").handler("", ctx);
  await commands.get("add-source").handler(join(home, "nope.pdf"), ctx);
  expect(sourcesDir(study)).toBe(join(home, "src-home", "sources"));
  expect(listSources(study).sort()).toEqual(["chapter-3-vocab.md", "verbs.txt"]);
  expect(notes.at(-1)).toContain("Not a source file");
});

test("intake: /cram numbers its steps, goes back a step, uses every source automatically, and Esc cancels cleanly", async () => {
  const { lessonFeatures, lessonStore, sourcesDir } = await import("./lesson.ts");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const study = join(home, "intake-home", "study");
  mkdirSync(sourcesDir(study), { recursive: true });
  for (const f of ["vocab.md", "verbs.txt", "photo.png"]) writeFileSync(join(sourcesDir(study), f), "x");
  const commands = new Map<string, any>(), sent: string[] = [], notes: string[] = [], titles: string[] = [];
  lessonFeatures(study)({ on: () => {}, registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content) } as any);
  const shaky = "Seen it, but shaky  ·  full lesson, quicker on the basics";
  const answers = ["tomorrow, 1h, no notes", shaky, "← Back", shaky, "Harder  ·  deeper material, multi-step questions, less help", "Activity-directed  ·  short lessons, more applied practice", "About 3 hours", "Strict  ·  5 right answers (90+), 3 kinds of question, last 2 in a row  (recommended for exams)"];
  const ctx = { hasUI: true, isIdle: () => true, ui: {
    input: async (t: string) => { titles.push(t); return answers.shift(); },
    select: async (t: string, o: string[]) => { titles.push(t); const a = answers.shift()!; expect(o).toContain(a); return a; },
    notify: (m: string) => notes.push(m), setStatus: () => {} } };
  await commands.get("cram").handler("Statistics", ctx);
  expect(titles.map(t => t.split("\n")[0])).toEqual([1, 2, 3, 2, 3, 4, 5, 6].map(n => `Cram  ·  step ${n} of 6`)); // Back on step 3 asks step 2 again
  const lesson = lessonStore(study).load()!;
  expect(lesson.files.length).toBe(3);
  expect(lesson).toMatchObject({ mode: "cram", budget: 180, strictness: "strict", difficulty: "harder", level: "Seen it, but shaky", why: "Exam or test: tomorrow, 1h, no notes", focus: "activity" });
  expect(notes.at(-1)).toContain("using all 3 sources");
  expect(sent.at(-1)).toContain("TEACH node 1: a complete, focused lesson in a few larger steps");
  expect(titles.some(t => t.includes("Use /learn"))).toBe(false); // only for a learner new to the topic
  // Esc on a later step: nothing new is saved and the learner is told.
  answers.push("Start over"); const before = sent.length;
  await commands.get("cram").handler("Statistics", { ...ctx, ui: { ...ctx.ui, input: async () => "", select: async (_t: string, o: string[]) => o.includes("Start over") ? "Start over" : undefined } });
  expect(sent.length).toBe(before);
  expect(notes.at(-1)).toContain("Cancelled");
});

test("intake: a cram learner new to the topic sees the /learn pointer once; time can be off; learn for a test soon is a one-time exam lesson", async () => {
  const { lessonFeatures, lessonStore } = await import("./lesson.ts");
  const run = async (cmd: string, topic: string, answers: string[]) => {
    const study = join(home, `intake-${cmd}-${topic}`, "study");
    const commands = new Map<string, any>(), sent: string[] = [], titles: string[] = [];
    lessonFeatures(study)({ on: () => {}, registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content) } as any);
    const pickBy = (o: string[], a: string) => o.find(x => x.startsWith(a))!;
    const ui = { input: async (t: string) => { titles.push(t); return answers.shift(); }, select: async (t: string, o: string[]) => { titles.push(t); return pickBy(o, answers.shift()!); }, notify: () => {}, setStatus: () => {} };
    await commands.get(cmd).handler(topic, { hasUI: true, isIdle: () => true, ui });
    return { lesson: lessonStore(study).load()!, titles, sent };
  };
  const cram = await run("cram", "Bio", ["", "New to me", "Standard", "Normal", "Don't track time", "Strict"]);
  expect(cram.titles.filter(t => t.includes("Use /learn and pick 'An exam or test'"))).toHaveLength(1);
  expect(cram.titles.find(t => t.includes("Use /learn"))).toContain("How hard should"); // on the step right after
  expect(cram.lesson).toMatchObject({ mode: "cram", time: "off", minutes: "" });
  expect(cram.lesson.budget).toBeUndefined();
  const learn = await run("learn", "Chem", ["An exam or test", "Friday, essays", "New to me", "Standard", "Normal", "Until a test soon", "Normal"]);
  expect(learn.titles.some(t => t.includes("Use /learn"))).toBe(false);
  expect(learn.sent.at(-1)).toContain("This lesson is for an exam soon, one time");
  const weeks = await run("learn", "Phys", ["An exam or test", "", "New to me", "Standard", "Normal", "For weeks", "Normal"]);
  expect(weeks.sent.at(-1)).not.toContain("exam soon");
});

test("the session runs on the tutor prompt with all tools", async () => {
  const { createRuntime, TOOLS } = await import("./sage.ts");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  // A user's own extension, dropped in the folder, is loaded and its tool is active with no other setup.
  mkdirSync(join(home, "agent", "extensions"), { recursive: true });
  writeFileSync(join(home, "agent", "extensions", "hello.ts"), `export default pi => pi.registerTool({ name: "hello", label: "Hello", description: "Say hi", parameters: { type: "object", properties: {} }, execute: async () => ({ content: [{ type: "text", text: "hi" }], details: undefined }) });`);
  const runtime = await createRuntime();
  try {
    expect(runtime.session.agent.state.tools.map(t => t.name)).toContain("hello");
    expect(runtime.session.systemPrompt).toContain("Every node starts with a real lesson");
    expect(runtime.session.systemPrompt).toContain("Reviews due");
    expect(runtime.session.agent.state.tools.map(t => t.name)).toEqual(expect.arrayContaining(TOOLS));
    // brain.md is created from the template once and read into every prompt.
    expect(runtime.session.systemPrompt).toContain("## brain.md (the learner's own instructions");
    expect(runtime.session.systemPrompt).toContain("## Notes to remember");
  } finally { await runtime.dispose(); }
});

test("PTASD: preread + pretest before studying; pretest answers never count; study only the misses; then the usual practice and final test", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "ptasd-study");
  const tools = new Map<string, any>();
  const judge = async (_c: any, _q: string, expected: string, answer: string) => answer.includes(expected) ? "FOLLOWED: ok" : "NOT FOLLOWED: no";
  activityTools(study, home, judge, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const typed: string[] = [];
  const ctx = { hasUI: true, ui: { select: async () => "a", input: async () => "", editor: async () => typed.shift() ?? "", setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  const load = () => lessonStore(study).load()!;
  const lesson = lessonOf(["Accruals", "Deferrals"]); lesson.method = "ptasd";
  lessonStore(study).save(lesson);
  // Not in a normal lesson: pretests stay off.
  lessonStore(join(home, "plain-study")).save(lessonOf(["X"]));
  const plain = new Map<string, any>(); activityTools(join(home, "plain-study"), home, judge, fakeGrader)({ registerTool: (t: any) => plain.set(t.name, t), registerCommand: () => {} } as any);
  expect((await plain.get("pretest").execute("1", { action: "start" }, undefined, undefined, ctx)).content[0].text).toContain("only for PTASD");
  // Before the pretest: no questions, no practice.
  expect(await run("ask_question", { kind: "apply", question: "x", expected: "k" })).toContain("PTASD node");
  expect(await run("start_practice", { summary: "s" })).toContain("PTASD node");
  expect(await run("pretest", { action: "start" })).toContain("Ask 3-6 questions ALL AT ONCE in one question_set form");
  typed.push("revenue earned not yet received", "no idea");
  expect(await run("ask_question", { kind: "recall", question: "What is an accrued revenue?", expected: "earned not yet received" })).toContain("Pretest answer recorded");
  expect(await run("ask_question", { kind: "apply", question: "Journal entry for accrued wages?", expected: "Dr Wages expense" })).toContain("Say nothing");
  expect(await run("pretest", { action: "finish" })).toContain("Only 2 questions asked");
  expect(await run("ask_question", { kind: "why", question: "Why accrue?", expected: "matching" })).toContain("Pretest answer"); // empty answer: a miss
  const assess = await run("pretest", { action: "finish" });
  expect(assess).toContain("1/3 right");
  expect(assess).toContain("Journal entry for accrued wages?");
  expect(assess).toContain("STUDY");
  expect(load().nodes[0]!.pretest).toMatchObject({ right: 1, total: 3 });
  expect(load().attempts.every(a => a.final)).toBe(true); // pretest answers are never practice evidence
  const { shortTermGaps } = await import("./mastery.ts");
  expect(shortTermGaps(load().attempts, 0)[0]).toContain("3 more independent correct answers");
  // Study the misses: practice still waits for 2 followed checks (there were misses).
  expect(await run("ask_question", { kind: "apply", question: "x", expected: "k" })).toContain("STUDY comes first");
  typed.push("Dr Wages expense, Cr Wages payable", "matching principle");
  await run("lesson_check", { question: "c1", expected: "Dr Wages expense" });
  expect(await run("start_practice", { summary: "s" })).toContain("only 1 of 2");
  await run("lesson_check", { question: "c2", expected: "matching" });
  expect(await run("start_practice", { summary: "s" })).toContain("Practice unlocked");
  expect(await run("final_test", { action: "finish" })).toContain("No final test is running");
});

test("PTASD: a pretest with no misses goes straight to practice", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "ptasd2-study");
  const tools = new Map<string, any>();
  activityTools(study, home, async () => "FOLLOWED: ok", fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const typed: string[] = [];
  const ctx = { hasUI: true, ui: { select: async () => "a", input: async () => "", editor: async () => typed.shift() ?? "", setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  const lesson = lessonOf(["Accruals"]); lesson.method = "ptasd"; lessonStore(study).save(lesson);
  await run("pretest", { action: "start" });
  for (const k of ["a", "b", "c"]) { typed.push("has " + k); await run("ask_question", { kind: "recall", question: k, expected: k }); }
  expect(await run("pretest", { action: "finish" })).toContain("Nothing missed");
  expect(await run("start_practice", { summary: "s" })).toContain("Practice unlocked");
});

test("memory: the app reads and saves brain.md and progress.md through hidden commands", async () => {
  const { guiState } = await import("./sage.ts");
  const commands = new Map<string, any>(), widgets: Record<string, string[]> = {}, notes: string[] = [];
  guiState({ on: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c) } as any);
  const ctx = { mode: "rpc", ui: { setWidget: (k: string, l: string[]) => { widgets[k] = l; }, notify: (m: string) => notes.push(m) } };
  await commands.get("sage-memory-save").handler("brain\n# Me\n- examples first", ctx);
  expect(readFileSync(join(home, "study", "brain.md"), "utf8")).toBe("# Me\n- examples first\n");
  expect(JSON.parse(widgets["sage-memory"]![0]!).brain).toContain("examples first");
  await commands.get("sage-memory-save").handler("passwords\nx", ctx);
  expect(notes.at(-1)).toContain("Unknown memory file");
});

test("learner memory: notes go to learner.md, every 5th rebuilds guide.md, and the tutor prompt shows guide, notes and settings", async () => {
  const { learnerFeatures, learnerNotes, guideFile, saveSettings } = await import("./learner.ts");
  const { tutorPrompt } = await import("./sage.ts");
  const study = join(home, "learner-study");
  const { mkdirSync } = await import("node:fs"); mkdirSync(study, { recursive: true });
  const tools = new Map<string, any>(), commands = new Map<string, any>(), notes: string[] = [];
  let reply = "# Teaching guide\n## In short\n- Start with a worked example.";
  const inputs: string[] = [];
  learnerFeatures(study, home, () => {}, async (_c, _s, input) => { inputs.push(input); return reply; })({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c), on: () => {} } as any);
  const ctx = { ui: { setStatus: () => {}, notify: (m: string) => notes.push(m) } };
  const note = (s: string) => tools.get("note_learner").execute("1", { note: s }, undefined, undefined, ctx);
  for (let i = 1; i <= 4; i++) await note(`obs ${i}`);
  expect(learnerNotes(study)).toHaveLength(4);
  expect(inputs).toHaveLength(0);
  await note("traced examples worked");
  await Bun.sleep(0); // the rebuild runs in the background
  expect(inputs[0]).toContain("traced examples worked");
  expect(readFileSync(guideFile(study), "utf8")).toContain("worked example");
  // A reply that is not a guide keeps the old one.
  reply = "sorry"; await commands.get("guide").handler("", ctx);
  expect(notes.at(-1)).toContain("old guide is unchanged");
  expect(readFileSync(guideFile(study), "utf8")).toContain("worked example");
  // Settings: unknown values are dropped; notes off means nothing is saved.
  saveSettings(study, { tone: "direct", detail: "huge", observe: false });
  expect((await note("x")).content[0].text).toContain("off");
  const prompt = tutorPrompt(study);
  expect(prompt).toContain("Direct and brief");
  expect(prompt).toContain("Lesson sections of normal length");
  expect(prompt).toContain("Start with a worked example");
  expect(prompt).toContain("traced examples worked");
});

test("/how-i-learn: a hidden instruction starts the interview, with brain.md's path and current text", async () => {
  const { learnerFeatures, memoryFiles } = await import("./learner.ts");
  const study = join(home, "how-study"); mkdirSync(study, { recursive: true });
  writeFileSync(memoryFiles(study).brain, "# brain.md\n## Goals\n- Pass ACCT 201");
  const commands = new Map<string, any>(), sent: any[] = [];
  learnerFeatures(study, home, () => {})({ registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), on: () => {},
    sendMessage: (m: any, o: any) => sent.push([m, o]) } as any);
  await commands.get("how-i-learn").handler("", {});
  const [m, o] = sent[0];
  expect(m).toMatchObject({ customType: "sage-how-i-learn", display: false });
  expect(o).toEqual({ triggerTurn: true });
  expect(m.content).toContain(`write the whole file to ${memoryFiles(study).brain}`);
  expect(m.content).toContain("- Pass ACCT 201");
  expect(m.content).not.toContain("{current}");
  expect(m.content).toContain("Never end a reply waiting for me to type"); // it used to stop after a two-line intro
  // The next-day check: not due right away, due after a day, done once emptied.
  const { followupFile, followupDue } = await import("./learner.ts");
  expect(m.content).toContain(`memory check to ${followupFile(study)}`);
  writeFileSync(followupFile(study), "Idea 1: add -ek for plural.");
  expect(followupDue(study)).toBe("");
  expect(followupDue(study, Date.now() + 86_400_000)).toContain("-ek");
  writeFileSync(followupFile(study), "");
  expect(followupDue(study, Date.now() + 86_400_000)).toBe("");
});

test("drill + question_set: one form, a node with its own method, accuracy goal, confidence, and the checker stops broken questions", async () => {
  const { activityTools, drillStatus } = await import("./activities.ts");
  const { lessonStore, methodOf, hiddenTools } = await import("./lesson.ts");
  const study = join(home, "drill-study");
  const tools = new Map<string, any>();
  let checks = 0, problems = '{"problems":[]}';
  activityTools(study, home, undefined, fakeGrader, async () => { checks++; return problems; })({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, sendUserMessage: () => {} } as any);
  const typed: string[] = [];
  const ctx = { hasUI: true, ui: { select: async (_t: string, o: string[]) => o[0], editor: async () => typed.shift() ?? "", setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx));
  // A teach lesson where node 2 alone is a drill: no lesson needed there, and PTASD stays hidden.
  const lesson = lessonOf(["Limits", "Derivatives"]);
  lesson.nodes[1]!.method = "drill"; lesson.current = 1; lesson.goal = 80;
  lessonStore(study).save(lesson);
  expect(methodOf(lesson, 0)).toBe("teach");
  expect(methodOf(lesson, 1)).toBe("drill");
  expect(hiddenTools(lesson).has("pretest")).toBe(true);
  const round = { title: "Drill round 1", questions: [
    { type: "mcq", question: "Slope of x^2 at 1?", options: ["2", "3"], correct: 0 },
    { type: "open", kind: "apply", question: "Differentiate x^3", expected: "3x^2" },
    { type: "open", kind: "why", question: "Why is the derivative a limit?", expected: "slope" },
    { type: "mcq", question: "d/dx of 5?", options: ["0", "5"], correct: 0 },
  ] };
  // The checker found a second right option: nothing is shown and the tutor must fix it.
  problems = '{"problems":[{"n":1,"issue":"option 2 is also defensible"}]}';
  expect((await run("question_set", round)).content[0].text).toContain("question 1: option 2 is also defensible");
  // Turned down again: the 2nd asks for simpler questions; after the 3rd the next draft goes out unchecked, so the
  // learner never waits through many rounds (2026-12-14: four rounds, then the learner gave up and typed).
  expect((await run("question_set", round)).content[0].text).toContain("draft 2 turned down in a row");
  await run("question_set", round);
  expect(checks).toBe(3);
  problems = '{"problems":[]}';
  for (let r = 0; r < 2; r++) {
    typed.push("has 3x^2\n\n[confidence: certain]", "no idea\n\n[confidence: certain]");
    const res = await run("question_set", round);
    expect(res.content[0].text).toContain("3/4 right");
    expect(res.content[0].text).toContain("Sure but wrong");
    expect(res.details.set).toHaveLength(4);
  }
  expect(checks).toBe(4); // the first round after three rejections was not checked; the second was, and passed
  const saved = lessonStore(study).load()!;
  expect(saved.attempts.find(a => a.question === "Differentiate x^3")!.answer).toBe("has 3x^2"); // the confidence tag is not part of the answer
  expect(drillStatus(saved, 1)).toMatchObject({ answers: 8, accuracy: 75, reached: false });
  // 75% < 80% goal: one more good round reaches it, masters the node, and asks how to go on.
  typed.push("has 3x^2", "has slope");
  expect((await run("question_set", round)).content[0].text).toContain("GOAL REACHED");
  expect(lessonStore(study).load()!.nodes[1]!.shortTermAt).toBeTruthy();
});

test("practice form: a skipped question records nothing; I don't know is a miss scored without the grader; in a test an empty answer counts", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "skip-study");
  const tools = new Map<string, any>();
  let graded = 0;
  activityTools(study, home, undefined, async (...a: [any, string, string, string]) => { graded++; return fakeGrader(...a); })({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const typed: string[] = [];
  const ctx = { hasUI: true, ui: { select: async (_t: string, o: string[]) => o[0], editor: async () => typed.shift() ?? "", setStatus: () => {}, notify: () => {} } };
  const lesson = lessonOf(["Cash"]); lesson.nodes[0]!.taughtAt = "2026-12-08T10:00:00Z";
  lessonStore(study).save(lesson);
  const set = { title: "Practice", questions: [
    { type: "open", kind: "apply", question: "Reconcile it", expected: "adjusted" },
    { type: "open", kind: "why", question: "Why bond employees?", expected: "theft" },
    { type: "open", kind: "recall", question: "What is NSF?", expected: "not sufficient" },
  ] };
  typed.push("adjusted balance", "", "[I don't know]");
  const res = await tools.get("question_set").execute("1", set, undefined, undefined, ctx);
  expect(res.content[0].text).toContain("1/2 right (1 skipped)");
  expect(res.content[0].text).toContain("2. SKIPPED");
  expect(res.content[0].text).toContain("3. DON'T KNOW");
  expect(res.details.set[1]).toMatchObject({ label: "skipped" });
  expect(graded).toBe(1); // only the real answer went to the grader
  const saved = lessonStore(study).load()!;
  expect(saved.attempts.map(a => [a.question, a.score])).toEqual([["Reconcile it", 95], ["What is NSF?", 0]]);
  // In a final test the same empty answer is recorded as wrong.
  saved.test = { id: "t1", node: 0, startedAt: new Date().toISOString() };
  lessonStore(study).save(saved);
  typed.push("adjusted", "", "not sufficient funds");
  const test = await tools.get("question_set").execute("2", set, undefined, undefined, ctx);
  expect(lessonStore(study).load()!.attempts.filter(a => a.final === "t1").map(a => a.score)).toEqual([95, 0, 95]);
  // The card shows the marks once the test form is sent; the tutor is still told to say nothing.
  expect(test.details.set.map((s: any) => s.score)).toEqual([95, 0, 95]);
  expect(test.content[0].text).toContain("Say nothing about whether they were right");
  // Once sent, each card row carries the correct answer (the rubric for open questions).
  expect(test.details.set[0]).toMatchObject({ answer: "adjusted", key: "adjusted" });
  // The tutor gets each whole answer back, never one cut mid-table (2026-12-14: "can't see which part I got wrong").
  const { finishFinal, reviewLine } = await import("./activities.ts");
  const long = `| Account | Debit | Credit |\n${"| Cash | 100 | |\n".repeat(30)}| Notes Receivable | | 18000 |`;
  expect(reviewLine({ id: "x", node: 0, activity: "apply", question: "Record it", answer: long, at: "", score: 40, expected: "Dr Cash; Cr Notes Receivable", graded: "Notes Payable should be Notes Receivable" }, false, 0))
    .toContain("| Notes Receivable | | 18000 |");
  const done = finishFinal(lessonStore(study).load()!);
  expect(done).toContain("2. MISSED (0)");
  expect(done).toContain("answer: not sufficient funds");
  expect(done).toContain("correct: not sufficient");
});

test("habit observer: a finished taught topic is reviewed in the background; repeats count up; skips are ignored; notes can be edited and forgotten", async () => {
  const { learnerFeatures, parsedNotes, parseNote, formatNote, learnerFile } = await import("./learner.ts");
  const { lessonStore } = await import("./lesson.ts");
  const { mkdirSync } = await import("node:fs");
  const study = join(home, "observer-study"); mkdirSync(study, { recursive: true });
  // Old notes (no meta) still parse; new ones round-trip.
  expect(parseNote("- 2026-01-02: likes tables")).toMatchObject({ date: "2026-01-02", category: "", seen: 1, text: "likes tables" });
  const n = { date: "2026-01-03", category: "slips", seen: 2, from: "Calc › Limits", text: "drops units" };
  expect(parseNote(formatNote(n))).toEqual(n);
  let settled: any, replies: string[] = [], inputs: string[] = [], memory = 0;
  const commands = new Map<string, any>();
  learnerFeatures(study, home, () => memory++, async (_c, _s, input) => { inputs.push(input); return replies.shift() ?? "# Teaching guide\n## In short\n- Use tables for comparisons."; })(
    { registerTool: () => {}, registerCommand: (k: string, c: any) => commands.set(k, c), on: (e: string, h: any) => { if (e === "agent_settled") settled = h; } } as any);
  const ctx = { ui: { setStatus: () => {}, notify: () => {} }, sessionManager: { getBranch: () => [{ type: "message", message: { role: "user", content: "can you show it as a table?" } }] } };
  const lesson = lessonOf(["Limits", "Derivatives"]);
  lesson.nodes[1]!.done = true; // skipped, never taught: says nothing about how they learn
  lesson.attempts.push({ id: "s", node: 1, activity: "apply", question: "skipped q", answer: "x", at: "", score: 0 });
  lessonStore(study).save(lesson);
  settled(undefined, ctx); await Bun.sleep(0);
  expect(inputs).toHaveLength(0);
  // Node 1 taught and mastered: one review, with its answers and the learner's own words.
  Object.assign(lesson.nodes[0]!, { taughtAt: "t", shortTermAt: "t", done: true });
  lesson.attempts.push({ id: "a", node: 0, activity: "apply", question: "Find the limit", answer: "4 (no units)", at: "", score: 60, graded: "units missing" });
  lessonStore(study).save(lesson);
  replies.push('{"notes":[{"category":"slips","note":"Drops units on applied problems.","same":null}],"mistakes":["Thinks a limit is the function value."]}');
  settled(undefined, ctx); await Bun.sleep(5);
  expect(inputs[0]).toContain("Find the limit");
  expect(inputs[0]).toContain("can you show it as a table?");
  expect(inputs[0]).not.toContain("skipped q");
  expect(parsedNotes(study)).toEqual([expect.objectContaining({ category: "slips", seen: 1, from: "Calc › Limits", text: "Drops units on applied problems." })]);
  expect(readFileSync(join(study, "progress.md"), "utf8")).toContain("Thinks a limit is the function value.");
  expect(memory).toBeGreaterThan(0);
  // Nothing new since: no second review. Ten more answers: reviewed again, and a repeat counts up instead of a duplicate.
  settled(undefined, ctx); await Bun.sleep(0);
  expect(inputs.filter(i => i.startsWith("Lesson:"))).toHaveLength(1);
  const l2 = lessonStore(study).load()!;
  for (let k = 0; k < 10; k++) l2.attempts.push({ id: `b${k}`, node: 0, activity: "apply", question: `q${k}`, answer: "a", at: "", score: 70 });
  lessonStore(study).save(l2);
  replies.push('{"notes":[{"category":"slips","note":"Drops units on applied problems.","same":1}],"mistakes":[]}');
  settled(undefined, ctx); await Bun.sleep(5);
  expect(parsedNotes(study)).toEqual([expect.objectContaining({ seen: 2 })]);
  // Settings: edit, forget one, forget everything.
  await commands.get("sage-memory-note").handler(JSON.stringify({ action: "edit", index: 0, text: "Leaves out units." }), ctx);
  expect(parsedNotes(study)[0]!.text).toBe("Leaves out units.");
  await commands.get("sage-memory-note").handler(JSON.stringify({ action: "forget", index: 0 }), ctx);
  expect(parsedNotes(study)).toEqual([]);
  await commands.get("sage-memory-forget-all").handler("", ctx);
  expect(readFileSync(join(study, "progress.md"), "utf8")).toBe("# Notes\n");
  expect(readFileSync(learnerFile(study), "utf8")).toContain("## Notes");
});

test("session menu: rename and duplicate a session file that is not open; paths outside the sessions folder are refused", async () => {
  const { guiState } = await import("./sage.ts");
  const { mkdirSync, readdirSync, writeFileSync } = await import("node:fs");
  const commands = new Map<string, any>(), notes: string[] = [];
  guiState({ on: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), setSessionName: () => { throw new Error("not the open session"); } } as any);
  const ctx = { mode: "rpc", sessionManager: { getSessionFile: () => "other.jsonl" }, ui: { setWidget: () => {}, notify: (m: string) => notes.push(m) } };
  const dir = join(home, "study-sessions"); mkdirSync(dir, { recursive: true });
  const f = join(dir, "2026-01-01T00-00-00-000Z_test.jsonl");
  writeFileSync(f, [
    { type: "session", version: 3, id: "test", timestamp: "2026-01-01T00:00:00.000Z", cwd: join(home, "study") },
    { type: "message", id: "a1", parentId: null, timestamp: "2026-01-01T00:00:01.000Z", message: { role: "user", content: "teach me sets", timestamp: 1 } },
    { type: "message", id: "a2", parentId: "a1", timestamp: "2026-01-01T00:00:02.000Z", message: { role: "assistant", content: [{ type: "text", text: "ok" }], timestamp: 2 } },
  ].map(e => JSON.stringify(e)).join("\n") + "\n");
  const run = (o: object) => commands.get("sage-session").handler(JSON.stringify(o), ctx);
  await run({ action: "rename", path: f, name: "Sets, week 1" });
  expect(readFileSync(f, "utf8")).toContain('"name":"Sets, week 1"');
  const before = readdirSync(dir).length;
  await run({ action: "clone", path: f, name: "Sets, week 1 (copy)" });
  const files = readdirSync(dir);
  expect(files.length).toBe(before + 1);
  const copy = readFileSync(join(dir, files.find(x => !f.endsWith(x))!), "utf8");
  expect(copy).toContain("teach me sets");
  expect(copy).toContain("(copy)");
  await run({ action: "rename", path: join(home, "secret.jsonl"), name: "x" });
  expect(notes.at(-1)).toContain("not one of your sessions");
});

test("system prompts: an override replaces the built-in text; saving it empty restores the built-in", async () => {
  const { guiState, tutorPrompt } = await import("./sage.ts");
  const commands = new Map<string, any>(), widgets: Record<string, string[]> = {};
  guiState({ on: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c) } as any);
  const ctx = { mode: "rpc", ui: { setWidget: (k: string, l: string[]) => { widgets[k] = l; }, notify: () => {} } };
  const config = () => JSON.parse(widgets["sage-config"]![0]!);
  await commands.get("sage-state").handler("", ctx);
  expect(config().prompts.map((p: any) => p.name)).toEqual(expect.arrayContaining(["tutor", "grader", "judge", "guide", "visual"]));
  await commands.get("sage-prompt-save").handler("tutor\nYou are a pirate tutor.", ctx);
  expect(tutorPrompt()).toStartWith("You are a pirate tutor.");
  expect(config().prompts.find((p: any) => p.name === "tutor").custom).toBe(true);
  await commands.get("sage-prompt-save").handler("tutor\n", ctx);
  expect(tutorPrompt()).toContain("Every node starts with a real lesson");
  await commands.get("sage-settings-save").handler(JSON.stringify({ language: "Spanish" }), ctx);
  expect(config().settings.language).toBe("Spanish");
});

test("installed app: Pi installs packages with the app's Bun, unless you set your own npmCommand", async () => {
  const { useBundledBun } = await import("./sage.ts");
  const { writeFileSync } = await import("node:fs");
  const f = join(home, "bun-settings.json");
  writeFileSync(f, JSON.stringify({ theme: "dark" }));
  useBundledBun(f);
  expect(JSON.parse(readFileSync(f, "utf8"))).toEqual({ theme: "dark", npmCommand: ["bun"] });
  writeFileSync(f, JSON.stringify({ npmCommand: ["C:/Sage/sage.exe", "bun-cli", "--", "bun"] })); // the old sage.exe wrapper
  useBundledBun(f);
  expect(JSON.parse(readFileSync(f, "utf8")).npmCommand).toEqual(["bun"]);
  writeFileSync(f, JSON.stringify({ npmCommand: ["pnpm"] }));
  useBundledBun(f);
  expect(JSON.parse(readFileSync(f, "utf8")).npmCommand).toEqual(["pnpm"]);
});

test("builder: /build swaps the tutor for the builder prompt with real paths; themes load only when valid", async () => {
  const { builder, builderFeatures, builderPrompt, loadThemes } = await import("./builder.ts");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const commands = new Map<string, any>(), sent: string[] = [];
  let start: () => void = () => {};
  const actions: any[] = [];
  builderFeatures(home)({ on: (e: string, f: any) => { if (e === "session_start") start = f; }, registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => actions.push(m) } as any);
  const ctx = { ui: { notify: () => {} }, isIdle: () => true };
  await commands.get("build").handler("a dark green theme", ctx);
  expect(builder.on).toBe(true);
  expect(sent.at(-1)).toBe("a dark green theme");
  const p = builderPrompt({ study: join(home, "study"), themes: "T:/themes", docs: "D:/docs", bun: "bun" });
  expect(p).toContain("T:/themes/<id>.json");
  expect(p).toContain("D:/docs/extensions.md");
  expect(p).not.toContain("{themes}");
  await commands.get("build").handler("off", ctx);
  expect(builder.on).toBe(false);
  await commands.get("build").handler("", ctx); start(); // a new session teaches again
  expect(builder.on).toBe(false);
  // With no words of their own, the instruction goes to the tutor as a status line, not as the learner's message.
  expect(actions.at(-1)).toMatchObject({ customType: "sage-action", display: true, details: { label: "Builder mode" } });
  expect(sent).toEqual(["a dark green theme"]);
  const dir = join(home, "themes"); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "moss.json"), JSON.stringify({ id: "moss", label: "Moss", mode: "dark", tokens: { "--paper": "#101810", "bad key": "x", "--ink": 5 } }));
  writeFileSync(join(dir, "broken.json"), "{ nope");
  writeFileSync(join(dir, "nolabel.json"), JSON.stringify({ id: "x", tokens: {} }));
  expect(loadThemes(home)).toEqual([{ id: "user-moss", label: "Moss", mode: "dark", tokens: { "--paper": "#101810" } }]);
});

test("activity templates: each is drawn in the card or, for code, builds a page with a Submit even from malformed data", async () => {
  const { TEMPLATES, codePage } = await import("./templates.ts");
  const { INLINE_TEMPLATES } = await import("./practice.ts");
  expect([...INLINE_TEMPLATES, "code"].sort()).toEqual(Object.keys(TEMPLATES).sort()); // every template has a home
  for (const data of [{}, { starter: 5 }]) {
    const page = codePage(data as any, "T <b>");
    expect(page).toContain("function answer()");
    expect(page).toContain("Submit to Sage");
    expect(page).not.toContain("T <b>"); // titles are escaped
  }
});

test("skip: test out (pass = mastered and move on; fail = teach it) or just skip (not mastered)", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "skip-study");
  const tools = new Map<string, any>(), commands = new Map<string, any>(), sent: string[] = [], notes: string[] = [];
  activityTools(study, home, undefined, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content) } as any);
  let pick = "Prove it"; const typed: string[] = [];
  const ctx = { hasUI: true, isIdle: () => true, ui: { select: async (_t: string, o: string[]) => o.find(x => x.startsWith(pick)), editor: async () => typed.shift() ?? "", input: async () => "", setStatus: () => {}, notify: (m: string) => notes.push(m) } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  const load = () => lessonStore(study).load()!;
  lessonStore(study).save(lessonOf(["Debits", "Accruals", "Deferrals"]));
  // Test out of node 1 with no lesson first: the questions are allowed, silent, and passing masters it.
  await commands.get("skip").handler("1", ctx);
  expect(sent.at(-1)).toContain("TEST OUT");
  for (const k of ["a", "b", "c"]) { typed.push("has " + k); expect(await run("ask_question", { kind: "apply", question: k, expected: k })).toContain("Say nothing"); }
  const passed = await run("final_test", { action: "finish" });
  expect(passed).toContain("Test-out PASSED");
  expect(passed).toContain('Now on node 2: Accruals');
  expect(load().nodes[0]!.shortTermAt).toBeTruthy();
  // Fail a test-out on node 2: it stays open and gets taught.
  await commands.get("skip").handler("", ctx);
  for (const k of ["a", "b", "c"]) { typed.push("no idea"); await run("ask_question", { kind: "apply", question: k, expected: k }); }
  expect(await run("final_test", { action: "finish" })).toContain("teach the node");
  expect(load().nodes[1]!.shortTermAt).toBeUndefined();
  expect(load().current).toBe(1);
  // Just skip node 2: moves on, not mastered.
  pick = "Just skip";
  await commands.get("skip").handler("2", ctx);
  expect(sent.at(-1)).toContain("skipped node 2");
  expect(load().nodes[1]).toMatchObject({ done: true });
  expect(load().nodes[1]!.shortTermAt).toBeUndefined();
  expect(load().current).toBe(2);
  await commands.get("skip").handler("1", ctx);
  expect(notes.at(-1)).toContain("already done");
});

test("test-out quiz: one call, mixed types, pass needs the mark and a right open answer; skip_node works from chat at any time", async () => {
  const { activityTools, testOutPassed } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "testout-study");
  const tools = new Map<string, any>();
  activityTools(study, home, undefined, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, sendUserMessage: () => {} } as any);
  const typed: string[] = [], titles: string[] = [];
  let choose = (o: string[]) => o[0];
  const ctx = { hasUI: true, ui: { select: async (t: string, o: string[]) => { titles.push(t); return choose(o); }, editor: async (t: string) => { titles.push(t); return typed.shift() ?? ""; }, setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  const load = () => lessonStore(study).load()!;
  const quiz = [
    { type: "mcq", question: "Which is the limit?", options: ["4", "5"], correct: 0 },
    { type: "open", kind: "apply", question: "Find the limit at 3", expected: "9" },
    { type: "open", kind: "why", question: "Why can the value differ?", expected: "approach" },
    { type: "mcq", question: "One-sided?", options: ["yes", "no"], correct: 0 },
  ];
  lessonStore(study).save(lessonOf(["Limits", "Derivatives"]));
  // Not running yet: the tool refuses. The learner asks in chat mid-lesson: skip_node starts it, no lesson first.
  expect(await run("test_out", { questions: quiz })).toContain("No test-out is running");
  expect(await run("skip_node", { mode: "test_out" })).toContain("Call test_out now");
  // Multiple choice only can be guessed: refused before anything is asked.
  expect(await run("test_out", { questions: [quiz[0], quiz[3], quiz[0]] })).toContain("at least one open or blanks question");
  typed.push("has 9", "has approach");
  const passed = await run("test_out", { questions: quiz });
  expect(titles[0]).toBe("Test-out · 1 of 4\nWhich is the limit?");
  expect(passed).toContain("Test-out PASSED (4/4 right)");
  expect(passed).toContain("Now on node 2: Derivatives");
  expect(load().nodes[0]!.shortTermAt).toBeTruthy();
  // Right multiple choice but every open answer wrong: not passed, the node gets taught.
  await run("skip_node", { mode: "test_out", node: 2 });
  typed.push("no idea", "no idea");
  expect(await run("test_out", { questions: quiz })).toContain("Test-out NOT passed");
  expect(load().nodes[1]!.shortTermAt).toBeUndefined();
  // The rule itself: 4/5 is 80 % but with no right open answer it fails; with one it passes (normal = 80).
  const a = (activity: string, score: number) => ({ activity, score }) as any;
  expect(testOutPassed(load(), [a("mcq", 100), a("mcq", 100), a("mcq", 100), a("mcq", 100), a("apply", 0)]).passed).toBe(false);
  expect(testOutPassed(load(), [a("mcq", 100), a("mcq", 100), a("mcq", 100), a("apply", 90), a("why", 0)]).passed).toBe(true);
  // Skip from chat: moves on without mastery.
  expect(await run("skip_node", { mode: "skip", node: 2 })).toContain("skipped node 2");
  expect(load().nodes[1]).toMatchObject({ done: true });
});

test("test-out: answers the grader could not grade leave it undecided, not failed", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "testout-limit-study");
  const tools = new Map<string, any>();
  const limited = async () => { throw new Error("usage limit reached"); };
  activityTools(study, home, undefined, limited)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, sendUserMessage: () => {} } as any);
  const ctx = { hasUI: true, ui: { select: async (_t: string, o: string[]) => o[0], editor: async () => "an answer", setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  lessonStore(study).save(lessonOf(["Pronouns"]));
  await run("skip_node", { mode: "test_out" });
  const out = await run("test_out", { questions: [
    { type: "mcq", question: "Which?", options: ["le", "la"], correct: 0 },
    { type: "open", kind: "apply", question: "Reply", expected: "le" },
  ] });
  expect(out).toContain("NOT decided");
  expect(out).toContain("usage limit reached");
  const lesson = lessonStore(study).load()!;
  expect(lesson.test).toMatchObject({ out: true });
  expect(lesson.test!.done).toBeFalsy();
  expect(lesson.attempts.filter(a => a.final === lesson.test!.id)).toHaveLength(0);
});

test("verdicts: graded answers tell the app right / partly / wrong; tests stay silent", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "verdict-study");
  const tools = new Map<string, any>();
  activityTools(study, home, undefined, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const typed: string[] = [];
  let pick = "Dr Cash";
  const ctx = { hasUI: true, ui: { select: async () => pick, input: async () => "", editor: async () => typed.shift() ?? "", setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).details?.verdict;
  const lesson = lessonOf(["Entries"]); lesson.nodes[0]!.taughtAt = new Date().toISOString(); lessonStore(study).save(lesson);
  expect(await run("quiz", { question: "Cash sale?", options: ["Dr Cash", "Cr Cash"], correct: 0 })).toMatchObject({ right: true, label: "correct", score: 100 });
  pick = "Cr Cash";
  expect(await run("quiz", { question: "Cash sale again?", options: ["Dr Cash", "Cr Cash"], correct: 0 })).toMatchObject({ right: false, label: "wrong", why: "The answer was: Dr Cash" });
  typed.push("has debit cash");
  expect(await run("ask_question", { kind: "apply", question: "q", expected: "debit cash" })).toMatchObject({ right: true, score: 95 });
  typed.push("no clue");
  expect(await run("ask_question", { kind: "why", question: "q2", expected: "matching" })).toMatchObject({ right: false, label: "wrong", score: 40 });
  const l = lessonStore(study).load()!; l.test = { id: "t", node: 0, startedAt: new Date().toISOString() }; lessonStore(study).save(l);
  typed.push("has x");
  expect(await run("ask_question", { kind: "recall", question: "q3", expected: "x" })).toBeUndefined();
});

test("maps: one class per line, bare labels get quoted, the page holds the source as data", async () => {
  const { quoteLabels, planMermaid, mapPage } = await import("./lesson.ts");
  const plan = planMermaid({ ...lessonOf(["Debits & credits", "Accruals"]), current: 1 });
  expect(plan).not.toMatch(/class s\d+ \w+ now/);
  expect(plan).toContain("class s1 now");
  const withSubs = lessonOf(["Accruals"]); withSubs.nodes[0]!.subtopics = ["Accrued \"wages\"", "Deferred revenue"];
  expect(planMermaid(withSubs)).toContain("<span class='subs'>• Accrued 'wages'<br/>• Deferred revenue</span>");
  const q = quoteLabels('flowchart LR\n a[Cash (asset)] --> b["Equity"]\n c[Plain] --> d[[Sub]]\n e[Dr: Wages]');
  expect(q).toContain('a["Cash (asset)"]');
  expect(q).toContain('b["Equity"]');
  expect(q).toContain("c[Plain]");
  expect(q).toContain("d[[Sub]]");
  expect(q).toContain('e["Dr: Wages"]');
  const file = mapPage(join(home, "map-study"), { mode: "rpc", ui: { setWidget: () => {} } } as any, "m", "T", 'flowchart LR\n a["</script><b>"] --> b');
  const page = readFileSync(file, "utf8");
  expect(page).not.toContain("</script><b>"); // the source can't break out of its script
  expect(page).toContain("could not be drawn");
});

test("lesson settings can change mid-lesson; bad values are ignored; the tutor is told on its next turn", async () => {
  const { lessonFeatures, lessonStore, strictnessOf } = await import("./lesson.ts");
  const study = join(home, "settings-study");
  const commands = new Map<string, any>(), notes: string[] = [], told: any[] = [];
  lessonFeatures(study)({ on: () => {}, registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), sendMessage: (m: any, o: any) => told.push([m, o]) } as any);
  const ctx = { hasUI: true, ui: { notify: (m: string) => notes.push(m), setStatus: () => {} } };
  const lesson = { ...lessonOf(["A", "B"]), why: "Exam or test", mode: "cram" as const, budget: 120, strictness: "strict" as const };
  lesson.nodes[0]!.taughtAt = new Date().toISOString();
  lessonStore(study).save(lesson);
  const set = (p: object) => commands.get("sage-lesson-set").handler(JSON.stringify(p), ctx);
  await set({ strictness: "lenient", level: "Seen it, but shaky", budget: 180, exam: "Friday 9am, MCQ + journal entries", method: "ptasd", longTerm: true });
  const l = lessonStore(study).load()!;
  expect(strictnessOf(l)).toBe("lenient");
  expect(l).toMatchObject({ level: "Seen it, but shaky", budget: 180, minutes: "about 3 h", why: "Exam or test: Friday 9am, MCQ + journal entries", method: "ptasd", longTerm: true });
  expect(l.nodes[0]!.pretest).toBeTruthy(); // the node already taught normally is not sent back to a pretest
  expect(l.nodes[1]!.pretest).toBeUndefined();
  expect(told.at(-1)[1]).toEqual({ deliverAs: "nextTurn" });
  expect(told.at(-1)[0].content).toContain("mastery level → lenient");
  await set({ strictness: "extreme", level: "genius", budget: -5 });
  expect(notes.at(-1)).toBe("Nothing changed.");
});

test("a question typed into the reply is asked again with a tool, once per learner message", async () => {
  const { askWithTool, typedQuestion, ASK_WITH_TOOL } = await import("./activities.ts");
  const msg = (message: any) => ({ type: "message", message });
  const user = msg({ role: "user", content: "okay" });
  const reply = (text: string, extra: any[] = []) => msg({ role: "assistant", stopReason: "stop", content: [{ type: "text", text }, ...extra] });
  expect(typedQuestion([user, reply("Debits go left.\n\nDoes this plan look right?")])).toBe("Does this plan look right?");
  expect(typedQuestion([user, reply("Fill in these lines:\n\n```text\nDebit:  ______  $90\nCredit: ______  $90\n```")])).toContain("Debit:");
  expect(typedQuestion([user, reply("Is it FIFO? No: here it is LIFO.\n\nThe entry moves cost to expense.")])).toBeNull(); // a rhetorical question mid-teaching
  expect(typedQuestion([user, reply("Which one?", [{ type: "toolCall", id: "c", name: "choose", arguments: {} }])])).toBeNull(); // asked with a tool
  expect(typedQuestion([user, reply("Ready?"), { type: "custom_message", customType: ASK_WITH_TOOL }, reply("Ready?")])).toBeNull(); // once only
  expect(typedQuestion([user, msg({ role: "assistant", stopReason: "aborted", content: [{ type: "text", text: "Ready?" }] })])).toBeNull();
  const ctx = (branch: any[]) => ({ hasUI: true, sessionManager: { getBranch: () => branch } }) as any;
  const event = { type: "agent_before_settle", entries: [], continue: false, outcome: "completed" } as any;
  expect(askWithTool(event, ctx([user, reply("Ready?")]))).toMatchObject({ continue: true, entries: [{ customType: ASK_WITH_TOOL, display: false }] });
  expect(askWithTool({ ...event, outcome: "aborted" }, ctx([user, reply("Ready?")]))).toBeUndefined(); // the learner stopped it
});

test("a question left waiting (session switch, app closed) is found again, and its dialog gives way on abort", async () => {
  const { activityTools, waitingQuestion } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const msg = (message: any) => ({ type: "message", message });
  const ask = msg({ role: "assistant", content: [{ type: "text", text: "Try this." }, { type: "toolCall", id: "c1", name: "ask_question", arguments: { kind: "apply", question: "2+2?" } }] });
  const aborted = msg({ role: "toolResult", toolCallId: "c1", isError: true, content: [{ type: "text", text: "Operation aborted" }] });
  expect(waitingQuestion([msg({ role: "user", content: "hi" }), ask, aborted])).toEqual({ id: "c1", name: "ask_question", args: { kind: "apply", question: "2+2?" } });
  expect(waitingQuestion([ask, aborted, msg({ role: "assistant", content: [], stopReason: "aborted" })])?.name).toBe("ask_question"); // Pi's empty stopped reply
  expect(waitingQuestion([ask])?.name).toBe("ask_question"); // closed before any result was written
  expect(waitingQuestion([ask, msg({ role: "toolResult", toolCallId: "c1", content: [{ type: "text", text: "graded" }] })])).toBeNull(); // answered
  expect(waitingQuestion([ask, aborted, msg({ role: "user", content: "never mind" })])).toBeNull(); // the learner moved on
  expect(waitingQuestion([msg({ role: "assistant", content: [{ type: "toolCall", id: "c2", name: "read", arguments: {} }] })])).toBeNull();

  // The dialog never answers (Pi's editor takes no signal): stopping the turn must still end the tool.
  const study = join(home, "resume-study"), tools = new Map<string, any>();
  activityTools(study, home, async () => "", fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const lesson = lessonOf(["Sums"]); lesson.nodes[0]!.shortTermAt = new Date().toISOString(); lessonStore(study).save(lesson);
  const ctx = { hasUI: true, ui: { select: () => new Promise(() => {}), input: () => new Promise(() => {}), editor: () => new Promise(() => {}), setStatus: () => {}, notify: () => {} } };
  const stop = new AbortController();
  const run = tools.get("ask_question").execute("1", { kind: "apply", question: "2+2?", review_node: 1 }, stop.signal, undefined, ctx);
  stop.abort();
  await expect(run).rejects.toThrow("Operation aborted");
});

test("/sage-resume shows the waiting question at once (no model turn) and hands only the outcome to Sage", async () => {
  const { activityTools, waitingQuestion } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "resume-now"), commands = new Map<string, any>(), sent: any[] = [], shown: string[] = [];
  activityTools(study, home, async () => "", fakeGrader)({ registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), sendMessage: (m: any, o: any) => sent.push({ m, o }) } as any);
  const lesson = lessonOf(["Sums"]); lesson.nodes[0]!.shortTermAt = new Date().toISOString(); lessonStore(study).save(lesson);
  const args = { kind: "apply", question: "2+2?", expected: "4", review_node: 1 };
  const branch: any[] = [
    { type: "message", message: { role: "assistant", content: [{ type: "toolCall", id: "c1", name: "ask_question", arguments: args }] } },
    { type: "message", message: { role: "toolResult", toolCallId: "c1", isError: true, content: [{ type: "text", text: "Operation aborted" }] } },
  ];
  const ctx = { hasUI: true, isIdle: () => true, sessionManager: { getBranch: () => branch },
    ui: { editor: async (t: string) => { shown.push(t); return "it is 4"; }, select: async () => undefined, input: async () => "", setStatus: () => {}, notify: () => {} } };
  await commands.get("sage-resume").handler("", ctx);
  expect(shown[0]).toStartWith("2+2?");
  expect(sent).toHaveLength(1);
  expect(sent[0].o).toEqual({ triggerTurn: true });
  expect(sent[0].m.content).toContain("Independent grade: 95/100");
  // Answered once: the next visit asks nothing.
  branch.push({ type: "custom_message", customType: "sage-reask", content: sent[0].m.content, display: false });
  expect(waitingQuestion(branch)).toBeNull();
});

test("writing to Sage sets a re-asked question aside: no answer goes to the tutor and the card does not wait on", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "resume-aside"), commands = new Map<string, any>(), hooks = new Map<string, any>(), sent: any[] = [];
  activityTools(study, home, async () => "", fakeGrader)({ registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c),
    sendMessage: (m: any) => sent.push(m), on: (e: string, h: any) => hooks.set(e, h) } as any);
  const lesson = lessonOf(["Sums"]); lesson.nodes[0]!.shortTermAt = new Date().toISOString(); lessonStore(study).save(lesson);
  const branch: any[] = [
    { type: "message", message: { role: "assistant", content: [{ type: "toolCall", id: "c1", name: "ask_question", arguments: { kind: "apply", question: "2+2?", expected: "4", review_node: 1 } }] } },
    { type: "message", message: { role: "toolResult", toolCallId: "c1", isError: true, content: [{ type: "text", text: "Operation aborted" }] } },
  ];
  let opened!: () => void;
  const shown = new Promise<void>(r => (opened = r));
  const ctx = { hasUI: true, isIdle: () => true, sessionManager: { getBranch: () => branch },
    ui: { editor: () => { opened(); return new Promise(() => {}); }, select: async () => undefined, input: async () => "", setStatus: () => {}, notify: () => {} } };
  const resume = commands.get("sage-resume").handler("", ctx);
  await shown;
  hooks.get("input")({ type: "input", text: "give me a different question" });
  await resume;
  expect(sent).toHaveLength(0);
});

test("resources: make_resource saves markdown and flashcards (Anki file), checks before saving, and they are listed", async () => {
  const { resourceFeatures, listResources, endSheetTask } = await import("./resources.ts");
  const { lessonStore } = await import("./lesson.ts");
  const { existsSync, readFileSync, writeFileSync } = await import("node:fs");
  const study = join(home, "resource-study");
  const lesson = lessonOf(["Accruals", "Deferrals"]);
  lesson.attempts.push(att({ node: 0, question: "Record unpaid wages", answer: "debit cash", score: 30 }), att({ node: 0, question: "easy one", score: 100 }));
  lessonStore(study).save(lesson);
  const tools = new Map<string, any>(), commands = new Map<string, any>(), sent: string[] = [], shown: string[] = [];
  resourceFeatures(study)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content) } as any);
  const ctx = { hasUI: true, mode: "rpc", isIdle: () => true, ui: { notify: () => {}, setStatus: () => {}, setWidget: (k: string, l: string[]) => k === "sage-browser" && shown.push(JSON.parse(l[0]!).file) } };
  await commands.get("sage-braindump").handler("", ctx); // runs in the lesson: a status line, the instruction for the tutor
  expect(sent).toHaveLength(1); expect(sent[0]).toContain("brain_dump");
  const md = await tools.get("make_resource").execute("1", { type: "guide", title: "Accruals study guide", markdown: "# Accruals\n- rule" }, undefined, undefined, ctx);
  expect(md.content[0].text).toContain("Study guide · Accruals.html"); // shown as a page; named "<Kind> · <topic>", the kind's own name in the title dropped
  await tools.get("make_resource").execute("2", { type: "flashcards", title: "Accrual cards", cards: [{ front: "Accrued expense?", back: "Owed,\tnot paid" }] }, undefined, undefined, ctx);
  expect(readFileSync(join(study, "resources", "calc", "Flashcards · Accrual cards.tsv"), "utf8")).toBe("Accrued expense?\tOwed, not paid\n");
  expect(existsSync(join(study, "resources", "calc", "Flashcards · Accrual cards.html"))).toBe(true);
  expect(shown.map(f => f.split(/[\\/]/).pop())).toEqual(["Study guide · Accruals.html", "Flashcards · Accrual cards.html"]);
  expect(listResources(study, lesson).map(r => r.name).sort()).toEqual(["Flashcards · Accrual cards", "Study guide · Accruals"]); // filed under the lesson by itself
  expect(readFileSync(join(study, "resources", "calc", "Study guide · Accruals.md"), "utf8")).toMatch(/Made by Sage on \d{4}-\d\d-\d\d\. Lines that start “You wrote” are your own words/);
  // A recall drill goes through the same tool.
  await tools.get("make_resource").execute("5", { type: "recall", title: "Accrual recall", drill: { prompt: "Write all you know.", points: [{ point: "Accrued wages are a liability", keys: ["liability"], questions: [{ q: "Where do unpaid wages go?", a: "A liability" }] }] } }, undefined, undefined, ctx);
  expect(readFileSync(join(study, "resources", "calc", "Recall drill · Accrual recall.html"), "utf8")).toContain("Check what I remembered");
  // Sage checks before it saves: Markdown for a poster kind, a bad poster and a guide that skips plan subtopics go back to the maker.
  const run = (a: any) => tools.get("make_resource").execute("c", a, undefined, undefined, ctx).then((r: any) => r.content[0].text as string);
  expect(await run({ type: "cheatsheet", title: "Calc" })).toContain("`poster`"); // nothing given: its usual form is named
  expect(await run({ type: "cheatsheet", title: "Calc notes", markdown: "# Calc\n\nAll the rules." })).toContain("Saved it"); // the maker may choose a document (goals, not means)
  expect(await run({ type: "cheatsheet", title: "Calc", poster: {} })).toContain("Not saved. Fix these and call make_resource again:");
  const deep = lessonOf(["Limits"]); deep.nodes[0]!.subtopics = ["epsilon-delta proofs"]; lessonStore(study).save(deep);
  expect(await run({ type: "guide", title: "Limits", markdown: "# Limits\n## Intro\nbasics", whole_lesson: true })).toContain("epsilon-delta proofs");
  expect(existsSync(join(study, "resources", "calc", "Cheat sheet · Calc.html"))).toBe(false);
  lessonStore(study).save(lesson);
  // The lesson's end: the cheat sheet is asked for once, with the learner's own words to quote; not again once saved.
  const task = endSheetTask(study, lesson);
  expect(task).toContain('title "Calc"'); expect(task).toContain("`poster`"); expect(task).toContain('they wrote: "debit cash"');
  writeFileSync(join(study, "resources", "calc", "Cheat sheet · Calc.html"), "<p>x</p>");
  expect(endSheetTask(study, lesson)).toBe("");
  expect((await run({ type: "flashcards", title: "x" }))).toContain("need `cards`");
});
test("makeTask: the maker's brief carries the rules, the recipe, the plan with subtopics, the misses and the options", async () => {
  const { makeTask } = await import("./resources.ts");
  const { lessonStore } = await import("./lesson.ts");
  const { MAKER_RULES, RECIPES, POSTER_GUIDE } = await import("./resource-prompts.ts");
  const study = join(home, "task-study");
  const lesson = lessonOf(["Accruals"]); lesson.nodes[0]!.subtopics = ["adjusting entries"]; lesson.target = "Journal entries";
  lesson.attempts.push(att({ node: 0, question: "Record unpaid wages", answer: "debit cash", score: 30 }));
  lessonStore(study).save(lesson);
  const poster = makeTask(study, { type: "cheatsheet", pdf: true, length: "short" });
  expect(poster).not.toContain(MAKER_RULES); // the rules live in the make tab's own prompt, so they survive a restart
  for (const part of ["poster guide in your instructions", RECIPES.cheatsheet, "Make: Cheat sheet, on the lesson \"Calc\"", "[adjusting entries]", "Journal entries", 'they wrote: "debit cash"', "pdf: true", "about half the usual length", "Source files are in"]) expect(poster).toContain(part);
  expect(poster).toContain('type "cheatsheet"'); expect(poster).toContain("`poster`");
  const plain = makeTask(study, { type: "guide", focus: "node 1" });
  expect(plain).toContain("Make: Study guide, on node 1"); expect(plain).not.toContain(POSTER_GUIDE); expect(plain).toContain(RECIPES.guide);
  expect(makeTask(study, { type: "other", focus: "a T-account drill" })).toContain("Make what the learner asked for: a T-account drill");
});
test("resource names: <Kind> · <topic>, no lesson name, no repeats, cut at a word", async () => {
  const { resourceName } = await import("./resources.ts");
  expect(resourceName("cheatsheet", "Bank reconciliation cheat sheet")).toBe("Cheat sheet · Bank reconciliation");
  expect(resourceName("formulas", "")).toBe("Formula sheet");
  expect(resourceName("other", "a T-account drill")).toBe("a T-account drill");
  expect(resourceName("glossary", "Adjusting entries and the matching principle for the year end close and more")).toBe("Glossary · Adjusting entries and the matching principle for the year…");
});
test("PDF: the print page carries the Markdown safely and keeps maths out of Markdown's way", async () => {
  const { printPage, findChromium } = await import("./resources.ts");
  const page = printPage("A <b> sheet", "# Sheet\n> [!IMPORTANT]\n> $a_1 * b_2$ and </script>");
  expect(page).toContain("<title>A &lt;b> sheet</title>");
  expect(page).not.toContain("</script>\"");               // the Markdown cannot close the page's script
  expect(page).toContain('class="c-label"');                 // callouts print as a labelled, coloured box
  expect(page).toContain("<mark>");                          // ==highlight== prints highlighted
  expect(page).toContain("katex.renderToString");
  if (process.platform === "win32") expect(findChromium()).toMatch(/msedge\.exe|chrome\.exe/i); // Edge ships with Windows
});
/** Runs a print page's script with a stand-in DOM: Markdown passes through as is, maths is recorded. */
function runPrint(script: string) {
  const doc = { innerHTML: "", style: {}, classList: { add() {} }, querySelectorAll: () => [], querySelector: () => null }, typeset: [string, boolean][] = [];
  const el = () => ({ setAttribute() {}, append() {}, children: [], dataset: {} });
  new Function("document", "marked", "katex", "window", script)({ getElementById: () => doc, createElement: el, documentElement: { dataset: {} }, body: { append() {} } },
    { parse: (s: string) => s }, { renderToString: (s: string, o: { displayMode: boolean }) => (typeset.push([s, o.displayMode]), "[M]") }, {});
  return { doc, typeset };
}
test("designed page: layout blocks wrap their content, fenced code keeps its ::: lines, the theme is chosen", async () => {
  const { printPage, checkDraft } = await import("./resources.ts");
  const page = printPage("T", "# T\n::: cards Key terms\n### A\none\n:::\n```\n::: cards\n```", undefined, "obsidian");
  expect(page).toContain('<html data-theme="obsidian">');
  const { doc } = runPrint(page.slice(page.lastIndexOf("<script>") + 8, page.lastIndexOf("</script>")));
  expect(doc.innerHTML).toContain('<section class="blk cards"><div class="blk-t">Key terms</div>### A\none</section>');
  expect(doc.innerHTML).toContain("```\n::: cards\n```");
  expect(printPage("T", "x", undefined, "nope")).toContain('data-theme="sage"');
  expect(checkDraft("## Power rule\nd/dx x^n\n::: cards\n### a\n", { subtopics: ["power rule", "chain rule"] })).toEqual([
    "These plan subtopics are missing: chain rule. Teach each one.", "1 layout blocks open but 0 close: end each with a line \":::\"."]);
  expect(checkDraft("## A\n::: key\nx\n:::\n## B\n### C\ntext\n## D\nz")).toEqual(["Empty sections: ## B."]);
  // The document layout: numbered sections and a contents box; a page with its own script (slides) does not get it.
  expect(page).toContain(".toc{"); expect(page).toContain('doc.querySelectorAll(":scope>h2")');
  expect(printPage("S", "# S", { css: "", script: "" })).not.toContain(':scope>h2');
});
test("PDF: maths in every form the chat accepts is typeset; prices and code stay text", async () => {
  const { printPage } = await import("./resources.ts");
  const page = printPage("T", "Cost $500 and $200.\n$x^2$,\\(a_1\\), \\[\\int f\\], $$E=mc^2$$, $\\ce{H2O}$, `$a_b$`\n```\n$c_d$\n```");
  const script = page.slice(page.lastIndexOf("<script>") + 8, page.lastIndexOf("</script>"));
  const { doc, typeset } = runPrint(script);
  expect(typeset).toEqual([["x^2", false], ["a_1", false], ["\\int f", true], ["E=mc^2", true], ["\\ce{H2O}", false]]);
  expect(doc.innerHTML).toContain("Cost $500 and $200.");
  expect(doc.innerHTML).toContain("`$a_b$`");
  expect(doc.innerHTML).toContain("```\n$c_d$\n```");
});
test("run: TypeScript always runs on Sage's own Bun, in the study folder, with exit code and errors", async () => {
  const { runTool } = await import("./tools.ts");
  const study = join(home, "run-study"); mkdirSync(study, { recursive: true });
  const run = async (code: string, timeout?: number) => {
    const [result] = (await runTool(study).execute("1", { language: "ts", code, timeout }, undefined, undefined, {} as any)).content;
    if (result?.type !== "text") throw new Error("Expected a text result from the run tool");
    return result.text;
  };
  expect(await run("console.log(6 * 7, process.cwd())")).toBe(`Exit code 0.\n42 ${study}`);
  expect(await run("console.error('bad'); process.exit(3)")).toBe("Exit code 3.\nstderr:\nbad");
  expect(await run("await Bun.sleep(5000)", 1)).toMatch(/^Stopped \(timed out\)/);
});
test("/map all: every lesson as its own box of nodes, ids kept apart, mastery colours shared", async () => {
  const { allMermaid } = await import("./lesson.ts");
  const m = allMermaid([lessonOf(["Gerund", "class names"]), { ...lessonOf(["Limits"]), topic: "Calc 2" }]);
  expect(m).toContain('subgraph L0["Calc"]'); expect(m).toContain('subgraph L1["Calc 2"]');
  expect(m).toContain("l0s0 --> l0s1"); expect(m).toContain('l0s1("○ 2. class names")'); // a title with "class " stays a node
  expect(m.match(/classDef new/g)).toHaveLength(1);
});
test("web: sign-in, account, payment and local pages need the learner's OK; page text drops scripts and tags", async () => {
  const { sensitive, pageText } = await import("./tools.ts");
  const why = (u: string) => sensitive(new URL(u));
  for (const u of ["https://en.wikipedia.org/wiki/Entropy", "https://fdic.gov/", "https://example.com/authors/smith", "https://khanacademy.org/math?lang=en"]) expect(why(u)).toBe("");
  for (const u of ["http://localhost:3000/", "http://192.168.1.4/", "http://[::1]/", "https://user:pw@example.com/", "https://example.com/login", "https://shop.com/checkout?x=1", "https://x.com/a?api_key=1"]) expect(why(u)).not.toBe("");
  expect(pageText("<html><head><title>t</title></head><body><script>x()</script><p>a &amp; b</p><p>c</p></body></html>")).toBe("a & b\nc");
});

test("whiteboard: a bad script is cut to what can be drawn; a broken one gets one retry; the board is cached", async () => {
  const { checkBoard, boardFeatures } = await import("./board.ts");
  const { board, errors } = checkBoard({ title: "Slope", scenes: [
    { heading: "Rise over run", layout: "flow", elements: [
      { id: "a", type: "box", text: "rise", color: "blue" }, { id: "b", type: "box", text: "run" },
      { id: "c", type: "arrow", from: "a", to: "zz" }, { id: "a", type: "text", text: "dup" }, { id: "m", type: "math", tex: "$m = \\frac{\\Delta y}{\\Delta x}$" }],
      steps: [{ say: "Slope is rise over run.", show: ["a", "nope"], point: "a" }, { say: "" }] },
    { heading: "empty", elements: [], steps: [] }] });
  expect(board.scenes).toHaveLength(1);
  expect(board.scenes[0]!.elements.map(e => e.id)).toEqual(["a", "b", "m"]); // bad arrow and duplicate id dropped
  expect(board.scenes[0]!.elements[2]!.tex).toBe("m = \\frac{\\Delta y}{\\Delta x}");
  expect(board.scenes[0]!.steps).toEqual([{ say: "Slope is rise over run.", show: ["a"], mark: [], point: "a" }]);
  expect(errors.length).toBeGreaterThan(0);
  expect(() => checkBoard({ scenes: [] })).toThrow();
  // Graphs keep only curves that compile; tables are capped.
  const rich = checkBoard({ scenes: [{ heading: "h", layout: "rows", elements: [
    { id: "g", type: "graph", curves: [{ fx: "x^2-1", label: "f" }, { fx: "rm -rf" }], x: [-2, 2], points: [{ x: 1, y: 0, label: "root" }, { x: "a", y: 1 }] },
    { id: "t", type: "table", head: ["x", "f(x)"], rows: [[0, -1], [1, 0]] },
  ], steps: [{ say: "Look.", show: ["g", "t"] }] }] });
  const [g, t] = rich.board.scenes[0]!.elements;
  expect(g!.curves).toEqual([{ fx: "x^2-1", label: "f" }]);
  expect(g!.points).toEqual([{ x: 1, y: 0, label: "root" }]);
  expect(rich.errors.join()).toContain("not a formula in x");
  expect(t!.rows).toEqual([["0", "-1"], ["1", "0"]]);
  // Clipart and pictures: an icon must be an emoji; an image not found on Commons leaves the board and its steps.
  const { resolveImages } = await import("./board.ts");
  const pics = checkBoard({ scenes: [{ heading: "Cells", layout: "hub", elements: [
    { id: "i", type: "icon", icon: "tree" }, { id: "w", type: "icon", icon: "🧫" },
    { id: "p", type: "image", query: "plant cell", drawing: true }, { id: "q", type: "image", query: "nothing here" }, { id: "r", type: "arrow", from: "i", to: "q" },
  ], steps: [{ say: "Look.", show: ["i", "p", "q", "r"], point: "q", mark: ["q"] }] }] });
  // Icons are names from the bundled set: a near name resolves, an emoji falls back to a circle and is reported; emoji never reach labels.
  expect(pics.errors.join()).toContain("icon w");
  expect(pics.board.scenes[0]!.elements.slice(0, 2).map(e => e.icon)).toEqual(["trees", "circle"]);
  expect(checkBoard({ scenes: [{ heading: "h🌲", layout: "flow", elements: [{ id: "b", type: "box", text: "Forest 🌲" }], steps: [{ say: "Look.", show: ["b"] }] }] }).board.scenes[0]!.elements[0]!.text).toBe("Forest");
  expect(pics.board.scenes[0]!.layout).toBe("hub");
  const asked: [string, boolean | undefined][] = [];
  const found = await resolveImages(pics.board, async (q, _s, _f, drawing) => { asked.push([q, drawing]); return q === "plant cell" ? { url: "https://upload.wikimedia.org/a.svg", page: "", title: "Cell", credit: "A", license: "CC0", width: 1, height: 1 } : null; });
  expect(asked).toEqual([["plant cell", true], ["nothing here", undefined]]);
  expect(found.scenes[0]!.elements.map(e => e.id)).toEqual(["i", "w", "p"]);
  expect(found.scenes[0]!.elements[2]!.src).toBe("https://upload.wikimedia.org/a.svg");
  expect(found.scenes[0]!.steps[0]).toEqual({ say: "Look.", show: ["i", "p"], mark: [], point: undefined });

  const study = join(home, "study"), widgets: string[] = [], tasks: string[] = [];
  const replies = ["Sorry, here it is: not json", JSON.stringify({ title: "T", scenes: [{ heading: "H", layout: "rows", elements: [{ id: "x", type: "text", text: "key" }], steps: [{ say: "Look here.", show: ["x"], point: "x" }] }] })];
  const cmds: Record<string, any> = {}, sent: any[] = [];
  boardFeatures(study, "", async (_c, task) => { tasks.push(task); return replies.shift()!; }, async (_c, task) => `Answer to: ${task.split("Learner asks: ")[1]}`)
    ({ registerCommand: (n: string, c: any) => (cmds[n] = c), sendMessage: (m: any, o: any) => sent.push([m, o]) } as any);
  const cmd = cmds["sage-board"];
  const ctx = { ui: { setWidget: (_k: string, l: string[]) => widgets.push(l[0]!) } };
  await cmd.handler(JSON.stringify({ id: "r1", text: "Slope is rise over run." }), ctx);
  for (let i = 0; i < 50 && !widgets.length; i++) await Bun.sleep(5);
  expect(tasks).toHaveLength(2);
  expect(tasks[1]).toContain("could not be used");
  expect(JSON.parse(widgets[0]!)).toMatchObject({ id: "r1", board: { title: "T" } });
  await cmd.handler(JSON.stringify({ id: "r2", text: "Slope is rise over run." }), ctx);
  expect(tasks).toHaveLength(2); // the same reply: from the cache, no model call
  expect(JSON.parse(widgets[1]!)).toMatchObject({ id: "r2", board: { title: "T" } });

  // A question under the board: answered through its own widget; the tutor gets the pair with the next message.
  await cmds["sage-board-ask"].handler(JSON.stringify({ id: "b1", q: "  ", text: "x" }), ctx);
  await cmds["sage-board-ask"].handler(JSON.stringify({ id: "b1", q: "why rise?", text: "Slope is rise over run.", at: "Look here." }), ctx);
  for (let i = 0; i < 50 && widgets.length < 3; i++) await Bun.sleep(5);
  expect(widgets).toHaveLength(3); // the empty question was ignored
  expect(JSON.parse(widgets[2]!)).toEqual({ id: "b1", a: "Answer to: why rise?", error: false });
  expect(sent[0][0]).toMatchObject({ customType: "sage-board-ask", display: false });
  expect(sent[0][1]).toEqual({ deliverAs: "nextTurn" });
});

test("logins are Sage's own: never Pi's file; logins an earlier Sage moved away come back once", async () => {
  const { restoreLogins, authFile } = await import("./sage.ts");
  const { mkdirSync, writeFileSync, readFileSync, existsSync } = await import("node:fs");
  expect(authFile).toBe(join(home, "agent", "auth.json"));
  const dir = join(home, "restore"), file = join(dir, "auth.json");
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.moved`, "old");
  restoreLogins(file);
  expect(readFileSync(file, "utf8")).toBe("old");
  expect(existsSync(`${file}.moved`)).toBe(false);
  writeFileSync(file, "new"); writeFileSync(`${file}.moved`, "old");
  restoreLogins(file); // a current login file wins
  expect(readFileSync(file, "utf8")).toBe("new");
});

test("extension provider accounts: sign-in prompts, saved credentials, and sign-out update the app", async () => {
  const { accountFeatures, AUTH_TITLE } = await import("./accounts.ts");
  const cmds: Record<string, any> = {}, widgets: any[] = [], asked: string[] = [];
  let saved: any = null;
  const provider = { id: "acme", name: "Acme AI", auth: { apiKey: { name: "Acme key", login: async () => ({}) } } };
  const modelRuntime: any = {
    getProviders: () => [provider], getProvider: (id: string) => id === "acme" ? provider : undefined,
    listCredentials: async () => saved ? [{ providerId: "acme", type: "api_key" }] : [], hasConfiguredAuth: (id: string) => id === "acme" && !!saved,
    login: async (_id: string, type: string, i: any) => {
      i.notify({ type: "progress", message: "Checking the key…" });
      const region = await i.prompt({ type: "select", message: "Region", options: [{ id: "eu", label: "Europe" }, { id: "us", label: "USA" }] });
      saved = { type, key: await i.prompt({ type: "secret", message: "API key" }), region };
      return saved;
    },
    logout: async (id: string) => { expect(id).toBe("acme"); saved = null; },
    refresh: async () => ({}), getAvailable: async () => [{ id: "m1", provider: "acme" }],
  };
  const set: any[] = [];
  accountFeatures(() => ({ modelRuntime, settingsManager: { getOrCreateDeviceId: () => "dev" } }))({ on: () => {}, registerCommand: (n: string, c: any) => (cmds[n] = c), setModel: async (m: any) => set.push(m) } as any);
  // Pi 1.8 reports a placeholder model, not undefined, before any model is chosen.
  const ctx = { mode: "rpc", hasUI: true, model: { id: "unknown", provider: "unknown" }, ui: { setWidget: (_k: string, l: string[]) => widgets.push(JSON.parse(l[0]!)), notify: () => {},
    select: async (t: string, o: string[]) => { asked.push(t); return o[1]; }, input: async (t: string) => { asked.push(t); return "typed"; } } };
  await cmds["sage-login"].handler(JSON.stringify({ provider: "acme", type: "api_key", key: "sk-secret" }), ctx);
  expect(saved).toEqual({ type: "api_key", key: "sk-secret", region: "us" });
  expect(asked).toEqual([`${AUTH_TITLE}Acme AI: Region`]); // the key never showed in a dialog
  expect(widgets.some(w => w.busy === "acme" && w.step.text === "Checking the key…")).toBe(true);
  expect(widgets.at(-1)).toMatchObject({ busy: "", providers: [{ id: "acme", key: true, saved: "api_key", ready: true }] });
  expect(set).toEqual([{ id: "m1", provider: "acme" }]); // no usable model yet: the new provider's model is picked
  await cmds["sage-logout"].handler("acme", ctx);
  expect(widgets.at(-1)).toMatchObject({ providers: [{ id: "acme", key: true, saved: "", ready: false }] });
});
test("answers: pasted or drawn images are saved as files the grader can read", async () => {
  const { saveImages, answerImages } = await import("./activities.ts");
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
  const out = saveImages(join(home, "img-study"), `x = 4\n\nScratch work:\n2x = 8\n\n[image: data:image/png;base64,${png}]`)!;
  const file = out.match(/\[attached file: ([^\]]+\.png)\]/)?.[1];
  expect(file && readFileSync(file).toString("base64")).toBe(png);
  expect(out).toContain("Scratch work:\n2x = 8");
  expect(out).not.toContain("base64");
  expect(answerImages(out)).toEqual([{ type: "image", data: png, mimeType: "image/png" }]); // the grader and tutor see it
});

test("each session has its own sources folder", async () => {
  const { setSourcesSession, sourcesDir } = await import("./lesson.ts");
  const study = join(home, "study");
  setSourcesSession("abc-123");
  const a = sourcesDir(study);
  setSourcesSession("../evil");
  expect(a).toBe(join(home, "sources", "abc-123"));
  expect(sourcesDir(study)).toBe(join(home, "sources", "evil")); // no path walking out of sources/
  setSourcesSession("");
});

test("found sources: only real http(s) links, once per folder when automatic, saved for the panel", async () => {
  const { findSources, parseFound, readFound, dropFound } = await import("./sources.ts");
  const { setSourcesSession } = await import("./lesson.ts");
  expect(parseFound("no json")).toBeUndefined();
  expect(parseFound(JSON.stringify({ sources: [
    { title: "Photosynthesis", url: "https://openstax.org/books/biology/photosynthesis", why: "Textbook chapter." },
    { title: "Again", url: "https://openstax.org/books/biology/photosynthesis" },
    { title: "Local", url: "http://localhost:3000/x" }, { title: "File", url: "file:///c:/x.pdf" }, { title: "Bad", url: "not a url" },
  ] }))).toEqual([{ title: "Photosynthesis", url: "https://openstax.org/books/biology/photosynthesis", why: "Textbook chapter." }]);
  const study = join(home, "found-study");
  setSourcesSession("found-1");
  let calls = 0;
  const ask = async () => { calls++; return JSON.stringify({ sources: [{ title: "Khan", url: "https://www.khanacademy.org/photosynthesis", why: "Videos." }] }); };
  expect(await findSources(study, "Photosynthesis", ask, true)).toBe("");
  expect(findSources(study, "Photosynthesis", ask, true)).toBeUndefined(); // automatic: once per folder
  expect(calls).toBe(1);
  expect(readFound(study).map(f => f.title)).toEqual(["Khan"]);
  dropFound(study, ["https://www.khanacademy.org/photosynthesis"]);
  expect(readFound(study)).toEqual([]);
  expect(await findSources(study, "Photosynthesis", async () => { throw new Error("offline"); })).toBe("offline"); // by hand: says why
  // The search box's menus: what to look for and how hard; the finder gets them in its instructions.
  const { findSystem, saveSource, saveWebSource } = await import("./sources.ts");
  let told = "";
  await findSources(study, "Photosynthesis", async system => { told = system; return '{"sources":[]}'; }, false, Date.now(), findSystem("papers", true));
  expect(told).toContain("past exam papers"); expect(told).toContain("fetch_content");
  // Copied text and web pages never replace a source with the same name.
  expect(saveSource(study, "notes", ".md", "a")).toBe("notes.md");
  expect(saveSource(study, "notes", ".md", "b")).toBe("notes (2).md");
  await expect(saveWebSource(study, new URL("https://youtu.be/abc"), "")).rejects.toThrow("Copied text");
  setSourcesSession("");
});

test("an unstarted chat's sources wait in a shared folder and move into the session when it starts", async () => {
  const { setSourcesSession, sourcesDir, startSources } = await import("./lesson.ts");
  const { existsSync, mkdirSync, readFileSync, writeFileSync } = await import("node:fs");
  const study = join(home, "unstarted-study");
  setSourcesSession("new-1", [], false);
  expect(sourcesDir(study)).toBe(join(home, "sources", "_new"));
  mkdirSync(join(sourcesDir(study), ".guides"), { recursive: true });
  writeFileSync(join(sourcesDir(study), "notes.md"), "photosynthesis");
  writeFileSync(join(sourcesDir(study), ".guides", "notes.md.json"), "{}");
  setSourcesSession("new-2", [], false); // a restart or another new chat still sees them
  expect(existsSync(join(sourcesDir(study), "notes.md"))).toBe(true);
  startSources(study);
  expect(sourcesDir(study)).toBe(join(home, "sources", "new-2"));
  expect(readFileSync(join(sourcesDir(study), "notes.md"), "utf8")).toBe("photosynthesis");
  expect(existsSync(join(sourcesDir(study), ".guides", "notes.md.json"))).toBe(true);
  expect(existsSync(join(home, "sources", "_new"))).toBe(false);
  // Into a folder that already has files: both kept.
  setSourcesSession("new-3", [], false);
  mkdirSync(sourcesDir(study), { recursive: true }); writeFileSync(join(sourcesDir(study), "a.md"), "a");
  mkdirSync(join(home, "sources", "new-3"), { recursive: true }); writeFileSync(join(home, "sources", "new-3", "b.md"), "b");
  startSources(study);
  expect(existsSync(join(sourcesDir(study), "a.md")) && existsSync(join(sourcesDir(study), "b.md"))).toBe(true);
  setSourcesSession("");
});

test("tutor settings keep only valid per-role models", async () => {
  const { cleanSettings } = await import("./learner.ts");
  const s = cleanSettings({ maker: "helper", models: { helper: "anthropic/claude-haiku-5-5", grader: "not a model", other: "x/y" } });
  expect(s.models).toEqual({ helper: "anthropic/claude-haiku-5-5" });
  expect("maker" in s).toBe(false); // the old maker setting is gone
});

test("source guides: one helper call per text source, saved once, unreadable replies ignored", async () => {
  const { ensureGuides, readGuides, parseGuide } = await import("./sources.ts");
  const { sourcesDir } = await import("./lesson.ts");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const study = join(home, "guide-study");
  mkdirSync(sourcesDir(study), { recursive: true });
  writeFileSync(join(sourcesDir(study), "notes.md"), "# Limits\nA limit is the value a function approaches.");
  writeFileSync(join(sourcesDir(study), "photo.png"), "x");
  expect(parseGuide("not json")).toBeUndefined();
  let calls = 0, done = 0;
  const ask = async () => { calls++; return '{"summary":"Covers limits.","topics":["Limits"],"questions":["What is a limit?"]}'; };
  ensureGuides(study, ["notes.md", "photo.png"], ask, () => done++);
  ensureGuides(study, ["notes.md"], ask, () => done++); // already building: no second call
  await Bun.sleep(20);
  expect(calls).toBe(1); expect(done).toBe(1);
  expect(readGuides(study, ["notes.md", "photo.png"])).toEqual({ "notes.md": { summary: "Covers limits.", topics: ["Limits"], questions: ["What is a limit?"] } });
  ensureGuides(study, ["notes.md"], ask, () => done++); // saved: never again
  await Bun.sleep(5);
  expect(calls).toBe(1);
});

test("source guides stay with their source after a course switch", async () => {
  const { ensureGuides, readGuides, readingGuides } = await import("./sources.ts");
  const { sessionKey, setSourcesSession, sourcesDir } = await import("./lesson.ts");
  const study = join(mkdtempSync(join(home, "guide-switch-")), "study"), previous = sessionKey();
  try {
    const add = (id: string) => {
      setSourcesSession(id);
      mkdirSync(sourcesDir(study), { recursive: true });
      writeFileSync(join(sourcesDir(study), "notes.md"), id);
    };
    add("course-a");
    const reply = Promise.withResolvers<string>();
    let redraws = 0;
    ensureGuides(study, ["notes.md"], () => reply.promise, () => redraws++);
    add("course-b");
    reply.resolve('{"summary":"Course A"}');
    await reply.promise;
    await Bun.sleep(0);
    expect(readGuides(study, ["notes.md"])).toEqual({});
    expect(redraws).toBe(0);
    setSourcesSession("course-a");
    expect(readingGuides(study, ["notes.md"])).toEqual([]);
    expect(readGuides(study, ["notes.md"])["notes.md"]?.summary).toBe("Course A");
  } finally { setSourcesSession(previous); }
});

test("same-named attachments retain separate contents and guides", async () => {
  const { lessonFeatures, listSources, sourcesDir } = await import("./lesson.ts");
  const { ensureGuides, readGuides } = await import("./sources.ts");
  const dir = mkdtempSync(join(home, "source-collision-")), study = join(dir, "study");
  const commands = new Map<string, { handler: (args: string, ctx: unknown) => Promise<void> }>();
  lessonFeatures(study)({ on() {}, registerTool() {}, registerCommand: (name: string, cmd: never) => commands.set(name, cmd) } as never);
  for (const week of ["one", "two"]) {
    const folder = join(dir, week);
    mkdirSync(folder);
    const file = join(folder, "notes.md");
    writeFileSync(file, week);
    await commands.get("add-source")!.handler(file, { ui: { notify() {} } });
  }
  const files = listSources(study);
  expect(files.sort()).toEqual(["notes (2).md", "notes.md"]);
  expect(files.map(f => readFileSync(join(sourcesDir(study), f), "utf8"))).toEqual(["two", "one"]);
  await new Promise<void>(resolve => {
    let remaining = files.length;
    ensureGuides(study, files, async (_prompt, input) => JSON.stringify({ summary: input.split("\n\n").at(-1) }), () => { if (--remaining === 0) resolve(); });
  });
  expect(readGuides(study, files)["notes.md"]?.summary).toBe("one");
  expect(readGuides(study, files)["notes (2).md"]?.summary).toBe("two");
});

test("source guides: a failed guide stops saying reading, redraws once, and waits before trying again", async () => {
  const { ensureGuides, readingGuides, GUIDE_RETRY_MS } = await import("./sources.ts");
  const { sourcesDir } = await import("./lesson.ts");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const study = join(home, "guide-fail-study");
  mkdirSync(sourcesDir(study), { recursive: true });
  const f = "unguided.md"; // the sources folder is shared with the test above, which saved a guide for notes.md
  writeFileSync(join(sourcesDir(study), f), "# Limits");
  let calls = 0, done = 0;
  const fail = async () => { calls++; throw new Error("No API key found for the selected model."); };
  ensureGuides(study, [f], fail, () => done++);
  expect(readingGuides(study, [f])).toEqual([f]);
  await Bun.sleep(20);
  expect(readingGuides(study, [f])).toEqual([]);
  expect(done).toBe(1); // the panel redraws without "reading…"
  ensureGuides(study, [f], fail, () => done++); // the redraw calls again: no retry loop
  await Bun.sleep(5);
  expect(calls).toBe(1);
  ensureGuides(study, [f], fail, () => done++, Date.now() + GUIDE_RETRY_MS + 1); // after the wait it tries again
  await Bun.sleep(20);
  expect(calls).toBe(2);
});

test("a desktop assessment carries its original identity and public questions on replay", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "assessment-identity");
  let checks = 0, outcomes = 0;
  function bindSession() {
    const tools = new Map<string, any>(), commands = new Map<string, any>(), handlers = new Map<string, () => Promise<void>>();
    activityTools(study, home, undefined, fakeGrader, async () => { checks++; return '{"problems":[]}'; })({
      registerTool: (t: any) => tools.set(t.name, t), registerCommand: (name: string, command: any) => commands.set(name, command),
      on: (name: string, handler: () => Promise<void>) => handlers.set(name, handler), sendMessage: () => { outcomes++; },
      appendEntry: (customType: string, data: unknown) => branch.push({ type: "custom", customType, data }),
    } as any);
    return { tools, commands, handlers };
  }
  const lesson = lessonOf(["Limits"]);
  lesson.nodes[0]!.method = "drill";
  lessonStore(study).save(lesson);
  const args = { title: "Round", questions: [
    { type: "mcq", question: "Q1", options: ["2", "3"], correct: 0 },
    { type: "open", kind: "apply", question: "Q2", expected: "secret rubric" },
  ] };
  const call = { type: "toolCall", id: "form-call", name: "question_set", arguments: args };
  const branch: unknown[] = [{ type: "message", message: { role: "assistant", content: [call] } }];
  const forms: string[] = [], waits = new Set<AbortSignal>();
  let cancel: (() => void) | undefined;
  const ctx = { hasUI: true, mode: "rpc", isIdle: () => true,
    sessionManager: { getSessionId: () => "lesson-session", getBranch: () => branch },
    ui: { setStatus: () => {}, setWidget: () => {}, input: (_title: string, payload: string, opts: { signal?: AbortSignal }) => {
      forms.push(payload);
      const signal = opts.signal;
      if (!signal) return Promise.resolve(undefined);
      waits.add(signal);
      return new Promise<undefined>(resolve => {
        const finish = () => { waits.delete(signal); resolve(undefined); };
        cancel = finish;
        signal.addEventListener("abort", finish, { once: true });
      });
    } },
  };
  const initial = new AbortController();
  const original = bindSession().tools.get(call.name).execute(call.id, args, initial.signal, undefined, ctx);
  await Bun.sleep(0);
  initial.abort();
  await expect(original).rejects.toThrow("Operation aborted");
  // Each visit (including after restart) binds a fresh runtime to the persisted branch.
  for (let visit = 1; visit <= 3; visit++) {
    const bound = bindSession();
    const resume = bound.commands.get("sage-resume").handler;
    const pending = resume("", ctx);
    await resume("", ctx); // a duplicate desktop refresh must not create another request
    expect(forms).toHaveLength(visit + 1);
    expect(waits.size).toBe(1);
    await bound.handlers.get("session_shutdown")!();
    await pending;
    expect(waits.size).toBe(0);
  }
  expect(checks).toBe(1);
  expect(outcomes).toBe(0);
  expect(JSON.parse(forms[0]!)).toMatchObject({ assessment: { sessionId: "lesson-session", attemptId: "form-call", revision: expect.any(String) } });
  expect(forms.slice(1)).toEqual([forms[0]!, forms[0]!, forms[0]!]);
  expect(JSON.parse(forms[0]!).questions).toEqual([
    { type: "mcq", question: "Q1", options: ["2", "3"] }, { type: "open", question: "Q2" },
  ]);
  const cancelled = bindSession().commands.get("sage-resume").handler("", ctx);
  cancel!();
  await cancelled;
  const { waitingQuestion } = await import("./activities.ts");
  expect(waitingQuestion(branch)).toBeNull();
  await bindSession().commands.get("sage-resume").handler("", ctx);
  expect(forms).toHaveLength(5);
  expect(lessonStore(study).load()?.attempts).toEqual([]);
});

test("a question that waits never undoes settings changed meanwhile; the form never carries the answer key", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "stale-study");
  const tools = new Map<string, any>();
  activityTools(study, home, undefined, fakeGrader, async () => '{"problems":[]}')({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {}, appendEntry: () => {}, sendUserMessage: () => {} } as any);
  const lesson = lessonOf(["Limits"]); lesson.nodes[0]!.method = "drill";
  lessonStore(study).save(lesson);
  let shown = "";
  const ctx = { hasUI: true, mode: "rpc", sessionManager: { getSessionId: () => "stale-session", getBranch: () => [] }, ui: { setStatus: () => {}, notify: () => {}, setWidget: () => {}, input: async (_t: string, prefill: string) => {
    shown = prefill;
    const l = lessonStore(study).load()!; l.difficulty = "harder"; l.goal = 95; lessonStore(study).save(l); // the learner changes settings while the form is open
    return JSON.stringify({ answers: ["2", "has 3x^2"] });
  } } };
  await tools.get("question_set").execute("1", { title: "Round", questions: [
    { type: "mcq", question: "Q1", options: ["2", "3"], correct: 0 }, { type: "open", kind: "apply", question: "Q2", expected: "3x^2" }] }, undefined, undefined, ctx);
  expect(shown).not.toContain("3x^2"); expect(shown).not.toContain("correct");
  const saved = lessonStore(study).load()!;
  expect(saved).toMatchObject({ difficulty: "harder", goal: 95 });
  expect(saved.attempts).toHaveLength(2);
});

test("question sets and test-out reject invalid answer keys before asking", async () => {
  const { activityTools, startTestOut } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = mkdtempSync(join(home, "invalid-keys-"));
  const store = lessonStore(study), lesson = lessonOf(["Limits"]);
  lesson.nodes[0]!.method = "drill";
  const tools = new Map<string, any>();
  activityTools(study, home)({ registerCommand() {}, registerTool: (t: any) => tools.set(t.name, t) } as any);
  const ctx = { hasUI: true, mode: "rpc", ui: { input: () => { throw new Error("invalid form opened"); }, setStatus() {}, setWidget() {} } };
  const open = { type: "open", kind: "apply", question: "Explain why" }, choice = { type: "multi", question: "Which are prime?", options: ["2", "3", "4"] };
  for (const tool of ["question_set", "test_out"]) {
    if (tool === "test_out") startTestOut(lesson, 0);
    store.save(lesson);
    for (const [invalid, message] of [
      [{ ...choice, correct: [0, 0, 1] }, "index is repeated"],
      [{ ...choice, correct: [3] }, "index is out of range"],
      [{ ...choice, options: ["2", "2 ", "4"], correct: [0] }, "labels must be different"],
    ] as const) {
      const out = await tools.get(tool).execute("never-asked", { title: "Quiz", questions: [invalid, open, open] }, undefined, undefined, ctx);
      expect(out.content[0].text).toContain(message);
      expect(store.load()?.attempts).toEqual([]);
    }
  }
});

test("assessment acceptance is durable before confirmation and belongs to the originating session", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore, setSourcesSession } = await import("./lesson.ts");
  const { SessionManager } = await import("@earendil-works/pi-coding-agent");
  const study = mkdtempSync(join(home, "assessment-receipt-"));
  const a = SessionManager.create(study, study), b = SessionManager.create(study, study);
  a.appendMessage({ role: "user", content: "Practice", timestamp: Date.now() });
  const file = a.getSessionFile()!;
  const tools = new Map<string, any>(), commands = new Map<string, any>();
  let release!: () => void, gradingCalls = 0, recordCalls = 0;
  const interrupted = new AbortController();
  const grade = new Promise<void>(resolve => { release = resolve; });
  activityTools(study, home, undefined, async (_ctx, _q, _expected, answer) => {
    gradingCalls++;
    if (answer === "Interrupt") interrupted.abort();
    await grade;
    return "SCORE: 95\nWHY: correct";
  }, async () => '{"problems":[]}')({
    registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c),
    appendEntry: (kind: string, data: unknown) => {
      if (++recordCalls === 1) throw new Error("Could not write submission");
      return a.appendCustomEntry(kind, data);
    },
  } as any);
  const args = { title: "Round", questions: [{ type: "open", kind: "apply", question: "Why?", expected: "Because" }] };
  const shown: any[] = [], forms: any[] = [], gradeStates: any[] = [];
  const ctx = { hasUI: true, mode: "rpc", sessionManager: a, ui: {
    setStatus: () => {}, setWidget: (key: string, lines: string[]) => {
      if (key === "sage-assessment") shown.push(JSON.parse(lines[0]!));
      if (key === "sage-assessment-grade") gradeStates.push(JSON.parse(lines[0]!));
    },
    input: async (_title: string, data: string) => {
      forms.push(JSON.parse(data));
      expect(gradingCalls).toBe(forms.length > 2 ? 1 : 0);
      return JSON.stringify({ answers: ["Because"] });
    },
  } };
  try {
    setSourcesSession(a.getSessionId());
    const lesson = lessonOf(["Limits"]); lesson.nodes[0]!.method = "drill";
    lessonStore(study).save(lesson);
    const execute = tools.get("question_set").execute;
    const pending = execute("accepted-attempt", args, undefined, undefined, ctx);
    await Bun.sleep(0);
    expect(gradingCalls).toBe(1);
    const [confirmation] = shown;
    expect(forms).toHaveLength(2);
    expect(forms[1]).toEqual({ ...forms[0], retry: true });
    expect(confirmation.status).toBe("recorded");
    const reopened = SessionManager.open(file);
    expect(reopened.getBranch()).toContainEqual(expect.objectContaining({ type: "custom", customType: "sage-assessment-recorded", data: expect.objectContaining({ answers: ["Because"] }) }));
    shown.length = 0;
    const status = commands.get("sage-assessment-status").handler;
    await status(JSON.stringify(confirmation), { ...ctx, sessionManager: b });
    expect(shown).toEqual([]);
    await status(JSON.stringify(confirmation), { ...ctx, sessionManager: reopened });
    expect(shown).toEqual([confirmation]);
    await expect(execute("accepted-attempt", args, undefined, undefined, ctx)).rejects.toThrow("already submitted");
    expect(gradingCalls).toBe(1);
    setSourcesSession(b.getSessionId());
    lessonStore(study).save(lessonOf(["Other session"]));
    release();
    await pending;
    expect(lessonStore(study).load()?.nodes[0]?.title).toBe("Other session");
    expect(lessonStore(study).load()?.attempts).toHaveLength(0);
    setSourcesSession(a.getSessionId());
    expect(lessonStore(study).load()).toMatchObject({ assessmentResults: { "accepted-attempt": "graded" } });
    expect(lessonStore(study).load()?.attempts).toHaveLength(1);
    await expect(execute("interrupted-attempt", { ...args, questions: [
      { type: "mcq", question: "Which?", options: ["A", "B"], correct: 0 }, ...args.questions,
    ] }, interrupted.signal, undefined, {
      ...ctx, ui: { ...ctx.ui, input: async () => JSON.stringify({ answers: ["A", "Interrupt"] }) },
    })).rejects.toThrow("Operation aborted");
    expect(lessonStore(study).load()?.attempts).toHaveLength(1);
    expect(gradeStates.at(-1)).toMatchObject({ attemptId: "interrupted-attempt", status: "unavailable" });
    gradeStates.length = 0;
    await commands.get("sage-resume").handler("", { ...ctx, isIdle: () => true, sessionManager: SessionManager.open(file) });
    expect(gradeStates).toEqual([expect.objectContaining({ attemptId: "interrupted-attempt", status: "unavailable" })]);
    expect(gradingCalls).toBe(2);
  } finally { release(); setSourcesSession(""); }
});

test("accepted assessment recovery uses saved inputs and commits the grade once", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore, setSourcesSession } = await import("./lesson.ts");
  const { SessionManager } = await import("@earendil-works/pi-coding-agent");
  const study = mkdtempSync(join(home, "assessment-reopen-"));
  const session = SessionManager.create(study, study), other = SessionManager.create(study, study);
  session.appendMessage({ role: "user", content: "Practice", timestamp: Date.now() });
  const id = "saved-attempt", args = { title: "Round", questions: [{ type: "open", kind: "apply", question: "Why?", expected: "Rubric" },
    { type: "mcq", question: "Which fruit?", options: ["Cherry", "Apple", "Banana"], correct: 0 }] }; // the options are mixed before the form's revision is taken
  session.appendMessage({ role: "assistant", content: [{ type: "toolCall", id, name: "question_set", arguments: args }], stopReason: "toolUse", timestamp: Date.now() } as never);
  const stopped = new AbortController();
  const tools = new Map<string, any>(), commands = new Map<string, any>();
  const recovery = Promise.withResolvers<void>(), entered = Promise.withResolvers<void>();
  const gradeInputs: string[][] = [];
  const setup = (manager: typeof session, initial: boolean) => activityTools(study, home, undefined, async (_c, question, expected, answer) => {
    gradeInputs.push([question, expected, answer]);
    if (initial) stopped.abort(); else { entered.resolve(); await recovery.promise; }
    return "SCORE: 95\nWHY: correct";
  }, async () => '{"problems":[]}')({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c),
    appendEntry: (kind: string, data: unknown) => manager.appendCustomEntry(kind, data),
  } as any);
  const ctx = { hasUI: true, mode: "rpc", isIdle: () => true, ui: { setStatus() {}, setWidget() {},
    input: async () => JSON.stringify({ answers: ["My answer", "Cherry"] }),
  } };
  try {
    setSourcesSession(session.getSessionId());
    const lesson = lessonOf(["Limits"]); lesson.nodes[0]!.method = "drill";
    lessonStore(study).save(lesson);
    setup(session, true);
    await expect(tools.get("question_set").execute(id, args, stopped.signal, undefined, { ...ctx, sessionManager: session })).rejects.toThrow("Operation aborted");
    expect(lessonStore(study).load()?.attempts).toHaveLength(0);
    const reopened = SessionManager.open(session.getSessionFile()!);
    setup(reopened, false);
    const resume = commands.get("sage-resume").handler;
    const resumeCtx = { ...ctx, sessionManager: reopened, ui: { ...ctx.ui, input() { throw new Error("reopened submitted form"); } } };
    const run = resume("", resumeCtx);
    await entered.promise;
    await resume("", resumeCtx); // An overlapping recovery must not grade again.
    setSourcesSession(other.getSessionId());
    lessonStore(study).save(lessonOf(["Other"]));
    recovery.resolve();
    await run;
    expect(lessonStore(study).load()?.attempts).toHaveLength(0);
    setSourcesSession(session.getSessionId());
    const saved = lessonStore(study).load();
    expect(saved?.assessmentResults).toEqual({ [id]: "graded" });
    expect(saved?.attempts.map(a => [a.answer, a.score])).toEqual([["My answer", 95], ["Cherry", 100]]);
    setup(reopened, false);
    await commands.get("sage-resume").handler("", resumeCtx);
    expect(lessonStore(study).load()).toEqual(saved);
    expect(gradeInputs).toEqual([["Why?", "Rubric", "My answer"], ["Why?", "Rubric", "My answer"]]);
  } finally { recovery.resolve(); setSourcesSession(""); }
});

test("two sessions on the same topic keep separate lessons", async () => {
  const { lessonStore, setSourcesSession } = await import("./lesson.ts");
  const study = join(home, "two-sessions"), store = lessonStore(study);
  const a = lessonOf(["Ser y estar"]); a.method = "ptasd";
  const b = lessonOf(["Ser y estar"]); b.mode = "cram";
  setSourcesSession("0000-aaaaaaaaaaaa"); store.save(a);
  setSourcesSession("0000-bbbbbbbbbbbb"); store.save(b);
  expect(store.load()).toMatchObject({ mode: "cram" });
  setSourcesSession("0000-aaaaaaaaaaaa");
  expect(store.load()).toMatchObject({ method: "ptasd" }); expect(store.load()!.mode).toBeUndefined();
  setSourcesSession("");
});

test("an upgrade keeps the shared Alpha 3 lesson for older sessions only, and the first save makes it the session's own", async () => {
  const { lessonStore, setSourcesSession } = await import("./lesson.ts");
  const study = join(home, "legacy-pointer"), dir = join(study, "lessons");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "moon-phases.json"), JSON.stringify(lessonOf(["Phases"]))); // the Alpha 3 layout
  writeFileSync(join(dir, "current.txt"), "moon-phases");
  const v7 = (ms: number) => { const h = ms.toString(16).padStart(12, "0"); return `${h.slice(0, 8)}-${h.slice(8)}-7000-8000-000000000001`; };
  const store = lessonStore(study);
  setSourcesSession(v7(Date.now() - 86_400_000)); // an old session that never planned a lesson (a plain chat): no guess
  expect(store.load()).toBeUndefined();
  setSourcesSession(v7(Date.now() - 86_400_000), ["Inventory costs"]); // it planned a different lesson: not this one
  expect(store.load()).toBeUndefined();
  setSourcesSession(v7(Date.now() - 86_400_000), ["phases"]); // started before the upgrade and planned this lesson
  expect(store.load()?.topic).toBe(lessonOf(["Phases"]).topic);
  // An older Alpha 3 lesson that current.txt no longer names: the session that planned it still finds it.
  writeFileSync(join(dir, "lesson.json"), JSON.stringify({ ...lessonOf(["Inventory costs", "Errors"]), topic: "Lesson" }));
  setSourcesSession(v7(Date.now() - 86_400_000), ["inventory costs", "errors"]);
  expect(store.load()?.topic).toBe("Lesson");
  rmSync(join(dir, "lesson.json"));
  setSourcesSession(v7(Date.now() + 60_000)); // started after the last shared write
  expect(store.load()).toBeUndefined();
  setSourcesSession("0000-aaaaaaaaaaaa"); // not a UUIDv7: no guess
  expect(store.load()).toBeUndefined();
  const old = v7(Date.now() - 86_400_000);
  setSourcesSession(old, ["Phases"]);
  const l = store.load()!; l.current = 0; store.save(l);
  expect(readFileSync(join(dir, "sessions", `${old}.txt`), "utf8")).toEndWith(old.slice(-12));
  setSourcesSession("");
});

test("switching method mid-lesson keeps the lesson: /drill with no topic, and the set_method tool", async () => {
  const { lessonFeatures, lessonStore, methodOf } = await import("./lesson.ts");
  const study = join(home, "switch-study");
  const tools = new Map<string, any>(), cmds = new Map<string, any>(), sent: string[] = [];
  const api = { registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => cmds.set(n, c), on: () => () => {}, sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content) } as any;
  lessonFeatures(study)(api);
  const l = lessonOf(["Ser", "Estar", "Tenses"]); l.current = 1; l.attempts.push({ node: 0, kind: "apply", score: 90, at: new Date().toISOString() } as any);
  lessonStore(study).save(l);
  const ctx = { hasUI: true, isIdle: () => true, ui: { notify: () => {}, setStatus: () => {}, setWidget: () => {}, select: async () => { throw new Error("no intake"); } } };
  await cmds.get("drill").handler("", ctx);
  let saved = lessonStore(study).load()!;
  expect([methodOf(saved, 0), methodOf(saved, 1), methodOf(saved, 2)]).toEqual(["teach", "drill", "teach"]);
  expect(saved.attempts).toHaveLength(1);
  expect(sent.at(-1)).toContain("drill round 1");
  const r = await tools.get("set_method").execute("1", { method: "ptasd", scope: "rest" }, undefined, undefined, ctx);
  expect(r.content[0].text).toContain("nodes 2-3 → pretest");
  saved = lessonStore(study).load()!;
  expect([methodOf(saved, 1), methodOf(saved, 2)]).toEqual(["ptasd", "ptasd"]);
});

test("self-paced: /selfpaced switches the node, its questions need no lesson first, and its prompt section stays", async () => {
  const { lessonFeatures, lessonStore, methodOf } = await import("./lesson.ts");
  const { needsLesson } = await import("./activities.ts");
  const { tutorPrompt } = await import("./sage.ts");
  const study = join(home, "selfpaced-study");
  const cmds = new Map<string, any>(), sent: string[] = [];
  lessonFeatures(study)({ registerTool: () => {}, registerCommand: (n: string, c: any) => cmds.set(n, c), on: () => () => {}, sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content) } as any);
  lessonStore(study).save(lessonOf(["Bank reconciliation", "Receivables"]));
  const ctx = { hasUI: true, isIdle: () => true, ui: { notify: () => {}, setStatus: () => {}, setWidget: () => {}, select: async () => { throw new Error("no intake"); } } };
  await cmds.get("selfpaced").handler("", ctx);
  const saved = lessonStore(study).load()!;
  expect(methodOf(saved, 0)).toBe("selfpaced");
  expect(sent.at(-1)).toContain("next section to read");
  expect(needsLesson(saved)).toBeUndefined();
  expect(tutorPrompt(study)).toContain("## Self-paced nodes");
  expect(tutorPrompt(study)).toContain("SELF-PACED");
  expect(tutorPrompt(study)).toContain("read_section");
});

test("self-paced: read_section ends the reply, and Start asks that section's questions (no Done-reading card)", async () => {
  const { lessonFeatures, readDoneNote, NEXT_NOTE } = await import("./lesson.ts");
  const { tutorTools } = await import("./tools.ts");
  const study = join(home, "reading-study");
  const tools = new Map<string, any>(), cmds = new Map<string, any>(), on = new Map<string, (e: any, c?: any) => any>(), sent: any[] = [];
  const api = { registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => cmds.set(n, c), on: (n: string, fn: any) => { on.set(n, fn); return () => {}; }, sendMessage: (m: any) => sent.push(m), sendUserMessage: () => {}, registerProvider: () => {}, registerShortcut: () => {}, registerFlag: () => {}, getFlag: () => undefined, events: { on: () => {}, emit: () => {} } } as any;
  lessonFeatures(study)(api); tutorTools(join(home, "agent"), study)(api);
  const ctx = { hasUI: true, isIdle: () => true, ui: { notify: () => {}, setStatus: () => {}, setWidget: () => {} } } as any;
  const r = await tools.get("read_section").execute("1", { section: "8.2 Valuing Accounts Receivable" }, undefined, undefined, ctx);
  expect(r.details).toEqual({ pause: true, reading: "8.2 Valuing Accounts Receivable" });
  expect(r.content[0].text).toContain("END your reply");
  on.get("tool_execution_end")!({ toolName: "read_section", isError: false, result: r });
  await cmds.get("sage-next").handler("", ctx);
  expect(sent.at(-1)).toMatchObject({ content: readDoneNote("8.2 Valuing Accounts Receivable"), details: { label: "Done reading: 8.2 Valuing Accounts Receivable" } });
  await cmds.get("sage-next").handler("", ctx); // a later plain Next is a plain Next again
  expect(sent.at(-1).content).toBe(NEXT_NOTE);
  expect((await tools.get("read_section").execute("2", { section: "x", file: "missing.pdf" }, undefined, undefined, ctx)).details).toBeUndefined();
});

test("a reply the model service cut off is picked up again, lesson or not, and capped", async () => {
  const { lessonFeatures, CUT_NOTE } = await import("./lesson.ts");
  const on = new Map<string, (e: any) => any>();
  lessonFeatures(join(home, "cut-study"))({ on: (n: string, fn: any) => on.set(n, fn), registerCommand: () => {}, registerTool: () => {} } as any);
  const drop = () => on.get("agent_before_settle")!({ entries: [], outcome: "aborted", context: { canContinue: false, llmMessages: [] } });
  for (let i = 0; i < 3; i++) expect(drop()).toMatchObject({ continue: true, entries: [{ content: CUT_NOTE, display: false }] });
  expect(drop()).toBeUndefined();
  on.get("input")!({});
  expect(drop()?.continue).toBe(true);
});

test("question widgets: select-all and fill-in-the-blanks are scored, the key never reaches the app", async () => {
  const { hostScore, fillBlanks, clientItem, checkItems, keyText } = await import("./forms.ts");
  const multi = { type: "multi" as const, question: "Which take estar?", options: ["location of a thing", "origin", "feelings", "time"], correct: [0, 2] };
  expect(hostScore(multi, "location of a thing\nfeelings")).toBe(100);
  expect(hostScore(multi, "location of a thing")).toBe(50);
  expect(hostScore(multi, "location of a thing\norigin")).toBe(0);
  expect(keyText(multi)).toBe("location of a thing; feelings");
  const blanks = { type: "blanks" as const, question: "Fill in", text: "Ahora [[ser|estar]] lista; antes [[ ]] tímida.", expected: "está; era" };
  expect(fillBlanks(blanks.text, ["está", "era"])).toBe("Ahora «está» lista; antes «era» tímida.");
  expect(JSON.stringify([clientItem(multi), clientItem(blanks)])).not.toMatch(/correct|expected/);
  expect(checkItems([{ ...blanks, text: "no gaps" }])).toContain("no [[ ]] gap");
  expect(checkItems([{ ...multi, correct: [9] }])).toContain("out of range");
});

test("multiple-choice options are mixed, so the right answer is not always first; meaningful order stays", async () => {
  const { mixOptions, mixItem } = await import("./forms.ts");
  const firsts = new Set<number>();
  for (let k = 0; k < 40; k++) {
    const opts = [`right ${k}`, `wrong a ${k}`, `wrong b ${k}`, `wrong c ${k}`];
    const m = mixOptions(`Question ${k}?`, opts, [0]);
    expect(m.options[m.correct[0]!]).toBe(`right ${k}`);
    expect([...m.options].sort()).toEqual([...opts].sort());
    // Same question, options in another order: the same mixed order (a replayed question looks the same).
    expect(mixOptions(`Question ${k}?`, [...opts].reverse(), [3]).options).toEqual(m.options);
    firsts.add(m.correct[0]!);
  }
  expect(firsts.size).toBeGreaterThan(2);
  expect(mixOptions("q", ["Red", "Blue", "All of the above"], [2])).toEqual({ options: ["Red", "Blue", "All of the above"], correct: [2] });
  expect(mixOptions("q", ["$1,200", "$300", "−$50"], [1])).toEqual({ options: ["−$50", "$300", "$1,200"], correct: [1] });
  const item = { type: "multi" as const, question: "Pick", options: ["a", "b", "c", "d", "e"], correct: [0, 1] };
  mixItem(item);
  expect(item.correct.map(i => item.options[i]).sort()).toEqual(["a", "b"]);
});

test("the confidence slider's percentage is read with its word", async () => {
  const { startAttempt } = await import("./activities.ts");
  const l = lessonOf(["A"]);
  expect(startAttempt(l, "apply", "q", "x\n\n[confidence: 85%]")).toMatchObject({ answer: "x", confidence: "85% sure (certain)" });
  expect(startAttempt(l, "apply", "q", "y\n\n[confidence: 30%]").confidence).toBe("30% sure (unsure)");
});

test("a resource chat works for its lesson session: same lesson, sources and resources; no lesson nudges", async () => {
  const { lessonFeatures, lessonStore, setSourcesSession, sourcesDir, studioOf } = await import("./lesson.ts");
  const { studioFeatures, studioPrompt } = await import("./studio.ts");
  const study = join(home, "studio-study");
  setSourcesSession("0000-lessonaaaaaa");
  lessonStore(study).save(lessonOf(["Ser y estar", "Tenses"]));
  const lessonSources = sourcesDir(study);
  setSourcesSession("0000-studiobbbbbb");
  const cmds = new Map<string, any>(), on = new Map<string, any>(), sent: string[] = [];
  const api = { registerCommand: (n: string, c: any) => cmds.set(n, c), registerTool: () => {}, on: (n: string, f: any) => on.set(n, f), sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content), setSessionName: () => {} } as any;
  studioFeatures(study)(api); lessonFeatures(study)(api);
  await cmds.get("sage-studio").handler(JSON.stringify({ origin: "0000-lessonaaaaaa", type: "cheatsheet", label: "Cheat sheet", focus: "", opts: { pdf: true } }), { ui: { setWidget: () => {} }, mode: "tui" });
  expect(lessonStore(study).load()?.nodes[0]?.title).toBe("Ser y estar");
  expect(sourcesDir(study)).toBe(lessonSources);
  expect(sent[0]).toContain("Ask me what you need first");
  const prompt = studioPrompt(study, studioOf(study)!);
  expect(prompt).toContain("Cheat sheet"); expect(prompt).toContain("1. Ser y estar"); expect(prompt).toContain("as a PDF");
  expect(on.get("agent_before_settle")({ entries: [], outcome: "completed", context: { llmMessages: [] } })).toBeUndefined();
  setSourcesSession("");
});

test("/drill <request> mid-lesson never replaces the lesson: drill inside it, or a new session on the same sources", async () => {
  const { lessonFeatures, lessonStore, methodOf, setSourcesSession, sourcesDir } = await import("./lesson.ts");
  const study = join(home, "midlesson-study");
  setSourcesSession("0000-cramaaaaaaaa");
  const cram = lessonOf(["Ser y estar", "Tenses"]); cram.mode = "cram"; cram.topic = "Spanish exam";
  lessonStore(study).save(cram);
  const cramSources = sourcesDir(study);
  const cmds = new Map<string, any>(), sent: string[] = [], widgets: any[] = [];
  lessonFeatures(study)({ registerTool: () => {}, registerCommand: (n: string, c: any) => cmds.set(n, c), on: () => () => {}, sendUserMessage: (m: string) => sent.push(m), sendMessage: (m: any) => sent.push(m.content) } as any);
  const ctx = (choice: string) => ({ hasUI: true, isIdle: () => true, ui: { notify: () => {}, setStatus: () => {}, setWidget: (k: string, v: string[]) => widgets.push([k, v]), select: async (_t: string, o: string[]) => o.find(x => x.startsWith(choice)) } });
  await cmds.get("drill").handler("give me hard ser vs estar questions in all tenses", ctx("Drill inside"));
  let saved = lessonStore(study).load()!;
  expect(saved.topic).toBe("Spanish exam"); expect(saved.mode).toBe("cram"); expect(methodOf(saved, 0)).toBe("drill");
  expect(sent.at(-1)).toContain("give me hard ser vs estar questions");
  await cmds.get("drill").handler("ser vs estar", ctx("A new Drill"));
  expect(lessonStore(study).load()!.topic).toBe("Spanish exam");
  const [key, [json]] = widgets.find(w => w[0] === "sage-new-session");
  expect(key).toBe("sage-new-session"); expect(JSON.parse(json)).toEqual({ sourcesFrom: "0000-cramaaaaaaaa", command: "/drill ser vs estar" });
  // the new session links to the same sources
  setSourcesSession("0000-drillbbbbbbb");
  await cmds.get("sage-link-sources").handler(JSON.stringify({ from: "0000-cramaaaaaaaa" }), ctx(""));
  expect(sourcesDir(study)).toBe(cramSources);
  expect(lessonStore(study).load()).toBeUndefined(); // its own lesson, none yet
  setSourcesSession("");
});

test("an answer that is really the learner talking to Sage is never graded as 0", async () => {
  const { talkingToSage } = await import("./activities.ts");
  expect(talkingToSage("skip. i understand it. too much time o this")).toBe("skip");
  expect(talkingToSage("i know this skip it i dont have time,")).toBe("skip");
  expect(talkingToSage("can you see my scratch work?")).toBe("message");
  expect(talkingToSage("está")).toBeUndefined();
  expect(talkingToSage("is it está?")).toBeUndefined();          // an unsure answer is still an answer
  expect(talkingToSage("The buyer owns it because FOB shipping point")).toBeUndefined();
  expect(talkingToSage("could you explain it first please. I don't understand enough")).toBe("message"); // 2026-11-23: a request to be taught, no "?"
  expect(talkingToSage("explain this again")).toBe("message");
  expect(talkingToSage("Bonding insures the company against employee theft, so I explain it as insurance")).toBeUndefined();
});

test("the tutor drops other agents' shared .agents skills but keeps Sage's own", async () => {
  const { sageSkill } = await import("./sage.ts");
  const home = join(tmpdir(), "sage-home"), user = join(tmpdir(), ".agents");
  expect(sageSkill({ filePath: join(user, "skills", "openspec", "SKILL.md") }, home)).toBe(false);
  expect(sageSkill({ filePath: join(home, "study", ".agents", "skills", "a", "SKILL.md") }, home)).toBe(true);
  expect(sageSkill({ filePath: join(home, "agent", "skills", "b", "SKILL.md") }, home)).toBe(true);
  expect(sageSkill({ filePath: join(tmpdir(), "pkg", "skills", "c", "SKILL.md") }, home)).toBe(true); // a package from Sage's settings
});

test("show_image: takes the first real image from upload.wikimedia.org, strips HTML from the credit, skips others", async () => {
  const { findImage } = await import("./images.ts");
  const page = (index: number, title: string, url: string, mime = "image/jpeg") => ({ index, title, imageinfo: [{ thumburl: url, mime, descriptionurl: "https://commons.wikimedia.org/wiki/" + title, thumbwidth: 960, thumbheight: 640,
    extmetadata: { Artist: { value: "<a href='x'>Jane <b>Doe</b></a>" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] });
  const body = { query: { pages: { a: page(2, "File:Good cell.jpg", "https://upload.wikimedia.org/a.jpg"), b: page(1, "File:Video.webm", "https://upload.wikimedia.org/v.webm", "video/webm"), c: page(0, "File:Evil.jpg", "https://evil.example/x.jpg") } } };
  expect((await findImage("x", undefined, (async () => Response.json({ query: { pages: { a: page(0, "File:T.jpg", "https://thumb.wikimedia.org/t.jpg?utm_source=x") } } })) as any))?.url).toBe("https://thumb.wikimedia.org/t.jpg");
  const fake = (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  const img = await findImage("cell", undefined, fake);
  expect(img).toMatchObject({ url: "https://upload.wikimedia.org/a.jpg", title: "Good cell", credit: "Jane Doe", license: "CC BY-SA 4.0", width: 960 });
  expect(await findImage("none", undefined, (async () => new Response("{}")) as unknown as typeof fetch)).toBeNull();
});
