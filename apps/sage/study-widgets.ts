import { Type, type Static } from "typebox";
import { Check } from "typebox/value";

const strings = { title: Type.String({ minLength: 1, maxLength: 100 }), summary: Type.String({ minLength: 1, maxLength: 450 }) };
const coefficient = Type.Number({ minimum: -10, maximum: 10 });
const closed = { additionalProperties: false };
/** Demonstrations the tutor shows with show_study_widget: local controls only, never graded. */
export const WidgetParameters = Type.Union([
  Type.Object({ ...strings, kind: Type.Literal("plot"), family: Type.Union([Type.Literal("linear"), Type.Literal("quadratic")]), a: coefficient, b: coefficient }, closed),
  Type.Object({ ...strings, kind: Type.Literal("cross-section"), solid: Type.Union([Type.Literal("sphere"), Type.Literal("cone"), Type.Literal("cylinder")]), radius: Type.Number({ minimum: 0.1, maximum: 10 }) }, closed),
]);
/** Practice made by the activity tool (templates.ts "order"): the learner arranges it freely; only Submit answers. */
const Practice = Type.Object({
  title: strings.title, summary: Type.String({ minLength: 1, maxLength: 1000 }), kind: Type.Literal("order"),
  items: Type.Array(Type.String({ minLength: 1, maxLength: 200 }), { minItems: 2, maxItems: 12 }),
}, closed);
export type WidgetParameters = Static<typeof WidgetParameters>;
export type StudyWidget = (WidgetParameters | Static<typeof Practice>) & { version: 1; id: string };

export function readStudyWidget(input: unknown): StudyWidget | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const { version, id, ...params } = input as Record<string, unknown>;
  if (version !== 1 || typeof id !== "string" || !id || id.length > 160) return;
  if (!Check(WidgetParameters, params) && !(Check(Practice, params) && new Set(params.items).size === params.items.length)) return;
  return { ...params, version, id } as StudyWidget;
}

export function studyWidgetResult(id: string, params: unknown): { content: { type: "text"; text: string }[]; details: { studyWidget: StudyWidget | null } } {
  const widget = params && typeof params === "object" && Check(WidgetParameters, params) ? readStudyWidget({ ...params, version: 1, id }) : undefined;
  if (widget) return { content: [{ type: "text" as const, text: widget.summary }], details: { studyWidget: widget } };
  return { content: [{ type: "text" as const, text: "This interactive example could not be displayed. Explain the concept in text instead." }], details: { studyWidget: null } };
}

/** Activity templates that render inline in the chat instead of as a page in the browser pane. */
export const INLINE_TEMPLATES: readonly string[] = ["order"];
/** The inline widget for an activity tool call, rebuilt from its saved arguments (so a replayed question shows it too). */
export function activityWidget(id: string, args: unknown): Extract<StudyWidget, { kind: "order" }> | undefined {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, any>;
  if (!INLINE_TEMPLATES.includes(a.template)) return;
  const w = readStudyWidget({ kind: a.template, title: a.title, summary: a.question, items: a.data?.items, version: 1, id });
  return w?.kind === "order" ? w : undefined;
}
/** The order the learner first sees: a fixed shuffle per widget, never the given (right) order. */
export function startOrder(w: { id: string; items: string[] }) {
  let seed = [...w.id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const out = [...w.items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out.every((x, i) => x === w.items[i]) ? [...out.slice(1), out[0]!] : out;
}
/** The answer text, in the same form as the legacy page (templates.ts "order"), so grading is unchanged. */
export const orderAnswer = (items: string[]) => items.map((x, i) => `${i + 1}. ${x}`).join("\n");
/** An answer that asks for a changed activity instead of answering it (activities.ts activity). */
export const REVISE = "[revise activity] ";
