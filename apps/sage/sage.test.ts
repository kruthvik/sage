import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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

test("variety: every graded result lists formats and kinds, names a run of the same format and suggests the next; nothing is refused", async () => {
  const { startAttempt, scoreAttempt, formatOf, nextFormat } = await import("./activities.ts");
  const lesson = lessonOf(["Accruals"]);
  expect(formatOf({ activity: "sequence", question: "Order the entries [interactive: Ledger]" })).toBe("activity");
  expect(formatOf({ activity: "mcq", question: "?" })).toBe("quiz");
  const first = scoreAttempt(lesson, startAttempt(lesson, "why", "Why accrue wages?", "matching"), 65, false);
  expect(first).toContain("formats so far ask_question ×1; not used here yet: quiz, activity, teach_back");
  expect(first).toContain("Suggested next: quiz (multiple choice)"); // least used, not the last one; teach-back waits
  expect(first).toContain("not yet: quiz, kind=recall");
  expect(first).toContain('Already asked here (do not reuse these ideas): "Why accrue wages?"');
  // Typed answers in a row (each a different kind) are still the same task to the learner: the hint says so and steers away.
  scoreAttempt(lesson, startAttempt(lesson, "apply", "Record unpaid wages", "debit wages"), 90, false);
  const third = scoreAttempt(lesson, startAttempt(lesson, "compare", "Accrual vs deferral?", "timing"), 90, false);
  expect(third).toContain("The last 3 were all ask_question (typed answer)");
  expect(nextFormat(lesson, 0)).toBe("quiz");
  scoreAttempt(lesson, startAttempt(lesson, "mcq", "Which is accrued?", "wages"), 100, false);
  expect(nextFormat(lesson, 0)).toBe("activity"); // never used, and not the last
  // The same note is in the tutor's prompt every turn, not only after an answer.
  const { lessonStore } = await import("./lesson.ts");
  const { tutorPrompt } = await import("./sage.ts");
  const study = join(home, "variety-study");
  lesson.nodes[0]!.taughtAt = new Date().toISOString();
  lessonStore(study).save(lesson);
  expect(tutorPrompt(study)).toContain("Suggested next: activity (interactive page");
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

test("lesson gate: practice waits for 2 checks an independent judge marks followed, the latest one included", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "gate-study");
  const tools = new Map<string, any>();
  const judged: string[] = [];
  // Stand-in judge: follows only if the answer mentions the committed key point.
  const judge = async (_ctx: any, _q: string, expected: string, answer: string) => { judged.push(expected); return answer.includes(expected) ? "FOLLOWED: has it" : `NOT FOLLOWED: missing "${expected}"`; };
  activityTools(study, home, judge, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: () => {} } as any);
  const typed: string[] = [];
  const ctx = { hasUI: true, ui: { select: async () => "a", input: async () => "", editor: async () => typed.shift() ?? "", setStatus: () => {}, notify: () => {} } };
  const run = async (name: string, args: any) => (await tools.get(name).execute("1", args, undefined, undefined, ctx)).content[0].text as string;
  const lesson = lessonOf(["Gerundio", "Perfecto"]); lesson.nodes[0]!.shortTermAt = new Date().toISOString(); lesson.current = 1;
  lessonStore(study).save(lesson);
  expect(await run("ask_question", { kind: "apply", question: "x" })).toContain('Not yet: teach node 2 "Perfecto" fully first');
  typed.push("ok");
  expect(await run("ask_question", { kind: "apply", question: "mix-in", review_node: 1 })).toContain("counts for node 1"); // earlier node: allowed
  expect(await run("start_practice", { summary: "s" })).toContain("only 0 of 2");
  typed.push("");
  expect(await run("lesson_check", { question: "what is haber?", expected: "helper" })).toContain("isn't following");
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
  const tpl = await run("activity", { kind: "sequence", title: "Order the steps", question: "Order", expected: "", template: "order", data: { items: ["a", "b"] } }, { ...rpc, ui: { ...rpc.ui, editor: async () => "1. a\n2. b" } });
  expect(tpl).toContain("Independent grade");
  expect(readFileSync(JSON.parse(shown.at(-1)!).file, "utf8")).toContain("Submit to Sage");
  await run("set_plan", { nodes: ["Intro", "Limits", "Power rule"] }, ui("Looks good, start"));
  const saved = lessonStore(study).load()!;
  expect(saved.nodes.map(x => x.title)).toEqual(["Intro", "Limits", "Power rule"]);
  expect(saved.attempts.every(a => a.node === 1)).toBe(true); // Limits' attempts moved with it
  expect(planMermaid(saved)).toContain("s1 --> s2");
});

test("cram: pace from the learner's own speed, and a protected exit check that never changes mastery", async () => {
  const { cramNote } = await import("./cram.ts");
  const { startAttempt, scoreAttempt } = await import("./activities.ts");
  const { shortTermGaps } = await import("./mastery.ts");
  const t0 = new Date("2026-11-17T09:00:00Z"), at = (min: number) => new Date(t0.getTime() + min * 60_000);
  const lesson: Lesson = { ...lessonOf(["Graphs", "Kinematics", "Forces"]), mode: "cram", budget: 180, startedAt: t0.toISOString(), strictness: "normal" };
  expect(cramNote(lesson, at(30))).toContain("0 nodes mastered");
  for (const activity of ["mcq", "apply", "why"] as const) scoreAttempt(lesson, startAttempt(lesson, activity, "q", "a", undefined, at(40)), 90, false);
  await passFinal(lesson, at(40));
  lesson.nodes[0]!.done = true; lesson.current = 1;
  const note = cramNote(lesson, at(400)); // way past the planned time: still only information
  expect(note).toContain("~400 min each; the 2 left would take ~800 min");
  expect(note).toContain("don't rush");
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
  expect(report).toContain("| 1. Graphs | 0 | 0 | 1/1 right |");
  expect(report).toContain("- Node 3: F=ma?");
  expect(report).toContain("2. Kinematics (not practised either)");
  expect(report).not.toMatch(/\d+%/);
  expect(existsSync(join(study, "report-calc.md")) && readFileSync(join(study, "report-calc.md"), "utf8")).toContain("Cram report");
});

test("after a graded answer the tutor is made to continue once, instead of stopping on feedback", async () => {
  const { lessonFeatures, CONTINUE_NOTE } = await import("./lesson.ts");
  const on = new Map<string, (e: any, ctx?: any) => any>();
  lessonFeatures(join(home, "continue-study"))({ on: (name: string, fn: any) => on.set(name, fn), registerCommand: () => {}, registerTool: () => {} } as any);
  const settle = (said = "Correct!") => on.get("agent_before_settle")!({ entries: [], outcome: "completed", context: { canContinue: true, llmMessages: [{ role: "assistant", content: [{ type: "text", text: said }] }] } });
  expect(settle()).toBeUndefined();                                         // nothing graded: no nudge
  on.get("tool_execution_end")!({ toolName: "ask_question", isError: false });
  expect(settle()).toMatchObject({ continue: true, entries: [{ content: CONTINUE_NOTE, display: false }] });
  expect(settle()).toBeUndefined();                                         // only once, so it can't loop
  on.get("tool_execution_end")!({ toolName: "ask_question", isError: false });
  on.get("tool_execution_start")!({ toolName: "ask_question" });            // it already moved on by itself
  expect(settle()).toBeUndefined();
  on.get("tool_execution_end")!({ toolName: "checkpoint", isError: false });
  expect(settle("Now: why does dormir become durmiendo?")).toBeUndefined(); // ended on a question to the learner: waiting is right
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
  expect(await run("set_plan", { nodes: ["Gerundio", "Ser y estar"] })).toContain("start straight away");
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

test("intake: /cram takes 5 numbered steps, uses every source automatically, and Esc cancels cleanly", async () => {
  const { lessonFeatures, lessonStore, sourcesDir } = await import("./lesson.ts");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const study = join(home, "intake-home", "study");
  mkdirSync(sourcesDir(study), { recursive: true });
  for (const f of ["vocab.md", "verbs.txt", "photo.png"]) writeFileSync(join(sourcesDir(study), f), "x");
  const commands = new Map<string, any>(), sent: string[] = [], notes: string[] = [], titles: string[] = [];
  lessonFeatures(study)({ on: () => {}, registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m) } as any);
  const answers = ["tomorrow, 1h, no notes", "Seen it, but shaky  ·  full lesson, quicker on the basics", "About 3 hours", "Strict  ·  5 right answers (90+), 3 kinds of question, last 2 in a row  (recommended for exams)"];
  const ctx = { hasUI: true, ui: {
    input: async (t: string) => { titles.push(t); return answers.shift(); },
    select: async (t: string, o: string[]) => { titles.push(t); const a = answers.shift()!; expect(o).toContain(a); return a; },
    notify: (m: string) => notes.push(m), setStatus: () => {} } };
  await commands.get("cram").handler("Spanish 4", ctx);
  expect(titles.map(t => t.split("\n")[0])).toEqual(["Cram  ·  step 2 of 5", "Cram  ·  step 3 of 5", "Cram  ·  step 4 of 5", "Cram  ·  step 5 of 5"]);
  const lesson = lessonStore(study).load()!;
  expect(lesson.files.length).toBe(3);
  expect(lesson).toMatchObject({ mode: "cram", budget: 180, strictness: "strict", level: "Seen it, but shaky", why: "Exam or test: tomorrow, 1h, no notes" });
  expect(notes.at(-1)).toContain("using all 3 sources");
  expect(sent.at(-1)).toContain("TEACH node 1: a long, focused lesson");
  // Esc on a later step: nothing new is saved and the learner is told.
  answers.push("Start over"); const before = sent.length;
  await commands.get("cram").handler("Spanish 4", { ...ctx, ui: { ...ctx.ui, input: async () => "", select: async (_t: string, o: string[]) => o.includes("Start over") ? "Start over" : undefined } });
  expect(sent.length).toBe(before);
  expect(notes.at(-1)).toContain("Cancelled");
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
  expect(await run("pretest", { action: "start" })).toContain("Ask 3 questions");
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

test("PTASD: a pretest with no misses needs only one followed check before practice", async () => {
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
  typed.push("fine");
  await run("lesson_check", { question: "finer point", expected: "x" });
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
  learnerFeatures(study, home, () => {}, async (_c, _s, input) => { inputs.push(input); return reply; })({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c) } as any);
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
  builderFeatures(home)({ on: (e: string, f: any) => { if (e === "session_start") start = f; }, registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m) } as any);
  const ctx = { ui: { notify: () => {} } };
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
  const dir = join(home, "themes"); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "moss.json"), JSON.stringify({ id: "moss", label: "Moss", mode: "dark", tokens: { "--paper": "#101810", "bad key": "x", "--ink": 5 } }));
  writeFileSync(join(dir, "broken.json"), "{ nope");
  writeFileSync(join(dir, "nolabel.json"), JSON.stringify({ id: "x", tokens: {} }));
  expect(loadThemes(home)).toEqual([{ id: "user-moss", label: "Moss", mode: "dark", tokens: { "--paper": "#101810" } }]);
});

test("activity templates: every one builds a page with a Submit, even from missing or malformed data", async () => {
  const { TEMPLATES, templatePage } = await import("./templates.ts");
  for (const t of Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]) {
    for (const data of [{}, { items: "nope", left: [1, 2], text: "a ___ b", columns: ["x", "y"], rows: ["r"] }]) {
      const page = templatePage(t, data as any, "T <b>", "Q");
      expect(page).toContain("function answer()");
      expect(page).toContain("Submit to Sage");
      expect(page).not.toContain("T <b>"); // titles are escaped
    }
  }
});

test("skip: test out (pass = mastered and move on; fail = teach it) or just skip (not mastered)", async () => {
  const { activityTools } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "skip-study");
  const tools = new Map<string, any>(), commands = new Map<string, any>(), sent: string[] = [], notes: string[] = [];
  activityTools(study, home, undefined, fakeGrader)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m) } as any);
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

test("side questions while a question waits: answered through the sage-side widget; bad input is ignored", async () => {
  const { activityTools } = await import("./activities.ts");
  const commands = new Map<string, any>(), widgets: string[][] = [];
  activityTools(join(home, "side-study"), home, undefined, fakeGrader)({ registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), sendMessage: () => {} } as any);
  const ctx = { hasUI: true, model: undefined, sessionManager: { getBranch: () => [] }, ui: { setWidget: (_k: string, l: string[]) => widgets.push(l), notify: () => {} } };
  const side = commands.get("sage-side").handler;
  await side("not json", ctx); await side(JSON.stringify({ id: "1", q: "  " }), ctx);
  expect(widgets).toHaveLength(0);
  await side(JSON.stringify({ id: "7", q: "what is accrued?", pending: "Cash sale?" }), ctx);
  await new Promise(r => setTimeout(r, 50));
  expect(JSON.parse(widgets[0]![0]!)).toMatchObject({ id: "7", error: true }); // no model in tests: the app still gets an answer
});

test("a question left waiting (session switch, app closed) is found again, and its dialog gives way on abort", async () => {
  const { activityTools, waitingQuestion } = await import("./activities.ts");
  const { lessonStore } = await import("./lesson.ts");
  const msg = (message: any) => ({ type: "message", message });
  const ask = msg({ role: "assistant", content: [{ type: "text", text: "Try this." }, { type: "toolCall", id: "c1", name: "ask_question", arguments: { kind: "apply", question: "2+2?" } }] });
  const aborted = msg({ role: "toolResult", toolCallId: "c1", isError: true, content: [{ type: "text", text: "Operation aborted" }] });
  expect(waitingQuestion([msg({ role: "user", content: "hi" }), ask, aborted])).toEqual({ name: "ask_question", args: { kind: "apply", question: "2+2?" } });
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

test("resources: /make picks a type and sends the misses; make_resource saves markdown and flashcards (Anki file), and they are listed", async () => {
  const { resourceFeatures, listResources, endSheetTask } = await import("./resources.ts");
  const { lessonStore } = await import("./lesson.ts");
  const { existsSync, readFileSync } = await import("node:fs");
  const study = join(home, "resource-study");
  const lesson = lessonOf(["Accruals", "Deferrals"]);
  lesson.attempts.push(att({ node: 0, question: "Record unpaid wages", answer: "debit cash", score: 30 }), att({ node: 0, question: "easy one", score: 100 }));
  lessonStore(study).save(lesson);
  const tools = new Map<string, any>(), commands = new Map<string, any>(), sent: string[] = [], shown: string[] = [];
  resourceFeatures(study)({ registerTool: (t: any) => tools.set(t.name, t), registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m) } as any);
  const ctx = { hasUI: true, mode: "rpc", isIdle: () => true, ui: { select: async (_t: string, o: string[]) => o.find(x => x.endsWith("(flashcards)")), notify: () => {}, setStatus: () => {}, setWidget: (k: string, l: string[]) => k === "sage-browser" && shown.push(JSON.parse(l[0]!).file) } };
  await commands.get("make").handler("mistakes node 1", ctx);
  expect(sent.at(-1)).toContain("My mistakes, on node 1");
  expect(sent.at(-1)).toContain("Record unpaid wages");
  expect(sent.at(-1)).not.toContain("easy one");
  await commands.get("make").handler("", ctx); // no type: the learner picks one from the menu
  expect(sent.at(-1)).toContain("resource: Flashcards, on the lesson");
  const md = await tools.get("make_resource").execute("1", { type: "cheatsheet", title: "Accruals cheat sheet", markdown: "# Accruals\n- rule" }, undefined, undefined, ctx);
  expect(md.content[0].text).toContain("accruals-cheat-sheet.md");
  await tools.get("make_resource").execute("2", { type: "flashcards", title: "Accrual cards", cards: [{ front: "Accrued expense?", back: "Owed,\tnot paid" }] }, undefined, undefined, ctx);
  expect(readFileSync(join(study, "resources", "calc", "accrual-cards.tsv"), "utf8")).toBe("Accrued expense?\tOwed, not paid\n");
  expect(existsSync(join(study, "resources", "calc", "accrual-cards.html"))).toBe(true);
  expect(shown.map(f => f.split(/[\\/]/).pop())).toEqual(["accruals-cheat-sheet.md", "accrual-cards.html"]);
  expect(listResources(study, lesson).map(r => r.name).sort()).toEqual(["accrual-cards", "accruals-cheat-sheet"]); // filed under the lesson by itself
  expect(readFileSync(join(study, "resources", "calc", "accruals-cheat-sheet.md"), "utf8")).toContain("Lines that start “You wrote” are your own words");
  // The lesson's end: the cheat sheet is asked for once, with the learner's own words to quote; not again once saved.
  const task = endSheetTask(study, lesson);
  expect(task).toContain('title "Calc cheat sheet"'); expect(task).toContain("Rapid recall"); expect(task).toContain('they wrote: "debit cash"');
  await tools.get("make_resource").execute("4", { type: "cheatsheet", title: "Calc cheat sheet", markdown: "# Calc" }, undefined, undefined, ctx);
  expect(endSheetTask(study, lesson)).toBe("");
  expect((await tools.get("make_resource").execute("3", { type: "flashcards", title: "x" }, undefined, undefined, ctx)).content[0].text).toContain("need `cards`");
});
test("Generate: a helper writes the resource outside the chat, it is saved and reported through its widget", async () => {
  const { resourceFeatures, parseGenerated } = await import("./resources.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = join(home, "gen-study");
  lessonStore(study).save(lessonOf(["Accruals"]));
  const tasks: string[] = [], replies = ["```markdown\n# Accrual guide\n- rule\n```", `Here: {"title":"Cards","cards":[{"front":"Q?","back":"A"},{"front":1}]}`];
  const commands = new Map<string, any>(), out: any[] = [], sent: string[] = [];
  resourceFeatures(study, "", async (_ctx, task) => (tasks.push(task), replies.shift()!))({ registerTool: () => {}, registerCommand: (n: string, c: any) => commands.set(n, c), sendUserMessage: (m: string) => sent.push(m) } as any);
  const ctx = { hasUI: true, mode: "rpc", ui: { setWidget: (k: string, l: string[]) => k === "sage-generate" && out.push(JSON.parse(l[0]!)), setStatus: () => {} } };
  const done = () => new Promise(r => setTimeout(r, 20));
  await commands.get("sage-generate").handler(JSON.stringify({ id: "g1", type: "guide", focus: "node 1" }), ctx); await done();
  expect(tasks[0]).toContain("Study guide, on node 1"); expect(tasks[0]).toContain("1. Accruals");
  expect(out[0]).toMatchObject({ id: "g1", title: "Accrual guide" }); expect(out[0].file).toMatch(/accrual-guide\.md$/);
  await commands.get("sage-generate").handler(JSON.stringify({ id: "g2", type: "flashcards" }), ctx); await done();
  expect(out[1]).toMatchObject({ id: "g2", title: "Cards" });
  await commands.get("sage-generate").handler(JSON.stringify({ id: "g3", type: "mindmap" }), ctx);
  expect(out[2].error).toBeTruthy();
  // "Something else": the learner's words are the request, and an interactive answer is saved as its own page.
  replies.push("<!doctype html><title>T-account drill</title><p>drill</p>");
  await commands.get("sage-generate").handler(JSON.stringify({ id: "g4", type: "other", focus: "a T-account drill" }), ctx); await done();
  expect(tasks.at(-1)).toContain("Make what the learner asked for: a T-account drill");
  expect(out[3]).toMatchObject({ id: "g4", title: "T-account drill" }); expect(out[3].file).toMatch(/t-account-drill\.html$/);
  await commands.get("sage-generate").handler(JSON.stringify({ id: "g5", type: "other" }), ctx);
  expect(out[4].error).toContain("Say what to make");
  expect(sent).toEqual([]); // nothing reaches the lesson chat
  expect(parseGenerated("flashcards", `{"cards":[{"front":"a","back":"b"},{"x":1}]}`, "F").cards).toEqual([{ front: "a", back: "b" }]);
});
test("PDF: the print page carries the Markdown safely and keeps maths out of Markdown's way", async () => {
  const { printPage, findChromium } = await import("./resources.ts");
  const page = printPage("A <b> sheet", "# Sheet\n> [!IMPORTANT]\n> $a_1 * b_2$ and </script>");
  expect(page).toContain("<title>A &lt;b> sheet</title>");
  expect(page).not.toContain("</script>\"");               // the Markdown cannot close the page's script
  expect(page).toContain("**Important:**");                  // callouts print as a bold label
  expect(page).toContain("katex.renderToString");
  if (process.platform === "win32") expect(findChromium()).toMatch(/msedge\.exe|chrome\.exe/i); // Edge ships with Windows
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

test("logins are shared with Pi: Sage's own move to Pi's file, Pi's login for the same service wins", async () => {
  const { shareLogins, piAuth } = await import("./sage.ts");
  const { mkdirSync, writeFileSync, readFileSync, existsSync } = await import("node:fs");
  expect(piAuth).toBe(join(home, "agent", "auth.json")); // a custom SAGE_HOME keeps its own logins
  const dir = join(home, "share"), mine = join(dir, "sage.json"), pis = join(dir, "pi", "auth.json");
  mkdirSync(join(dir, "pi"), { recursive: true });
  writeFileSync(mine, JSON.stringify({ acme: { type: "api_key", key: "mine" }, openai: { type: "api_key", key: "old" } }));
  writeFileSync(pis, JSON.stringify({ openai: { type: "api_key", key: "pi" } }));
  shareLogins(mine, pis);
  expect(JSON.parse(readFileSync(pis, "utf8"))).toEqual({ openai: { type: "api_key", key: "pi" }, acme: { type: "api_key", key: "mine" } });
  expect(existsSync(mine)).toBe(false);
  expect(existsSync(`${mine}.moved`)).toBe(true);
  shareLogins(mine, pis); // nothing left to move: no error
  writeFileSync(mine, "not json"); shareLogins(mine, pis);
  expect(existsSync(mine)).toBe(true); // unreadable: left alone
});

test("extension provider accounts: sign-in prompts, saved credentials, and sign-out update the app", async () => {
  const { accountFeatures, AUTH_TITLE } = await import("./accounts.ts");
  const cmds: Record<string, any> = {}, widgets: any[] = [], asked: string[] = [];
  let saved: any = null;
  const provider = { id: "acme", name: "Acme AI", auth: { apiKey: { name: "Acme key", login: async () => ({}) } } };
  const modelRuntime: any = {
    getProviders: () => [provider], getProvider: (id: string) => id === "acme" ? provider : undefined,
    listCredentials: async () => saved ? [{ providerId: "acme", type: "api_key" }] : [], hasConfiguredAuth: () => !!saved,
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
  const ctx = { mode: "rpc", hasUI: true, model: undefined, ui: { setWidget: (_k: string, l: string[]) => widgets.push(JSON.parse(l[0]!)), notify: () => {},
    select: async (t: string, o: string[]) => { asked.push(t); return o[1]; }, input: async (t: string) => { asked.push(t); return "typed"; } } };
  await cmds["sage-login"].handler(JSON.stringify({ provider: "acme", type: "api_key", key: "sk-secret" }), ctx);
  expect(saved).toEqual({ type: "api_key", key: "sk-secret", region: "us" });
  expect(asked).toEqual([`${AUTH_TITLE}Acme AI: Region`]); // the key never showed in a dialog
  expect(widgets.some(w => w.busy === "acme" && w.step.text === "Checking the key…")).toBe(true);
  expect(widgets.at(-1)).toMatchObject({ busy: "", providers: [{ id: "acme", key: true, saved: "api_key", ready: true }] });
  expect(set).toEqual([{ id: "m1", provider: "acme" }]); // no model yet: the new provider's model is picked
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
