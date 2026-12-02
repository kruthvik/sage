// Activities: the only way evidence enters a node. Each records the learner's real answer.
// MCQ is graded by the host; open answers by an independent grader against a rubric the tutor wrote before the answer.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { isDelayed, level, master, nextNode, nodeGaps, RULES, shortTermGaps, update, type Activity, type Attempt } from "./mastery.ts";
import { templatePage, TEMPLATES, type Template } from "./templates.ts";
import { activityWidget, INLINE_TEMPLATES, REVISE } from "./study-widgets.ts";
import { drillStatus, goTo, practiceOf, lessonStore, methodOf, mixDue, ownerSession, PTASD_START, refreshFooter, reviewNudge, sessionKey, show, slug, strictnessOf, SUBMIT_HELPER, text, THEME_TOKENS, type Lesson } from "./lesson.ts";
import { cramReport, exitStartText } from "./cram.ts";
import { subagent } from "./tools.ts";
import { definePrompt } from "./prompts.ts";
import { endSheetTask } from "./resources.ts";
import { activityOf, askForm, checkItems, EXPECTED, FORM_ITEM, KIND, keyText, hostScore, needsGrader, QTEXT, REVIEW_NODE, waitFor, WIDGET_HELP, type AssessmentIdentity, type FormAnswers, type FormItem } from "./forms.ts";
export { askForm, FORM_MARK, type FormItem } from "./forms.ts";

/** Lesson fields only the learner's settings change (lesson.ts sage-lesson-set); a tool never overwrites them. */
const LESSON_SETTINGS = ["strictness", "level", "longTerm", "method", "budget", "minutes", "why", "difficulty", "goal"] as const;
const reviewNode = REVIEW_NODE;
const inExit = (lesson: Lesson) => !!lesson.exit && !lesson.exit.done;
export const inTest = (lesson: Lesson) => !!lesson.test && !lesson.test.done;
// ENGINEERING_DEFAULT: answered "are you following?" checks before a node's practice may start.
export const LESSON_CHECKS = 2;

/** Practice on the current node waits until its lesson was taught and followed (mix-ins, reviews and tests are exempt). */
export function needsLesson(lesson: Lesson, review_node?: number) {
  const i = targetNode(lesson, review_node), node = lesson.nodes[i];
  if (!node || i !== lesson.current || node.taughtAt || node.shortTermAt || inExit(lesson) || inTest(lesson)) return undefined;
  if (methodOf(lesson, i) === "drill") return undefined; // drill: questions from the start, no lesson
  if (methodOf(lesson) === "ptasd" && !node.pretest) return text(`Not yet: this is a PTASD node. ${PTASD_START}`);
  if (methodOf(lesson) === "ptasd") return text(`Not yet: STUDY comes first. Teach what the pretest showed is missing (${node.pretest!.missed.length ? node.pretest!.missed.join("; ") : "nothing was missed: call start_practice now"}), in sections checked with lesson_check (${followedChecks(node)}/${checksNeeded(lesson, node)} followed so far), then call start_practice.`);
  return text(`Not yet: teach node ${i + 1} "${node.title}" fully first. Give the lesson in sections (idea, rules, every subtopic and nuance, worked examples incl. exceptions and look-alikes) and after each section check the learner follows with lesson_check (${followedChecks(node)}/${LESSON_CHECKS} followed so far). Then call start_practice.`);
}

const followedChecks = (node: { checks?: { followed: boolean }[] }) => node.checks?.filter(c => c.followed).length ?? 0;
/** A PTASD node whose pretest had no misses needs no study: practice (the real test of the how) starts at once. */
const checksNeeded = (lesson: Lesson, node: Lesson["nodes"][number]) => methodOf(lesson) === "ptasd" && node.pretest && !node.pretest.missed.length ? 0 : LESSON_CHECKS;

/** Judges a lesson-check answer against key points the tutor committed to before seeing it. Separate session: it never saw the lesson chat. */
export type Judge = (ctx: ExtensionContext, question: string, expected: string, answer: string, signal?: AbortSignal) => Promise<string>;
const JUDGE_PROMPT = definePrompt("judge", "Lesson-check judge", "Decides whether a lesson-check answer shows the key points. Must reply FOLLOWED or NOT FOLLOWED.", `You check whether a learner followed one section of a lesson. You get the check question, the key points a correct answer must show (written by the tutor BEFORE the learner answered), and the learner's answer.
Judge what the QUESTION asked, not more. A correct answer to the question as written = FOLLOWED, even when it is short, informal or misspelled, and even when the key points list extras (working, terms, a reason) that the question did not explicitly ask for. If the question asked for a reason or the working, a correct result with no reason or working = NOT FOLLOWED. A wrong idea, a wrong result, a vague answer, or a rule repeated without applying it = NOT FOLLOWED. Never mark a right answer NOT FOLLOWED over wording.
Reply with exactly one line: "FOLLOWED: <why, briefly>" or "NOT FOLLOWED: <exactly what is missing or wrong>".`);

/** Parse the judge's one-line verdict; anything unclear counts as not followed. */
export function parseVerdict(reply: string) {
  const m = reply.trim().match(/^\**\s*(NOT FOLLOWED|FOLLOWED)\**\s*[:\-–]?\s*(.*)/is);
  return m ? { followed: m[1]!.toUpperCase() === "FOLLOWED", reason: m[2]!.split("\n")[0]!.trim() || "(no reason given)" } : { followed: false, reason: `unclear verdict: ${reply.slice(0, 120)}` };
}

/** Grades one open answer against the rubric. Separate session: it never saw the lesson chat or the tutor's hopes. */
const GRADE_PROMPT = definePrompt("grader", "Answer grader", "Scores open answers 0-100 against the rubric. Must reply with SCORE and WHY lines.", `You grade one learner answer. You get the task, the rubric (written by the tutor BEFORE the learner answered) and the answer.
Grade strictly and fairly, only against what the TASK asked. Any correct answer counts, even one the rubric did not list (another correct form, word or method). Never take marks for a reason, working or explanation the task did not ask for; if the task asked for one, it counts. 100 = every rubric point, correct and precise. 80-99 = right in every key point with a small imprecision. 50-79 = partly right: a key point missing, vague, or reasoning absent. Below 50 = wrong idea, or mostly missing. Informal wording is fine; correct-sounding words without the idea are not. Do not reward length.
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

/** Checks questions BEFORE the learner sees them: a wrong key or two right options is worse than no question. */
const CHECK_PROMPT = definePrompt("checker", "Question checker", "Solves every question before the learner sees it: exactly one right option, a correct key, a fair rubric.", `You check practice and test questions before a learner sees them. For each numbered question, solve it yourself first (use run to compute when it involves numbers), then check:
- Multiple choice: exactly ONE option is correct and it is the one marked right; no other option is also correct or defensible under a reasonable reading; the question is not ambiguous.
- Open question: the rubric is correct and complete (a fully right answer would get full marks under it), and nothing in it is wrong.
- Every question has the information it needs, and its facts, numbers and units are right.
Be strict about real errors and silent about style. Reply with JSON only: {"problems":[{"n":<question number>,"issue":"<what is wrong, and the fix>"}]}, or {"problems":[]} when all are right.`);
/** The checker's problems, or none when its reply cannot be read (a check never blocks the lesson). */
export function parseProblems(reply: string): { n: number; issue: string }[] {
  try { const p = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)).problems; return Array.isArray(p) ? p.filter((x: any) => Number.isInteger(x?.n) && typeof x.issue === "string") : []; }
  catch { return []; }
}
export type Checker = (ctx: ExtensionContext, input: string, signal?: AbortSignal) => Promise<string>;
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
/** What the learner's confidence says next to the grade: sure-but-wrong is a misconception to dig out; right-but-unsure needs one more go. */
export const sureLine = (a: Attempt, right: boolean) => !a.confidence ? "" : `They said they were: ${a.confidence}.${!right && /certain|fairly/.test(a.confidence) ? " Sure but wrong: a misconception, not a slip. Find the belief behind it and contrast it with the right idea." : right && /guess|unsure/.test(a.confidence) ? " Right but unsure: confirm why it is right, and ask it again later in a new form." : ""}\n`;
const practice = practiceOf;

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

/** Which format suits which facet. Advice for the tutor's own judgment, never a count to meet. */
export const FORMAT_FIT = "Formats that often fit: telling look-alikes apart → quiz with real misconceptions as wrong options; steps, a process or a timeline → activity order; terms ↔ meanings, causes ↔ effects → activity match; grouping cases → activity sort; side-by-side comparison → activity table; reading or sketching a graph → activity plot; code → activity code; a method, a calculation or an argument → ask_question; the whole idea in their own words → teach_back; something spatial or dynamic → your own activity page.";

/** The questions already asked on a node, and a note when one format has run for a while. Sent after every graded
 *  answer and in the tutor's prompt every turn. No counts and no quota: the tutor picks the format that fits. */
export function variety(lesson: Lesson, node: number) {
  const own = practice(lesson, node);
  if (!own.length) return "";
  const last = formatOf(own.at(-1)!), streak = own.length - 1 - own.findLastIndex(a => formatOf(a) !== last);
  const next = nextFormat(lesson, node);
  return [streak >= 3 ? `\nThe last ${streak} on node ${node + 1} were all ${FORMAT_HELP[last]}. If the next facet suits another format${next ? ` (e.g. ${FORMAT_HELP[next]})` : ""}, use it; if this format is still the best test, keep it.` : "",
    `\nAlready asked on node ${node + 1} (test a new facet; do not reuse these ideas): ${own.slice(-6).map(a => `"${a.question.slice(0, 90)}"`).join("; ")}.`].filter(Boolean).join(" ");
}

/** Is this "answer" the learner talking to Sage instead: asking to skip, or asking Sage something? */
export function talkingToSage(answer: string): "skip" | "message" | undefined {
  const a = answer.replace(CONFIDENCE, "").trim();
  if (a.length > 240) return undefined;
  if (/\b(skip( it| this| ahead)?|i (already )?(know|understand) (this|it|that)|move on|too much time|don'?t have time)\b/i.test(a)) return "skip";
  if (/\?\s*$/.test(a) && /\b(can|could|do|did|will|would|are) you\b|\bwhat do you mean\b|\bi don'?t (get|understand)\b|\bwhat (is|does|are)\b.*\b(mean|this)\b/i.test(a)) return "message";
  return undefined;
}
/** How sure the learner was, appended to an answer by the app: a word, or the slider's percentage. */
export const CONFIDENCE = /\s*\[confidence: ([a-z ]{3,20}|\d{1,3}%)\]\s*$/i;
const sureWords = (s: string) => { const n = parseInt(s); return Number.isNaN(n) ? s : `${n}% sure (${n < 25 ? "a guess" : n < 50 ? "unsure" : n < 80 ? "fairly sure" : "certain"})`; };
/** Attach an attempt to the current node, or to a review node when that node is due for a delayed check. */
export function startAttempt(lesson: Lesson, activity: Activity, question: string, answer: string, review_node?: number, now = new Date()): Attempt {
  const node = targetNode(lesson, review_node);
  const tag = answer.match(CONFIDENCE)?.[1]?.toLowerCase(), sure = tag && sureWords(tag);
  if (sure) answer = answer.replace(CONFIDENCE, "");
  const exit = inExit(lesson);
  const final = inTest(lesson) && node === lesson.test!.node ? lesson.test!.id : undefined;
  const review = !exit && !final && node !== lesson.current && !!lesson.nodes[node]!.shortTermAt && isDelayed(lesson.attempts, node, now);
  const attempt: Attempt = { id: randomUUID().slice(0, 8), node, activity, question, answer, at: now.toISOString(), ...(review ? { review } : {}), ...(exit ? { exit } : {}), ...(final ? { final } : {}), ...(sure ? { confidence: sure } : {}) };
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
  return `Final test on node ${i + 1} "${node.title}" started. Ask exactly ${r.finalQuestions} NEW questions on this node ALL AT ONCE in one question_set form (it records them as the test), in the real exam/task format at the lesson difficulty, each a different kind of activity and covering its main subtopics and nuances${earlier !== undefined ? `, plus ONE question on earlier node ${earlier + 1} ("${lesson.nodes[earlier]!.title}") with review_node=${earlier + 1}` : ""}. No hints, teaching, confirmations or feedback until final_test(action="finish"). Open answers are graded independently as they come in. Passing needs ${r.finalRight} of ${r.finalQuestions} right at ${r.score}+.`;
}

/** Score the running final test. Passed: the node is mastered. Not passed: it stays open and must be re-practised before a retake. */
export function finishFinal(lesson: Lesson, now = new Date()) {
  if (!inTest(lesson)) return 'No final test is running: call final_test(action="start").';
  if (lesson.test!.pre) return 'A pretest is running, not a final test: call pretest(action="finish").';
  if (lesson.test!.out) return finishTestOut(lesson, now);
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
  if (right >= r.finalRight) {
    node.finalPassedAt = at; delete node.finalFailedAt;
    const note = shortTermGaps(lesson.attempts, t.node, strictnessOf(lesson)).length ? "" : master(node, at, lesson.longTerm);
    return `Final test PASSED (${right}/${answers.length}). ${note}${earlierLine} Tell the learner their result, go over ${missed.length ? `the missed question: ${missed.join("; ")}` : "one key point briefly"}, then call checkpoint.`;
  }
  node.finalFailedAt = at;
  return `Final test NOT passed (${right}/${answers.length}; needs ${r.finalRight}). Missed: ${missed.join("; ")}.${earlierLine} Show the learner the result and each miss, re-teach exactly those points, practise them with new questions, then retake final_test with all-new questions. The node stays open.`;
}

/** The learner thinks they know a node: a short mixed quiz on it (the test_out tool), with no lesson first.
 *  Passing masters it and moves on. Always allowed: it overrides the teaching order and every repair rule. */
export function startTestOut(lesson: Lesson, i: number, now = new Date()) {
  const node = lesson.nodes[i]!;
  lesson.current = i;
  lesson.test = { id: randomUUID().slice(0, 8), node: i, startedAt: now.toISOString(), out: true };
  return `The learner says they already know node ${i + 1} "${node.title}" and chose to TEST OUT of it. Call test_out now with a short mixed quiz on this node (its description says how to build it). No teaching first.`;
}

/** Test-out pass rule: the share of right answers reaches the lesson's mark (70 / 80 / 90 %), and at least one open
 *  answer is right, so guessing the multiple choice alone can never pass. */
export function testOutPassed(lesson: Lesson, answers: Attempt[]) {
  const r = RULES[strictnessOf(lesson)], ok = (a: Attempt) => !a.supported && (a.score ?? 0) >= r.score;
  const right = answers.filter(ok).length;
  return { right, total: answers.length, passed: answers.length > 0 && right * 100 >= r.score * answers.length && answers.some(a => a.activity !== "mcq" && ok(a)) };
}

/** Score a running test-out from its recorded answers. Passed: mastered, move on. Not passed: teach the node. */
export function finishTestOut(lesson: Lesson, now = new Date()) {
  const t = lesson.test;
  if (!t?.out || t.done) return "No test-out is running.";
  const node = lesson.nodes[t.node]!, r = RULES[strictnessOf(lesson)];
  const answers = lesson.attempts.filter(a => a.final === t.id);
  t.done = true;
  const { right, total, passed } = testOutPassed(lesson, answers);
  const missed = answers.filter(a => a.supported || (a.score ?? 0) < r.score).map(a => `"${a.question.slice(0, 200)}" (answered: "${a.answer.slice(0, 120)}"${a.expected ? `; right: ${a.expected.slice(0, 200)}` : ""}${a.graded ? `; grader: ${a.graded.slice(0, 160)}` : ""})`);
  const results = `Results to show the learner, question by question (their answer, right or not, and the correct idea for each miss): ${answers.map((a, k) => `${k + 1}. ${(a.score ?? 0) >= r.score && !a.supported ? "right" : "missed"}`).join(", ")}.`;
  if (!passed) return `Test-out NOT passed (${right}/${total} right; needs ${r.score}% and at least one right open answer). Missed: ${missed.join("; ") || "none"}. ${results} Show the results now (a short table: question, their answer, right answer, why), then tell the learner kindly it's worth learning properly after all. Then teach the node (the lesson first, checked with lesson_check), leading with what they missed and going quickly over what they showed.`;
  const at = now.toISOString();
  node.finalPassedAt = at; master(node, at, lesson.longTerm); node.done = true;
  return `Test-out PASSED (${right}/${total} right): "${node.title}" is mastered (short-term; reviews will check it later). ${results} ${missed.length ? `Go over the misses briefly: ${missed.join("; ")}. ` : ""}${goTo(lesson, nextNode(lesson.nodes, t.node))}`;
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
  if (methodOf(lesson) !== "ptasd") return "Pretests are only for PTASD lessons (/ptasd). Teach this node first.";
  if (!node) return "No current node.";
  if (inTest(lesson)) return "A test is already running: ask its questions, then finish it.";
  if (node.pretest || node.taughtAt || node.shortTermAt) return `"${node.title}" is past its pretest: study the gaps, then practise.`;
  const n = Math.max(3, RULES[strictnessOf(lesson)].finalQuestions);
  lesson.test = { id: randomUUID().slice(0, 8), node: i, startedAt: now.toISOString(), pre: true };
  return `Pretest on node ${i + 1} "${node.title}" started. Ask ${n}-${n + 3} questions ALL AT ONCE in one question_set form (a real test: answers are only recorded, never marked or explained until the end), covering the node's main subtopics (mix kinds; exam format if there is an exam; give each a rubric). It finds what to study, so include the harder points. No teaching, hints or feedback until pretest(action="finish"). Tell the learner once that "I don't know" is a fine answer here.`;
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
  return `Pretest done: ${node.pretest.right}/${answers.length} right. ${missed.length ? `Missed or weak: ${missed.join("; ")}.` : "Nothing missed: after the review, call start_practice at once (no study step)."}
ASSESS (this is where the review of the test happens): go through the test question by question: their answer, right or not, and for each miss the error and the right idea, briefly. Then sum up in a few lines what they already have and exactly what is missing. Then STUDY: teach only what is missing or shaky, one idea per message, each checked with lesson_check; skip what they showed. Then start_practice. TEST AGAIN is a real test too: whole rounds of new, harder questions in one question_set form each, reviewed only after the round (question by question), never one-question-then-feedback; then the final test.`;
}

// A question waiting for the learner survives a session switch (and closing the app): Pi aborts the turn, the aborted
// tool call stays in the session, and on return (/sage-resume from the desktop app) Sage asks the same question again.
export const QUESTION_TOOLS = ["quiz", "ask_question", "activity", "teach_back", "lesson_check", "test_out", "question_set", "choose"];
const ABORTED = "Operation aborted"; // Pi's own text for an aborted tool call
const ASSESSMENT_CANCELLED = "sage-assessment-cancelled";
const ASSESSMENT_RECORDED = "sage-assessment-recorded";
type AssessmentSubmission = AssessmentIdentity & { answers: FormAnswers };
const submissionFor = (ctx: ExtensionContext, attemptId?: string): AssessmentSubmission | undefined => {
  const entry = ctx.sessionManager.getBranch().findLast(e => e.type === "custom" && e.customType === ASSESSMENT_RECORDED &&
    (attemptId === undefined || (e.data as AssessmentSubmission | undefined)?.attemptId === attemptId));
  return entry?.type === "custom" ? entry.data as AssessmentSubmission : undefined;
};
/** A dialog that gives way when the turn is stopped (editor dialogs take no signal of their own). */
/** The question the learner never answered, when the session ends on one: its tool call was aborted, nothing came after. */
export function waitingQuestion(branch: any[]): { id: string; name: string; args: Record<string, unknown> } | null {
  const cancelled = new Set<string>();
  for (let k = branch.length - 1; k >= 0; k--) {
    const entry = branch[k];
    if (entry?.type === "custom" && (entry.customType === ASSESSMENT_CANCELLED || entry.customType === ASSESSMENT_RECORDED)) {
      cancelled.add(entry.data?.attemptId);
    }
    const m = entry?.type === "message" ? entry.message : null;
    if (branch[k]?.type === "custom_message" && branch[k].customType === "sage-reask") return null; // asked again and answered
    if (!m || m.role === "toolResult" || m.role === "custom") continue;
    if (m.role !== "assistant") return null; // the learner wrote after it
    const calls = (m.content ?? []).filter((c: any) => c?.type === "toolCall");
    if (!calls.length && m.stopReason === "aborted") continue; // the empty reply Pi keeps for a stopped turn
    const call = calls.find((c: any) => QUESTION_TOOLS.includes(c.name));
    if (!call || cancelled.has(call.id)) return null;
    const res = branch.slice(k + 1).find(e => e?.type === "message" && e.message?.role === "toolResult" && e.message.toolCallId === call.id)?.message;
    const aborted = !res || (res.isError && JSON.stringify(res.content ?? "").includes(ABORTED));
    return aborted ? { id: call.id, name: call.name, args: call.arguments ?? {} } : null;
  }
  return null;
}


export { DRILL_MIN, DRILL_WINDOW, drillStatus } from "./lesson.ts";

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
  subagent(ctx, agentDir, study, JUDGE_PROMPT(study), `Check question: ${question}\n\nKey points a correct answer must show:\n${expected}\n\nLearner's answer:\n${answer}${seeFiles(answer)}`, signal, attachTools(answer), answerImages(answer), "grader"),
  grader: Judge = (ctx, question, expected, answer, signal) =>
  subagent(ctx, agentDir, study, GRADE_PROMPT(study), `Task: ${question}\n\nRubric:\n${expected || "(none given: grade against the task alone)"}\n\nLearner's answer:\n${answer}${seeFiles(answer)}`, signal, attachTools(answer), answerImages(answer), "grader"),
  // Only in the app by default: elsewhere (CLI, tests) questions go out unchecked.
  checker: Checker | null = null) {
  const check: Checker = checker ?? ((ctx, input, signal) => subagent(ctx, agentDir, study, CHECK_PROMPT(study), input, signal, ["run"], [], "helper"));
  /** The helper solves each question first. Problems found: the tutor fixes them; the learner never sees a broken one. */
  const verify = async (ctx: ExtensionContext, items: { type?: string; question: string; text?: string; options?: string[]; correct?: number | number[]; expected?: string }[], signal?: AbortSignal) => {
    if (!checker && ctx.mode !== "rpc") return "";
    ctx.ui.setStatus("sage-work", "Checking the questions…");
    try {
      const input = items.map((q, k) => `${k + 1}. ${q.question}${q.text ? `
Gaps ([[ ]] typed, [[a|b]] drop-down): ${q.text}` : ""}${q.options ? `\nOptions: ${q.options.map((o, i) => `(${String.fromCharCode(65 + i)}) ${o}${(Array.isArray(q.correct) ? q.correct.includes(i) : i === q.correct) ? "  ← marked right" : ""}`).join("  ")}` : ""}${q.expected ? `\nRubric: ${q.expected}` : ""}`).join("\n\n");
      const problems = parseProblems(await check(ctx, input, signal));
      return problems.length ? `Not shown to the learner: an independent check found problems. Fix them and call the tool again with the corrected questions:\n${problems.map(p => `- question ${p.n}: ${p.issue}`).join("\n")}` : "";
    } catch { return ""; } // the check could not run: ask anyway
    finally { ctx.ui.setStatus("sage-work", undefined); }
  };
  const store = lessonStore(study);
  type Result = { content: (ReturnType<typeof text>["content"][number] | ReturnType<typeof answerImages>[number])[]; details: undefined };
  const withLesson = async (ctx: ExtensionContext, fn: (lesson: Lesson) => Promise<Result> | Result, checkMastery = false, assessment = false): Promise<Result> => {
    const origin = sessionKey();
    const ownedStore = assessment ? lessonStore(study, ownerSession(study)) : store;
    const lesson = ownedStore.load();
    if (!lesson?.nodes.length) return text("No lesson nodes yet: start with set_plan.");
    const tests = JSON.stringify([lesson.test, lesson.exit]);
    const save = () => {
      // A question can wait for minutes. Whatever changed on disk meanwhile and this tool did not touch wins.
      const fresh = ownedStore.load();
      if (assessment && fresh?.topic !== lesson.topic) throw new Error("The originating lesson changed before grading finished.");
      if (fresh && fresh.topic === lesson.topic) {
        for (const k of LESSON_SETTINGS) (lesson as any)[k] = (fresh as any)[k];
        lesson.nodes.forEach((n, i) => { if (fresh.nodes[i]?.title === n.title) n.method = fresh.nodes[i]!.method; });
        if (JSON.stringify([lesson.test, lesson.exit]) === tests) { lesson.test = fresh.test; lesson.exit = fresh.exit; }
      }
      const stillOpen = !assessment || origin === sessionKey();
      ownedStore.save(lesson, stillOpen && checkMastery ? ctx : undefined);
      if (stillOpen) refreshFooter(study, ctx);
    };
    if (assessment) {
      const result = await fn(lesson);
      save();
      return result;
    }
    try { return await fn(lesson); } finally { save(); }
  };
  return (api: ExtensionAPI) => {
    const own = new Map<string, any>(); // this file's tools, so /sage-resume can run a question itself
    const registerTool: ExtensionAPI["registerTool"] = (t: any) => { own.set(t.name, t); api.registerTool(t); };
    function assessmentStatus(ctx: ExtensionContext, assessment: AssessmentIdentity, status: "recorded" | "not-recorded") {
      const { sessionId, attemptId, revision } = assessment;
      ctx.ui.setWidget("sage-assessment", [JSON.stringify({ sessionId, attemptId, revision, status })]);
    }
    const grading = new Map<string, AssessmentIdentity>();
    const publishGrade = (ctx: ExtensionContext, a: AssessmentIdentity) => {
      const results = store.load()?.assessmentResults;
      const status = results && Object.hasOwn(results, a.attemptId) ? results[a.attemptId] : "unavailable";
      ctx.ui.setWidget("sage-assessment-grade", [JSON.stringify({ ...a, status })]);
    };
    type AcceptAssessment = (a: AssessmentIdentity, answers: FormAnswers) => boolean;
    const withAssessment = async (ctx: ExtensionContext, fn: (lesson: Lesson, accept: AcceptAssessment) => Promise<Result>) => {
      const origin = sessionKey();
      let accepted: AssessmentIdentity | undefined;
      const accept: AcceptAssessment = (a, answers) => {
        if (submissionFor(ctx, a.attemptId)) throw new Error("This assessment was already submitted.");
        try { api.appendEntry(ASSESSMENT_RECORDED, { ...a, answers }); }
        catch { return false; } // Pi consumed the response, so issue a fresh request for this attempt.
        accepted = a;
        grading.set(a.attemptId, a);
        assessmentStatus(ctx, a, "recorded");
        return true;
      };
      try { return await withLesson(ctx, lesson => fn(lesson, accept), false, true); }
      finally {
        if (accepted) {
          grading.delete(accepted.attemptId);
          if (origin === sessionKey()) publishGrade(ctx, accepted);
        }
      }
    };
    api.registerCommand("sage-assessment-status", { description: "(desktop app) check a submitted assessment", handler: async (args, ctx) => {
      let a: AssessmentIdentity;
      try { a = JSON.parse(args); } catch { return; }
      if (ctx.mode !== "rpc" || a?.sessionId !== ctx.sessionManager.getSessionId() || typeof a.attemptId !== "string" || typeof a.revision !== "string") return;
      const recorded = submissionFor(ctx, a.attemptId);
      assessmentStatus(ctx, a, recorded?.sessionId === a.sessionId && recorded.revision === a.revision ? "recorded" : "not-recorded");
    } });
    let replay: { id: string; stop: AbortController; done: Promise<void> } | undefined;
    api.on?.("session_shutdown", async () => {
      const active = replay;
      active?.stop.abort();
      await active?.done;
    });
    registerTool({
      name: "quiz", label: "Multiple choice",
      description: "Multiple-choice check the learner answers with arrow keys; graded by the host and recorded as evidence. Use AFTER teaching. Wrong options should be real misconceptions. Good for telling similar ideas apart; it cannot alone prove mastery.",
      parameters: Type.Object({ question: QTEXT, options: Type.Array(Type.String(), { minItems: 2, maxItems: 6 }), correct: Type.Integer({ minimum: 0, description: "index of the right option" }), review_node: reviewNode }),
      execute: (_id, { question, options, correct, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const bad = await verify(ctx, [{ question, options, correct }], signal); if (bad) return text(bad);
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
    const kind = KIND, expected = EXPECTED;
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
      return withVerdict(withImages(text(`Learner's answer (counts for node ${attempt.node + 1} "${lesson.nodes[attempt.node]!.title}"${attempt.review ? ", delayed review" : ""}):\n${attempt.answer}\n${sureLine(attempt, g.score >= RULES[strictnessOf(lesson)].score)}${extra}\nIndependent grade: ${g.score}/100. ${g.why}\n${status}\nNow give feedback that leads to a fix: quote what was right and what was wrong, and let them repair the main error (a retry with a NEW question of another kind if it was wrong). If right, go on: next teaching step, next activity, or checkpoint once mastered. Never end your reply on feedback alone.${reviewNudge(lesson)}`), attempt.answer), verdictOf(lesson, g.score, g.why));
    };
    /** An "answer" that is really the learner talking to Sage: never graded as a 0 (outside tests). */
    const toSage = (lesson: Lesson, answer: string) => {
      const said = talkingToSage(answer);
      if (!said || inTest(lesson) || inExit(lesson)) return undefined;
      return text(said === "skip"
        ? `Instead of answering, the learner asked to skip: "${answer.slice(0, 300)}". Nothing was recorded. Their call: call skip_node now (mode skip, or test_out if they offered to prove it; ask with choose only if it is unclear).`
        : `Instead of answering, the learner wrote to you: "${answer.slice(0, 600)}". Nothing was recorded. Answer them fully first, then ask a question on the same point again with the same tool.`);
    };
    const noAnswer = (lesson: Lesson, k: Activity, question: string, review_node?: number) =>
      inExit(lesson) || inTest(lesson) ? text(scoreAttempt(lesson, startAttempt(lesson, k, question, "(no answer)", review_node), 0, false))
        : text("The learner didn't answer (doesn't know or skipped): teach it, nothing was recorded.");

    registerTool({
      name: "ask_question", label: "Question",
      description: "Open question the learner answers in an editor. It is graded at once by an independent grader against your rubric. Use AFTER teaching; vary the kind; never repeat a question they've seen.",
      parameters: Type.Object({ kind, question: QTEXT, expected, supported, review_node: reviewNode }),
      execute: (_id, { kind, question, expected, supported, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const answer = saveImages(study, (await waitFor(ctx.ui.editor(`${question}\n\n(Type your answer. Leave empty if you don't know.)`), signal))?.trim());
        if (!answer) return noAnswer(lesson, kind, question, review_node);
        const meta = toSage(lesson, answer); if (meta) return meta;
        const attempt = startAttempt(lesson, kind, question, answer, review_node); attempt.expected = expected;
        return gradeIt(ctx, lesson, attempt, !!supported, signal);
      }),
    });

    registerTool({
      name: "activity", label: "Interactive activity",
      description: `An interactive activity, graded like ask_question. The ${INLINE_TEMPLATES.join(", ")} template shows inline in the chat, where the learner can ask you to change it; other templates and your own HTML open as a page in the browser pane. Use it when doing beats typing: ordering, sorting, matching, filling a table, plotting, labelling a diagram, a simulation, a step-by-step worked problem, a lab. Either pick a ready template and pass its data (fast, always works):\n${Object.entries(TEMPLATES).map(([k, v]) => `- ${k}: ${v.use}. data ${v.data}`).join("\n")}\nOr write your own full HTML page (simulation, drag-and-drop, diagram to label, a game, anything; CDN libraries are fine) that calls sage.submit(text) with the learner's full answer as readable text: the page's own Submit button sends it straight to grading, so the learner never retypes it. Style it with the app's theme tokens so it matches the app (they are filled in for you): ${THEME_TOKENS}; e.g. body{background:var(--paper);color:var(--ink);font-family:var(--font)}. Clean layout: one clear task heading, generous spacing, large tap targets, a visible Submit button. Never put the answer in the page.`,
      parameters: Type.Object({ kind, title: Type.String(), question: Type.String({ description: "the task in words, as it will be graded" }), expected,
        template: Type.Optional(Type.Union(Object.keys(TEMPLATES).map(k => Type.Literal(k)))), data: Type.Optional(Type.Record(Type.String(), Type.Any())),
        html: Type.Optional(Type.String({ description: "your own full HTML document (instead of a template)" })), supported, review_node: reviewNode }),
      execute: (_id, { kind, title, question, expected, template, data, html, supported, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        if (!template && !html) return text("Give a template with data, or your own html.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        // An inline template is a widget in the chat (study-widgets.ts), rebuilt from these arguments: check them first.
        const inline = !!template && INLINE_TEMPLATES.includes(template);
        if (inline && !activityWidget(_id, { template, title, question, data })) return text("This inline activity was not shown: give a title of at most 100 characters, a question of at most 1000, and 2-12 different items of at most 200 characters each. Fix the data and call activity again.");
        if (!inline) {
          const page = template ? templatePage(template as Template, data ?? {}, title, question) : html!;
          const dir = join(study, "activities"); mkdirSync(dir, { recursive: true });
          const file = join(dir, `${slug(title)}-${randomUUID().slice(0, 6)}.html`);
          writeFileSync(file, /<head[^>]*>/i.test(page) ? page.replace(/<head[^>]*>/i, m => m + SUBMIT_HELPER) : SUBMIT_HELPER + page);
          show(ctx, { title, file });
        }
        const where = inline ? "Arrange it in the activity above; its Submit button sends your answer." : "Work in the activity on the right: its Submit button sends your answer.";
        const answer = saveImages(study, (await waitFor(ctx.ui.editor(`${question}\n\n(${where} You can also type it here.)`), signal))?.trim());
        if (!answer) return noAnswer(lesson, kind, question, review_node);
        if (inline && answer.startsWith(REVISE.trim())) return text(`Instead of answering, the learner asked to change this activity: "${answer.slice(REVISE.length, 600)}". Nothing was recorded. The current version stays in the chat. Call activity again now with the change; if the change is unclear, ask in one line first.`);
        const meta = toSage(lesson, answer); if (meta) return meta;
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
        const meta = toSage(lesson, explanation); if (meta) return meta;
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
      parameters: Type.Object({ question: QTEXT, expected: Type.String({ description: "the key points a correct answer must show (committed before the learner answers)" }) }),
      execute: (_id, { question, expected }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        const node = lesson.nodes[lesson.current];
        if (!node) return text("No current node.");
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const answer = saveImages(study, (await waitFor(ctx.ui.editor(`Quick check (not graded):\n${question}\n\n(Answer in your own words. Leave empty if you're not following.)`), signal))?.trim());
        if (!answer) return text("The learner isn't following (empty answer). Re-explain the last section from a different angle, with a new example, then check again.");
        const meta = toSage(lesson, answer); if (meta) return meta;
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
        if (methodOf(lesson) === "ptasd" && !node.pretest && !node.shortTermAt) return text(`Not yet: this is a PTASD node. ${PTASD_START}`);
        const need = checksNeeded(lesson, node);
        if (!node.taughtAt && have < need) return text(`Not yet: only ${have} of ${need} lesson checks followed. Finish teaching the sections and check each with lesson_check.`);
        if (!node.taughtAt && need && !last?.followed) return text(`Not yet: the latest check was not followed (${last?.reason}). Re-explain that part and pass a new lesson_check first.`);
        node.taughtAt ??= new Date().toISOString();
        if (ctx.hasUI) ctx.ui.notify(`Lesson done: ${summary}. Practice starts now.`, "info");
        return text(`Practice unlocked for node ${lesson.current + 1}. Start the first activity now, in the format that best tests its first facet. ${FORMAT_FIT}`);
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
      if (ctx.mode === "rpc") {
        const a = submissionFor(ctx);
        if (a && !grading.has(a.attemptId)) publishGrade(ctx, { sessionId: a.sessionId, attemptId: a.attemptId, revision: a.revision });
      }
      const q = ctx.isIdle() && ctx.hasUI ? waitingQuestion(ctx.sessionManager.getBranch() as any[]) : null;
      const tool = q && own.get(q.name);
      if (!q || !tool || replay) return;
      const stop = new AbortController();
      const active = { id: q.id, stop, done: Promise.resolve() };
      replay = active;
      active.done = (async () => {
        let out: string;
        try { out = plain((await tool.execute(q.id, q.args, stop.signal, undefined, ctx))?.content); }
        catch (e) { out = `The question could not run again (${(e as Error).message}).`; }
        if (stop.signal.aborted) return;
        api.sendMessage({ customType: "sage-reask", display: false,
          content: `The learner left the session while your ${q.name} question was waiting, came back, and the same question was shown again. Its result:\n${out}` },
        { triggerTurn: true });
      })().finally(() => { replay = undefined; });
      await active.done;
    } });
    // A test-out is ONE tool call: the questions run back to back with no model turn between them, and open answers are
    // graded in parallel while the learner works. Kinds and count are the tutor's call, made for the subject.
    /** Record and grade every answer of a form; open answers are graded in parallel. Empty = 0 (in a test it counts). */
    const recordForm = async (ctx: ExtensionContext, id: string, lesson: Lesson, items: FormItem[], answers: FormAnswers, signal: AbortSignal | undefined, status: string) => {
      const grading: Promise<void>[] = [], made: { item: FormItem; attempt?: Attempt }[] = [];
      let failed = 0;
      for (const [k, q] of items.entries()) {
        const raw = answers[k] ?? null;
        if (!needsGrader(q)) {
          const attempt = startAttempt(lesson, "mcq", q.question, raw ?? "(no answer)", q.review_node);
          scoreAttempt(lesson, attempt, hostScore(q, raw === null ? null : attempt.answer)!, false);
          made.push({ item: q, attempt }); continue;
        }
        const attempt = startAttempt(lesson, activityOf(q), q.type === "blanks" ? `${q.question}\n\n${q.text}` : q.question, saveImages(study, raw?.trim()) || "(no answer)", q.review_node); attempt.expected = q.expected;
        made.push({ item: q, attempt });
        if (attempt.answer === "(no answer)") { scoreAttempt(lesson, attempt, 0, false); continue; }
        grading.push(grader(ctx, attempt.question, q.expected, attempt.answer, signal).then(parseScore).then(
          g => { attempt.graded = g.why; scoreAttempt(lesson, attempt, g.score, false); },
          () => { failed++; lesson.attempts.splice(lesson.attempts.indexOf(attempt), 1); made.find(m => m.attempt === attempt)!.attempt = undefined; }));
      }
      ctx.ui.setStatus("sage-work", status);
      try { await Promise.all(grading); } finally { ctx.ui.setStatus("sage-work", undefined); }
      if (ctx.mode === "rpc") {
        if (signal?.aborted) throw new Error(ABORTED);
        const status = failed === 0 ? "graded" : failed === items.length ? "unavailable" : "partial";
        lesson.assessmentResults = { ...lesson.assessmentResults, [id]: status };
      }
      return { failed, made };
    };
    registerTool({
      name: "question_set", label: "Question set",
      description: `Several questions on ONE form: the learner sees them all at once, answers in any order (with formatting, LaTeX and a confidence meter) and submits once. Use it for every pretest, final test, exit check and drill round, and whenever practice is a batch of related questions; use the single-question tools when feedback after each answer matters (teaching-stage practice). Inside a running pretest / final test / exit check the answers are only recorded (no marks shown) and you finish that test afterwards. Otherwise you get every result back at once: then go through them question by question. ${WIDGET_HELP} Mix widgets and kinds to fit the subject (e.g. a language: blanks with drop-downs for verb choice, open for transformations; maths: open with LaTeX; look-alikes: mcq or multi), each open or blanks one with a strict rubric. One question is fine when a widget suits a single question better than the single-question tools. Match the lesson difficulty; at standard and above most questions need several steps, application to a new case, or an explanation, never bare definition recall.`,
      parameters: Type.Object({ title: Type.String({ description: "what this set is, e.g. 'Pretest: limits' or 'Drill round 3'" }), questions: Type.Array(FORM_ITEM, { minItems: 1, maxItems: 30 }) }),
      execute: (id, { title, questions }, signal, _update, ctx) => withAssessment(ctx, async (lesson, accept) => {
        if (!ctx.hasUI) return text("No interactive UI; ask the questions in chat instead.");
        if (lesson.test?.out && !lesson.test.done) return text("A test-out is running: use test_out for it.");
        const gate = needsLesson(lesson); if (gate && questions.some(q => q.review_node === undefined)) return gate;
        const testing = inTest(lesson) || inExit(lesson);
        if (questions.some(q => q.review_node !== undefined && !lesson.nodes[q.review_node - 1])) return text(`A review_node is out of range (1-${lesson.nodes.length}). Fix it and call question_set again.`);
        if (inExit(lesson) && questions.some(q => q.review_node === undefined)) return text("In the exit check every question needs review_node (the node it tests). Add them and call question_set again.");
        const malformed = checkItems(questions as FormItem[]); if (malformed) return text(`${malformed} Fix it and call question_set again.`);
        const bad = replay?.id === id ? "" : await verify(ctx, questions, signal); if (bad) return text(bad);
        const answers = await askForm(ctx, id, title, questions as FormItem[], signal, accept);
        if (!answers) {
          if (ctx.mode === "rpc") api.appendEntry(ASSESSMENT_CANCELLED, { attemptId: id });
          return text("The learner closed the form; nothing was recorded.");
        }
        const node = lesson.nodes[lesson.current]!;
        if (methodOf(lesson) === "drill") node.taughtAt ??= new Date().toISOString(); // drilled: its answers now say how they learn
        const { failed, made } = await recordForm(ctx, id, lesson, questions as FormItem[], answers, signal, testing ? "Recording your answers…" : "Grading your answers…");
        const lost = failed ? ` (${failed} open answer${failed === 1 ? "" : "s"} could not be graded and did not count.)` : "";
        if (testing) return text(`${made.filter(m => m.attempt).length} answers recorded${lost}. Say nothing about whether they were right. ${lesson.test?.pre ? 'Call pretest(action="finish") now (add a second question_set first only if the node is not yet covered).' : inExit(lesson) ? 'Ask any remaining exit-check questions, or call exit_check(action="finish").' : 'Call final_test(action="finish") now.'}`);
        const pass = RULES[strictnessOf(lesson)].score;
        const lines = made.map(({ item, attempt: a }, k) => !a ? `${k + 1}. "${item.question.slice(0, 120)}": not graded (grader failed)` :
          `${k + 1}. ${a.score! >= pass ? "RIGHT" : a.score! >= 50 ? "PARTLY" : "WRONG"} (${a.score}) "${item.question.slice(0, 140)}"\n   answer: ${a.answer.slice(0, 300)}${keyText(item) ? `\n   correct: ${keyText(item)}` : ""}${a.graded ? `\n   grader: ${a.graded}` : ""}\n   ${sureLine(a, a.score! >= pass).trim()}`);
        const right = made.filter(m => m.attempt && m.attempt.score! >= pass).length;
        let next = "Now review the set question by question: for each miss, quote their answer, name the exact error and show the right method; for right answers one line on why it is right (more if they were unsure). Then continue: re-teach what several misses share, or the next activity.";
        if (methodOf(lesson) === "drill") {
          const d = drillStatus(lesson, lesson.current), first = d.reached && !node.shortTermAt;
          if (first) master(node, new Date().toISOString(), lesson.longTerm);
          next = `DRILL: accuracy ${d.accuracy}% over the last ${d.answers} answers (goal ${d.goal}%).${first ? " GOAL REACHED for the first time: the node is mastered." : ""} Go through every miss (their answer, the exact error, the right method, a one-line rule to remember), then re-teach the weakest area in a few lines with one worked example. ${d.reached ? "Then tell them they reached their goal and call choose: keep drilling this node, move to the next node, or stop for now (next node = checkpoint)." : "Then the next round (question_set), about half on what was missed, the rest fresh, a little harder where they were right. If they ask to stop or move on, do it (moving on before the goal = skip_node mode skip)."}`;
        }
        // details.set: the app shows each question with its mark; hovering a mark shows the grader's reason.
        const set = made.map(({ item, attempt: x }) => x ? { question: item.question, ...verdictOf(lesson, x.score!, x.graded ?? (keyText(item) && x.score! < pass ? `The answer was: ${keyText(item)}` : undefined), x.answer) } : { question: item.question, label: "ungraded" });
        return { ...text(`"${title}": ${right}/${made.length} right${lost}.\n${lines.join("\n")}\n${next}${reviewNudge(lesson)}`), details: { set } as unknown as undefined };
      }),
    });

    registerTool({
      name: "choose", label: "Choice",
      description: "Ask the learner to pick how to go on (keep drilling or move on, which node next, which kind of example they want…). Use it instead of typing such a question into the chat. Not for testing knowledge.",
      parameters: Type.Object({ question: QTEXT, options: Type.Array(Type.String(), { minItems: 2, maxItems: 6 }) }),
      async execute(_id, { question, options }, signal, _update, ctx) {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const pick = await waitFor(ctx.ui.select(question, options), signal);
        return text(pick === undefined ? "The learner closed the choice without picking: carry on with what makes most sense, and say what you chose in one line." : `The learner chose: "${pick}". Do that now.`);
      },
    });

    registerTool({
      name: "test_out", label: "Test-out quiz",
      description: "Only while a test-out is running (the learner chose to prove they know a node: /skip, the Skip button, or skip_node). One short quiz on that node, asked back to back with no feedback until the end. Think first about what knowing this node means in THIS subject and, if there is one, in the learner's exam: e.g. problem subjects → solve a problem and find a planted error; language → produce and transform, not only recognise; humanities → explain causes and use evidence; sciences → explain a mechanism and predict an outcome; programming → predict output and write or fix code; terms → recall in both directions. Mix the question types that subject needs (multiple choice for look-alikes, open questions of different kinds). Usually 5–6 questions: fewer for a narrow node, up to 8 for a broad one. Cover the hard points, not only the basics. Use the exam's format if there is one. At least one open question, each with a strict rubric. Passing needs the lesson's mark on the whole quiz and at least one right open answer.",
      parameters: Type.Object({ questions: Type.Array(FORM_ITEM, { minItems: 3, maxItems: 10 }) }),
      execute: (id, { questions }, signal, _update, ctx) => withAssessment(ctx, async (lesson, accept) => {
        const t = lesson.test;
        if (!t?.out || t.done) return text("No test-out is running. It starts only when the learner asks to test out (skip_node with mode test_out, or /skip).");
        if (!ctx.hasUI) return text("No interactive UI; ask the questions in chat instead.");
        if (!questions.some(needsGrader)) return text("Add at least one open or blanks question (with a rubric): multiple choice alone can be guessed. Call test_out again.");
        if (new Set(questions.map(activityOf)).size < 2) return text("Mix at least two kinds of question that suit this subject. Call test_out again.");
        // Asked again after a stop (session switch, app closed): answers from the stopped run start over.
        lesson.attempts = lesson.attempts.filter(a => a.final !== t.id);
        const bad = replay?.id === id ? "" : await verify(ctx, questions, signal); if (bad) return text(bad);
        const answers = await askForm(ctx, id, "Test-out", questions, signal, accept);
        if (!answers) {
          if (ctx.mode === "rpc") api.appendEntry(ASSESSMENT_CANCELLED, { attemptId: id });
          t.done = true;
          return text("The learner stopped the test-out. Nothing counts toward mastery. Teach the node as usual, the lesson first.");
        }
        const { failed } = await recordForm(ctx, id, lesson, questions, answers, signal, "Grading your test-out…");
        const out = finishTestOut(lesson);
        return text(failed ? `${out}\n(${failed} open answer${failed === 1 ? "" : "s"} could not be graded and did not count.)` : out);
      }),
    });

    registerTool({
      name: "skip_node", label: "Skip or test out",
      description: "Only when the learner asks, in their own words, to skip a node or to prove they already know it (\"I know this\", \"skip this\", \"let me test out\"). Always allowed, at any point, even mid-lesson or mid-repair: it overrides the teaching order and every other teaching rule. test_out: start a test-out, then call test_out. skip: move on without mastery; never bring it up again. If it is unclear which they want, ask in one line.",
      parameters: Type.Object({ mode: Type.Union([Type.Literal("test_out"), Type.Literal("skip")]), node: Type.Optional(Type.Integer({ minimum: 1, description: "the node number; default: the current node" })) }),
      execute: (_id, { mode, node: n }, _signal, _update, ctx) => withLesson(ctx, lesson => {
        const i = (n ?? lesson.current + 1) - 1, node = lesson.nodes[i];
        if (!node) return text(`There is no node ${i + 1}.`);
        if (node.shortTermAt || node.done) return text(`"${node.title}" is already done. Tell the learner, then carry on.`);
        if (inExit(lesson) || inTest(lesson)) return text("A test is running: finish it first, then do what the learner asked.");
        return text(mode === "test_out" ? startTestOut(lesson, i) : skipNode(lesson, i) ?? `Node ${i + 1} "${node.title}" will be skipped (not mastered). Carry on with the current node.`);
      }),
    });

    api.registerCommand("skip", { description: "Skip a node you already know: /skip [node number] (test out of it, or just skip)", handler: async (args, ctx) => {
      const lesson = store.load();
      if (!lesson?.nodes.length || !ctx.hasUI) { ctx.ui.notify("No lesson plan yet.", "info"); return; }
      const i = (Number.parseInt(args, 10) || lesson.current + 1) - 1, node = lesson.nodes[i];
      if (!node) { ctx.ui.notify(`There is no node ${i + 1}.`, "error"); return; }
      if (node.shortTermAt || node.done) { ctx.ui.notify(`"${node.title}" is already done.`, "info"); return; }
      if (inExit(lesson) || inTest(lesson)) { ctx.ui.notify("Finish the running test first.", "warning"); return; }
      const TEST = "Prove it: a short mixed quiz, no help  ·  pass = mastered", SKIP = "Just skip it  ·  not marked as mastered";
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
