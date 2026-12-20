// Answer fields for a question (A2UI-style): the tutor describes the inputs a question needs, and the app draws them
// in the question card. "f(1,4) = [ ]", a point "( [ ], [ ], [ ] )", a choice, a formula with live preview. The
// answer still reaches the grader as plain text (fieldsAnswer), so grading is unchanged.
import { Type, type Static } from "typebox";
import { Check } from "typebox/value";
import { mix } from "./practice.ts";
import { QuestionWidget } from "./study-widgets.ts";

/** The small label over a question on an earlier topic (a review or a mix-in), so the learner knows why it is there
 *  (2026-12-07: "how does this relate to what we just learned"). From review_node, never from the tutor's wording. */
export function reviewLabel(nodes: { title: string }[] | undefined, current: number | undefined, reviewNode: unknown) {
  const n = typeof reviewNode === "number" ? reviewNode : NaN, node = nodes?.[n - 1];
  return node && n - 1 !== current ? `Review · topic ${n}: ${node.title}` : "";
}

export const AnswerField = Type.Object({
  label: Type.String({ minLength: 1, maxLength: 200, description: "the part's prompt; Markdown and $LaTeX$, e.g. Find $f(1,4)$" }),
  type: Type.Union([Type.Literal("number"), Type.Literal("math"), Type.Literal("point"), Type.Literal("choice"), Type.Literal("short"), Type.Literal("long"), Type.Literal("table")],
    { description: "number: one value · math: an expression or equation, typed as LaTeX with a live preview · point: (x, y) or (x, y, z) · choice: pick one of options · short: a word or phrase · long: a sentence or more · table: a grid to complete (ledger, truth table, data table…)" }),
  prefix: Type.Optional(Type.String({ maxLength: 40, description: "shown before the input, e.g. $f(1,4) =$" })),
  unit: Type.Optional(Type.String({ maxLength: 20, description: "shown after the input, e.g. m/s" })),
  coords: Type.Optional(Type.Union([Type.Literal(2), Type.Literal(3)], { description: "point only: 2 or 3 coordinates (default 3)" })),
  options: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 120 }), { minItems: 2, maxItems: 6, description: "choice only" })),
  columns: Type.Optional(Type.Array(Type.String({ maxLength: 60 }), { minItems: 1, maxItems: 8, description: "table only: the column headings" })),
  rows: Type.Optional(Type.Array(Type.Array(Type.String({ maxLength: 120 }), { minItems: 1, maxItems: 8 }), { minItems: 1, maxItems: 14,
    description: "table only: each row's cells, one per column; \"\" = a cell to fill" })),
  columnOptions: Type.Optional(Type.Array(Type.Array(Type.String({ minLength: 1, maxLength: 80 }), { maxItems: 24 }), { maxItems: 8,
    description: "table only: per column, the dropdown choices for its blank cells ([] = typed). Reproduces form-style exercises, e.g. an account list for a journal entry's Account column, or 1-5 to number steps in order" })),
}, { additionalProperties: false });
export type AnswerField = Static<typeof AnswerField>;

/** The tool parameters every open question takes: its parts and whether to open the work area. */
/** A real picture a question is about (2026-12-08: "questions with images, which a lot of subjects require"): the app
 *  finds it on Wikimedia Commons by these words and shows it in the question card (desktop QuestionPicture.svelte). */
export const PICTURE = Type.Optional(Type.Object({
  query: Type.String({ description: "2-5 plain English words naming the thing, e.g. 'drip irrigation field', 'plant cell diagram', 'Guernica Picasso'" }),
  drawing: Type.Optional(Type.Boolean({ description: "true for a clean diagram or drawing instead of a photo" })),
  caption: Type.Optional(Type.String({ description: "a short caption; never the answer" })),
}, { description: "a picture the question is about, shown above the answer: a specimen, a diagram to label or read, a map, an artwork, a lab set-up, a landform. Use it when the subject is visual and seeing it is part of the question" }));
export const fieldParams = {
  fields: Type.Optional(Type.Array(AnswerField, { minItems: 1, maxItems: 8, description: "the answer inputs, one per part, in order. Use them for any calculation or multi-part question; put the shared setup in question and each part's prompt in its label. When the answer has a set layout in this subject (as its textbook, homework system, exam or the sources lay it out: columns, a grid, a form), rebuild that layout as ONE table field (given cells filled, a columnOptions dropdown for each column whose entries come from a known set) rather than separate short fields. Omit for one free-text answer." })),
  work: Type.Optional(Type.Boolean({ description: "open the 'Your work' area at the start (calculations, proofs, derivations)" })),
  picture: PICTURE,
  widget: Type.Optional(Type.Union(QuestionWidget.anyOf, { description: "an interactive in the card (same shapes as show_study_widget). A demo (graph, surface, plot, cross-section) sits above the inputs: 'move a until the curve touches the axis, then give a'. A practice widget (ledger, tree, recall, steps with mode blank or walk) IS the answer box: the learner's work in it is sent for grading, so omit fields and put the key in expected" })),
};

/** The fields of a question's saved tool arguments, or none if they are missing or malformed. */
export function readFields(args: unknown): AnswerField[] {
  const f = (args as { fields?: unknown } | undefined)?.fields;
  // A table's rows must match its columns, or the grid cannot be drawn.
  const ok = (x: AnswerField) => x.type !== "table" || !!x.columns?.length && !!x.rows?.length && x.rows.every(r => r.length === x.columns!.length)
    && (x.columnOptions?.length ?? 0) <= x.columns.length;
  if (!(Array.isArray(f) && f.length <= 8 && f.every(x => Check(AnswerField, x) && ok(x as AnswerField)))) return [];
  // A choice's options in a fixed mixed order (models list the right one first); graded by rubric, so only the order changes.
  return (f as AnswerField[]).map(x => x.type === "choice" && x.options && !x.options.some(o => /^\s*[-−$]?[\d.,]+\s*%?$|\b(all|none|both|neither) of\b/i.test(o)) ? { ...x, options: mix(x.label, x.options) } : x);
}

/** The inputs in words, for the question checker: it judges whether they can hold the answer in the subject's layout. */
export const fieldsText = (fields: AnswerField[]) => fields.map((f, i) => f.type === "table"
  ? `(${i + 1}) table "${f.label}" with columns ${(f.columns ?? []).join(" | ")}; rows: ${(f.rows ?? []).map(r => r.map(c => c.trim() || "_").join(" | ")).join(" / ")}${f.columnOptions?.some(o => o.length) ? "; dropdowns: " + f.columnOptions.map((o, k) => o.length ? `${f.columns?.[k]}: ${o.join(", ")}` : "").filter(Boolean).join("; ") : ""}`
  : `(${i + 1}) ${f.type} "${f.label}"${f.options ? ` [${f.options.join(", ")}]` : ""}`).join("  ");

/** A question that asks the learner to produce a laid-out piece of work (a journal entry, a reconciliation, a ledger, a
 *  statement, a table) needs a table field: typed into one text box it looks nothing like the homework or the exam
 *  (2026-12-07 accounting cram: journal entries asked as free text). Returns what to fix, or "". */
// The verb opens a sentence or a line ("Prepare the bank reconciliation."), so "Explain why they record an entry" is no task.
const LAYOUT = /(?:^|[.!?:]\s+|\n\s*(?:\d+[.)]\s*|[-*>]\s*)?|\*\*)(prepare|record|complete|fill (in|out)|draw up|journali[sz]e|post|enter|set up|construct)\b[^.?!\n]{0,80}?\b(journal entr(y|ies)|(adjusting|closing|correcting) entr(y|ies)|bank reconciliation|reconciliation|T-?accounts?|ledger|trial balance|income statement|balance sheet|statement of (cash flows|retained earnings|owner'?s equity)|worksheet|truth table|conjugation table)\b/i;
export function layoutProblem(question: string, fields?: AnswerField[], widget?: { kind?: string }) {
  if (fields?.some(f => f.type === "table") || widget?.kind === "ledger" || widget?.kind === "recall") return ""; // the ledger widget is the journal or T-account layout, recall a statement grid
  const m = question.match(LAYOUT);
  return m ? `It asks for a ${m[3]!.toLowerCase()}, which has a set layout: give it ONE table field with that layout (for a journal entry: columns Date | Account Titles and Explanation | Debit | Credit, a row per line, a columnOptions account list as online homework has; for a reconciliation or a statement: its real headings and lines, given amounts filled). Never one text box.` : "";
}

// Math delimiters go ($x^2$ → x^2); a lone $ is money and stays ("Debit ($)").
const strip = (s: string) => s.replace(/\$\$?([^$]+?)\$\$?/g, "$1").replace(/\*\*/g, "").trim();
/** A table's values are one entry per cell, row by row (given cells stay empty there). The grader reads the whole grid;
 *  a cell left blank stays blank, as on paper (the unused side of a ledger line is empty, not unanswered). */
function tableAnswer(f: AnswerField, v: string[]): string {
  const cols = f.columns ?? [], cell = (c: string, k: number) => c.trim() ? strip(c) : v[k] ?? "";
  const grid = (f.rows ?? []).map((row, ri) => row.map((c, ci) => cell(c, ri * cols.length + ci)));
  return "\n\n" + [cols.map(strip), cols.map(() => "---"), ...grid].map(r => `| ${r.join(" | ")} |`).join("\n");
}
/** One answer per field (a point is its coordinates), as the text the grader reads. Empty when nothing is filled. */
export function fieldsAnswer(fields: AnswerField[], values: string[][]): string {
  const lines = fields.map((f, i) => {
    const v = (values[i] ?? []).map(x => x.trim());
    if (!v.some(Boolean)) return "";
    const body = f.type === "table" ? tableAnswer(f, v) : f.type === "point" ? `(${v.map(x => x || "?").join(", ")})` : `${v[0]}${f.unit ? ` ${f.unit}` : ""}`;
    return `${i + 1}. ${strip(f.label)}${f.prefix ? ` ${strip(f.prefix)}` : ":"} ${body}`;
  });
  return lines.some(Boolean) ? lines.map((l, i) => l || `${i + 1}. ${strip(fields[i]!.label)}: (no answer)`).join("\n") : "";
}
