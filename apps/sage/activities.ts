// Activities: the only way evidence enters a node. Each records the learner's real answer.
// MCQ is graded by the host; open answers by an independent grader against a rubric the tutor wrote before the answer.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { ACTIVITIES, isDelayed, KIND_HELP, level, master, nextNode, nodeGaps, OPEN_KINDS, RULES, shortTermGaps, update, type Activity, type Attempt } from "./mastery.ts";
import { templatePage, TEMPLATES, type Template } from "./templates.ts";
import { goTo, lessonStore, mixDue, PTASD_START, refreshFooter, reviewNudge, show, slug, strictnessOf, SUBMIT_HELPER, text, type Lesson } from "./lesson.ts";
import { cramReport, exitStartText } from "./cram.ts";
import { subagent } from "./tools.ts";
import { definePrompt } from "./prompts.ts";
import { endSheetTask } from "./resources.ts";

const reviewNode = Type.Optional(Type.Integer({ minimum: 1, description: "the node this question is about, when it is not the current node: a due review, a mixed-in question on an earlier node, or an exit-check question; omit for the current node" }));
const inExit = (lesson: Lesson) => !!lesson.exit && !lesson.exit.done;
export const inTest = (lesson: Lesson) => !!lesson.test && !lesson.test.done;
// ENGINEERING_DEFAULT: answered "are you following?" checks before a node's practice may start.
export const LESSON_CHECKS = 2;

/** Practice on the current node waits until its lesson was taught and followed (mix-ins, reviews and tests are exempt). */
export function needsLesson(lesson: Lesson, review_node?: number) {
  const i = targetNode(lesson, review_node), node = lesson.nodes[i];
  if (!node || i !== lesson.current || node.taughtAt || node.shortTermAt || inExit(lesson) || inTest(lesson)) return undefined;
  if (lesson.method === "ptasd" && !node.pretest) return text(`Not yet: this is a PTASD node. ${PTASD_START}`);
  if (lesson.method === "ptasd") return text(`Not yet: STUDY comes first. Teach what the pretest showed is missing (${node.pretest!.missed.length ? node.pretest!.missed.join("; ") : "nothing was missed: one short section on the finer points"}), in sections checked with lesson_check (${followedChecks(node)}/${checksNeeded(lesson, node)} followed so far), then call start_practice.`);
  return text(`Not yet: teach node ${i + 1} "${node.title}" fully first. Give the lesson in sections (idea, rules, every subtopic and nuance, worked examples incl. exceptions and look-alikes) and after each section check the learner follows with lesson_check (${followedChecks(node)}/${LESSON_CHECKS} followed so far). Then call start_practice.`);
}

const followedChecks = (node: { checks?: { followed: boolean }[] }) => node.checks?.filter(c => c.followed).length ?? 0;
/** A PTASD node whose pretest had no misses needs only one followed check: there is little left to study. */
const checksNeeded = (lesson: Lesson, node: Lesson["nodes"][number]) => lesson.method === "ptasd" && node.pretest && !node.pretest.missed.length ? 1 : LESSON_CHECKS;

/** Judges a lesson-check answer against key points the tutor committed to before seeing it. Separate session: it never saw the lesson chat. */
export type Judge = (ctx: ExtensionContext, question: string, expected: string, answer: string, signal?: AbortSignal) => Promise<string>;
const JUDGE_PROMPT = definePrompt("judge", "Lesson-check judge", "Decides whether a lesson-check answer shows the key points. Must reply FOLLOWED or NOT FOLLOWED.", `You check whether a learner followed one section of a lesson. You get the check question, the key points a correct answer must show (written by the tutor BEFORE the learner answered), and the learner's answer.
Be strict but fair. FOLLOWED only if the answer shows every key point correctly, in the learner's own words; informal wording and small slips are fine unless the slip is the point being tested. A wrong idea, a missing key point, a vague answer, or a rule repeated without showing it is understood = NOT FOLLOWED.
Reply with exactly one line: "FOLLOWED: <why, briefly>" or "NOT FOLLOWED: <exactly what is missing or wrong>".`);

/** Parse the judge's one-line verdict; anything unclear counts as not followed. */
export function parseVerdict(reply: string) {
  const m = reply.trim().match(/^\**\s*(NOT FOLLOWED|FOLLOWED)\**\s*[:\-–]?\s*(.*)/is);
  return m ? { followed: m[1]!.toUpperCase() === "FOLLOWED", reason: m[2]!.split("\n")[0]!.trim() || "(no reason given)" } : { followed: false, reason: `unclear verdict: ${reply.slice(0, 120)}` };
}

/** Grades one open answer against the rubric. Separate session: it never saw the lesson chat or the tutor's hopes. */
const GRADE_PROMPT = definePrompt("grader", "Answer grader", "Scores open answers 0-100 against the rubric. Must reply with SCORE and WHY lines.", `You grade one learner answer. You get the task, the rubric (written by the tutor BEFORE the learner answered) and the answer.
Grade strictly and fairly, only against the task and rubric. 100 = every rubric point, correct and precise. 80-99 = right in every key point with a small imprecision. 50-79 = partly right: a key point missing, vague, or reasoning absent. Below 50 = wrong idea, or mostly missing. Informal wording is fine; correct-sounding words without the idea are not. Do not reward length.
Reply with exactly two lines:
SCORE: <0-100>
WHY: <one sentence: what earned or lost marks, quoting the answer>`);

/** Parse the grader's reply; anything without a clear score throws, so nothing is recorded by default. */
export function parseScore(reply: string) {
  const m = reply.match(/SCORE\W*(\d{1,3})/i);
  if (!m) throw new Error(`unclear grade: ${reply.slice(0, 120)}`);
  const why = reply.match(/WHY\W*(.+)/i)?.[1]?.trim() ?? "(no reason given)";
  return { score: Math.min(100, Number(m[1])), why };
}

const NOVICE_PROMPT = definePrompt("novice", "Teach-back novice", "Plays a curious beginner who reads your teach-back explanation.", "You are a curious, smart beginner. Read the explanation. Say in 2-4 short lines what you understood, what confused you, and ask the one question a beginner would ask next. Do not teach or grade.");
/** Desktop app: answers a side question while a practice question waits. */
const SIDE_PROMPT = definePrompt("side", "Side questions", "Answers what you ask while a question waits, without giving the answer away.", "You are Sage, the learner's tutor. A practice question is waiting for them and they asked you something first. Use the recent lesson chat. Answer clearly in Markdown, as briefly as the question allows: clarify wording, terms or the format, or re-explain an idea with a fresh example. Never give the answer to the waiting question or the step that solves it; if they ask for it, say you'll go through it right after they answer.");

const silentTest = (lesson: Lesson) => lesson.test?.pre
  ? 'Pretest answer recorded. Say nothing about whether it was right and do not teach; ask the next pretest question, or call pretest(action="finish") once all are asked.'
  : 'Final test answer recorded. Say nothing about whether it was right; ask the next new question, or call final_test(action="finish") once all are asked and graded.';
const targetNode = (lesson: Lesson, review_node?: number) => review_node !== undefined && lesson.nodes[review_node - 1] ? review_node - 1 : Math.min(lesson.current, lesson.nodes.length - 1);
/** What the app shows the learner after a graded answer (never during tests: those stay silent). */
export interface Verdict { right: boolean; score: number; label: "correct" | "partly" | "wrong"; why?: string; answer?: string }
const withVerdict = <R extends { content: unknown[] }>(r: R, v: Verdict) => ({ ...r, details: { verdict: v } as unknown as undefined });
export const verdictOf = (lesson: Lesson, score: number, why?: string, answer?: string): Verdict => {
  const pass = RULES[strictnessOf(lesson)].score;
  return { right: score >= pass, score, label: score >= pass ? "correct" : score >= 50 ? "partly" : "wrong", ...(why ? { why } : {}), ...(answer ? { answer } : {}) };
};
const TOOL_FOR = (k: Activity) => k === "mcq" ? "quiz" : k === "teach_back" ? "teach_back" : `kind=${k}`;
const practice = (lesson: Lesson, node: number) => lesson.attempts.filter(a => a.node === node && !a.exit && !a.review && !a.final);

// How the learner answers, whatever the kind: every ask_question kind is typed, so kinds alone can still feel like
// "free response after free response". Format variety is checked on its own, for every subject.
export const FORMATS = ["quiz", "ask_question", "activity", "teach_back"] as const;
export type Format = typeof FORMATS[number];
const FORMAT_HELP: Record<Format, string> = { quiz: "quiz (multiple choice)", ask_question: "ask_question (typed answer)", activity: "activity (interactive page: match, order, sort, cloze, table, plot, a simulation…)", teach_back: "teach_back (explain it to a novice)" };
export const formatOf = (a: Pick<Attempt, "activity" | "question">): Format =>
  a.activity === "mcq" ? "quiz" : a.activity === "teach_back" ? "teach_back" : a.question.includes("[interactive: ") ? "activity" : "ask_question";

/** The format to try next on a node: one not used last, the least used so far (teach-back once there is something to
 *  explain). A suggestion, never a rule: the tutor may pick another format that tests the next facet better. */
export function nextFormat(lesson: Lesson, node: number): Format | undefined {
  const own = practice(lesson, node), last = own.at(-1);
  if (!last) return undefined;
  const count = (f: Format) => own.filter(a => formatOf(a) === f).length;
  return FORMATS.filter(f => f !== formatOf(last) && (f !== "teach_back" || own.length >= 2)).sort((a, b) => count(a) - count(b))[0];
}

/** Formats and kinds used on a node, a run of the same format, a suggested next format, and the questions already asked.
 *  Sent after every graded answer and in the tutor's prompt every turn: it promotes variety, it never refuses a question. */
export function variety(lesson: Lesson, node: number) {
  const own = practice(lesson, node);
  if (!own.length) return "";
  const count = (f: Format) => own.filter(a => formatOf(a) === f).length;
  const fUsed = FORMATS.filter(count).map(f => `${FORMAT_HELP[f].split(" (")[0]} ×${count(f)}`), fUnused = FORMATS.filter(f => !count(f));
  const used = ACTIVITIES.filter(k => own.some(a => a.activity === k)).map(k => `${TOOL_FOR(k)} ×${own.filter(a => a.activity === k).length}`);
  const unused = ACTIVITIES.filter(k => !own.some(a => a.activity === k)).map(TOOL_FOR);
  const last = formatOf(own.at(-1)!), streak = own.length - 1 - own.findLastIndex(a => formatOf(a) !== last);
  const next = nextFormat(lesson, node);
  return [`\nVariety on node ${node + 1}: formats so far ${fUsed.join(", ")}${fUnused.length ? `; not used here yet: ${fUnused.join(", ")}` : ""}.`,
    streak >= 2 ? `The last ${streak} were all ${FORMAT_HELP[last]}: to the learner that is the same task again, however the kind changes.` : "",
    next ? `Suggested next: ${FORMAT_HELP[next]}. Use it unless another format clearly tests the next facet better.` : "",
    `Also change the kind (used: ${used.join(", ")}; not yet: ${unused.join(", ") || "none"}) and test a new facet.`,
    `Already asked here (do not reuse these ideas): ${own.slice(-6).map(a => `"${a.question.slice(0, 90)}"`).join("; ")}.`].filter(Boolean).join(" ");
}

/** Attach an attempt to the current node, or to a review node when that node is due for a delayed check. */
export function startAttempt(lesson: Lesson, activity: Activity, question: string, answer: string, review_node?: number, now = new Date()): Attempt {
  const node = targetNode(lesson, review_node);
  const exit = inExit(lesson);
  const final = inTest(lesson) && node === lesson.test!.node ? lesson.test!.id : undefined;
  const review = !exit && !final && node !== lesson.current && !!lesson.nodes[node]!.shortTermAt && isDelayed(lesson.attempts, node, now);
  const attempt: Attempt = { id: randomUUID().slice(0, 8), node, activity, question, answer, at: now.toISOString(), ...(review ? { review } : {}), ...(exit ? { exit } : {}), ...(final ? { final } : {}) };
  lesson.attempts.push(attempt);
  return attempt;
}

/** Score an attempt and update mastery. Returns the status line the tutor sees. */
export function scoreAttempt(lesson: Lesson, attempt: Attempt, score: number, supported: boolean) {
  attempt.score = Math.max(0, Math.min(100, Math.round(score)));
  if (supported) attempt.supported = true;
  if (attempt.exit) return `Exit check answer recorded. Say nothing about whether it was right; ask the next unseen question, or call exit_check(action="finish") when done.`;
  if (attempt.final) return silentTest(lesson);
  const node = lesson.nodes[attempt.node]!;
  const note = update(node, lesson.attempts, attempt.node, attempt, lesson.longTerm, strictnessOf(lesson));
  if (inTest(lesson)) return silentTest(lesson); // the earlier-node question inside a final test: recorded, still no feedback
  const gaps = nodeGaps(node, lesson.attempts, attempt.node, strictnessOf(lesson));
  return [note, `Node ${attempt.node + 1} "${node.title}": ${level(node, lesson.attempts, attempt.node).replace("_", "-")}${gaps.length ? `; still needed for short-term mastery: ${gaps.join("; ")}` : ""}.`,
    node.shortTermAt && attempt.node === lesson.current && !attempt.review ? "Short-term mastery is reached: call checkpoint now." : "", attempt.review ? "" : variety(lesson, attempt.node)].filter(Boolean).join(" ");
}

/** Start the current node's final test: unseen, unaided, no feedback until finish. Returns the tutor's instructions. */
export function startFinal(lesson: Lesson, now = new Date()) {
  const i = lesson.current, node = lesson.nodes[i];
  if (!node) return "No current node.";
  if (inTest(lesson)) return "A final test is already running: ask its questions, then finish it.";
  if (node.shortTermAt) return `"${node.title}" is already mastered: call checkpoint.`;
  const strictness = strictnessOf(lesson), r = RULES[strictness];
  const gaps = shortTermGaps(lesson.attempts, i, strictness);
  if (gaps.length) return `Not yet: practice still needs ${gaps.join("; ")}. Fill those first.`;
  if (node.finalFailedAt) {
    const afterTest = lesson.attempts.slice(lesson.attempts.map(a => a.node === i && !!a.final).lastIndexOf(true) + 1);
    const since = afterTest.filter(a => a.node === i && !a.supported && (a.score ?? 0) >= r.score).length;
    if (since < 2) return `Not yet: after a failed final test, the learner needs ${2 - since} more correct practice answer${since ? "" : "s"} on the missed points (new questions) before a retake.`;
  }
  lesson.test = { id: randomUUID().slice(0, 8), node: i, startedAt: now.toISOString() };
  const earlier = mixDue(lesson, 0);
  return `Final test on node ${i + 1} "${node.title}" started. Ask exactly ${r.finalQuestions} NEW questions on this node, one at a time, in the real exam/task format, each a different kind of activity and covering its main subtopics and nuances${earlier !== undefined ? `, plus ONE question on earlier node ${earlier + 1} ("${lesson.nodes[earlier]!.title}") with review_node=${earlier + 1}` : ""}. No hints, teaching, confirmations or feedback until final_test(action="finish"). Open answers are graded independently as they come in. Passing needs ${r.finalRight} of ${r.finalQuestions} right at ${r.score}+.`;
}

/** Score the running final test. Passed: the node is mastered. Not passed: it stays open and must be re-practised before a retake. */
export function finishFinal(lesson: Lesson, now = new Date()) {
  if (!inTest(lesson)) return 'No final test is running: call final_test(action="start").';
  if (lesson.test!.pre) return 'A pretest is running, not a final test: call pretest(action="finish").';
  const t = lesson.test!, node = lesson.nodes[t.node]!, r = RULES[strictnessOf(lesson)];
  const answers = lesson.attempts.filter(a => a.final === t.id);
  if (answers.some(a => a.score === undefined)) return "A final-test answer has no grade yet: ask that question again, then finish.";
  if (answers.length < r.finalQuestions) return `Only ${answers.length} of ${r.finalQuestions} questions asked: ask ${r.finalQuestions - answers.length} more new one${r.finalQuestions - answers.length === 1 ? "" : "s"} on this node first.`;
  t.done = true;
  const ok = (a: Attempt) => !a.supported && (a.score ?? 0) >= r.score;
  const right = answers.filter(ok).length, at = now.toISOString();
  const missed = answers.filter(a => !ok(a)).map(a => `"${a.question.slice(0, 90)}" (answered: "${a.answer.slice(0, 60)}")`);
  const earlier = lesson.attempts.filter(a => !a.final && a.at >= t.startedAt && a.node !== t.node && a.score !== undefined);
  const earlierLine = earlier.length ? ` Earlier-node question${earlier.length > 1 ? "s" : ""}: ${earlier.map(a => `node ${a.node + 1} ${ok(a) ? "right" : "MISSED (it will come back soon)"}`).join(", ")}.` : "";
  if (t.out) {
    if (right < r.finalRight) return `Test-out NOT passed (${right}/${answers.length}; needs ${r.finalRight}). Missed: ${missed.join("; ") || "none"}. Tell the learner kindly: it's worth learning properly after all. Then teach the node (the lesson first, checked with lesson_check), leading with what they missed and going quickly over what they showed.`;
    node.finalPassedAt = at; master(node, at, lesson.longTerm); node.done = true;
    return `Test-out PASSED (${right}/${answers.length}): "${node.title}" is mastered (short-term; reviews will check it later). ${missed.length ? `Go over the one miss briefly: ${missed.join("; ")}. ` : ""}${goTo(lesson, nextNode(lesson.nodes, t.node))}`;
  }
  if (right >= r.finalRight) {
    node.finalPassedAt = at; delete node.finalFailedAt;
    const note = shortTermGaps(lesson.attempts, t.node, strictnessOf(lesson)).length ? "" : master(node, at, lesson.longTerm);
    return `Final test PASSED (${right}/${answers.length}). ${note}${earlierLine} Tell the learner their result, go over ${missed.length ? `the missed question: ${missed.join("; ")}` : "one key point briefly"}, then call checkpoint.`;
  }
  node.finalFailedAt = at;
  return `Final test NOT passed (${right}/${answers.length}; needs ${r.finalRight}). Missed: ${missed.join("; ")}.${earlierLine} Show the learner the result and each miss, re-teach exactly those points, practise them with new questions, then retake final_test with all-new questions. The node stays open.`;
}

/** The learner thinks they know a node: an unaided test on it, with no lesson first. Passing masters it and moves on. */
export function startTestOut(lesson: Lesson, i: number, now = new Date()) {
  const node = lesson.nodes[i]!, r = RULES[strictnessOf(lesson)];
  lesson.current = i;
  lesson.test = { id: randomUUID().slice(0, 8), node: i, startedAt: now.toISOString(), out: true };
  return `The learner says they already know node ${i + 1} "${node.title}" and chose to TEST OUT of it. A test is running now. Ask exactly ${r.finalQuestions} NEW questions on this node, one at a time, at exam level, each a different kind, covering all of it including the hard points (rubrics as usual). No teaching, hints or feedback until final_test(action="finish"). Passing needs ${r.finalRight} of ${r.finalQuestions} at ${r.score}+: the node is then mastered and you move on; otherwise you teach it.`;
}

/** Skip without testing: the node is left with gaps (not mastered) and the lesson moves on. */
export function skipNode(lesson: Lesson, i: number) {
  lesson.nodes[i]!.done = true;
  if (lesson.test && !lesson.test.done && lesson.test.node === i) lesson.test.done = true;
  return i === lesson.current ? `The learner skipped node ${i + 1} "${lesson.nodes[i]!.title}" without testing it (not mastered; don't bring it up). ${goTo(lesson, nextNode(lesson.nodes, i))}` : undefined;
}

/** PTASD step 2 (test): an unaided pretest on the current node BEFORE it is studied. Answers never count toward mastery. */
export function startPretest(lesson: Lesson, now = new Date()) {
  const i = lesson.current, node = lesson.nodes[i];
  if (lesson.method !== "ptasd") return "Pretests are only for PTASD lessons (/ptasd). Teach this node first.";
  if (!node) return "No current node.";
  if (inTest(lesson)) return "A test is already running: ask its questions, then finish it.";
  if (node.pretest || node.taughtAt || node.shortTermAt) return `"${node.title}" is past its pretest: study the gaps, then practise.`;
  const n = Math.max(3, RULES[strictnessOf(lesson)].finalQuestions);
  lesson.test = { id: randomUUID().slice(0, 8), node: i, startedAt: now.toISOString(), pre: true };
  return `Pretest on node ${i + 1} "${node.title}" started. Ask ${n} questions, one at a time, covering the node's main subtopics (mix kinds; exam format if there is an exam; give each a rubric). It finds what to study, so include the harder points. No teaching, hints or feedback until pretest(action="finish"). Tell the learner once that "I don't know" is a fine answer here.`;
}

/** PTASD step 3 (assess): score the pretest and say what to study. */
export function finishPretest(lesson: Lesson, now = new Date()) {
  const t = lesson.test;
  if (!t?.pre || t.done) return 'No pretest is running: call pretest(action="start").';
  const answers = lesson.attempts.filter(a => a.final === t.id);
  if (answers.length < 3) return `Only ${answers.length} question${answers.length === 1 ? "" : "s"} asked: ask at least ${3 - answers.length} more first.`;
  t.done = true;
  const r = RULES[strictnessOf(lesson)], node = lesson.nodes[t.node]!;
  const ok = (a: Attempt) => (a.score ?? 0) >= r.score;
  const missed = answers.filter(a => !ok(a)).map(a => `"${a.question.slice(0, 90)}"${a.graded ? ` (${a.graded.slice(0, 90)})` : ""}`);
  node.pretest = { at: now.toISOString(), right: answers.length - missed.length, total: answers.length, missed };
  return `Pretest done: ${node.pretest.right}/${answers.length} right. ${missed.length ? `Missed or weak: ${missed.join("; ")}.` : "Nothing missed."}
ASSESS: tell the learner in a few lines what they already have and exactly what is missing (no scores per question, no judgement). Then STUDY: teach only what is missing or shaky, one idea per message, each checked with lesson_check; skip what they showed. Then start_practice; practice and the final test are the "do it again" step with new questions.`;
}

// A question waiting for the learner survives a session switch (and closing the app): Pi aborts the turn, the aborted
// tool call stays in the session, and on return (/sage-resume from the desktop app) Sage asks the same question again.
export const QUESTION_TOOLS = ["quiz", "ask_question", "activity", "teach_back", "lesson_check"];
const ABORTED = "Operation aborted"; // Pi's own text for an aborted tool call
/** A dialog that gives way when the turn is stopped (editor dialogs take no signal of their own). */
const waitFor = <T>(p: Promise<T>, signal?: AbortSignal) => !signal ? p : new Promise<T>((ok, fail) => {
  const stop = () => fail(new Error(ABORTED));
  if (signal.aborted) return stop();
  signal.addEventListener("abort", stop, { once: true });
  p.then(v => { signal.removeEventListener("abort", stop); ok(v); }, e => { signal.removeEventListener("abort", stop); fail(e); });
});
/** The question the learner never answered, when the session ends on one: its tool call was aborted, nothing came after. */
export function waitingQuestion(branch: any[]): { name: string; args: Record<string, unknown> } | null {
  for (let k = branch.length - 1; k >= 0; k--) {
    const m = branch[k]?.type === "message" ? branch[k].message : null;
    if (branch[k]?.type === "custom_message" && branch[k].customType === "sage-reask") return null; // asked again and answered
    if (!m || m.role === "toolResult" || m.role === "custom") continue;
    if (m.role !== "assistant") return null; // the learner wrote after it
    const calls = (m.content ?? []).filter((c: any) => c?.type === "toolCall");
    if (!calls.length && m.stopReason === "aborted") continue; // the empty reply Pi keeps for a stopped turn
    const call = calls.find((c: any) => QUESTION_TOOLS.includes(c.name));
    if (!call) return null;
    const res = branch.slice(k + 1).find(e => e?.type === "message" && e.message?.role === "toolResult" && e.message.toolCallId === call.id)?.message;
    const aborted = !res || (res.isError && JSON.stringify(res.content ?? "").includes(ABORTED));
    return aborted ? { name: call.name, args: call.arguments ?? {} } : null;
  }
  return null;
}

/** Images pasted or drawn in an answer arrive inline as data URLs: save each in the study and point to its file. */
export function saveImages(study: string, answer: string | undefined) {
  return answer?.replace(/\[image: data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)\]/g, (_, ext: string, b64: string) => {
    const dir = join(study, "answers"); mkdirSync(dir, { recursive: true });
    const file = join(dir, `${randomUUID().slice(0, 8)}.${ext === "jpeg" ? "jpg" : ext}`);
    writeFileSync(file, Buffer.from(b64, "base64"));
    return `[attached file: ${file}]`;
  });
}
// An answer with files (scrap work, a photo, a document) lets the grader read them; a plain answer needs no tools.
const ATTACHED = /\[attached file: [^\]\n]+\]/;
const attachTools = (answer: string) => ATTACHED.test(answer) ? ["read"] : [];
const seeFiles = (answer: string) => ATTACHED.test(answer) ? "\n\n(The images below are part of the answer. Open any other [attached file: …] with the read tool: it is part of the answer too.)" : "";
const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
/** The answer's image files (drawings, photos of work), so the grader and the tutor see them without a tool call. */
export function answerImages(answer: string) {
  return [...answer.matchAll(/\[attached file: ([^\]\n]+)\]/g)].flatMap(([, path]) => {
    const mimeType = IMAGE_TYPES[path!.split(".").pop()!.toLowerCase()];
    try { return mimeType && statSync(path!).size < 8e6 ? [{ type: "image" as const, data: readFileSync(path!).toString("base64"), mimeType }] : []; }
    catch { return []; } // moved or unreadable: the path is still in the text
  }).slice(0, 6);
}
/** A tool result with the learner's images after its text: the tutor sees the work it gives feedback on. */
const withImages = <R extends { content: unknown[] }>(r: R, answer: string): R => ({ ...r, content: [...r.content, ...answerImages(answer)] });

export function activityTools(study: string, agentDir: string, judge: Judge = (ctx, question, expected, answer, signal) =>
  subagent(ctx, agentDir, study, JUDGE_PROMPT(study), `Check question: ${question}\n\nKey points a correct answer must show:\n${expected}\n\nLearner's answer:\n${answer}${seeFiles(answer)}`, signal, attachTools(answer), answerImages(answer)),
  grader: Judge = (ctx, question, expected, answer, signal) =>
  subagent(ctx, agentDir, study, GRADE_PROMPT(study), `Task: ${question}\n\nRubric:\n${expected || "(none given: grade against the task alone)"}\n\nLearner's answer:\n${answer}${seeFiles(answer)}`, signal, attachTools(answer), answerImages(answer))) {
  const store = lessonStore(study);
  type Result = { content: (ReturnType<typeof text>["content"][number] | ReturnType<typeof answerImages>[number])[]; details: undefined };
  const withLesson = async (ctx: ExtensionContext, fn: (lesson: Lesson) => Promise<Result> | Result, checkMastery = false): Promise<Result> => {
    const lesson = store.load();
    if (!lesson?.nodes.length) return text("No lesson nodes yet: start with set_plan.");
    try { return await fn(lesson); } finally { store.save(lesson, checkMastery ? ctx : undefined); refreshFooter(study, ctx); }
  };
  return (api: ExtensionAPI) => {
    const own = new Map<string, any>(); // this file's tools, so /sage-resume can run a question itself
    const registerTool: ExtensionAPI["registerTool"] = (t: any) => { own.set(t.name, t); api.registerTool(t); };
    registerTool({
      name: "quiz", label: "Multiple choice",
      description: "Multiple-choice check the learner answers with arrow keys; graded by the host and recorded as evidence. Use AFTER teaching. Wrong options should be real misconceptions. Good for telling similar ideas apart; it cannot alone prove mastery.",
      parameters: Type.Object({ question: Type.String(), options: Type.Array(Type.String(), { minItems: 2, maxItems: 6 }), correct: Type.Integer({ minimum: 0, description: "index of the right option" }), review_node: reviewNode }),
      execute: (_id, { question, options, correct, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const choice = await waitFor(ctx.ui.select(question, [...options, "I don't know"]), signal);
        if (choice === undefined) return text("The learner closed the question; nothing was recorded.");
        const why = choice === "I don't know" ? "" : (await waitFor(ctx.ui.input("Why? And how sure are you? (optional, Enter to skip)"), signal))?.trim() ?? "";
        const attempt = startAttempt(lesson, "mcq", question, `${choice}${why ? ` — ${why}` : ""}`, review_node);
        const right = options.indexOf(choice) === correct;
        const status = scoreAttempt(lesson, attempt, right ? 100 : 0, false);
        if (attempt.exit || inTest(lesson)) return text(status);
        const verdict = choice === "I don't know" ? "The learner doesn't know: teach it (explanation + worked example) before asking again." : `Learner chose "${choice}": ${right ? "correct" : `wrong (right answer: "${options[correct]}")`}.${why ? ` Their reasoning/confidence: "${why}". Respond to the reasoning; flag sure-but-wrong or right-for-the-wrong-reason.` : ""}`;
        const shown = choice === "I don't know" ? undefined : verdictOf(lesson, right ? 100 : 0, right ? undefined : `The answer was: ${options[correct]}`, choice);
        const out = text(`${verdict}\n${status}\nAfter brief feedback, keep going in this same reply (retry, next step or next activity); never end on feedback alone.${reviewNudge(lesson)}`);
        return shown ? withVerdict(out, shown) : out;
      }),
    });

    // Open answers: the tutor commits a rubric (`expected`) BEFORE the learner answers; an independent grader (a separate
    // session that never saw the lesson chat) scores the answer against it. The tutor never scores its own question.
    const kind = Type.Union(OPEN_KINDS.map(k => Type.Literal(k)), { description: OPEN_KINDS.map(k => `${k}: ${KIND_HELP[k]}`).join("; ") });
    const expected = Type.String({ description: "rubric, written now before the answer: the key points a full-marks answer shows, and what loses marks" });
    const supported = Type.Optional(Type.Boolean({ description: "true if you gave a hint, a worked version of this problem or the answer first (helps learning, not mastery)" }));
    const gradeIt = async (ctx: ExtensionContext, lesson: Lesson, attempt: Attempt, support: boolean, signal?: AbortSignal, extra = ""): Promise<Result> => {
      ctx.ui.setStatus("sage-work", "Grading your answer…");
      let g: { score: number; why: string } | undefined;
      try { g = parseScore(await grader(ctx, attempt.question, attempt.expected ?? "", attempt.answer, signal)); }
      catch { g = undefined; }
      finally { ctx.ui.setStatus("sage-work", undefined); }
      if (!g) {
        lesson.attempts.splice(lesson.attempts.indexOf(attempt), 1);
        return text("The independent grader could not run or gave no clear score; nothing was recorded. Tell the learner briefly, then ask a NEW question of the same kind.");
      }
      attempt.graded = g.why;
      const status = scoreAttempt(lesson, attempt, g.score, support);
      if (attempt.exit || attempt.final || inTest(lesson)) return text(status);
      return withVerdict(withImages(text(`Learner's answer (counts for node ${attempt.node + 1} "${lesson.nodes[attempt.node]!.title}"${attempt.review ? ", delayed review" : ""}):\n${attempt.answer}\n${extra}\nIndependent grade: ${g.score}/100. ${g.why}\n${status}\nNow give feedback that leads to a fix: quote what was right and what was wrong, and let them repair the main error (a retry with a NEW question of another kind if it was wrong). If right, go on: next teaching step, next activity, or checkpoint once mastered. Never end your reply on feedback alone.${reviewNudge(lesson)}`), attempt.answer), verdictOf(lesson, g.score, g.why));
    };
    const noAnswer = (lesson: Lesson, k: Activity, question: string, review_node?: number) =>
      inExit(lesson) || inTest(lesson) ? text(scoreAttempt(lesson, startAttempt(lesson, k, question, "(no answer)", review_node), 0, false))
        : text("The learner didn't answer (doesn't know or skipped): teach it, nothing was recorded.");

    registerTool({
      name: "ask_question", label: "Question",
      description: "Open question the learner answers in an editor. It is graded at once by an independent grader against your rubric. Use AFTER teaching; vary the kind; never repeat a question they've seen.",
      parameters: Type.Object({ kind, question: Type.String(), expected, supported, review_node: reviewNode }),
      execute: (_id, { kind, question, expected, supported, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const answer = saveImages(study, (await waitFor(ctx.ui.editor(`${question}\n\n(Type your answer. Leave empty if you don't know.)`), signal))?.trim());
        if (!answer) return noAnswer(lesson, kind, question, review_node);
        const attempt = startAttempt(lesson, kind, question, answer, review_node); attempt.expected = expected;
        return gradeIt(ctx, lesson, attempt, !!supported, signal);
      }),
    });

    registerTool({
      name: "activity", label: "Interactive activity",
      description: `An interactive page in the learner's browser pane, graded like ask_question. Use it often: about one activity in three on each node, and always when doing beats typing (ordering, sorting, matching, plotting, labelling a diagram, a simulation, a step-by-step worked problem, a lab). Either pick a ready template with data (fast, always works): ${Object.entries(TEMPLATES).map(([k, v]) => `${k} ${v}`).join("; ")}. Or write your own full HTML page (simulation, drag-and-drop, diagram to label, a game, anything; CDN libraries are fine) that calls sage.submit(text) with the learner's full answer as readable text. Never put the answer in the page.`,
      parameters: Type.Object({ kind, title: Type.String(), question: Type.String({ description: "the task in words, as it will be graded" }), expected,
        template: Type.Optional(Type.Union(Object.keys(TEMPLATES).map(k => Type.Literal(k)))), data: Type.Optional(Type.Record(Type.String(), Type.Any())),
        html: Type.Optional(Type.String({ description: "your own full HTML document (instead of a template)" })), supported, review_node: reviewNode }),
      execute: (_id, { kind, title, question, expected, template, data, html, supported, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        if (!template && !html) return text("Give a template with data, or your own html.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const page = template ? templatePage(template as Template, data ?? {}, title, question) : html!;
        const dir = join(study, "activities"); mkdirSync(dir, { recursive: true });
        const file = join(dir, `${slug(title)}-${randomUUID().slice(0, 6)}.html`);
        writeFileSync(file, /<head[^>]*>/i.test(page) ? page.replace(/<head[^>]*>/i, m => m + SUBMIT_HELPER) : SUBMIT_HELPER + page);
        show(ctx, { title, file });
        const answer = saveImages(study, (await waitFor(ctx.ui.editor(`${question}\n\n(Work in the activity on the right. Its Submit button fills this box; check it, then send. Leave empty if you don't know.)`), signal))?.trim());
        if (!answer) return noAnswer(lesson, kind, question, review_node);
        const attempt = startAttempt(lesson, kind, `${question} [interactive: ${title}]`, answer, review_node); attempt.expected = expected;
        return gradeIt(ctx, lesson, attempt, !!supported, signal);
      }),
    });

    registerTool({
      name: "teach_back", label: "Teach it back (Feynman)",
      description: "Feynman inversion: the learner explains the current node in their own words to a curious novice (a subagent), who says what confused it. Graded at once by the independent grader against your rubric. Counts as explanation evidence. Use after the node is taught.",
      parameters: Type.Object({ topic: Type.String(), expected, review_node: reviewNode }),
      execute: (_id, { topic, expected, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask for the explanation in chat instead.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const explanation = saveImages(study, (await waitFor(ctx.ui.editor(`Explain "${topic}" as if to a friend who has never heard of it`), signal))?.trim());
        if (!explanation) return text("The learner skipped the teach-back; nothing was recorded.");
        const attempt = startAttempt(lesson, "teach_back", `Explain: ${topic}`, explanation, review_node); attempt.expected = expected;
        ctx.ui.setStatus("sage-work", "Novice is reading your explanation…");
        let novice = "";
        try { novice = await subagent(ctx, agentDir, study, NOVICE_PROMPT(study), `Topic: ${topic}\n\nExplanation:\n${explanation}`, signal, []); }
        catch { novice = "(the novice could not run)"; }
        finally { ctx.ui.setStatus("sage-work", undefined); }
        return gradeIt(ctx, lesson, attempt, false, signal, `Novice's reaction (show it to the learner):\n${novice}\n`);
      }),
    });
    registerTool({
      name: "lesson_check", label: "Are you following?",
      description: "During the LESSON (before practice): after each section, ask one short question to check the learner is following (explain in their own words, predict the next step, apply the rule once). Give `expected`: the key points a correct answer must show, written now, before you see the answer. An independent judge compares the answer with them. Not mastery evidence. Followed: teach the next section. Not followed: re-explain that section differently and check again with a new question.",
      parameters: Type.Object({ question: Type.String(), expected: Type.String({ description: "the key points a correct answer must show (committed before the learner answers)" }) }),
      execute: (_id, { question, expected }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        const node = lesson.nodes[lesson.current];
        if (!node) return text("No current node.");
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const answer = saveImages(study, (await waitFor(ctx.ui.editor(`Quick check (not graded):\n${question}\n\n(Answer in your own words. Leave empty if you're not following.)`), signal))?.trim());
        if (!answer) return text("The learner isn't following (empty answer). Re-explain the last section from a different angle, with a new example, then check again.");
        ctx.ui.setStatus("sage-work", "Checking your answer…");
        let verdict: { followed: boolean; reason: string };
        try { verdict = parseVerdict(await judge(ctx, question, expected, answer, signal)); }
        catch (error) { return text(`The independent check could not run (${(error as Error).message}); nothing was recorded. Ask a lesson_check again.`); }
        finally { ctx.ui.setStatus("sage-work", undefined); }
        (node.checks ??= []).push({ question, expected, answer, at: new Date().toISOString(), ...verdict });
        const count = followedChecks(node);
        return withImages(text(`Learner's answer: "${answer}"\nIndependent check: ${verdict.followed ? "FOLLOWED" : "NOT FOLLOWED"}: ${verdict.reason}\n${verdict.followed
          ? `Tell them briefly, then teach the next section, or, if the whole lesson is taught, call start_practice (${count}/${checksNeeded(lesson, node)} followed).`
          : "Tell them exactly what was missing or wrong, re-explain that part from a different angle with a new example, then check again with a NEW question."}`), answer);
      }),
    });

    registerTool({
      name: "start_practice", label: "Start practice",
      description: "Call once the whole lesson for the current node is taught and the learner has shown with lesson_check that they follow it. Unlocks the node's activities.",
      parameters: Type.Object({ summary: Type.String({ description: "one line: what the lesson covered and how well they followed" }) }),
      execute: (_id, { summary }, _signal, _update, ctx) => withLesson(ctx, lesson => {
        const node = lesson.nodes[lesson.current];
        if (!node) return text("No current node.");
        const have = followedChecks(node), last = node.checks?.at(-1);
        if (lesson.method === "ptasd" && !node.pretest && !node.shortTermAt) return text(`Not yet: this is a PTASD node. ${PTASD_START}`);
        const need = checksNeeded(lesson, node);
        if (!node.taughtAt && have < need) return text(`Not yet: only ${have} of ${need} lesson checks followed. Finish teaching the sections and check each with lesson_check.`);
        if (!node.taughtAt && !last?.followed) return text(`Not yet: the latest check was not followed (${last?.reason}). Re-explain that part and pass a new lesson_check first.`);
        node.taughtAt ??= new Date().toISOString();
        if (ctx.hasUI) ctx.ui.notify(`Lesson done: ${summary}. Practice starts now.`, "info");
        return text(`Practice unlocked for node ${lesson.current + 1}. Start the first activity now; vary the kind every time.`);
      }),
    });

    // /skip [n]: the learner skips a node they think they know, by testing out or just moving on.
    // Desktop app: the learner chats with Sage while a question waits (the main turn is blocked on that question).
    // A child session answers with the recent chat as context; the Q&A reaches the tutor when its turn resumes.
    const plain = (c: unknown) => typeof c === "string" ? c : Array.isArray(c) ? c.filter((p: any) => p?.type === "text").map((p: any) => p.text).join("\n") : "";
    api.registerCommand("sage-side", { description: "(desktop app) ask Sage while a question waits", handler: async (args, ctx) => {
      let p: { id?: unknown; q?: unknown; pending?: unknown };
      try { p = JSON.parse(args); } catch { return; }
      const id = String(p.id ?? ""), q = String(p.q ?? "").trim().slice(0, 4000), pending = String(p.pending ?? "").slice(0, 3000);
      if (!q) return;
      const chat = (ctx.sessionManager.getBranch() as any[])
        .flatMap(e => e.type === "message" && (e.message?.role === "user" || e.message?.role === "assistant") ? [`${e.message.role === "user" ? "Learner" : "Sage"}: ${plain(e.message.content).trim()}`] : [])
        .filter(l => l.length > 12).slice(-12).join("\n\n").slice(-12_000);
      const reply = (a: string, error = false) => ctx.ui.setWidget("sage-side", [JSON.stringify({ id, a, error })]);
      // Not awaited: the app gets its answer through the widget, and the RPC call returns at once.
      void subagent(ctx, agentDir, study, SIDE_PROMPT(study), `Recent lesson chat:\n${chat || "(none)"}\n\nThe waiting question: ${pending || "(not shown)"}\n\nLearner asks: ${q}`, undefined, ["read"])
        .then(a => {
          reply(a);
          // details: the app shows the pair in the chat, where it was asked (the text is for the tutor).
          api.sendMessage({ customType: "sage-side", content: `While the question was waiting, the learner asked: "${q}"\nThey were told:\n${a}`, display: false, details: { q, a } }, { deliverAs: "steer" });
        })
        .catch(e => reply(`Sage could not answer that: ${(e as Error).message}`, true));
    } });
    // Back in a session that ended on an unanswered question (switched away, or the app closed): ask it again, unchanged.
    // Instant: the question tool runs here with its saved arguments (no model turn); only the outcome goes to Sage.
    api.registerCommand("sage-resume", { description: "(desktop app) re-ask a question that was waiting when the session was left", handler: async (_args, ctx) => {
      const q = ctx.isIdle() && ctx.hasUI ? waitingQuestion(ctx.sessionManager.getBranch() as any[]) : null;
      const tool = q && own.get(q.name);
      if (!q || !tool) return;
      let out: string;
      try { out = plain((await tool.execute(`resume-${randomUUID().slice(0, 8)}`, q.args, undefined, undefined, ctx))?.content); }
      catch (e) { out = `The question could not run again (${(e as Error).message}).`; }
      api.sendMessage({ customType: "sage-reask", display: false,
        content: `The learner left the session while your ${q.name} question was waiting, came back, and the same question was shown again. Its result:\n${out}` },
      { triggerTurn: true });
    } });
    api.registerCommand("skip", { description: "Skip a node you already know: /skip [node number] (test out of it, or just skip)", handler: async (args, ctx) => {
      const lesson = store.load();
      if (!lesson?.nodes.length || !ctx.hasUI) { ctx.ui.notify("No lesson plan yet.", "info"); return; }
      const i = (Number.parseInt(args, 10) || lesson.current + 1) - 1, node = lesson.nodes[i];
      if (!node) { ctx.ui.notify(`There is no node ${i + 1}.`, "error"); return; }
      if (node.shortTermAt || node.done) { ctx.ui.notify(`"${node.title}" is already done.`, "info"); return; }
      if (inExit(lesson) || inTest(lesson)) { ctx.ui.notify("Finish the running test first.", "warning"); return; }
      const r = RULES[strictnessOf(lesson)];
      const TEST = `Prove it: a short test (${r.finalQuestions} questions, no help). Pass = mastered`, SKIP = "Just skip it (not marked as mastered)";
      const choice = await ctx.ui.select(`Skip node ${i + 1}: "${node.title}"?`, [TEST, SKIP]);
      if (!choice) return;
      const say = (m: string) => ctx.isIdle() ? api.sendUserMessage(m) : api.sendUserMessage(m, { deliverAs: "steer" });
      const msg = choice === TEST ? startTestOut(lesson, i) : skipNode(lesson, i);
      store.save(lesson); refreshFooter(study, ctx);
      if (msg) say(msg); else ctx.ui.notify(`Node ${i + 1} will be skipped (not mastered).`, "info");
    } });

    registerTool({
      name: "pretest", label: "PTASD pretest",
      description: "PTASD lessons only (step 2, test). start: right after the preread and before any teaching, begins an unaided pretest on the current node; ask its questions with ask_question / quiz / activity (rubrics as usual), with no teaching or feedback. finish: once all are asked; the host scores it and lists what to study.",
      parameters: Type.Object({ action: Type.Union([Type.Literal("start"), Type.Literal("finish")]) }),
      execute: (_id, { action }, _signal, _update, ctx) => withLesson(ctx, lesson => text(action === "start" ? startPretest(lesson) : finishPretest(lesson))),
    });

    registerTool({
      name: "final_test", label: "Node final test",
      description: "Every node's final test, required for mastery. start: once its practice is complete (the host says so), begins an unaided test of new exam-format questions on the current node plus one on an earlier node. No hints or feedback until finish. finish: after all questions are asked and graded; the host scores it. Passed = node mastered; not passed = re-teach the misses, practise, and retake later with new questions.",
      parameters: Type.Object({ action: Type.Union([Type.Literal("start"), Type.Literal("finish")]) }),
      execute: (_id, { action }, _signal, _update, ctx) => withLesson(ctx, lesson => text(action === "start" ? startFinal(lesson) : finishFinal(lesson)), action === "finish"),
    });

    registerTool({
      name: "exit_check", label: "Exit check",
      description: "Cram only. start: begin the protected exit check (unseen questions in the exam's format, only the exam's aids, no hints or feedback until finish); ask them with quiz / ask_question, passing review_node for each question's node. finish: end it and get the report to show the learner.",
      parameters: Type.Object({ action: Type.Union([Type.Literal("start"), Type.Literal("finish")]) }),
      execute: (_id, { action }, _signal, _update, ctx) => withLesson(ctx, lesson => {
        if (lesson.mode !== "cram") return text("The exit check is for cram lessons (/cram).");
        if (action === "start") {
          // shortcut: a second exit check adds to the first one's results in the report; split them if learners retake often.
          lesson.exit = { startedAt: new Date().toISOString() };
          return text(exitStartText(lesson));
        }
        if (!inExit(lesson)) return text('No exit check is running: call exit_check(action="start") first.');
        lesson.exit!.done = new Date().toISOString();
        const report = cramReport(lesson), file = join(study, `report-${slug(lesson.topic)}.md`);
        writeFileSync(file, report);
        return text(`${report}\n\n(Saved to ${file}.) Show the learner this report as is. Then go through every missed question: their answer, the exact error, the fix, and a fresh similar question if time allows. Then: ${endSheetTask(study, lesson) || "offer a mixed review of the misses."}`);
      }),
    });
  };
}
