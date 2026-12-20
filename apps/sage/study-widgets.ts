import { Type, type Static } from "typebox";
import { Check, Errors } from "typebox/value";
import { compile } from "./expr.ts";

const strings = { title: Type.String({ minLength: 1, maxLength: 100 }), summary: Type.String({ minLength: 1, maxLength: 450 }) };
const coefficient = Type.Number({ minimum: -10, maximum: 10 });
const closed = { additionalProperties: false };
const formula = (description: string) => Type.String({ minLength: 1, maxLength: 300, description });
// A [min, max] pair. Not a tuple schema: some model APIs reject tuples in tool parameters.
const range = (description: string) => Type.Array(Type.Number(), { minItems: 2, maxItems: 2, description });
const Param = Type.Object({
  name: Type.String({ pattern: "^[a-zA-Z][a-zA-Z0-9_]{0,11}$", description: "variable used in the formulas, e.g. a, k, t" }),
  label: Type.Optional(Type.String({ maxLength: 60, description: "what the slider means, e.g. Launch angle (°)" })),
  min: Type.Number(), max: Type.Number(), value: Type.Number({ description: "start value" }),
  animate: Type.Optional(Type.Boolean({ description: "add a Play button that sweeps this value (time in a simulation)" })),
}, closed);
const label = Type.Optional(Type.String({ maxLength: 60 }));
/** Demonstrations the tutor shows with show_study_widget: local controls only, never graded. */
export const DemoWidgets = Type.Union([
  Type.Object({
    ...strings, kind: Type.Literal("graph"),
    curves: Type.Array(Type.Object({ y: formula("y as a formula in x and the params, e.g. a*sin(k*x)"), label }, closed), { minItems: 1, maxItems: 5 }),
    x: range("x window [min, max]"), y: Type.Optional(range("y window [min, max]; omit to fit the curves")),
    params: Type.Optional(Type.Array(Param, { maxItems: 5, description: "sliders; their names can be used in every formula" })),
    points: Type.Optional(Type.Array(Type.Object({ x: formula("x of a marked point (formula in the params)"), y: formula("y of the point"), label }, closed), { maxItems: 5 })),
  }, closed),
  Type.Object({
    ...strings, kind: Type.Literal("surface"),
    z: formula("z = f(x, y) as a formula in x, y and the params, e.g. x^2 - y^2"),
    x: range("x window [min, max]"), y: range("y window [min, max]"),
    params: Type.Optional(Type.Array(Param, { maxItems: 4 })),
    traces: Type.Optional(Type.Boolean({ description: "show a movable point (a, b) with the slices y = b and x = a and their tangent slopes: partial derivatives, tangent planes, critical points" })),
  }, closed),
  Type.Object({ ...strings, kind: Type.Literal("plot"), family: Type.Union([Type.Literal("linear"), Type.Literal("quadratic")]), a: coefficient, b: coefficient }, closed),
  Type.Object({ ...strings, kind: Type.Literal("cross-section"), solid: Type.Union([Type.Literal("sphere"), Type.Literal("cone"), Type.Literal("cylinder")]), radius: Type.Number({ minimum: 0.1, maximum: 10 }) }, closed),
]);

const text = (max: number, description?: string) => Type.String({ minLength: 1, maxLength: max, ...(description ? { description } : {}) });
const LedgerLine = Type.Object({
  account: text(80), debit: Type.Optional(Type.Number({ minimum: 0 })), credit: Type.Optional(Type.Number({ minimum: 0 })),
  why: Type.Optional(text(200, "worked mode: the reason for this line")), given: Type.Optional(Type.Boolean({ description: "fill mode, journal layout: shown filled in" })),
}, closed);
const TreeNode = Type.Object({
  id: text(20), text: text(160, "a question to ask, or (no options) the outcome"),
  options: Type.Optional(Type.Array(Type.Object({ label: text(40), to: text(20, "id of the next node") }, closed), { minItems: 2, maxItems: 4 })),
}, closed);
/** Practice the learner does: production, not looking. Answered inside a question card these produce the answer the grader marks. */
export const PracticeWidgets = Type.Union([
  Type.Object({
    ...strings, kind: Type.Literal("ledger"),
    mode: Type.Union([Type.Literal("worked"), Type.Literal("fill"), Type.Literal("blank")], { description: "worked: lines appear one at a time with their reason; fill: lines marked given are filled in; blank: all empty" }),
    layout: Type.Optional(Type.Union([Type.Literal("journal"), Type.Literal("t-account")], { description: "journal (default): Account | Debit | Credit rows; t-account: a T per account" })),
    accounts: Type.Optional(Type.Array(text(60), { maxItems: 30, description: "drop-down list for the account cells, as online homework has; omit for typed names" })),
    entries: Type.Array(Type.Object({ label: Type.Optional(text(120, "date or heading, e.g. May 3")), lines: Type.Array(LedgerLine, { minItems: 2, maxItems: 8 }) }, closed), { minItems: 1, maxItems: 6, description: "the full answer: any row order is accepted, and the entry must balance" }),
  }, closed),
  Type.Object({
    ...strings, kind: Type.Literal("tree"),
    mode: Type.Union([Type.Literal("show"), Type.Literal("walk"), Type.Literal("blank")], { description: "show: the whole tree; walk: the learner takes the case down it; blank: the learner refills hidden nodes from memory" }),
    nodes: Type.Array(TreeNode, { minItems: 3, maxItems: 15, description: "the first node is the root; every other node has exactly one parent" }),
    case: Type.Optional(Type.Object({ text: text(300), path: Type.Array(text(40), { minItems: 1, maxItems: 8, description: "the option label right at each node, from the root down" }) }, closed)),
    hide: Type.Optional(Type.Array(text(20), { description: "blank: ids of the nodes to hide (default: all but the root)" })),
  }, closed),
  Type.Object({
    ...strings, kind: Type.Literal("recall"),
    columns: Type.Array(text(60), { minItems: 2, maxItems: 6, description: "the first column holds the row names and is never hidden" }),
    rows: Type.Array(Type.Array(Type.String({ maxLength: 160 }), { minItems: 2, maxItems: 6 }), { minItems: 2, maxItems: 12, description: "cells, one per column; a|b accepts either; numbers match with or without $ and commas" }),
    level: Type.Optional(Type.Integer({ minimum: 1, maximum: 3, description: "how much is hidden: 1 about a third, 2 two thirds, 3 all (default 1); the learner can raise it" })),
  }, closed),
  Type.Object({
    ...strings, kind: Type.Literal("steps"),
    problem: text(600, "the problem, Markdown"),
    steps: Type.Array(Type.Object({ prompt: text(300, "what to do or find in this step"), answer: text(400, "the step's result"), why: Type.Optional(text(300)) }, closed), { minItems: 2, maxItems: 10, description: "each step stays hidden until the learner tries it" }),
  }, closed),
  Type.Object({
    ...strings, kind: Type.Literal("compare"),
    options: Type.Array(Type.Object({
      name: text(60), icon: Type.Optional(Type.String({ minLength: 1, maxLength: 8, description: "one emoji" })),
      picture: Type.Optional(Type.Object({ query: text(80, "2-5 words for a photo"), drawing: Type.Optional(Type.Boolean()) }, closed)),
      attrs: Type.Array(Type.Object({ label: Type.Optional(text(30)), text: text(120) }, closed), { minItems: 2, maxItems: 5 }),
    }, closed), { minItems: 2, maxItems: 6 }),
    cover: Type.Optional(Type.Boolean({ description: "attributes stay hidden until the learner types a guess" })),
  }, closed),
]);
/** What every tool that takes a widget accepts. */
export const WidgetParameters = Type.Union([...DemoWidgets.anyOf, ...PracticeWidgets.anyOf]);
export const PRACTICE_KINDS = ["ledger", "tree", "recall", "steps", "compare"];
/** A question's widget (answer-fields.ts): the demos in full; a practice kind only by name, so the schema stays small. questionWidgetProblem checks the rest. */
export const QuestionWidget = Type.Union([...DemoWidgets.anyOf, Type.Object({ kind: Type.Union(PracticeWidgets.anyOf.map(m => m.properties.kind)) }, { additionalProperties: true })]);
/** Does the learner's work on this widget make an answer to grade? (Not a worked example, a shown tree or a comparison.) */
export const answerable = (w: { kind: string; mode?: string }) => ["ledger", "tree", "recall", "steps"].includes(w.kind) && w.mode !== "worked" && w.mode !== "show";
/** A concept map from the map tool (mermaid flowchart), drawn in the chat. */
const ConceptMap = Type.Object({
  title: strings.title, summary: Type.String({ maxLength: 450 }), kind: Type.Literal("map"), direction: Type.Union([Type.Literal("LR"), Type.Literal("TB")]),
  nodes: Type.Array(Type.Object({ id: Type.String({ minLength: 1, maxLength: 40 }), label: Type.String({ minLength: 1, maxLength: 120 }) }, closed), { minItems: 1, maxItems: 30 }),
  edges: Type.Array(Type.Object({ from: Type.String(), to: Type.String(), label: Type.Optional(Type.String({ maxLength: 60 })) }, closed), { maxItems: 60 }),
}, closed);
export type WidgetParameters = Static<typeof WidgetParameters>;
export type StudyWidget = (WidgetParameters | Static<typeof ConceptMap>) & { version: 1; id: string };

/** What is wrong with a valid-shaped graph or surface (bad formula, empty window), as the tutor should read it. */
export function widgetProblem(w: WidgetParameters): string | undefined {
  if (w.kind === "ledger" || w.kind === "tree" || w.kind === "recall" || w.kind === "compare") return practiceProblem(w);
  if (w.kind !== "graph" && w.kind !== "surface") return;
  const params = w.params ?? [];
  for (const p of params) if (!(p.min < p.max) || p.value < p.min || p.value > p.max) return `slider "${p.name}": need min < max and min ≤ value ≤ max`;
  if (new Set(params.map(p => p.name)).size !== params.length) return "two sliders have the same name";
  if (params.some(p => ["x", "y", "e", "pi"].includes(p.name))) return "a slider cannot be named x, y, e or pi";
  const windows = [w.x, w.y].filter(Boolean) as number[][];
  if (windows.some(r => !(r[0]! < r[1]!))) return "each window needs [min, max] with min < max";
  const names = params.map(p => p.name), at = Object.fromEntries(params.map(p => [p.name, p.value]));
  try {
    const fs = w.kind === "graph" ? w.curves.map(c => compile(c.y, ["x", ...names])) : [compile(w.z, ["x", "y", ...names])];
    for (const p of w.kind === "graph" ? w.points ?? [] : []) { compile(p.x, names); compile(p.y, names); }
    const xs = Array.from({ length: 41 }, (_, i) => w.x[0]! + (w.x[1]! - w.x[0]!) * i / 40);
    const ys = w.kind === "surface" ? xs.map((_, i) => w.y[0]! + (w.y[1]! - w.y[0]!) * i / 40) : [0];
    for (const f of fs) if (!xs.some(x => ys.some(y => Number.isFinite(f({ ...at, x, y }))))) return "a formula gives no real value anywhere in the window";
  } catch (e) { return (e as Error).message; }
}

/** What is wrong with a practice widget that has the right shape, as "field path: what to change". */
function practiceProblem(w: Extract<WidgetParameters, { kind: "ledger" | "tree" | "recall" | "compare" }>): string | undefined {
  if (w.kind === "ledger") {
    const known = w.accounts?.map(a => a.trim().toLowerCase());
    for (const [i, e] of w.entries.entries()) {
      let debits = 0, credits = 0;
      for (const [j, l] of e.lines.entries()) {
        const at = `entries[${i}].lines[${j}]`;
        if (!!l.debit === !!l.credit) return `${at}: give a debit or a credit amount above 0, not both and not neither`;
        if (known && !known.includes(l.account.trim().toLowerCase())) return `${at}.account: "${l.account}" is not in accounts; add it to accounts or fix the name`;
        if (l.given && w.layout === "t-account") return `${at}.given: only the journal layout has given lines`;
        debits += l.debit ?? 0; credits += l.credit ?? 0;
      }
      if (Math.abs(debits - credits) > 0.005) return `entries[${i}]: does not balance (debits ${debits}, credits ${credits}); fix the amounts`;
    }
    if (w.mode === "fill" && !w.entries.some(e => e.lines.some(l => l.given))) return "entries[].lines[].given: mode fill needs at least one given line (and some not given)";
    return;
  }
  if (w.kind === "recall") {
    for (const [i, r] of w.rows.entries()) if (r.length !== w.columns.length) return `rows[${i}]: has ${r.length} cells, columns has ${w.columns.length}; give one cell per column`;
    return w.rows.some(r => r.slice(1).some(c => c.trim())) ? undefined : "rows: every cell after the first column is empty, so nothing can be hidden";
  }
  if (w.kind === "compare") return new Set(w.options.map(o => o.name.trim().toLowerCase())).size === w.options.length ? undefined : "options[].name: two options have the same name";
  const ids = w.nodes.map(n => n.id), byId = new Map(w.nodes.map(n => [n.id, n]));
  if (byId.size !== ids.length) return "nodes[].id: two nodes have the same id";
  const parents = new Map<string, number>();
  for (const [i, n] of w.nodes.entries()) for (const [j, o] of (n.options ?? []).entries()) {
    if (!byId.has(o.to)) return `nodes[${i}].options[${j}].to: no node with id "${o.to}"`;
    parents.set(o.to, (parents.get(o.to) ?? 0) + 1);
    if (o.to === ids[0] || parents.get(o.to)! > 1) return `nodes[${i}].options[${j}].to: "${o.to}" would have two parents or be the root; a tree node has exactly one parent`;
  }
  const reach = new Set<string>(), walk = (id: string) => { reach.add(id); for (const o of byId.get(id)?.options ?? []) if (!reach.has(o.to)) walk(o.to); };
  walk(ids[0]!);
  const lost = ids.find(id => !reach.has(id));
  if (lost) return `nodes: "${lost}" cannot be reached from the first node; link it from a parent or remove it`;
  if (w.mode === "walk") {
    if (!w.case) return "case: mode walk needs a case ({text, path})";
    let at = byId.get(ids[0]!)!;
    for (const [k, label] of w.case.path.entries()) {
      const next = at.options?.find(o => o.label === label);
      if (!next) return `case.path[${k}]: node "${at.id}" has no option labeled "${label}"` + (at.options ? ` (it has ${at.options.map(o => `"${o.label}"`).join(", ")})` : ", it is an outcome");
      at = byId.get(next.to)!;
    }
    if (at.options) return `case.path: stops at "${at.id}", which still asks a question; continue to an outcome`;
  }
  const bad = w.hide?.find(id => !byId.has(id));
  return bad ? `hide: no node with id "${bad}"` : undefined;
}

/** The first schema errors of a widget that has the wrong shape, each as "field path: what is expected", for the tutor to fix. */
export function schemaProblem(params: unknown): string {
  const kinds = WidgetParameters.anyOf.map(m => (m.properties.kind as { const: string }).const);
  const kind = params && typeof params === "object" ? (params as { kind?: unknown }).kind : undefined;
  const branch = WidgetParameters.anyOf.find(m => (m.properties.kind as { const: string }).const === kind);
  if (!branch) return `kind: must be one of ${kinds.join(", ")}`;
  const path = (p: string) => p.slice(1).replace(/\/(\d+)/g, "[$1]").replace(/\//g, ".") || "(top level)";
  return Errors(branch, params).filter(e => e.keyword !== "boolean").slice(0, 4)
    .map(e => e.keyword === "additionalProperties" ? `${path(e.instancePath)}: remove ${(e.params.additionalProperties as string[]).map(k => `"${k}"`).join(", ")} (not a field of ${kind})` : `${path(e.instancePath)}: ${e.message}`)
    .join("; ") || "does not match the schema";
}

export function readStudyWidget(input: unknown): StudyWidget | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const { version, id, ...params } = input as Record<string, unknown>;
  if (version !== 1 || typeof id !== "string" || !id || id.length > 160) return;
  const ok = (Check(WidgetParameters, params) && !widgetProblem(params)) || Check(ConceptMap, params);
  if (!ok) return;
  return { ...params, version, id } as StudyWidget;
}

/** Why a question's widget (answer-fields.ts widget) cannot be drawn, as the tutor should read it; undefined when fine. */
export function questionWidgetProblem(w: unknown): string | undefined {
  if (w === undefined) return;
  const problem = w && typeof w === "object" && Check(WidgetParameters, w) ? widgetProblem(w) : schemaProblem(w);
  return problem && `Its widget could not be drawn: ${problem}. Fix the widget (or leave it out) and call the tool again.`;
}

export function studyWidgetResult(id: string, params: unknown): { content: { type: "text"; text: string }[]; details: { studyWidget: StudyWidget | null } } {
  const problem = params && typeof params === "object" && Check(WidgetParameters, params) ? widgetProblem(params) : schemaProblem(params);
  const widget = problem ? undefined : readStudyWidget({ ...(params as object), version: 1, id });
  if (widget) return { content: [{ type: "text" as const, text: `Shown in the chat: ${widget.summary}` }], details: { studyWidget: widget } };
  return { content: [{ type: "text" as const, text: `This interactive example could not be displayed: ${problem ?? "invalid"}. Fix it and call show_study_widget again.` }], details: { studyWidget: null } };
}

/** A mermaid flowchart ("flowchart LR", a["Label"] --> |why| b("Other")) or mindmap as a concept map; undefined for anything else
 *  (subgraphs, styling), which still opens in the browser pane. */
export function mermaidMap(id: string, title: string, src: string): StudyWidget | undefined {
  if (/^\s*mindmap\s*$/im.test(src.split(/\r?\n/).find(l => l.trim() && !l.trim().startsWith("%%")) ?? "")) return mindmapMap(id, title, src);
  const lines = src.split(/\r?\n|;/).map(l => l.trim()).filter(l => l && !l.startsWith("%%"));
  const head = lines.shift()?.match(/^(?:flowchart|graph)\s*(LR|RL|TB|TD|BT)?$/i);
  if (!head) return;
  const nodes = new Map<string, string>(), edges: { from: string; to: string; label?: string }[] = [];
  const node = (part: string) => {
    const m = part.trim().match(/^([\w-]+)\s*(?:[[({>]+\s*"?([\s\S]*?)"?\s*[\])}]+)?$/);
    if (!m) return;
    const [, nid, text] = m;
    if (text || !nodes.has(nid!)) nodes.set(nid!, (text || nodes.get(nid!) || nid!).replace(/<br\s*\/?>/gi, " ").replace(/\\n/g, " "));
    return nid!;
  };
  for (const line of lines) {
    if (/^(classDef|class|style|linkStyle|click|subgraph|end|direction)\b/i.test(line)) { if (/^(subgraph|end)\b/i.test(line)) return; continue; }
    const parts = line.split(/\s*(?:-->|---|-\.->|-\.-|==>|===|--\s+"?([^"->]+?)"?\s+-->)\s*/);
    // split keeps the captured "-- text -->" labels at odd places; "|label|" sits at the start of the next part
    const seq: { id: string; label?: string }[] = [];
    let pending: string | undefined;
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 1) { pending = parts[i] ?? undefined; continue; }
      let p = parts[i]!;
      const pipe = p.match(/^\|([^|]*)\|\s*/);
      if (pipe) { pending = pipe[1]; p = p.slice(pipe[0].length); }
      const ids = p.split(/\s*&\s*/).map(node);
      if (ids.some(x => !x)) return;
      for (const x of ids) seq.push({ id: x!, label: pending?.trim() || undefined });
      pending = undefined;
    }
    for (let i = 1; i < seq.length; i++) edges.push({ from: seq[i - 1]!.id, to: seq[i]!.id, ...(seq[i]!.label ? { label: seq[i]!.label } : {}) });
  }
  const dir = (head[1] ?? "TB").toUpperCase();
  return readStudyWidget({ title, summary: "", kind: "map", direction: dir === "LR" || dir === "RL" ? "LR" : "TB", nodes: [...nodes].map(([nid, l]) => ({ id: nid, label: l.slice(0, 120) })), edges, version: 1, id });
}

/** A mermaid mindmap (one idea per line, children indented under their parent) as the same graph: centre → branches. */
function mindmapMap(id: string, title: string, src: string): StudyWidget | undefined {
  const nodes: { id: string; label: string }[] = [], edges: { from: string; to: string }[] = [], stack: { indent: number; id: string }[] = [];
  for (const raw of src.split(/\r?\n/).slice(src.split(/\r?\n/).findIndex(l => /^\s*mindmap\s*$/i.test(l)) + 1)) {
    const text = raw.trim();
    if (!text || text.startsWith("%%") || text.startsWith("::")) continue;
    const indent = raw.length - raw.trimStart().length;
    // root((Topic)), a[Idea], b(Idea), {{Idea}}, ))Idea((, or the bare text
    const label = (text.match(/^[\w-]*\s*(?:\(\(|\)\)|\(|\[|\{\{|\))\s*"?([\s\S]*?)"?\s*(?:\)\)|\(\(|\)|\]|\}\})$/)?.[1] ?? text).replace(/<br\s*\/?>/gi, " ").trim();
    if (!label) continue;
    const nid = `m${nodes.length}`;
    while (stack.length && stack.at(-1)!.indent >= indent) stack.pop();
    if (stack.length) edges.push({ from: stack.at(-1)!.id, to: nid });
    stack.push({ indent, id: nid });
    nodes.push({ id: nid, label: label.slice(0, 120) });
    if (nodes.length >= 40) break;
  }
  return nodes.length > 1 ? readStudyWidget({ title, summary: "", kind: "map", direction: "TB", nodes, edges, version: 1, id }) : undefined;
}
