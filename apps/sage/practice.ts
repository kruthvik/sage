// Activities drawn inside the question card (desktop QuestionCard.svelte → StudyPractice.svelte): the activity tool's
// template data, checked and put in the order the learner first sees. Rebuilt from the saved tool arguments, so a
// replayed or re-asked question shows the same activity. The answer text keeps the old page format (grading unchanged).

/** Templates drawn natively in the card. "code" and the tutor's own HTML run as a page inside the card instead. */
export const INLINE_TEMPLATES: readonly string[] = ["match", "order", "sort", "cloze", "table", "plot"];
/** An answer that asks for a changed activity instead of answering it (activities.ts activity). */
export const REVISE = "[revise activity] ";
/** The question card's "I don't know": the learner wants it taught. Skip (closing the card) means they chose not to do it. */
export const IDK = "[I don't know]";

type Base = { id: string; title: string; question: string };
export type Practice = Base & (
  | { template: "match"; left: string[]; right: string[] }
  | { template: "order"; items: string[] }
  | { template: "sort"; items: string[]; categories: string[] }
  | { template: "cloze"; parts: string[] }
  | { template: "table"; columns: string[]; rows: string[] }
  | { template: "plot"; xmin: number; xmax: number; ymin: number; ymax: number; xlabel: string; ylabel: string });

/** A list of 1-200 character strings with no repeats, or undefined. */
function list(v: unknown, min: number, max: number) {
  if (!Array.isArray(v) || v.length < min || v.length > max) return;
  const out = v.map(x => (typeof x === "string" || typeof x === "number" ? String(x).trim() : ""));
  return out.every(x => x && x.length <= 200) && new Set(out).size === out.length ? out : undefined;
}
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** A fixed shuffle per activity and list (so a reload keeps it), never the given order: models list the right
 *  order, or the order of the notes, far too often. */
export function mix<T>(seedText: string, items: T[]): T[] {
  let seed = [...seedText].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out.length > 1 && out.every((x, i) => x === items[i]) ? [...out.slice(1), out[0]!] : out;
}

/** The checked activity for an activity tool call, its lists already in the order shown; undefined when the template
 *  is not drawn in the card or its data is not usable. */
export function activityPractice(id: string, args: unknown): Practice | undefined {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, any>, d = (a.data && typeof a.data === "object" ? a.data : {}) as Record<string, unknown>;
  const title = typeof a.title === "string" ? a.title.trim() : "", question = typeof a.question === "string" ? a.question.trim() : "";
  if (!title || title.length > 100 || !question || question.length > 1000 || !INLINE_TEMPLATES.includes(a.template)) return;
  const base = { id, title, question };
  switch (a.template) {
    case "match": {
      const left = list(d.left, 2, 12), right = list(d.right, 2, 12);
      return left && right ? { ...base, template: "match", left: mix(`${id}:left`, left), right: mix(`${id}:right`, right) } : undefined;
    }
    case "order": { const items = list(d.items, 2, 12); return items ? { ...base, template: "order", items: mix(id, items) } : undefined; }
    case "sort": {
      const items = list(d.items, 2, 20), categories = list(d.categories, 2, 6);
      return items && categories ? { ...base, template: "sort", items: mix(id, items), categories } : undefined;
    }
    case "cloze": {
      const parts = typeof d.text === "string" && d.text.length <= 3000 ? d.text.split(/_{3,}/) : [];
      return parts.length >= 2 && parts.length <= 21 ? { ...base, template: "cloze", parts } : undefined;
    }
    case "table": {
      // The first heading sits over the row labels and may be empty.
      const cols = Array.isArray(d.columns) ? d.columns : [], rest = list(cols.slice(1), 1, 6), rows = list(d.rows, 1, 15);
      const first = typeof cols[0] === "string" ? cols[0].trim().slice(0, 200) : undefined;
      return first !== undefined && rest && rows ? { ...base, template: "table", columns: [first, ...rest], rows } : undefined;
    }
    case "plot": {
      const [xmin, xmax, ymin, ymax] = [d.xmin, d.xmax, d.ymin, d.ymax].map(num);
      if (xmin === undefined || xmax === undefined || ymin === undefined || ymax === undefined || !(xmin < xmax) || !(ymin < ymax)) return;
      const label = (v: unknown, fb: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : fb);
      return { ...base, template: "plot", xmin, xmax, ymin, ymax, xlabel: label(d.xlabel, "x"), ylabel: label(d.ylabel, "y") };
    }
  }
}

/** What the tutor is told when activityPractice refuses the data. */
export const PRACTICE_RULES = "title ≤ 100 characters, question ≤ 1000; match: 2-12 left and 2-12 right; order: 2-12 items; sort: 2-20 items and 2-6 categories; cloze: text with 1-20 gaps written ___; table: 2-7 columns and 1-15 rows; plot: numbers with xmin < xmax and ymin < ymax. Every list entry different and ≤ 200 characters";

/** The learner's work on an activity as the answer text the grader reads (the old page's format). */
export type PracticeState = { picks: string[]; order: string[]; cells: string[][]; points: [number, number][] };
export function practiceAnswer(p: Practice, s: PracticeState): string {
  const pick = (i: number) => s.picks[i]?.trim() || "(none)";
  switch (p.template) {
    case "match": return p.left.map((l, i) => `${l} → ${pick(i)}`).join("\n");
    case "order": return s.order.map((x, i) => `${i + 1}. ${x}`).join("\n");
    case "sort": return p.items.map((x, i) => `${x}: ${pick(i)}`).join("\n");
    case "cloze": return p.parts.map((t, i) => t + (i < p.parts.length - 1 ? `[${s.picks[i]?.trim() || "…"}]` : "")).join("");
    case "table": return [`| ${p.columns.join(" | ")} |`, `|${p.columns.map(() => " --- |").join("")}`,
      ...p.rows.map((r, i) => `| ${r} | ${p.columns.slice(1).map((_, j) => s.cells[i]?.[j]?.trim() || " ").join(" | ")} |`)].join("\n");
    case "plot": return `Points in the order placed: ${s.points.map(([x, y]) => `(${x}, ${y})`).join(", ") || "(none)"}`;
  }
}
/** Has the learner done anything yet? (Submit stays off until then.) */
export function practiceStarted(p: Practice, s: PracticeState) {
  return p.template === "order" ? true : p.template === "plot" ? s.points.length > 0 : p.template === "table" ? s.cells.some(r => r.some(c => c?.trim())) : s.picks.some(x => x?.trim());
}
