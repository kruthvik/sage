// Question widgets: everything about a question form in one place. The tutor defines each question as one of these
// widgets; the desktop app draws them all on one card (QuestionForm.svelte) and sends the answers back as text; other
// UIs ask them one by one. Machine-checkable widgets (multiple choice, select-all) are marked here; the rest go to the
// independent grader with the tutor's rubric.
import { createHash } from "node:crypto";
import { Type } from "typebox";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { KIND_HELP, OPEN_KINDS, type OpenKind } from "./mastery.ts";

/** Every question's text: Markdown, laid out to read at a glance (the app renders it). */
export const QTEXT = Type.String({ description: "Markdown, laid out like a printed exam question: the instruction on its own line in **bold**; then each sentence, item or part on its OWN line (a numbered list for parts 1, 2, 3; a > quote for a passage or sentence to work on); key words in *italics*; maths in $…$. Never run several parts together on one line." });
export const KIND = Type.Union(OPEN_KINDS.map(k => Type.Literal(k)), { description: OPEN_KINDS.map(k => `${k}: ${KIND_HELP[k]}`).join("; ") });
export const EXPECTED = Type.String({ description: "rubric, written now before the answer: the key points a full-marks answer shows, and what loses marks" });
export const REVIEW_NODE = Type.Optional(Type.Integer({ minimum: 1, description: "the node this question is about, when it is not the current node: a due review, a mixed-in question on an earlier node, or an exit-check question" }));
const OPTIONS = Type.Array(Type.String(), { minItems: 2, maxItems: 8 });

/** The widgets a form can hold. */
export const FORM_ITEM = Type.Union([
  Type.Object({ type: Type.Literal("mcq"), question: QTEXT, options: OPTIONS, correct: Type.Integer({ minimum: 0, description: "index of the right option" }), review_node: REVIEW_NODE },
    { description: "multiple choice, one right option; wrong options = real misconceptions" }),
  Type.Object({ type: Type.Literal("multi"), question: QTEXT, options: OPTIONS, correct: Type.Array(Type.Integer({ minimum: 0 }), { minItems: 1, description: "indexes of EVERY right option" }), review_node: REVIEW_NODE },
    { description: "select all that apply: several right options; scored by how many are picked right minus wrong" }),
  Type.Object({ type: Type.Literal("blanks"), kind: Type.Optional(KIND), question: QTEXT,
    text: Type.String({ description: "the passage with its gaps: [[ ]] = a gap the learner types into; [[ser|estar|haber]] = a gap with a drop-down of those choices. Several gaps per passage; new lines allowed." }),
    expected: EXPECTED, review_node: REVIEW_NODE }, { description: "fill in the blanks, typed or drop-down; graded against the rubric (give the right fill for every gap)" }),
  Type.Object({ type: Type.Literal("open"), kind: KIND, question: QTEXT, expected: EXPECTED, review_node: REVIEW_NODE }, { description: "a written answer (Markdown and LaTeX allowed)" }),
]);
export type FormItem =
  | { type: "mcq"; question: string; options: string[]; correct: number; review_node?: number }
  | { type: "multi"; question: string; options: string[]; correct: number[]; review_node?: number }
  | { type: "blanks"; kind?: OpenKind; question: string; text: string; expected: string; review_node?: number }
  | { type: "open"; kind: OpenKind; question: string; expected: string; review_node?: number };
export const WIDGET_HELP = "Question widgets: mcq (one right option), multi (select all that apply), blanks (fill in the gaps: [[ ]] typed, [[a|b]] drop-down), open (written answer). Pick the widget that tests the facet best.";

/** What the app may see: never the answer key or rubric. */
export function clientItem(q: FormItem) {
  return q.type === "mcq" || q.type === "multi" ? { type: q.type, question: q.question, options: q.options }
    : q.type === "blanks" ? { type: q.type, question: q.question, text: q.text } : { type: q.type, question: q.question };
}
/** The activity an item's answer is recorded as. */
export const activityOf = (q: FormItem) => q.type === "mcq" || q.type === "multi" ? "mcq" : q.type === "blanks" ? q.kind ?? "cloze" : q.kind;
/** Graded by the independent grader against a rubric? (else scored here) */
export const needsGrader = (q: FormItem): q is Extract<FormItem, { expected: string }> => q.type === "open" || q.type === "blanks";
/** The machine score of an answer (0-100), for the widgets that have one. Select-all: right picks minus wrong picks. */
export function hostScore(q: FormItem, answer: string | null): number | undefined {
  if (q.type === "mcq") return answer !== null && q.options.indexOf(answer.trim()) === q.correct ? 100 : 0;
  if (q.type !== "multi") return undefined;
  const picked = new Set((answer ?? "").split("\n").map(s => q.options.indexOf(s.trim())).filter(i => i >= 0));
  const hits = [...picked].filter(i => q.correct.includes(i)).length, wrong = picked.size - hits;
  return Math.max(0, Math.round(((hits - wrong) / q.correct.length) * 100));
}
/** The right answer in words, for a missed machine-scored item. */
export const keyText = (q: FormItem) => q.type === "mcq" ? q.options[q.correct] : q.type === "multi" ? q.correct.map(i => q.options[i]).join("; ") : undefined;
/** A blanks passage with the learner's fills: the readable answer the grader and the tutor see. */
export const fillBlanks = (text: string, fills: string[]) => { let k = 0; return text.replace(/\[\[[^\]]*\]\]/g, () => `«${fills[k++]?.trim() || "…"}»`); };
/** Check the widgets are well-formed before the learner sees them; returns what to fix, or "". */
export function checkItems(items: FormItem[]) {
  for (const [k, q] of items.entries()) {
    if ((q.type === "mcq" && q.correct >= q.options.length) || (q.type === "multi" && q.correct.some(i => i >= q.options.length))) return `Question ${k + 1}: a correct index is out of range.`;
    if (q.type === "blanks" && !/\[\[[^\]]*\]\]/.test(q.text)) return `Question ${k + 1}: the blanks text has no [[ ]] gap.`;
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
/** Ask every item on one form. Answers in order, null = no answer; undefined = the learner stopped. */
export async function askForm(ctx: ExtensionContext, attemptId: string, heading: string, items: FormItem[], signal?: AbortSignal,
  accept?: (assessment: AssessmentIdentity, answers: FormAnswers) => boolean): Promise<FormAnswers | undefined> {
  if (ctx.mode === "rpc") {
    const questions = items.map(clientItem);
    const revision = createHash("sha256").update(JSON.stringify(questions)).digest("hex");
    const assessment = { sessionId: ctx.sessionManager.getSessionId(), attemptId, revision };
    let retry = false;
    while (!signal?.aborted) {
      const raw = await ctx.ui.input(`${FORM_MARK}${heading}`, JSON.stringify({ assessment, questions, ...(retry ? { retry } : {}) }), { signal });
      if (signal?.aborted) break;
      if (raw === undefined) return undefined;
      let a: unknown;
      try { a = JSON.parse(raw).answers; } catch { a = null; }
      if (Array.isArray(a)) {
        const answers = items.map((_, k) => typeof a[k] === "string" && a[k].trim() ? a[k] as string : null);
        if (!accept || accept(assessment, answers)) return answers;
      }
      retry = true;
    }
    throw new Error(ABORTED);
  }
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
