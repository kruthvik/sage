// Activities: the only way evidence enters a node. Each records the learner's real answer.
// MCQ is graded by the host; open answers by an independent grader against a rubric the tutor wrote before the answer.
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";
import { Check } from "typebox/value";
import type { AgentBeforeSettleEvent, BoundaryResult, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { isDelayed, level, master, nextNode, nodeGaps, PASS, RULES, shortTermGaps, update, type Activity, type Attempt } from "./mastery.ts";
import { codePage, TEMPLATES } from "./templates.ts";
import { activityPractice, IDK, INLINE_TEMPLATES, PRACTICE_RULES, REVISE } from "./practice.ts";
import { validConcepts } from "./graph.ts";
import { questionWidgetProblem } from "./study-widgets.ts";
import { ABORTED, branchMessages, parkedSet, pauseAfterReask, pausesForNext, QUESTION_TOOLS, drillStatus, goTo, hostAction,practiceOf, lessonStore, methodOf, mixDue, ownerSession, PTASD_START, refreshFooter, reviewNudge, sessionKey, show, slug, strictnessOf, SUBMIT_HELPER, text, THEME_TOKENS, type Lesson } from "./lesson.ts";
import { cueNote, examSoon, exitStartText, focusOf, lessonReport, reviewsOf } from "./cram.ts";
import { subagent } from "./tools.ts";
import { definePrompt } from "./prompts.ts";
import { exitFinishText } from "./resources.ts";
import { activityOf, askForm, askSurvey, SURVEY_ITEM, type SurveyItem, checkItems, clientItem, mixItem, mixOptions, optionCue, formRevision, EXPECTED, FORM_ITEM, KIND, keyText, hostScore, needsGrader, QTEXT, RETEST, REVIEW_NODE, CONCEPTS, waitFor, WIDGET_HELP, type AssessmentIdentity, type FormAnswers, type FormItem } from "./forms.ts";
import { PICTURE, fieldParams, fieldsText, layoutProblem, type AnswerField } from "./answer-fields.ts";
export { askForm, FORM_MARK, type FormItem } from "./forms.ts";

/** Lesson fields only the learner's settings change (lesson.ts sage-lesson-set); a tool never overwrites them. */
const LESSON_SETTINGS = ["strictness", "level", "longTerm", "method", "budget", "minutes", "why", "difficulty", "goal", "requests", "reviews", "links", "time", "pace"] as const;
const reviewNode = REVIEW_NODE;
const tag = (lesson: Lesson, attempt: Attempt, concepts: unknown, retest?: unknown) => {
  const ids = validConcepts(lesson, concepts).filter(c => c.startsWith(`${attempt.node + 1}.`));
  if (ids.length) attempt.concepts = ids;
  // Only an id the host named (cram.ts retestNudge), and never the answer re-testing itself.
  if (typeof retest === "string" && retest !== attempt.id && lesson.attempts.some(a => a.id === retest)) attempt.retestOf = retest;
  return attempt;
};
const inExit = (lesson: Lesson) => !!lesson.exit && !lesson.exit.done;
export const inTest = (lesson: Lesson) => !!lesson.test && !lesson.test.done;
// ENGINEERING_DEFAULT: answered "are you following?" checks before a node's practice may start.
export const LESSON_CHECKS = 2;

/** Practice on the current node waits until its lesson was taught and followed (mix-ins, reviews and tests are exempt). */
export function needsLesson(lesson: Lesson, review_node?: number) {
  const i = targetNode(lesson, review_node), node = lesson.nodes[i];
  if (!node || i !== lesson.current || node.taughtAt || node.shortTermAt || inExit(lesson) || inTest(lesson)) return undefined;
  if (methodOf(lesson, i) === "drill" || methodOf(lesson, i) === "selfpaced") return undefined; // drill and self-paced: questions from the start, no lesson (self-paced: the learner reads)
  if (methodOf(lesson) === "ptasd" && !node.pretest) return text(`Not yet: this is a PTASD node. ${PTASD_START}`);
  if (methodOf(lesson) === "ptasd") return text(`Not yet: STUDY comes first. Teach what the pretest showed is missing (${node.pretest!.missed.length ? node.pretest!.missed.join("; ") : "nothing was missed: call start_practice now"}), in sections checked with lesson_check (${followedChecks(node)}/${checksNeeded(lesson, node)} followed so far), then call start_practice.`);
  return text(`Not yet: teach node ${i + 1} "${node.title}" fully first. Give the lesson in sections (idea, rules, every subtopic and nuance, worked examples incl. exceptions and look-alikes) and after each section check the learner follows with lesson_check (${followedChecks(node)}/${checksNeeded(lesson, node)} followed so far). Then call start_practice.`);
}

const followedChecks = (node: { checks?: { followed: boolean }[] }) => node.checks?.filter(c => c.followed).length ?? 0;
/** A PTASD node whose pretest had no misses needs no study: practice (the real test of the how) starts at once. A teach
 *  node needs one followed step per subtopic, so the lesson outweighs the practice (2026-12-13: "the lesson goes too
 *  fast, and there are more activities than the lesson"). Cram keeps its few larger steps. The learner's focus (cram.ts
 *  focusOf) overrides both: lesson-directed = one step per subtopic in cram too; activity-directed = the short floor. */
export function checksNeeded(lesson: Lesson, node: Lesson["nodes"][number]) {
  const method = methodOf(lesson, lesson.nodes.indexOf(node)), focus = focusOf(lesson);
  if (method === "ptasd" && node.pretest && !node.pretest.missed.length) return 0;
  const perSubtopic = focus === "lesson" ? method === "teach" || method === "cram" : focus === "normal" && method === "teach";
  return perSubtopic ? Math.max(LESSON_CHECKS, node.subtopics?.length ?? 0) : LESSON_CHECKS;
}

/** Judges a lesson-check answer against key points the tutor committed to before seeing it. Separate session: it never saw the lesson chat. */
export type Judge = (ctx: ExtensionContext, question: string, expected: string, answer: string, signal?: AbortSignal) => Promise<string>;
const JUDGE_PROMPT = definePrompt("judge", "Lesson-check judge", "Decides whether a lesson-check answer shows the key points. Must reply FOLLOWED or NOT FOLLOWED.", `You check whether a learner followed one section of a lesson. You get the check question, the key points a correct answer must show (written by the tutor BEFORE the learner answered), and the learner's answer.
Judge what the QUESTION asked, not more. A correct answer to the question as written = FOLLOWED, even when it is short, informal or misspelled, and even when the key points list extras (working, terms, a reason) that the question did not explicitly ask for. If the question asked for a reason or the working, a correct result with no reason or working = NOT FOLLOWED. A wrong idea, a wrong result, a vague answer, or a rule repeated without applying it = NOT FOLLOWED. Never mark a right answer NOT FOLLOWED over wording or layout: equivalent notation, abbreviations, order, a cell left blank where nothing belongs (the unused side of a ledger line), or a "?" or "0" there are all fine.
With no key points, judge the answer yourself: is it correct, and does it answer what was asked?
Reply with exactly one line: "FOLLOWED: <why, briefly>" or "NOT FOLLOWED: <exactly what is missing or wrong>".`);

/** Parse the judge's one-line verdict; anything unclear counts as not followed. */
export function parseVerdict(reply: string) {
  const m = reply.trim().match(/^\**\s*(NOT FOLLOWED|FOLLOWED)\**\s*[:\-–]?\s*(.*)/is);
  return m ? { followed: m[1]!.toUpperCase() === "FOLLOWED", reason: m[2]!.split("\n")[0]!.trim() || "(no reason given)" } : { followed: false, reason: `unclear verdict: ${reply.slice(0, 120)}` };
}

/** Grades one open answer against the rubric. Separate session: it never saw the lesson chat or the tutor's hopes. */
const GRADE_PROMPT = definePrompt("grader", "Answer grader", "Scores open answers 0-100 against the rubric. Must reply with SCORE and WHY lines.", `You grade one learner answer. You get the task, the rubric (written by the tutor BEFORE the learner answered) and the answer.
Grade strictly and fairly, only against what the TASK asked. Any correct answer counts, even one the rubric did not list (another correct form, word or method). Never take marks for a reason, working or explanation the task did not ask for; if the task asked for one, it counts. 100 = every rubric point, correct and precise. 80-99 = right in every key point with a small imprecision. 50-79 = partly right: a key point missing, vague, or reasoning absent. Below 50 = wrong idea, or mostly missing. With no rubric (an open-ended task such as an opinion, their own example, an analysis or a piece of writing, where many answers are good), grade as a strict, fair teacher of the subject would: is it correct, relevant, specific, complete for what the task asked, and well reasoned? Never mark down a view the answer supports well.
Informal wording and layout are fine (equivalent notation, abbreviations, order, a blank where nothing belongs); correct-sounding words without the idea are not. Do not reward length.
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
- Multiple choice and select-all must take knowledge of the topic. Picture a test-wise student who has NOT studied it and reads only the options: could they find the key from cues alone? Cues: the key is the longest, most detailed or only qualified option; it repeats the stem's words; the wrong options use absolutes (guarantees, eliminates, all, never, must) or describe obviously bad practice, a silly or off-topic idea; one option does not fit the stem's grammar or category. If so, report it and write new wrong options: each a misconception a learner who half-knows the topic would really pick (the right rule applied to the wrong case, a look-alike term, a common half-truth), parallel to the key in length, grammar and tone.
- Open question: the rubric is correct and complete (a fully right answer would get full marks under it), and nothing in it is wrong. A missing alternative counts only when a usual answer a learner at this level would write gets marked wrong; rare constructions (a dislocated phrase, a regional form) are not problems.
- Every question has the information it needs, and its facts, numbers and units are right.
- Its inputs (fields, table columns and rows, blanks) can hold the full correct answer, in the layout the subject uses: an answer with a set layout (a journal entry, a reconciliation, a ledger, a statement, a table) needs a table with those columns, never one free-text box.
- The wording is plain, grammatical and clear, and states the task once (no title line that repeats the question; no lesson-plan words such as "the textbook's …"). Every fact in the stem is one the task uses: a scenario line the answer does not need (often left from an earlier draft) confuses the learner, so report it and cut it. Give the corrected wording.
Be strict about real errors and silent about taste. Reply with JSON only: {"problems":[{"n":<question number>,"issue":"<what is wrong, and the fix>"}]}, or {"problems":[]} when all are right.`);
/** The checker's problems, or none when its reply cannot be read (a check never blocks the lesson). */
export function parseProblems(reply: string): { n: number; issue: string }[] {
  try { const p = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)).problems; return Array.isArray(p) ? p.filter((x: any) => Number.isInteger(x?.n) && typeof x.issue === "string") : []; }
  catch { return []; }
}
export type Checker = (ctx: ExtensionContext, input: string, signal?: AbortSignal) => Promise<string>;
const NOVICE_PROMPT = definePrompt("novice", "Teach-back novice", "Plays a curious beginner who reads your teach-back explanation.", "You are a curious, smart beginner. Read the explanation. Say in 2-4 short lines what you understood, what confused you, and ask the one question a beginner would ask next. Do not teach or grade.");

const silentTest = (lesson: Lesson) => lesson.test?.pre
  ? 'Pretest answer recorded. Say nothing about whether it was right and do not teach; ask the next pretest question, or call pretest(action="finish") once all are asked.'
  : 'Final test answer recorded. Say nothing about whether it was right; ask the next new question, or call final_test(action="finish") once all are asked and graded.';
const targetNode = (lesson: Lesson, review_node?: number) => review_node !== undefined && lesson.nodes[review_node - 1] ? review_node - 1 : Math.min(lesson.current, lesson.nodes.length - 1);
/** What the app shows the learner after a graded answer (never during tests: those stay silent). */
export interface Verdict { right: boolean; score: number; label: "correct" | "partly" | "wrong"; why?: string; answer?: string }
const withVerdict = <R extends { content: unknown[] }>(r: R, v: Verdict) => ({ ...r, details: { verdict: v } });
export const verdictOf = (lesson: Lesson, score: number, why?: string, answer?: string): Verdict => {
  const pass = RULES[strictnessOf(lesson)].score;
  return { right: score >= pass, score, label: score >= pass ? "correct" : score >= 50 ? "partly" : "wrong", ...(why ? { why } : {}), ...(answer ? { answer } : {}) };
};
/** What the learner's confidence says next to the grade: sure-but-wrong is a misconception to dig out; right-but-unsure needs one more go. */
export const sureLine = (a: Attempt, right: boolean) => !a.confidence ? "" : `They said they were: ${a.confidence}.${!right && /certain|fairly/.test(a.confidence) ? " Sure but wrong: a misconception, not a slip. Find the belief behind it and contrast it with the right idea." : right && /guess|unsure/.test(a.confidence) ? " Right but unsure: confirm why it is right, and ask it again later in a new form." : ""}\n`;
const practice = practiceOf;
/** How much of a learner's answer the tutor gets back: a whole journal table or multi-part answer, so it can say which
 *  part was wrong (2026-12-14: answers cut at 60-300 characters, and the tutor said it could not see which line was marked wrong). */
const ANSWER_MAX = 2500;
export const fullAnswer = (answer: string) => answer.length > ANSWER_MAX ? `${answer.slice(0, ANSWER_MAX)}…(cut)` : answer;
/** The correct answer the learner sees once a set is submitted: the right option(s), or the rubric's key points. */
const keyOf = (q: FormItem) => keyText(q) ?? (q.type === "open" || q.type === "blanks" ? q.expected : undefined);
/** One test answer for the tutor's review: the question, their whole answer, the key and the grader's reason. */
export const reviewLine = (a: Attempt, right: boolean, k: number) => `${k + 1}. ${right ? "RIGHT" : "MISSED"}${a.score !== undefined ? ` (${a.score})` : ""} "${a.question.slice(0, 200)}"\n   answer: ${fullAnswer(a.answer)}${a.expected ? `\n   correct: ${a.expected.slice(0, 800)}` : ""}${a.graded ? `\n   grader: ${a.graded.slice(0, 800)}` : ""}`;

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
  // 2026-12-14: "haven't seen much Feynman inversion": a reminder that it exists, never a rule.
  const feynman = own.length >= 2 && !own.some(a => formatOf(a) === "teach_back") ? `\nNo teach_back yet on node ${node + 1}. Feynman inversion (they explain the idea to a curious novice, who says what confused it) finds gaps a question cannot; use it when the idea is practised and it fits.` : "";
  return [streak >= 3 ? `\nThe last ${streak} on node ${node + 1} were all ${FORMAT_HELP[last]}. If the next facet suits another format${next ? ` (e.g. ${FORMAT_HELP[next]})` : ""}, use it; if this format is still the best test, keep it.` : "", feynman,
    `\nAlready asked on node ${node + 1} (test a new facet; do not reuse these ideas): ${own.slice(-6).map(a => `"${a.question.slice(0, 90)}"`).join("; ")}.`].filter(Boolean).join(" ");
}

/** Is this "answer" the learner talking to Sage instead: asking to skip, or asking Sage something? */
export function talkingToSage(answer: string): "skip" | "message" | undefined {
  const a = answer.replace(CONFIDENCE, "").trim();
  if (a.length > 240) return undefined;
  if (/\b(skip( it| this| ahead)?|i (already )?(know|understand) (this|it|that)|move on|too much time|don'?t have time)\b/i.test(a)) return "skip";
  if (/\?\s*$/.test(a) && /\b(can|could|do|did|will|would|are) you\b|\bwhat do you mean\b|\bi don'?t (get|understand)\b|\bwhat (is|does|are)\b.*\b(mean|this)\b/i.test(a)) return "message";
  // A request to be taught, with or without a "?" (2026-11-23: "could you explain it first please. I don't understand enough").
  if (/\b(can|could|would) you (please )?(explain|teach|go over|walk me through)\b|\b(explain|teach) (it|this|that|them)( to me)?( first| again| better| more)\b|^i don'?t (get|understand)\b/i.test(a)) return "message";
  return undefined;
}
/** How sure the learner was, appended to an answer by the app: a word, or the slider's percentage. */
export const CONFIDENCE = /\s*\[confidence: ([a-z ]{3,20}|\d{1,3}%)\]\s*$/i;
/** "I don't know" on a form: the multiple-choice option or the card's button (practice.ts IDK), with or without a confidence tag. */
const isIdk = (raw: string) => /^\[?i don'?t know\]?$/i.test(raw.replace(CONFIDENCE, "").trim().split("\n")[0]!.trim());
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
  const note = update(node, lesson.attempts, attempt.node, attempt, reviewsOf(lesson), strictnessOf(lesson));
  if (inTest(lesson)) return silentTest(lesson); // the earlier-node question inside a final test: recorded, still no feedback
  const gaps = nodeGaps(node, lesson.attempts, attempt.node, strictnessOf(lesson));
  const retest = !attempt.retestOf ? "" : !attempt.supported && attempt.score >= PASS ? "Re-test passed: that point is off the re-test list." : "Re-test missed: teach that point again before it comes back once more.";
  return [note, retest, `Node ${attempt.node + 1} "${node.title}": ${level(node, lesson.attempts, attempt.node).replace("_", "-")}${gaps.length ? `; still needed for short-term mastery: ${gaps.join("; ")}` : ""}.`,
    node.shortTermAt && attempt.node === lesson.current && !attempt.review ? "Short-term mastery is reached: call checkpoint now." : "", attempt.review ? "" : variety(lesson, attempt.node), cueNote(lesson, attempt.node).trim()].filter(Boolean).join(" ");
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
  const missed = answers.filter(a => !ok(a)).length;
  const review = `\nEach answer, whole (for a miss, quote the exact part that is wrong):\n${answers.map((a, k) => reviewLine(a, ok(a), k)).join("\n")}\n`;
  const earlier = lesson.attempts.filter(a => !a.final && a.at >= t.startedAt && a.node !== t.node && a.score !== undefined);
  const earlierLine = earlier.length ? ` Earlier-node question${earlier.length > 1 ? "s" : ""}: ${earlier.map(a => `node ${a.node + 1} ${ok(a) ? "right" : "MISSED (it will come back soon)"}`).join(", ")}.` : "";
  if (right >= r.finalRight) {
    node.finalPassedAt = at; delete node.finalFailedAt;
    const note = shortTermGaps(lesson.attempts, t.node, strictnessOf(lesson)).length ? "" : master(node, at, reviewsOf(lesson));
    return `Final test PASSED (${right}/${answers.length}). ${note}${earlierLine}${review}Tell the learner their result, go over ${missed ? "the missed question" : "one key point briefly"}, then call checkpoint.`;
  }
  node.finalFailedAt = at;
  return `Final test NOT passed (${right}/${answers.length}; needs ${r.finalRight}).${earlierLine}${review}Show the learner the result and each miss, re-teach exactly those points, practise them with new questions, then retake final_test with all-new questions. The node stays open.`;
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
  const ok = (a: Attempt) => !a.supported && (a.score ?? 0) >= r.score, missed = answers.filter(a => !ok(a)).length;
  const results = `Results to show the learner, question by question (their answer, right or not, and the correct idea for each miss):\n${answers.map((a, k) => reviewLine({ ...a, answer: a.answer.replace(/\s*\[confidence: \d+%\]\s*$/, "") }, ok(a), k)).join("\n")}\n`;
  if (!passed) return `Test-out NOT passed (${right}/${total} right; needs ${r.score}% and at least one right open answer). ${results} Show the results now (a short table: question, their answer, right answer, why), then tell the learner kindly it's worth learning properly after all. Then teach the node (the lesson first, checked with lesson_check), leading with what they missed and going quickly over what they showed.`;
  const at = now.toISOString();
  node.finalPassedAt = at; master(node, at, reviewsOf(lesson)); node.done = true;
  return `Test-out PASSED (${right}/${total} right): "${node.title}" is mastered (short-term; reviews will check it later). ${results} ${missed ? "Go over the misses briefly. " : ""}${goTo(lesson, nextNode(lesson.nodes, t.node))}`;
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
  return `Pretest on node ${i + 1} "${node.title}" started. Ask ${n}-${n + 3} questions ALL AT ONCE in one question_set form (a real test: answers are only recorded, never marked or explained until the end), covering the node's main subtopics, each on something the preread showed (mix kinds; exam format if there is an exam; give each a rubric). It finds what to study, so include the harder points. No teaching, hints or feedback until pretest(action="finish"). Tell the learner once that "I don't know" is a fine answer here.`;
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
  return `Pretest done: ${node.pretest.right}/${answers.length} right. ${missed.length ? "" : "Nothing missed: after the review, call start_practice at once (no study step)."}
Each answer, whole (for a miss, quote the exact part that is wrong):
${answers.map((a, k) => reviewLine(a, ok(a), k)).join("\n")}
ASSESS (this is where the review of the test happens): go through the test question by question: their answer, right or not, and for each miss the error and the right idea, briefly. Then sum up in a few lines what they already have and exactly what is missing. Then STUDY: teach only what is missing or shaky, one idea per message, each checked with lesson_check; skip what they showed. Then start_practice. TEST AGAIN is a real test too: whole rounds of new, harder questions in one question_set form each, reviewed only after the round (question by question), never one-question-then-feedback; then the final test.`;
}

// A question waiting for the learner survives a session switch (and closing the app): Pi aborts the turn, the aborted
// tool call stays in the session, and on return (/sage-resume from the desktop app) Sage asks the same question again.
export { QUESTION_TOOLS, parkedSet } from "./lesson.ts";
const ASSESSMENT_CANCELLED = "sage-assessment-cancelled";
const ASSESSMENT_RECORDED = "sage-assessment-recorded";
type AssessmentSubmission = AssessmentIdentity & { answers: FormAnswers; lessonStamp?: string };
const assessmentStamp = (lesson: Lesson) => createHash("sha256").update(JSON.stringify([
  lesson.topic, lesson.startedAt, lesson.current, lesson.nodes.map(n => n.title), lesson.test, lesson.exit,
  lesson.attempts.map(a => [a.id, a.score]),
])).digest("hex");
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

/** After a closed question: the learner passed on it, so it is never re-asked as text (a weaker model's habit). */
const CLOSED = " Never ask it again in the chat: do what they asked if they wrote something, else go on (choose, if unclear what they want).";

export const ASK_WITH_TOOL = "sage-ask-with-tool";
/** The question a reply typed for the learner instead of asking it with a tool (its text ends on "?" or its last
 *  paragraph holds blanks to fill), or null. Asked again at most once per learner message, so it cannot loop. */
export function typedQuestion(branch: any[]): string | null {
  const since = branch.slice(branch.findLastIndex(e => e?.type === "message" && e.message?.role === "user") + 1);
  if (since.some(e => e?.type === "custom_message" && e.customType === ASK_WITH_TOOL)) return null;
  const m = since.findLast(e => e?.type === "message" && e.message?.role === "assistant")?.message;
  const content: any[] = Array.isArray(m?.content) ? m.content : [];
  if (m?.stopReason !== "stop" || content.some(c => c?.type === "toolCall")) return null;
  const text = content.filter(c => c?.type === "text").map(c => c.text).join("\n").trim();
  const last = text.split(/\n\s*\n/).at(-1) ?? "";
  return /\?[\s*_)"'”’`]*$/.test(text) || /_{4,}/.test(last) ? last.slice(-300) : null;
}
/** agent_before_settle: a reply that ended on a typed question goes on once, to ask it through a tool. A typed question
 *  has no answer card: the learner must retype the context, and nothing is recorded or graded. */
export function askWithTool(e: AgentBeforeSettleEvent, ctx: ExtensionContext): BoundaryResult | undefined {
  const q = e.outcome === "completed" && ctx.hasUI ? typedQuestion(ctx.sessionManager.getBranch() as any[]) : null;
  if (!q) return;
  return { continue: true, entries: [...e.entries, { type: "custom_message", customType: ASK_WITH_TOOL, display: false,
    content: `Your reply ended on a question typed into the chat:\n> ${q.replace(/\n/g, "\n> ")}\nAsk it now through a tool instead (an answer to check: lesson_check, ask_question or question_set; a decision, approval or clarification: choose). Do not repeat your reply or the question in text: call the tool only.` }] };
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
/** After feedback the reply ends and the learner gets room to ask before anything new comes (2026-12-08: "immediately
 *  showing the next question deters the user from asking"). The app shows Next and Ask (desktop NextBar.svelte);
 *  Next sends the "sage-next" host action (lesson.ts), which tells the tutor to go on. */
export const AFTER_FEEDBACK = "Then END your reply: no new question, teaching step or activity in this reply. The app shows the learner a Next button and room to ask about this first. When they press Next, continue: a retry with a NEW question (wrong), the next small teaching step or activity (right), or checkpoint (mastered). If they ask something instead, answer it fully and end again.";
/** A finished test's review pauses too, as in every mode after an answer or a set (2026-12-14: the same pause everywhere).
 *  Only when the call really ended the test; "Only 2 of 3 asked" and the like go on at once. */
const PAUSE_AFTER_TEST = "Give that review in this reply, then END it: no checkpoint, new question or teaching yet. The app shows the learner a Next button and room to ask about the results first. When they press Next, do the step named above. If they ask something instead, answer it fully and end again.";
const afterTest = (lesson: Lesson, running: boolean, out: string) => running && lesson.test?.done ? { ...text(`${out}\n${PAUSE_AFTER_TEST}`), details: { pause: true } } : text(out);
/** A tool result with the learner's images after its text: the tutor sees the work it gives feedback on. */
const withImages = <R extends { content: unknown[] }>(r: R, answer: string): R => ({ ...r, content: [...r.content, ...answerImages(answer)] });

export function activityTools(study: string, agentDir: string, judge: Judge = (ctx, question, expected, answer, signal) =>
  subagent(ctx, agentDir, study, JUDGE_PROMPT(study), `Check question: ${question}\n\nKey points a correct answer must show:\n${expected || "(none given: judge whether the answer is a correct, relevant response to the question)"}\n\nLearner's answer:\n${answer}${seeFiles(answer)}`, signal, attachTools(answer), answerImages(answer), "grader"),
  grader: Judge = (ctx, question, expected, answer, signal) =>
  subagent(ctx, agentDir, study, GRADE_PROMPT(study), `Task: ${question}\n\nRubric:\n${expected || "(none given: grade it on its own merits against the task)"}\n\nLearner's answer:\n${answer}${seeFiles(answer)}`, signal, attachTools(answer), answerImages(answer), "grader"),
  // Only in the app by default: elsewhere (CLI, tests) questions go out unchecked.
  checker: Checker | null = null) {
  const check: Checker = checker ?? ((ctx, input, signal) => subagent(ctx, agentDir, study, CHECK_PROMPT(study), input, signal, ["run"], [], "helper"));
  /** Drafts the check turned down in a row. A model can redraft one over-built question a dozen times while the learner
   *  waits (gpt-6-luna live run, 2026-12-08: 13 rounds on one reconciliation table). Four rounds of about a minute each were
   *  already too long (2026-12-14 accounting: the learner gave up and typed), so the 2nd asks for simpler questions and
   *  the draft after the 3rd goes out unchecked. */
  let rejected = 0;
  const SIMPLER = 2, GIVE_UP = 3;
  /** The helper solves each question first. Problems found: the tutor fixes them; the learner never sees a broken one. */
  const verify = async (ctx: ExtensionContext, items: { type?: string; question: string; text?: string; options?: string[]; correct?: number | number[]; expected?: string; fields?: AnswerField[] }[], signal?: AbortSignal) => {
    // A key that stands out by length alone needs no model to spot, and no model to fix: say so at once.
    const cues = items.flatMap((q, k) => { const c = optionCue(q.options, q.correct); return c ? [`- question ${k + 1}: ${c}`] : []; });
    if (cues.length) return `Not shown to the learner: the right answer is easy to spot without knowing the topic. Fix it and call the tool again:\n${cues.join("\n")}`;
    if (!checker && ctx.mode !== "rpc") return "";
    if (rejected >= GIVE_UP) { rejected = 0; return ""; }
    ctx.ui.setStatus("sage-work", "Checking the questions…");
    try {
      const input = items.map((q, k) => `${k + 1}. ${q.question}${q.text ? `
Gaps ([[ ]] typed, [[a|b]] drop-down): ${q.text}` : ""}${q.options ? `\nOptions: ${q.options.map((o, i) => `(${String.fromCharCode(65 + i)}) ${o}${(Array.isArray(q.correct) ? q.correct.includes(i) : i === q.correct) ? "  ← marked right" : ""}`).join("  ")}` : ""}${q.fields?.length ? `\nInputs: ${fieldsText(q.fields)}` : q.type === "open" ? "\nInputs: one free-text box" : ""}${q.expected ? `\nRubric: ${q.expected}` : ""}`).join("\n\n");
      const problems = parseProblems(await check(ctx, input, signal));
      rejected = problems.length ? rejected + 1 : 0;
      const simpler = rejected >= SIMPLER ? `\nThis is draft ${rejected} turned down in a row: stop patching it. Split each failing question into shorter ones that test one step each, with plain fields (a number, a short answer, one small table), and drop any part that keeps failing.` : "";
      return problems.length ? `Not shown to the learner: an independent check found problems. Fix them and call the tool again with the corrected questions:\n${problems.map(p => `- question ${p.n}: ${p.issue}`).join("\n")}${simpler}` : "";
    } catch { return ""; } // the check could not run: ask anyway
    finally { ctx.ui.setStatus("sage-work", undefined); }
  };
  const store = lessonStore(study);
  type Result = { content: (ReturnType<typeof text>["content"][number] | ReturnType<typeof answerImages>[number])[]; details: object | undefined };
  const withLesson = async (ctx: ExtensionContext, fn: (lesson: Lesson) => Promise<Result> | Result, checkMastery = false, assessment?: () => AssessmentSubmission | undefined): Promise<Result> => {
    const origin = sessionKey();
    const ownedStore = assessment ? lessonStore(study, ownerSession(study)) : store;
    const lesson = ownedStore.load();
    if (!lesson?.nodes.length) return text("No lesson nodes yet: start with set_plan.");
    const tests = JSON.stringify([lesson.test, lesson.exit]);
    const save = () => {
      const receipt = assessment?.();
      if (receipt && !Object.hasOwn(lesson.assessmentResults ?? {}, receipt.attemptId)) return;
      const release = receipt && ownedStore.lockAssessment();
      try {
        if (receipt) {
          const persisted = ownedStore.load();
          if (persisted?.assessmentResults && Object.hasOwn(persisted.assessmentResults, receipt.attemptId)) return;
          if (!persisted || assessmentStamp(persisted) !== receipt.lessonStamp) throw new Error("The originating lesson changed before grading finished.");
        }
        commit();
      } finally { release?.(); }
    };
    const commit = () => {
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
    type ReadAnswers = (heading: string, test?: boolean) => Promise<FormAnswers | undefined>;
    type AssessmentArgs = { title?: string; questions: FormItem[] };
    type RunAssessment = (id: string, args: AssessmentArgs, signal: AbortSignal | undefined, ctx: ExtensionContext, recovery?: AssessmentSubmission) => Promise<Result>;
    const recoverable = new Map<string, RunAssessment>();
    function registerAssessment({ run, ...tool }: { name: string; label: string; description: string; parameters: object;
      run: (id: string, args: AssessmentArgs, signal: AbortSignal | undefined, ctx: ExtensionContext, lesson: Lesson, readAnswers: ReadAnswers, recovering: boolean) => Promise<Result>;
    }) {
      const execute: RunAssessment = async (id, args, signal, ctx, recovery) => {
        const origin = sessionKey();
        let accepted = recovery;
        try {
          return await withLesson(ctx, lesson => {
            // Capture before test-out clears older attempts on its working copy.
            const lessonStamp = assessmentStamp(lesson);
            if (recovery && lessonStamp !== recovery.lessonStamp) throw new Error("The originating lesson has changed.");
            const readAnswers: ReadAnswers = (heading, test) => recovery ? Promise.resolve(recovery.answers) : askForm(ctx, id, heading, args.questions, signal, (a, answers) => {
              if (submissionFor(ctx, a.attemptId)) throw new Error("This assessment was already submitted.");
              const receipt = { ...a, answers, lessonStamp };
              try { api.appendEntry(ASSESSMENT_RECORDED, receipt); }
              catch { return false; } // Pi consumed the response, so ask again with the same draft.
              accepted = receipt;
              grading.set(id, a);
              assessmentStatus(ctx, a, "recorded");
              return true;
            }, test);
            return run(id, args, signal, ctx, lesson, readAnswers, !!recovery);
          }, false, () => accepted);
        } finally {
          if (accepted) {
            grading.delete(id);
            if (origin === sessionKey()) publishGrade(ctx, { sessionId: accepted.sessionId, attemptId: id, revision: accepted.revision });
          }
        }
      };
      recoverable.set(tool.name, execute);
      registerTool({ ...tool, execute: (id: string, args: AssessmentArgs, signal: AbortSignal | undefined, _update: unknown, ctx: ExtensionContext) => execute(id, args, signal, ctx) });
    }
    api.registerCommand("sage-assessment-status", { description: "(desktop app) check a submitted assessment", handler: async (args, ctx) => {
      let a: AssessmentIdentity;
      try { a = JSON.parse(args); } catch { return; }
      if (ctx.mode !== "rpc" || a?.sessionId !== ctx.sessionManager.getSessionId() || typeof a.attemptId !== "string" || typeof a.revision !== "string") return;
      const recorded = submissionFor(ctx, a.attemptId);
      assessmentStatus(ctx, a, recorded?.sessionId === a.sessionId && recorded.revision === a.revision ? "recorded" : "not-recorded");
    } });
    let replay: { id: string; stop: AbortController; done: Promise<void> } | undefined;
    // Writing to Sage sets a re-asked question aside, like any question (commands such as /sage-state run before this
    // hook and never reach it). Without this, its card kept waiting and came back after the tutor's next reply.
    api.on?.("input", () => { replay?.stop.abort(); });
    api.on?.("session_shutdown", async () => {
      const active = replay;
      active?.stop.abort();
      await active?.done;
    });
    registerTool({
      name: "quiz", label: "Multiple choice",
      description: "Multiple-choice check the learner answers with arrow keys; graded by the host and recorded as evidence. Use AFTER teaching. Wrong options should be real misconceptions. Good for telling similar ideas apart; it cannot alone prove mastery.",
      parameters: Type.Object({ question: QTEXT, options: Type.Array(Type.String(), { minItems: 2, maxItems: 6 }), correct: Type.Integer({ minimum: 0, description: "index of the right option" }), review_node: reviewNode, retest: RETEST, concepts: CONCEPTS, picture: PICTURE }),
      execute: (_id, { question, options: given, correct: givenRight, review_node, retest, concepts }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        const mixed = mixOptions(question, given, [givenRight]), options = mixed.options, correct = mixed.correct[0]!;
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const bad = await verify(ctx, [{ question, options, correct }], signal); if (bad) return text(bad);
        const choice = await waitFor(ctx.ui.select(question, [...options, "I don't know"]), signal);
        if (choice === undefined) return skipped(ctx, lesson, "mcq", question, review_node);
        const why = choice === "I don't know" ? "" : (await waitFor(ctx.ui.input("Why? And how sure are you? (optional, Enter to skip)"), signal))?.trim() ?? "";
        const attempt = tag(lesson, startAttempt(lesson, "mcq", question, `${choice}${why ? ` — ${why}` : ""}`, review_node), concepts, retest);
        const right = options.indexOf(choice) === correct;
        const status = scoreAttempt(lesson, attempt, right ? 100 : 0, false);
        if (attempt.exit || inTest(lesson)) return text(status);
        const verdict = choice === "I don't know" ? "The learner doesn't know: teach it (explanation + worked example) before asking again." : `Learner chose "${choice}": ${right ? "correct" : `wrong (right answer: "${options[correct]}")`}.${why ? ` Their reasoning/confidence: "${why}". Respond to the reasoning; flag sure-but-wrong or right-for-the-wrong-reason.` : ""}`;
        const shown = choice === "I don't know" ? undefined : verdictOf(lesson, right ? 100 : 0, right ? undefined : `The answer was: ${options[correct]}`, choice);
        const out = text(`${verdict}\n${status}\n${AFTER_FEEDBACK}${reviewNudge(lesson)}`);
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
      return withVerdict(withImages(text(`Learner's answer (counts for node ${attempt.node + 1} "${lesson.nodes[attempt.node]!.title}"${attempt.review ? ", delayed review" : ""}):\n${attempt.answer}\n${sureLine(attempt, g.score >= RULES[strictnessOf(lesson)].score)}${extra}\nIndependent grade: ${g.score}/100. ${g.why}\n${status}\nNow give feedback that leads to a fix: quote what was right and what was wrong, and let them repair the main error (a retry with a NEW question of another kind if it was wrong). For a miss, show the full correct solution with the reason for each step. ${AFTER_FEEDBACK}${reviewNudge(lesson)}`), attempt.answer), verdictOf(lesson, g.score, g.why));
    };
    /** An "answer" that is really the learner talking to Sage: never graded as a 0 (outside tests). */
    const toSage = (lesson: Lesson, answer: string) => {
      const said = talkingToSage(answer);
      if (!said || inTest(lesson) || inExit(lesson)) return undefined;
      return text(said === "skip"
        ? `Instead of answering, the learner asked to skip: "${answer.slice(0, 300)}". Nothing was recorded. Their call: call skip_node now (mode skip, or test_out if they offered to prove it; ask with choose only if it is unclear).`
        : `Instead of answering, the learner wrote to you: "${answer.slice(0, 600)}". Nothing was recorded. Answer them fully first; if they asked for an explanation, teach the point properly (the idea, the rule, a worked example) before any question. Then ask a question on the same point again with the same tool.`);
    };
    const noAnswer = (lesson: Lesson, k: Activity, question: string, review_node?: number) =>
      inExit(lesson) || inTest(lesson) ? text(scoreAttempt(lesson, startAttempt(lesson, k, question, "(no answer)", review_node), 0, false))
        : text("The learner doesn't know (they pressed I don't know, or left it empty); nothing was recorded. Teach it: a short explanation and a worked example, then a NEW question on the same point.");
    /** Skip: the learner chose not to do this question (2026-12-07: "if I skip a question, that doesn't mean I don't know
     *  it, it means I refuse to do it"). Nothing to teach and never asked again. Skipping a question on an earlier topic
     *  asks once whether to skip those for the rest of the lesson. In a test, a skipped question counts as unanswered. */
    const skipped = async (ctx: ExtensionContext, lesson: Lesson, k: Activity, question: string, review_node?: number) => {
      if (inExit(lesson) || inTest(lesson)) return noAnswer(lesson, k, question, review_node);
      let also = "";
      if (review_node && review_node - 1 !== lesson.current && lesson.reviews !== "off" && ctx.hasUI) {
        const ALL = "Skip them for the rest of this lesson";
        if (await ctx.ui.select("Skip questions on earlier topics?", ["Only this one", ALL]) === ALL) {
          const saved = store.load(); if (saved) { saved.reviews = "off"; store.save(saved); }
          lesson.reviews = "off";
          also = " They also chose to skip every question on earlier topics for the rest of this lesson (already set: do not ask any).";
        }
      }
      return text(`The learner skipped this question: they chose not to do it. That is not "I don't know": do not explain it, do not ask why, never ask it again or reuse its case. Nothing was recorded. Go straight on with the next step.${also}${CLOSED}`);
    };

    registerTool({
      name: "ask_question", label: "Question",
      description: "Open question the learner answers in the question card. For a calculation or a question with parts, give fields (one input per part: number, math, point, choice, short, long, table) and work: true, so the card shows f(1,4) = [ ], ( [ ], [ ], [ ] ), a grid to fill and a work area instead of one text box. The card shows the question: never also write it in your reply. It is graded at once by an independent grader against your rubric. Use AFTER teaching; vary the kind; never repeat a question they've seen.",
      parameters: Type.Object({ kind, question: QTEXT, expected, supported, review_node: reviewNode, retest: RETEST, concepts: CONCEPTS, ...fieldParams }),
      execute: (_id, { kind, question, expected, supported, review_node, retest, concepts, widget, fields }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const badWidget = questionWidgetProblem(widget); if (badWidget) return text(badWidget);
        const layout = layoutProblem(question, fields, widget); if (layout) return text(`Not shown: ${layout} Call ask_question again.`);
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const raw = await waitFor(ctx.ui.editor(`${question}\n\n(Type your answer. Leave empty if you don't know.)`), signal);
        if (raw === undefined) return skipped(ctx, lesson, kind, question, review_node);
        const answer = saveImages(study, raw.trim());
        if (!answer || answer === IDK) return noAnswer(lesson, kind, question, review_node);
        const meta = toSage(lesson, answer); if (meta) return meta;
        const attempt = tag(lesson, startAttempt(lesson, kind, question, answer, review_node), concepts, retest); attempt.expected = expected;
        return gradeIt(ctx, lesson, attempt, !!supported, signal);
      }),
    });

    registerTool({
      name: "activity", label: "Interactive activity",
      description: `An interactive activity, graded like ask_question. It runs inside its question card in the chat (templates as native controls; code and your own HTML as a page in the card), where the learner can also ask you to change it. Use it when doing beats typing: ordering, sorting, matching, filling a table, plotting, labelling a diagram, a simulation, a step-by-step worked problem, a lab. Either pick a ready template and pass its data (fast, always works):\n${Object.entries(TEMPLATES).map(([k, v]) => `- ${k}: ${v.use}. data ${v.data}`).join("\n")}\nOr write your own full HTML page (simulation, drag-and-drop, diagram to label, a game, anything; CDN libraries are fine) that calls sage.submit(text) with the learner's full answer as readable text: the page's own Submit button sends it straight to grading, so the learner never retypes it. Style it with the app's theme tokens so it matches the app (they are filled in for you): ${THEME_TOKENS}; e.g. body{background:var(--paper);color:var(--ink);font-family:var(--font)}. Clean layout: one clear task heading, generous spacing, large tap targets, a visible Submit button. Never put the answer in the page. Maths and pictures render by themselves in your page and in template text, offline: write maths as $...$ or $$...$$ and a picture as <img data-picture="words to find it">; do not load KaTeX or write a renderer.`,
      parameters: Type.Object({ kind, title: Type.String(), question: Type.String({ description: "the task in words, as it will be graded" }), expected,
        template: Type.Optional(Type.Union(Object.keys(TEMPLATES).map(k => Type.Literal(k)))), data: Type.Optional(Type.Record(Type.String(), Type.Any())),
        html: Type.Optional(Type.String({ description: "your own full HTML document (instead of a template)" })), supported, review_node: reviewNode, retest: RETEST, concepts: CONCEPTS }),
      execute: (_id, { kind, title, question, expected, template, data, html, supported, review_node, retest, concepts }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        if (!template && !html) return text("Give a template with data, or your own html.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        // A native template is drawn in the card (practice.ts), rebuilt from these arguments: check them first.
        const inline = !!template && INLINE_TEMPLATES.includes(template);
        if (inline && !activityPractice(_id, { template, title, question, data })) return text(`This activity was not shown: its data does not fit the ${template} template (${PRACTICE_RULES}). Fix the data and call activity again.`);
        if (!inline) {
          const page = template ? codePage(data ?? {}, title) : html!;
          const dir = join(study, "activities"); mkdirSync(dir, { recursive: true });
          const activityId = randomUUID();
          const file = join(dir, `${slug(title)}-${activityId}.html`), helper = SUBMIT_HELPER(activityId);
          writeFileSync(file, /<head[^>]*>/i.test(page) ? page.replace(/<head[^>]*>/i, m => m + helper) : helper + page);
          show(ctx, { title, file, activityId, toolCallId: _id });
        }
        const where = inline ? "Do it in the activity in this card, then submit." : "Work in the activity in this card: its Submit button sends your answer.";
        const raw = await waitFor(ctx.ui.editor(`${question}\n\n(${where} You can also type it here.)`), signal);
        if (raw === undefined) return skipped(ctx, lesson, kind, question, review_node);
        const answer = saveImages(study, raw.trim());
        if (!answer || answer === IDK) return noAnswer(lesson, kind, question, review_node);
        if (answer.startsWith(REVISE.trim())) return text(`Instead of answering, the learner asked to change this activity: "${answer.slice(REVISE.length, 600)}". Nothing was recorded. The current version stays in the chat. Call activity again now with the change; if the change is unclear, ask in one line first.`);
        const meta = toSage(lesson, answer); if (meta) return meta;
        const attempt = tag(lesson, startAttempt(lesson, kind, `${question} [interactive: ${title}]`, answer, review_node), concepts, retest); attempt.expected = expected;
        return gradeIt(ctx, lesson, attempt, !!supported, signal);
      }),
    });

    // Free recall checked against the plan finds gaps that questions on single ideas miss (Karpicke & Blunt 2011); the
    // gaps are then fixed with closed-book questions and feedback (Butler 2008). Diagnostic only: nothing is recorded.
    registerTool({
      name: "brain_dump", label: "Brain dump",
      description: "Free recall: the learner writes everything they remember, without notes, then you find the gaps and fix them. Diagnostic only: nothing is graded or recorded. Use it when the learner asks (Brain dump), at the start of a review, when they come back to a lesson, or before a test. In the lesson, use it sometimes by your judgment: after a node with several connected ideas (steps, rules, a process), before you move on, scoped to that node and kept short. Not after a single fact, not on a node the learner is still struggling with (use short cued questions there), and at most once per node.",
      parameters: Type.Object({
        prompt: Type.String({ description: "what to write about, e.g. 'Write everything you remember about bank reconciliations: the steps, the rules and one example.'" }),
        nodes: Type.Optional(Type.Array(Type.Number(), { description: "plan topics it covers (1-based); default: every topic studied so far" })),
      }),
      execute: (_id, { prompt, nodes }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask for the brain dump in chat instead.");
        const raw = await waitFor(ctx.ui.editor(`${prompt}\n\n(Write everything you remember, in any order, without notes. Nothing here is graded.)`), signal);
        const dump = raw?.trim() ?? "";
        if (!dump || dump === IDK) return text("The learner wrote no brain dump. Nothing was recorded. Do not ask for it again now; go on with the lesson.");
        const picked = (nodes?.length ? nodes.map(n => n - 1) : lesson.nodes.map((_, i) => i).filter(i => i <= lesson.current)).filter(i => lesson.nodes[i]);
        const checklist = picked.map(i => { const n = lesson.nodes[i]!; return `${i + 1}. ${n.title}${n.subtopics?.length ? `: ${n.subtopics.map((s, k) => `${i + 1}.${k + 1} ${s}`).join("; ")}` : ""}`; }).join("\n");
        return text(`The learner's brain dump (their own words, no notes):\n"""\n${dump.slice(0, 6000)}\n"""\n\nCheck it against these plan points and the sources:\n${checklist}\n\nNothing was graded or recorded: a brain dump finds gaps; it is not mastery evidence. Now:\n1. Show a short table of the points: Covered, Missing, Possibly wrong (quote their words and give the right idea with its source) or Unclear. Only what they really wrote counts as covered.\n2. Then fix the gaps at once, one at a time, worst first: for each Missing or Possibly wrong point, a short closed-book question with ask_question or quiz (concepts set to that point), with feedback, then the next. Skip the covered points. If nothing is missing, say so and go on with the lesson.`);
      }),
    });

    registerTool({
      name: "teach_back", label: "Teach it back (Feynman)",
      description: "Feynman inversion: the learner explains the current node in their own words to a curious novice (a subagent), who says what confused it. Graded at once by the independent grader against your rubric. Counts as explanation evidence. Use after the node is taught.",
      parameters: Type.Object({ topic: Type.String(), expected, review_node: reviewNode }),
      execute: (_id, { topic, expected, review_node }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        if (!ctx.hasUI) return text("No interactive UI; ask for the explanation in chat instead.");
        const gate = needsLesson(lesson, review_node); if (gate) return gate;
        const raw = await waitFor(ctx.ui.editor(`Explain "${topic}" as if to a friend who has never heard of it`), signal);
        const explanation = raw === undefined ? undefined : saveImages(study, raw.trim());
        if (explanation === IDK) return text("The learner doesn't know how to explain it yet (they pressed I don't know). Nothing was recorded. Re-teach the core idea briefly with a fresh example, then check it with another kind of activity.");
        if (!explanation) return text(`The learner skipped the teach-back: they chose not to do it. Nothing was recorded. Do not ask for a teach-back on this again in this lesson part: go on with another kind of activity.${CLOSED}`);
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
      description: "During the LESSON (before practice): after each section, ask one short question to check the learner is following (explain in their own words, predict the next step, apply the rule once). When it asks for values or has parts, give fields (one input per part) and work: true. The card shows the question: do not also write it (or a 'Check your understanding' line) in your reply. Give `expected`: the key points a correct answer must show, written now, before you see the answer. An independent judge compares the answer with them. Not mastery evidence. Followed: teach the next section. Not followed: re-explain that section differently and check again with a new question.",
      parameters: Type.Object({ question: QTEXT, expected: Type.Optional(Type.String({ description: "the key points a correct answer must show (committed before the learner answers); leave out only when many different answers are right" })), ...fieldParams }),
      execute: (_id, { question, expected, widget, fields }, signal, _update, ctx) => withLesson(ctx, async lesson => {
        const badWidget = questionWidgetProblem(widget); if (badWidget) return text(badWidget);
        const layout = layoutProblem(question, fields, widget); if (layout) return text(`Not shown: ${layout} Call lesson_check again.`);
        const node = lesson.nodes[lesson.current];
        if (!node) return text("No current node.");
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const raw = await waitFor(ctx.ui.editor(`Quick check (not graded):\n${question}\n\n(Answer in your own words. Leave empty if you're not following.)`), signal);
        // Skip (the card's button or Esc) is not "not following": re-explaining after it loops on what they chose to pass.
        if (raw === undefined) return text("The learner skipped this check (nothing recorded). Do not re-explain or ask it again: carry on teaching the next section, or do what they asked if they wrote something.");
        const answer = saveImages(study, raw.trim());
        if (!answer || answer === IDK) return text("The learner isn't following (I don't know, or an empty answer). Re-explain the last section from a different angle, with a new example, then check again.");
        const meta = toSage(lesson, answer); if (meta) return meta;
        ctx.ui.setStatus("sage-work", "Checking your answer…");
        let verdict: { followed: boolean; reason: string };
        try { verdict = parseVerdict(await judge(ctx, question, expected ?? "", answer, signal)); }
        catch (error) { return text(`The independent check could not run (${(error as Error).message}); nothing was recorded. Ask a lesson_check again.`); }
        finally { ctx.ui.setStatus("sage-work", undefined); }
        (node.checks ??= []).push({ question, expected: expected ?? "", answer, at: new Date().toISOString(), ...verdict });
        const count = followedChecks(node);
        return { ...withImages(text(`Learner's answer: "${answer}"\nIndependent check: ${verdict.followed ? "FOLLOWED" : "NOT FOLLOWED"}: ${verdict.reason}\n${verdict.followed
          ? `Tell them briefly. ${AFTER_FEEDBACK} After Next: the next section, or, if the whole lesson is taught, start_practice (${count}/${checksNeeded(lesson, node)} followed).`
          : `Tell them exactly what was missing or wrong and re-explain that part from a different angle with a new example. ${AFTER_FEEDBACK} After Next: check again with a NEW question.`}`), answer),
          // The app shows the outcome inside the question card (AskedCard.svelte), also after a reload.
          details: { check: { followed: verdict.followed, reason: verdict.reason, answer } } };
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
    const plain = (c: unknown) => typeof c === "string" ? c : Array.isArray(c) ? c.filter((p: any) => p?.type === "text").map((p: any) => p.text).join("\n") : "";
    // Back in a session that ended on an unanswered question (switched away, or the app closed): ask it again, unchanged.
    // Instant: the question tool runs here with its saved arguments (no model turn); only the outcome goes to Sage.
    // "/sage-resume set": the learner pressed Back to the questions on a question set they set aside to talk to Sage
    // (lesson.ts parkedSet). The same set comes back unchanged, so the app restores the answers typed so far.
    api.registerCommand("sage-resume", { description: "(desktop app) re-ask a question that was waiting when the session was left", handler: async (args, ctx) => {
      if (ctx.mode === "rpc") {
        const a = submissionFor(ctx);
        if (a && a.sessionId === sessionKey() && a.sessionId === ctx.sessionManager.getSessionId() && !grading.has(a.attemptId)) await resumeGrade(ctx, a);
      }
      const branch = ctx.sessionManager.getBranch() as any[], parked = args.trim() === "set";
      const q = !ctx.isIdle() || !ctx.hasUI ? null : parked ? parkedSet(branchMessages(branch)) : waitingQuestion(branch);
      const tool = q && own.get(q.name);
      if (!q || !tool || replay) return;
      const stop = new AbortController();
      const active = { id: q.id, stop, done: Promise.resolve() };
      replay = active;
      active.done = (async () => {
        let out: string, pause = false;
        try { const r = await tool.execute(q.id, q.args, stop.signal, undefined, ctx); out = plain(r?.content); pause = pausesForNext(r?.details); }
        catch (e) { out = `The question could not run again (${(e as Error).message}).`; }
        if (stop.signal.aborted) return;
        if (pause) pauseAfterReask(); // the feedback ends the reply and the app shows Next, as after any answer
        api.sendMessage({ customType: "sage-reask", display: false, details: { pause },
          content: `${parked ? `The learner went back to your ${q.name} that they had set aside to talk to you, and answered it.` : `The learner left the session while your ${q.name} question was waiting, came back, and the same question was shown again.`} Its result:\n${out}` },
        { triggerTurn: true });
      })().finally(() => { replay = undefined; });
      await active.done;
    } });
    async function resumeGrade(ctx: ExtensionContext, a: AssessmentSubmission) {
      const identity = { sessionId: a.sessionId, attemptId: a.attemptId, revision: a.revision };
      const lesson = store.load();
      if (lesson?.assessmentResults && Object.hasOwn(lesson.assessmentResults, a.attemptId)) return publishGrade(ctx, identity);
      const call = ctx.sessionManager.getBranch().flatMap(entry => entry.type === "message" && entry.message.role === "assistant" ? entry.message.content : [])
        .find(c => c.type === "toolCall" && c.id === a.attemptId);
      if (call?.type !== "toolCall" || !lesson || a.lessonStamp !== assessmentStamp(lesson)) return publishGrade(ctx, identity);
      const execute = recoverable.get(call.name), args = call.arguments as AssessmentArgs;
      if (!execute || !Check(Type.Array(FORM_ITEM, { minItems: 1, maxItems: 30 }), args?.questions)) return publishGrade(ctx, identity);
      args.questions.forEach(mixItem); // the revision was taken after mixing (run does the same); mixing is stable, so twice is safe
      if (formRevision(args.questions.map(clientItem)) !== a.revision || !Array.isArray(a.answers) ||
        a.answers.length !== args.questions.length || !a.answers.every(x => x === null || typeof x === "string")) return publishGrade(ctx, identity);
      grading.set(a.attemptId, identity);
      try { await execute(a.attemptId, args, undefined, ctx, a); }
      catch { /* Keep the receipt. execute reports the missing grade and a later reopen can retry. */ }
    }
    // A test-out is ONE tool call: the questions run back to back with no model turn between them, and open answers are
    // graded in parallel while the learner works. Kinds and count are the tutor's call, made for the subject.
    /** Record and grade every answer of a form; open answers are graded in parallel. In a test an empty answer counts as
     *  0. In practice it is a skip: the learner chose not to do it, so nothing is recorded (2026-12-07: "if I skip a
     *  question, that doesn't mean I don't know it"). "I don't know" is an answer: a miss, scored here without the grader. */
    const recordForm = async (ctx: ExtensionContext, id: string, lesson: Lesson, items: FormItem[], answers: FormAnswers, signal: AbortSignal | undefined, status: string, testing: boolean) => {
      const grading: Promise<void>[] = [], made: { item: FormItem; attempt?: Attempt; skipped?: true; idk?: true }[] = [];
      let failed = 0, error = "";
      for (const [k, q] of items.entries()) {
        const raw = answers[k] ?? null;
        if (raw === null && !testing) { made.push({ item: q, skipped: true }); continue; }
        const idk = raw !== null && isIdk(raw);
        if (!needsGrader(q)) {
          const attempt = tag(lesson, startAttempt(lesson, "mcq", q.question, raw ?? "(no answer)", q.review_node), q.concepts, q.retest);
          scoreAttempt(lesson, attempt, idk ? 0 : hostScore(q, raw === null ? null : attempt.answer)!, false);
          made.push({ item: q, attempt, ...(idk ? { idk } : {}) }); continue;
        }
        const attempt = tag(lesson, startAttempt(lesson, activityOf(q), q.type === "blanks" ? `${q.question}\n\n${q.text}` : q.question, idk ? "I don't know" : saveImages(study, raw?.trim()) || "(no answer)", q.review_node), q.concepts, q.retest); attempt.expected = q.expected;
        made.push({ item: q, attempt, ...(idk ? { idk } : {}) });
        if (idk || attempt.answer === "(no answer)") { scoreAttempt(lesson, attempt, 0, false); continue; }
        grading.push(grader(ctx, attempt.question, q.expected ?? "", attempt.answer, signal).then(parseScore).then(
          g => { attempt.graded = g.why; scoreAttempt(lesson, attempt, g.score, false); },
          (e: unknown) => { failed++; error ||= e instanceof Error ? e.message : String(e); lesson.attempts.splice(lesson.attempts.indexOf(attempt), 1); made.find(m => m.attempt === attempt)!.attempt = undefined; }));
      }
      ctx.ui.setStatus("sage-work", status);
      try { await Promise.all(grading); } finally { ctx.ui.setStatus("sage-work", undefined); }
      if (ctx.mode === "rpc") {
        if (signal?.aborted) throw new Error(ABORTED);
        const status = failed === 0 ? "graded" : failed === items.length ? "unavailable" : "partial";
        lesson.assessmentResults = { ...lesson.assessmentResults, [id]: status };
      }
      return { failed, made, error: error.slice(0, 240) };
    };
    registerAssessment({
      name: "question_set", label: "Question set",
      description: `Several questions on ONE form: the learner sees them all at once, answers in any order (with formatting, LaTeX and a confidence meter) and submits once. Use it for every pretest, final test, exit check and drill round, and whenever practice is a batch of related questions; use the single-question tools when feedback after each answer matters (teaching-stage practice). Inside a running pretest / final test / exit check the answers are only recorded (no marks shown) and you finish that test afterwards. Otherwise you get every result back at once: then go through them question by question. ${WIDGET_HELP} Mix widgets and kinds to fit the subject (e.g. a language: blanks with drop-downs for verb choice, open for transformations; maths: open with LaTeX; look-alikes: mcq or multi), each open or blanks one with a strict rubric. One question is fine when a widget suits a single question better than the single-question tools. Match the lesson difficulty; at standard and above most questions need several steps, application to a new case, or an explanation, never bare definition recall.`,
      parameters: Type.Object({ title: Type.String({ description: "what this set is, e.g. 'Pretest: limits' or 'Drill round 3'" }), questions: Type.Array(FORM_ITEM, { minItems: 1, maxItems: 30 }) }),
      run: async (id, { title = "Question set", questions }, signal, ctx, lesson, readAnswers, recovering) => {
        if (!ctx.hasUI) return text("No interactive UI; ask the questions in chat instead.");
        if (lesson.test?.out && !lesson.test.done) return text("A test-out is running: use test_out for it.");
        const gate = needsLesson(lesson); if (gate && questions.some(q => q.review_node === undefined)) return gate;
        const testing = inTest(lesson) || inExit(lesson);
        if (questions.some(q => q.review_node !== undefined && !lesson.nodes[q.review_node - 1])) return text(`A review_node is out of range (1-${lesson.nodes.length}). Fix it and call question_set again.`);
        if (inExit(lesson) && questions.some(q => q.review_node === undefined)) return text("In the exit check every question needs review_node (the node it tests). Add them and call question_set again.");
        (questions as FormItem[]).forEach(mixItem);
        const malformed = checkItems(questions as FormItem[]); if (malformed) return text(`${malformed} Fix it and call question_set again.`);
        const bad = recovering || replay?.id === id ? "" : await verify(ctx, questions, signal); if (bad) return text(bad);
        const answers = await readAnswers(title, testing);
        if (!answers) {
          if (ctx.mode === "rpc") api.appendEntry(ASSESSMENT_CANCELLED, { attemptId: id });
          return text(`The learner closed the form; nothing was recorded.${CLOSED}`);
        }
        const node = lesson.nodes[lesson.current]!;
        if (methodOf(lesson) === "drill" || methodOf(lesson) === "selfpaced") node.taughtAt ??= new Date().toISOString(); // drilled, or read and questioned: its answers now say how they learn
        const { failed, made, error } = await recordForm(ctx, id, lesson, questions as FormItem[], answers, signal, testing ? "Recording your answers…" : "Grading your answers…", testing);
        const lost = failed ? ` (${failed} open answer${failed === 1 ? "" : "s"} could not be graded and did not count: ${error})` : "";
        const pass = RULES[strictnessOf(lesson)].score;
        // details.set: the app shows each question with the learner's answer and its mark in the card, tests included: the whole
        // form is already sent, so the marks cannot change an answer (2026-12-13: "attach grading inside the question ui once the user submits it").
        const set = made.map(({ item, attempt: x, skipped }) => skipped ? { question: item.question, label: "skipped", why: "Skipped: nothing recorded" } : x ? { question: item.question, ...verdictOf(lesson, x.score!, x.graded, x.answer), ...(keyOf(item) ? { key: keyOf(item) } : {}) } : { question: item.question, label: "ungraded" });
        if (testing) return { ...text(`${made.filter(m => m.attempt).length} answers recorded${lost}. Say nothing about whether they were right. ${lesson.test?.pre ? 'Call pretest(action="finish") now (add a second question_set first only if the node is not yet covered).' : inExit(lesson) ? 'Ask any remaining exit-check questions, or call exit_check(action="finish").' : 'Call final_test(action="finish") now.'}`), details: { set } };
        const lines = made.map(({ item, attempt: a, skipped, idk }, k) => skipped ? `${k + 1}. SKIPPED "${item.question.slice(0, 120)}": they chose not to do it. Nothing was recorded; do not explain it, ask why, or ask it again.` : !a ? `${k + 1}. "${item.question.slice(0, 120)}": not graded (grader failed: ${error})` :
          idk ? `${k + 1}. DON'T KNOW "${item.question.slice(0, 140)}"${keyText(item) ? `\n   correct: ${keyText(item)}` : ""}\n   They said they don't know it: teach this point (a short explanation and a worked example) before a new question on it.` :
          `${k + 1}. ${a.score! >= pass ? "RIGHT" : a.score! >= 50 ? "PARTLY" : "WRONG"} (${a.score}) "${item.question.slice(0, 140)}"\n   answer: ${fullAnswer(a.answer)}${keyText(item) ? `\n   correct: ${keyText(item)}` : ""}${a.graded ? `\n   grader: ${a.graded}` : ""}\n   ${sureLine(a, a.score! >= pass).trim()}`);
        const right = made.filter(m => m.attempt && m.attempt.score! >= pass).length, answered = made.filter(m => !m.skipped).length;
        const skips = made.length - answered;
        // Every mode pauses after a set's review, as after a single answer (2026-12-14: drill had no pause to ask in).
        const skipLine = skips ? " Skipped questions are not misses: the learner chose not to do them; never reteach, re-ask or count them." : "";
        let next = `Now review the set question by question: for each miss, quote their answer, name the exact error and show the right method; for right answers one line on why it is right (more if they were unsure).${skipLine} ${AFTER_FEEDBACK} After Next: re-teach what several misses share, or the next activity.`;
        if (methodOf(lesson) === "drill") {
          const d = drillStatus(lesson, lesson.current), first = d.reached && !node.shortTermAt;
          if (first) master(node, new Date().toISOString(), reviewsOf(lesson));
          next = `DRILL: accuracy ${d.accuracy}% over the last ${d.answers} answers (goal ${d.goal}%).${first ? " GOAL REACHED for the first time: the node is mastered." : ""} Go through every miss (their answer, the exact error, the right method, a one-line rule to remember), then re-teach the weakest area in a few lines with one worked example.${skipLine} ${d.reached ? "Then tell them they reached their goal and call choose: keep drilling this node, move to the next node, or stop for now (next node = checkpoint)." : `${AFTER_FEEDBACK} After Next: the next round (question_set), about half on what was missed, the rest fresh, a little harder where they were right. If they ask to stop or move on, do it (moving on before the goal = skip_node mode skip).`}`;
        }
        const pause = !(methodOf(lesson) === "drill" && drillStatus(lesson, lesson.current).reached); // the goal reached: choose asks instead
        return { ...text(`"${title}": ${right}/${answered} right${skips ? ` (${skips} skipped)` : ""}${lost}.\n${lines.join("\n")}\n${next}${cueNote(lesson, lesson.current)}${reviewNudge(lesson)}`), details: { set, ...(pause ? { pause } : {}) } };
      },
    });

    registerTool({
      name: "choose", label: "Choice",
      description: "Ask the learner to pick how to go on (keep drilling or move on, which node next, which kind of example they want…). Use it instead of typing such a question into the chat. The learner can also write their own option instead. Not for testing knowledge.",
      parameters: Type.Object({ question: QTEXT, options: Type.Array(Type.String(), { minItems: 2, maxItems: 6 }) }),
      async execute(_id, { question, options }, signal, _update, ctx) {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        const pick = await waitFor(ctx.ui.select(question, options), signal);
        return text(pick === undefined ? "The learner closed the choice without picking: carry on with what makes most sense, and say what you chose in one line." : `The learner chose: "${pick}". Do that now.`);
      },
    });

    registerTool({
      name: "survey", label: "Survey",
      description: "Ask the learner about themselves on one form: how they learn, their goals, background, preferences, what felt hard, feedback on the lesson. No right answers: nothing is graded or counted toward mastery. pick = typical answers to choose from (multi: true whenever several can be true); the learner can always type their own answer or add detail. text = a written answer, as detailed as they like; use it for anything that needs their own words. Ask what you need in one survey (up to 12 questions), not one question at a time. Not for testing knowledge.",
      parameters: Type.Object({ title: Type.String({ description: "what this survey is, e.g. 'How you learn'" }), questions: Type.Array(SURVEY_ITEM, { minItems: 1, maxItems: 12 }) }),
      async execute(id, { title, questions }, signal, _update, ctx) {
        if (!ctx.hasUI) return text("No interactive UI; ask in chat instead.");
        // The app waits for "recorded" on every form; a survey is not graded, so it is confirmed at once.
        const answers = await askSurvey(ctx, id, title, questions as SurveyItem[], signal, a => { assessmentStatus(ctx, a, "recorded"); return true; });
        if (!answers) return text(`The learner closed the survey; nothing was recorded.${CLOSED}`);
        const lines = questions.map((q, k) => `${k + 1}. ${q.question.replace(/\s+/g, " ").trim()}\n   → ${answers[k]?.replace(/\n+/g, "; ") ?? "(skipped)"}`);
        return text(`Survey answers (their own words; "Other:" is what they typed themselves):\n${lines.join("\n")}\n\nUse them as they are; ask a follow-up survey only if something you still need is unclear.`);
      },
    });

    registerAssessment({
      name: "test_out", label: "Test-out quiz",
      description: "Only while a test-out is running (the learner chose to prove they know a node: /skip, the Skip button, or skip_node). One short quiz on that node, asked back to back with no feedback until the end. Think first about what knowing this node means in THIS subject and, if there is one, in the learner's exam: e.g. problem subjects → solve a problem and find a planted error; language → produce and transform, not only recognise; humanities → explain causes and use evidence; sciences → explain a mechanism and predict an outcome; programming → predict output and write or fix code; terms → recall in both directions. Mix the question types that subject needs (multiple choice for look-alikes, open questions of different kinds). Usually 5–6 questions: fewer for a narrow node, up to 8 for a broad one. Cover the hard points, not only the basics. Use the exam's format if there is one. At least one open question, each with a strict rubric. Passing needs the lesson's mark on the whole quiz and at least one right open answer.",
      parameters: Type.Object({ questions: Type.Array(FORM_ITEM, { minItems: 3, maxItems: 10 }) }),
      run: async (id, { questions }, signal, ctx, lesson, readAnswers, recovering) => {
        const t = lesson.test;
        if (!t?.out || t.done) return text("No test-out is running. It starts only when the learner asks to test out (skip_node with mode test_out, or /skip).");
        if (!ctx.hasUI) return text("No interactive UI; ask the questions in chat instead.");
        if (!questions.some(needsGrader)) return text("Add at least one open or blanks question (with a rubric): multiple choice alone can be guessed. Call test_out again.");
        if (new Set(questions.map(activityOf)).size < 2) return text("Mix at least two kinds of question that suit this subject. Call test_out again.");
        questions.forEach(mixItem);
        const malformed = checkItems(questions); if (malformed) return text(`${malformed} Fix it and call test_out again.`);
        // Asked again after a stop (session switch, app closed): answers from the stopped run start over.
        lesson.attempts = lesson.attempts.filter(a => a.final !== t.id);
        const bad = recovering || replay?.id === id ? "" : await verify(ctx, questions, signal); if (bad) return text(bad);
        const answers = await readAnswers("Test-out", true);
        if (!answers) {
          if (ctx.mode === "rpc") api.appendEntry(ASSESSMENT_CANCELLED, { attemptId: id });
          t.done = true;
          return text("The learner stopped the test-out. Nothing counts toward mastery. Teach the node as usual, the lesson first.");
        }
        const { failed, error } = await recordForm(ctx, id, lesson, questions, answers, signal, "Grading your test-out…", true);
        // An ungraded answer is not a wrong one: deciding without it failed a learner who got every graded answer right
        // (2026-12-13, Spanish pronouns: a usage limit stopped the grader mid test-out). The test stays open instead.
        if (failed) {
          lesson.attempts = lesson.attempts.filter(a => a.final !== t.id);
          return text(`The test-out is NOT decided: ${failed} open answer${failed === 1 ? "" : "s"} could not be graded (${error}). Nothing counted and the test-out is still running. Tell the learner this in one or two lines, with the reason in plain words. When grading works again, call test_out again with the same questions.`);
        }
        return afterTest(lesson, true, finishTestOut(lesson));
      },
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
      const msg = choice === TEST ? startTestOut(lesson, i) : skipNode(lesson, i);
      store.save(lesson); refreshFooter(study, ctx);
      if (msg) hostAction(api, ctx, choice === TEST ? `Testing out of topic ${i + 1}: ${node.title}` : `Skipped topic ${i + 1}: ${node.title}`, msg); else ctx.ui.notify(`Node ${i + 1} will be skipped (not mastered).`, "info");
    } });

    registerTool({
      name: "pretest", label: "PTASD pretest",
      description: "PTASD lessons only (step 2, test). start: right after the preread and before any teaching, begins an unaided pretest on the current node; ask its questions with ask_question / quiz / activity (rubrics as usual), with no teaching or feedback. finish: once all are asked; the host scores it and lists what to study.",
      parameters: Type.Object({ action: Type.Union([Type.Literal("start"), Type.Literal("finish")]) }),
      execute: (_id, { action }, _signal, _update, ctx) => withLesson(ctx, lesson => action === "start" ? text(startPretest(lesson)) : afterTest(lesson, !!lesson.test && !lesson.test.done, finishPretest(lesson))),
    });

    registerTool({
      name: "final_test", label: "Node final test",
      description: "Every node's final test, required for mastery. start: once its practice is complete (the host says so), begins an unaided test of new exam-format questions on the current node plus one on an earlier node. No hints or feedback until finish. finish: after all questions are asked and graded; the host scores it. Passed = node mastered; not passed = re-teach the misses, practise, and retake later with new questions.",
      parameters: Type.Object({ action: Type.Union([Type.Literal("start"), Type.Literal("finish")]) }),
      execute: (_id, { action }, _signal, _update, ctx) => withLesson(ctx, lesson => action === "start" ? text(startFinal(lesson)) : afterTest(lesson, !!lesson.test && !lesson.test.done, finishFinal(lesson)), action === "finish"),
    });

    registerTool({
      name: "exit_check", label: "Exit check",
      description: "Cram and other one-time exam lessons. start: begin the protected exit check (unseen questions in the exam's format, only the exam's aids, no hints or feedback until finish); ask them all on one question_set form, passing review_node for each question's node. finish: end it and get the report to show the learner.",
      parameters: Type.Object({ action: Type.Union([Type.Literal("start"), Type.Literal("finish")]) }),
      execute: (_id, { action }, _signal, _update, ctx) => withLesson(ctx, lesson => {
        if (!examSoon(lesson)) return text("The exit check is for lessons for an exam soon (/cram, or an exam lesson that only has to stick for days).");
        if (action === "start") {
          // shortcut: a second exit check adds to the first one's results in the report; split them if learners retake often.
          lesson.exit = { startedAt: new Date().toISOString() };
          return text(exitStartText(lesson));
        }
        if (!inExit(lesson)) return text('No exit check is running: call exit_check(action="start") first.');
        lesson.exit!.done = new Date().toISOString();
        const report = lessonReport(lesson), file = join(study, `report-${slug(lesson.topic)}.md`);
        writeFileSync(file, report);
        return text(`${report}\n\n(Saved to ${file}.) ${exitFinishText(study, lesson)}`);
      }),
    });
  };
}
