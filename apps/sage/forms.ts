// Question widgets: everything about a question form in one place. The tutor defines each question as one of these
// widgets; the desktop app draws them all on one card (QuestionForm.svelte) and sends the answers back as text; other
// UIs ask them one by one. Machine-checkable widgets (multiple choice, select-all) are marked here; the rest go to the
// independent grader with the tutor's rubric.
import { createHash } from "node:crypto";
import { Type } from "typebox";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { KIND_HELP, OPEN_KINDS, type OpenKind } from "./mastery.ts";
import { AnswerField, PICTURE, layoutProblem, readFields } from "./answer-fields.ts";

/** Every question's text: Markdown, laid out to read at a glance (the app renders it). */
export const QTEXT = Type.String({ description: "Markdown, worded and laid out like a clear printed exam question in plain, grammatical English. State the task ONCE, in **bold** on its own line (before the lines it refers to, or after a case as the question about it; no title line that repeats it). Each sentence, item or part on its OWN line (a numbered list for parts 1, 2, 3; a > quote for a passage or sentence to work on); key words in *italics*; maths in $…$ (it renders in every label, option, hint and explanation; a picture is ![alt](an upload.wikimedia.org image URL) or the question's picture field). Name things as the subject does, not in the lesson plan's words. Never run several parts together on one line." });
export const KIND = Type.Union(OPEN_KINDS.map(k => Type.Literal(k)), { description: OPEN_KINDS.map(k => `${k}: ${KIND_HELP[k]}`).join("; ") });
export const EXPECTED = Type.Optional(Type.String({ description: "rubric, written now before the answer: the key points a full-marks answer shows, and what loses marks. Give it whenever the answer has a definite key. Leave it out when many different answers are good (an opinion, their own example, an analysis or a piece of writing): the grader then judges the answer on its own merits against the task." }));
/** Which of the plan's subtopics a question tests: the lesson map's estimate per idea (graph.ts). */
export const CONCEPTS = Type.Optional(Type.Array(Type.String(), { maxItems: 6, description: 'the plan subtopics it tests, by number ("2.1" = node 2, subtopic 1): feeds the lesson map' }));
export const REVIEW_NODE = Type.Optional(Type.Integer({ minimum: 1, description: "the node this question is about, when it is not the current node: a due review, a mixed-in question on an earlier node, or an exit-check question" }));
export const RETEST = Type.Optional(Type.String({ description: "only when the host asked you to re-test an answer: the id it gave" }));
const OPTIONS = Type.Array(Type.String(), { minItems: 2, maxItems: 8 });

/** The widgets a form can hold. */
export const FORM_ITEM = Type.Union([
  Type.Object({ type: Type.Literal("mcq"), question: QTEXT, options: OPTIONS, correct: Type.Integer({ minimum: 0, description: "index of the right option" }), review_node: REVIEW_NODE, retest: RETEST, concepts: CONCEPTS, picture: PICTURE },
    { description: "multiple choice, one right option; wrong options = real misconceptions" }),
  Type.Object({ type: Type.Literal("multi"), question: QTEXT, options: OPTIONS, correct: Type.Array(Type.Integer({ minimum: 0 }), { minItems: 1, description: "indexes of EVERY right option" }), review_node: REVIEW_NODE, retest: RETEST, concepts: CONCEPTS, picture: PICTURE },
    { description: "select all that apply: several right options; scored by how many are picked right minus wrong" }),
  Type.Object({ type: Type.Literal("blanks"), kind: Type.Optional(KIND), question: QTEXT,
    text: Type.String({ description: "the passage with its gaps: [[ ]] = a gap the learner types into; [[ser|estar|haber]] = a gap with a drop-down of those choices. Several gaps per passage; new lines allowed." }),
    expected: EXPECTED, review_node: REVIEW_NODE, retest: RETEST, concepts: CONCEPTS, picture: PICTURE }, { description: "fill in the blanks, typed or drop-down; graded against the rubric (give the right fill for every gap, or leave it out when any sensible fill works)" }),
  Type.Object({ type: Type.Literal("open"), kind: KIND, question: QTEXT, expected: EXPECTED, review_node: REVIEW_NODE, retest: RETEST, concepts: CONCEPTS, picture: PICTURE,
    fields: Type.Optional(Type.Array(AnswerField, { minItems: 1, maxItems: 8, description: "the answer inputs, as in ask_question: one per part (number, math, point, choice, short, long), or ONE table field for anything with a set layout (journal entry, reconciliation, ledger, statement, data table), given cells filled and columnOptions dropdowns where online homework has them. Omit for one written answer." })) },
    { description: "a written answer (Markdown and LaTeX allowed), or the inputs in fields" }),
]);
export type FormItem =
  | { type: "mcq"; question: string; options: string[]; correct: number; review_node?: number; retest?: string; concepts?: string[] }
  | { type: "multi"; question: string; options: string[]; correct: number[]; review_node?: number; retest?: string; concepts?: string[] }
  | { type: "blanks"; kind?: OpenKind; question: string; text: string; expected?: string; review_node?: number; retest?: string; concepts?: string[] }
  | { type: "open"; kind: OpenKind; question: string; expected?: string; review_node?: number; retest?: string; concepts?: string[]; fields?: AnswerField[] };
export const WIDGET_HELP = "Question widgets: mcq (one right option), multi (select all that apply), blanks (fill in the gaps: [[ ]] typed, [[a|b]] drop-down), open (written answer, or its inputs in fields: one per part, or ONE table for a journal entry, reconciliation, ledger or statement). Pick the widget that tests the facet best.";

/** Survey questions: about the learner, so no right answer and nothing graded. */
export const SURVEY_ITEM = Type.Union([
  Type.Object({ type: Type.Literal("pick"), question: QTEXT, options: OPTIONS, multi: Type.Optional(Type.Boolean({ description: "true = they can select several (use it whenever more than one can be true)" })) },
    { description: "pick from typical answers; the learner can always also type their own answer or add detail" }),
  Type.Object({ type: Type.Literal("text"), question: QTEXT }, { description: "a written answer in their own words, as long and detailed as they like" }),
]);
export type SurveyItem = { type: "pick"; question: string; options: string[]; multi?: boolean } | { type: "text"; question: string };
const surveyClient = (q: SurveyItem) => q.type === "pick" ? { type: q.multi ? "multi" : "mcq", question: q.question, options: q.options, other: true } : { type: "open", question: q.question };

/** What the app may see: never the answer key or rubric. review_node lets it label a question on an earlier topic. */
export function clientItem(q: FormItem) {
  const pic = (q as { picture?: { query?: unknown } }).picture, picture = { ...(typeof pic?.query === "string" ? { picture: pic } : {}), ...(q.review_node ? { review_node: q.review_node } : {}) };
  return q.type === "mcq" || q.type === "multi" ? { type: q.type, question: q.question, options: q.options, ...picture }
    : q.type === "blanks" ? { type: q.type, question: q.question, text: q.text, ...picture }
    : { type: q.type, question: q.question, ...(q.fields?.length ? { fields: q.fields } : {}), ...picture }; // checked by checkItems; the app mixes choices (readFields)
}
/** The activity an item's answer is recorded as. */
export const activityOf = (q: FormItem) => q.type === "mcq" || q.type === "multi" ? "mcq" : q.type === "blanks" ? q.kind ?? "cloze" : q.kind;
/** Graded by the independent grader against a rubric? (else scored here) */
export const needsGrader = (q: FormItem): q is Extract<FormItem, { type: "open" | "blanks" }> => q.type === "open" || q.type === "blanks";
/** The machine score of an answer (0-100), for the widgets that have one. Select-all: right picks minus wrong picks. */
export function hostScore(q: FormItem, answer: string | null): number | undefined {
  // The pick is the first line; a learner's note may follow it (QuestionForm.svelte) and is not graded.
  if (q.type === "mcq") return answer !== null && q.options.indexOf(answer.trim().split("\n")[0]!.trim()) === q.correct ? 100 : 0;
  if (q.type !== "multi") return undefined;
  const picked = new Set((answer ?? "").split("\n").map(s => q.options.indexOf(s.trim())).filter(i => i >= 0));
  const hits = [...picked].filter(i => q.correct.includes(i)).length, wrong = picked.size - hits;
  return Math.max(0, Math.round(((hits - wrong) / q.correct.length) * 100));
}
/** The right answer in words, for a missed machine-scored item. */
export const keyText = (q: FormItem) => q.type === "mcq" ? q.options[q.correct] : q.type === "multi" ? q.correct.map(i => q.options[i]).join("; ") : undefined;
/** Choices in a mixed order: models put the right answer first far too often. The order stays when it carries
 *  meaning ("all/none of the above", "both/neither"); numbers and amounts go smallest first. The order depends only on
 *  the question and the set of options, so mixing twice, or a question asked again after a stop, gives the same order.
 *  Returns the new options and the right indexes in them. */
export function mixOptions(question: string, options: string[], correct: number[]) {
  const keep = (order: number[]) => ({ options: order.map(i => options[i]!), correct: correct.map(c => order.indexOf(c)) });
  const order = options.map((_, i) => i);
  if (options.some(o => /\b(all|none|both|neither) of (the )?(above|these|them)\b|^\s*(both|neither)\b/i.test(o))) return keep(order);
  const num = options.map(o => /^\s*[-−]?\s*[$€£¥]?\s*[-−]?[\d,]*\.?\d+\s*%?\s*$/.test(o) ? Number(o.replace("−", "-").replace(/[^\d.-]/g, "")) : NaN);
  if (num.every(n => !Number.isNaN(n))) return keep(order.sort((a, b) => num[a]! - num[b]!));
  order.sort((a, b) => options[a]! < options[b]! ? -1 : options[a]! > options[b]! ? 1 : 0);
  const seed = createHash("sha256").update(`${question}\n${order.map(i => options[i]).join("\n")}`).digest();
  for (let i = order.length - 1; i > 0; i--) { const j = seed[i]! % (i + 1); [order[i], order[j]] = [order[j]!, order[i]!]; }
  return keep(order);
}
// Absolutes ("guarantees", "eliminates", "all", "only") make a wrong option easy to rule out without knowing the topic.
const ABSOLUTE = /\b(always|never|guarantee[sd]?|eliminat\w*|all|every|must|only|solely|cannot|can't|proves?|completely|entirely|no longer needs?|does not need|replaces? (the need|all))\b/i;
/** A cue that gives a single-answer multiple-choice key away to a learner who does not know the topic (Haladyna,
 *  Downing & Rodriguez 2002): the key is far longer than every other option, or it is the one hedged option among
 *  absolutes (seen 2026-12-07, accounting cram: "it could still be improper" against "it guarantees…", "all…", "must…").
 *  Returns the fix, or "". Numbers and one-term options (names of principles, accounts) are never flagged. */
export function optionCue(options?: string[], correct?: number | number[]) {
  if (!options || typeof correct !== "number" || !options[correct]) return "";
  const key = options[correct]!, others = options.filter((_, i) => i !== correct);
  if (options.every(o => o.trim().split(/\s+/).length <= 4)) return "";
  const longest = Math.max(...others.map(o => o.length));
  if (key.length >= 1.6 * longest && key.length - longest >= 25) return "the right option is much longer and more detailed than every other option. Make each wrong option as long, specific and qualified as the right one.";
  if (!ABSOLUTE.test(key) && others.filter(o => ABSOLUTE.test(o)).length >= 2) return "the wrong options rest on absolutes (guarantees, eliminates, all, every, must, only…) while the right one is hedged, so a learner who has not studied it picks the hedged one. Write each wrong option as a believable misconception in the same careful, specific style as the right one: the right idea applied to the wrong step or case, a real look-alike term, a common half-truth.";
  return "";
}
/** mixOptions for a widget, in place (before it is checked, shown or graded). */
export function mixItem(q: FormItem) {
  if (q.type === "mcq") { const m = mixOptions(q.question, q.options, [q.correct]); q.options = m.options; q.correct = m.correct[0]!; }
  else if (q.type === "multi") { const m = mixOptions(q.question, q.options, q.correct); q.options = m.options; q.correct = m.correct; }
  // A drop-down gap [[a|b|c]]: models write the right fill first too. Graded by rubric, so only the order changes.
  else if (q.type === "blanks") { let k = 0; q.text = q.text.replace(/\[\[([^\]]*\|[^\]]*)\]\]/g, (_, c: string) => `[[${mixOptions(`${q.question}\n${k++}`, c.split("|").map(s => s.trim()), [0]).options.join("|")}]]`); }
}
/** A blanks passage with the learner's fills: the readable answer the grader and the tutor see. */
export const fillBlanks = (text: string, fills: string[]) => { let k = 0; return text.replace(/\[\[[^\]]*\]\]/g, () => `«${fills[k++]?.trim() || "…"}»`); };
/** Check the widgets are well-formed before the learner sees them; returns what to fix, or "". */
export function checkItems(items: FormItem[]) {
  for (const [k, q] of items.entries()) {
    if (q.type === "mcq" || q.type === "multi") {
      const indexes = q.type === "mcq" ? [q.correct] : q.correct;
      if (!indexes.length || indexes.some(i => !Number.isInteger(i) || i < 0 || i >= q.options.length)) return `Question ${k + 1}: a correct index is out of range.`;
      if (new Set(indexes).size !== indexes.length) return `Question ${k + 1}: a correct index is repeated.`;
      if (new Set(q.options.map(s => s.trim())).size !== q.options.length) return `Question ${k + 1}: option labels must be different.`;
    }
    if (q.type === "blanks" && !/\[\[[^\]]*\]\]/.test(q.text)) return `Question ${k + 1}: the blanks text has no [[ ]] gap.`;
    if (q.type === "open" && q.fields?.length && !readFields(q).length) return `Question ${k + 1}: its fields cannot be drawn (each table row needs one cell per column).`;
    const layout = q.type === "open" ? layoutProblem(q.question, q.fields) : "";
    if (layout) return `Question ${k + 1}: ${layout}`;
  }
  return "";
}

const ABORTED = "Operation aborted"; // Pi's own text for an aborted tool call
/** A dialog that gives way when the turn is stopped (editor dialogs take no signal of their own). */
export const waitFor = <T>(p: Promise<T>, signal?: AbortSignal) => !signal ? p : new Promise<T>((ok, fail) => {
  const stop = () => fail(new Error(ABORTED));
  if (signal.aborted) return stop();
  signal.addEventListener("abort", stop, { once: true });
  p.then(v => { signal.removeEventListener("abort", stop); ok(v); }, e => { signal.removeEventListener("abort", stop); fail(e); });
});

/** The desktop form uses a marked Pi input request, with JSON in the placeholder. */
export const FORM_MARK = "Sage form\n";
export type AssessmentIdentity = { sessionId: string; attemptId: string; revision: string };
export type FormAnswers = (string | null)[];
export const formRevision = (questions: object[]) => createHash("sha256").update(JSON.stringify(questions)).digest("hex");
/** Ask every item on one form. Answers in order, null = no answer; undefined = the learner stopped. test: a test, where an
 *  empty answer counts as wrong (in practice it is a skip, and nothing is recorded); the app says which. */
export async function askForm(ctx: ExtensionContext, attemptId: string, heading: string, items: FormItem[], signal?: AbortSignal,
  accept?: (assessment: AssessmentIdentity, answers: FormAnswers) => boolean, test = false): Promise<FormAnswers | undefined> {
  if (ctx.mode === "rpc") return rpcForm(ctx, attemptId, heading, items.map(clientItem), signal, accept, false, test);
  const out: (string | null)[] = [];
  for (const [k, q] of items.entries()) {
    const head = `${heading} · ${k + 1} of ${items.length}\n${q.question}`;
    const v = q.type === "mcq" ? await waitFor(ctx.ui.select(head, [...q.options, "I don't know"]), signal)
      : q.type === "multi" ? await waitFor(ctx.ui.editor(`${head}\n\nOptions:\n${q.options.join("\n")}\n\n(Copy every option that applies, one per line. Leave empty if you don't know.)`), signal)
      : q.type === "blanks" ? await waitFor(ctx.ui.editor(`${head}\n\n${q.text}\n\n(One fill per line, in order. Leave empty if you don't know.)`), signal)
      : await waitFor(ctx.ui.editor(`${head}\n\n(Type your answer. Leave empty if you don't know.)`), signal);
    if (v === undefined) return undefined;
    const ans = v === "I don't know" || !v.trim() ? null : v;
    out.push(q.type === "blanks" && ans ? fillBlanks(q.text, ans.split("\n")) : ans);
  }
  return out;
}

/** Ask a survey on one form. Answers in order (null = skipped); undefined = the learner closed it. */
export async function askSurvey(ctx: ExtensionContext, attemptId: string, heading: string, items: SurveyItem[], signal?: AbortSignal,
  accept?: (assessment: AssessmentIdentity, answers: FormAnswers) => boolean): Promise<FormAnswers | undefined> {
  if (ctx.mode === "rpc") return rpcForm(ctx, attemptId, heading, items.map(surveyClient), signal, accept, true);
  const out: (string | null)[] = [];
  for (const [k, q] of items.entries()) {
    const head = `${heading} · ${k + 1} of ${items.length}\n${q.question}`;
    const v = await waitFor(ctx.ui.editor(q.type === "pick"
      ? `${head}\n\nOptions:\n${q.options.join("\n")}\n\n(${q.multi ? "Copy every option that applies, one per line" : "Copy one option"}, or write your own. Leave empty to skip.)`
      : `${head}\n\n(Write as much as you like. Leave empty to skip.)`), signal);
    if (v === undefined) return undefined;
    out.push(v.trim() || null);
  }
  return out;
}

async function rpcForm(ctx: ExtensionContext, attemptId: string, heading: string, questions: object[], signal?: AbortSignal,
  accept?: (assessment: AssessmentIdentity, answers: FormAnswers) => boolean, survey?: boolean, test?: boolean): Promise<FormAnswers | undefined> {
  const revision = formRevision(questions);
  const assessment = { sessionId: ctx.sessionManager.getSessionId(), attemptId, revision };
  let retry = false;
  while (!signal?.aborted) {
    const raw = await ctx.ui.input(`${FORM_MARK}${heading}`, JSON.stringify({ assessment, questions, ...(survey ? { survey } : {}), ...(test ? { test } : {}), ...(retry ? { retry } : {}) }), { signal });
    if (signal?.aborted) break;
    if (raw === undefined) return undefined;
    let a: unknown;
    try { a = JSON.parse(raw).answers; } catch { a = null; }
    if (Array.isArray(a)) {
      const answers = questions.map((_, k) => typeof a[k] === "string" && a[k].trim() ? a[k] as string : null);
      if (!accept || accept(assessment, answers)) return answers;
    }
    retry = true;
  }
  throw new Error(ABORTED);
}
