import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { mermaidMap, readStudyWidget, studyWidgetResult } from "./study-widgets.ts";
import { compile } from "./expr.ts";

const plot = { kind: "plot", title: "Slope", summary: "The slope controls the tilt.", family: "linear", a: 1, b: 0 } as const;
const solid = { kind: "cross-section", title: "Sphere", summary: "The middle has the widest slice.", solid: "sphere", radius: 2 };

test("the widget catalog accepts only bounded presets and plain text", () => {
  for (const params of [plot, solid]) expect(studyWidgetResult("fixture", params).details.studyWidget).toMatchObject({ ...params, version: 1, id: "fixture" });
  for (const params of [{ ...plot, a: Infinity }, { ...solid, radius: 200 }, { ...plot, script: "do not run" }, { ...plot, summary: "x".repeat(451) }]) {
    expect(studyWidgetResult("fixture", params).details.studyWidget).toBeNull();
  }
  expect(readStudyWidget({ ...plot, version: 2, id: "fixture" })).toBeUndefined();
});

test("a widget survives reopening only its own conversation", () => {
  const dir = mkdtempSync(join(tmpdir(), "sage-widget-history-"));
  try {
    const a = SessionManager.create(dir, dir), b = SessionManager.create(dir, dir);
    for (const session of [a, b]) session.appendMessage({ role: "user", content: "Teach me slope", timestamp: Date.now() });
    a.appendMessage({ role: "toolResult", toolCallId: "fixture", toolName: "show_study_widget", isError: false,
      ...studyWidgetResult("fixture", plot), timestamp: Date.now() });
    const widgets = (session: SessionManager) => session.getBranch().flatMap(entry => {
      if (entry.type !== "message" || entry.message.role !== "toolResult") return [];
      const details = entry.message.details;
      const widget = readStudyWidget(details && typeof details === "object" && "studyWidget" in details ? details.studyWidget : null);
      return widget ? [widget] : [];
    });
    expect(widgets(SessionManager.open(a.getSessionFile()!))).toEqual([{ ...plot, version: 1, id: "fixture" }]);
    expect(widgets(SessionManager.open(b.getSessionFile()!))).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("activities drawn in the card: checked data, a fixed mixed order, and the old answer format", async () => {
  const { activityPractice, practiceAnswer, practiceStarted } = await import("./practice.ts");
  const base = { kind: "sequence", title: "Steps of mitosis", question: "Put the stages of mitosis in order.", expected: "" };
  const items = ["prophase", "metaphase", "anaphase", "telophase"];
  const order = activityPractice("call-1", { ...base, template: "order", data: { items } })!;
  expect(order.template === "order" && order.items).not.toEqual(items); // never in the given (right) order
  expect(activityPractice("call-1", { ...base, template: "order", data: { items } })).toEqual(order); // the same after a reload
  if (order.template !== "order") throw new Error("order");
  expect([...order.items].sort()).toEqual([...items].sort());
  const st = { picks: [], order: ["b", "a"], cells: [], points: [] as [number, number][] };
  expect(practiceAnswer(order, st)).toBe("1. b\n2. a");
  // match: BOTH lists mixed (the accounting lesson gave the left list in the order of the notes)
  const left = ["Control environment", "Risk assessment", "Control activities", "Information and communication", "Monitoring"];
  const match = activityPractice("m", { ...base, template: "match", data: { left, right: ["1", "2", "3", "4", "5"] } })!;
  if (match.template !== "match") throw new Error("match");
  expect(match.left).not.toEqual(left);
  expect(match.right).not.toEqual(["1", "2", "3", "4", "5"]);
  expect(practiceAnswer(match, { ...st, picks: ["3"] })).toBe(match.left.map((l, i) => `${l} → ${i ? "(none)" : "3"}`).join("\n"));
  const cloze = activityPractice("c", { ...base, template: "cloze", data: { text: "F = ___ × ___." } })!;
  expect(practiceStarted(cloze, st)).toBe(false);
  expect(practiceAnswer(cloze, { ...st, picks: ["m"] })).toBe("F = [m] × […].");
  const table = activityPractice("t", { ...base, template: "table", data: { columns: ["", "mitosis"], rows: ["cells made"] } })!;
  expect(practiceAnswer(table, { ...st, cells: [["2"]] })).toBe("|  | mitosis |\n| --- | --- |\n| cells made | 2 |");
  const plot = activityPractice("p", { ...base, template: "plot", data: { xmin: 0, xmax: 10, ymin: 0, ymax: 5 } })!;
  expect(practiceAnswer(plot, { ...st, points: [[1, 2]] })).toBe("Points in the order placed: (1, 2)");
  for (const [template, data] of [["order", { items: ["one"] }], ["order", { items: ["a", "a"] }], ["order", {}], ["sort", { items: ["a", "b"], categories: ["x"] }],
    ["cloze", { text: "no gaps" }], ["plot", { xmin: 1, xmax: 0, ymin: 0, ymax: 1 }], ["code", { starter: "" }]] as const)
    expect(activityPractice("x", { ...base, template, data })).toBeUndefined();
  expect(activityPractice("x", { ...base, title: "", template: "order", data: { items } })).toBeUndefined();
  // a question's own widget is checked like a demo, and the tutor reads why one is refused
  const { questionWidgetProblem } = await import("./study-widgets.ts");
  expect(questionWidgetProblem(undefined)).toBeUndefined();
  expect(questionWidgetProblem({ kind: "plot", title: "t", summary: "s", family: "linear", a: 1, b: 0 })).toBeUndefined();
  expect(questionWidgetProblem({ kind: "graph", title: "t", summary: "s", curves: [{ y: "nope(" }], x: [0, 1] })).toContain("could not be drawn");
});

test("formulas compile without eval: implicit products, powers, functions; unknown names are refused with a reason", () => {
  const f = compile("2x^2 - 3(x+1) + sin(pi*y)/2 + |x|", ["x", "y"]);
  expect(f({ x: 2, y: 0.5 })).toBeCloseTo(8 - 9 + 0.5 + 2);
  expect(compile("-x^2", ["x"])({ x: 3 })).toBe(-9);
  expect(compile("e^(-t)", ["t"])({ t: 0 })).toBe(1);
  expect(() => compile("constructor(1)", ["x"])).toThrow(/unknown name/);
  expect(() => compile("x +", ["x"])).toThrow(/ends too early/);
});

test("graphs and surfaces are checked before they reach the learner; the tutor reads why one is refused", () => {
  const graph = { kind: "graph", title: "Waves", summary: "Change k.", curves: [{ y: "a*sin(k*x - t)" }], x: [-6, 6], params: [{ name: "a", min: 0, max: 3, value: 1 }, { name: "k", min: 0.5, max: 4, value: 1 }, { name: "t", min: 0, max: 6.3, value: 0, animate: true }] };
  const surface = { kind: "surface", title: "Saddle", summary: "Move the point.", z: "x^2 - y^2", x: [-2, 2], y: [-2, 2], traces: true };
  expect(studyWidgetResult("g", graph).details.studyWidget).toMatchObject({ kind: "graph" });
  expect(studyWidgetResult("s", surface).details.studyWidget).toMatchObject({ kind: "surface" });
  const bad = studyWidgetResult("b", { ...surface, z: "x^2 - q" });
  expect(bad.details.studyWidget).toBeNull();
  expect(bad.content[0]!.text).toContain('unknown name "q"');
  expect(studyWidgetResult("b", { ...graph, x: [3, 1] }).details.studyWidget).toBeNull();
  expect(studyWidgetResult("b", { ...graph, curves: [{ y: "sqrt(-1 - x^2)" }] }).details.studyWidget).toBeNull();
});

test("a mermaid flowchart becomes an in-chat concept map; a mindmap stays in the pane", () => {
  const m = mermaidMap("m", "Partials", 'flowchart LR\nf["Function f(x,y)"] --> z["Output z"]\nx["Hold y"] -->|gives| fx["f_x"] --> plane["Plane"]\nfy["f_y"] --> plane');
  expect(m).toMatchObject({ kind: "map", direction: "LR" });
  if (m?.kind !== "map") throw new Error("not a map");
  expect(m.nodes.find(n => n.id === "f")?.label).toBe("Function f(x,y)");
  expect(m.edges).toContainEqual({ from: "x", to: "fx", label: "gives" });
  expect(m.edges).toContainEqual({ from: "fx", to: "plane" });
  expect(mermaidMap("m", "Mind", "mindmap\n root((Topic))")).toBeUndefined();
});

// The five examples shown in the show_study_widget description: each must be accepted exactly as written.
const head = { title: "T", summary: "S" };
const ledger = { ...head, kind: "ledger", mode: "blank", accounts: ["Cash", "Sales Revenue"], entries: [{ label: "May 3", lines: [{ account: "Cash", debit: 500 }, { account: "Sales Revenue", credit: 500 }] }] };
const tree = { ...head, kind: "tree", mode: "walk", nodes: [{ id: "a", text: "Lasting trait?", options: [{ label: "yes", to: "s" }, { label: "no", to: "e" }] }, { id: "s", text: "ser" }, { id: "e", text: "estar" }], case: { text: "La sopa ___ fría.", path: ["no"] } };
const recall = { ...head, kind: "recall", columns: ["Method", "Effect"], rows: [["Clear-cutting", "Habitat loss"], ["Selective cutting", "Keeps canopy"]], level: 1 };
const steps = { ...head, kind: "steps", problem: "Solve 2x+3=9", steps: [{ prompt: "Subtract 3", answer: "2x=6", why: "undo the +3" }, { prompt: "Divide by 2", answer: "x=3" }] };
const compare = { ...head, kind: "compare", cover: true, options: [{ name: "Trawling", picture: { query: "bottom trawl net" }, attrs: [{ label: "Catch", text: "fish near the seabed" }, { text: "destroys the seafloor" }] }, { name: "Longlines", icon: "🎣", attrs: [{ text: "many hooks" }, { text: "bycatch" }] }] };
const problem = (p: unknown) => studyWidgetResult("w", p).content[0]!.text;

test("practice widgets are accepted, and a wrong one says the field path and what to change", () => {
  for (const w of [ledger, tree, recall, steps, compare]) expect(studyWidgetResult("w", w).details.studyWidget).toMatchObject({ kind: w.kind, version: 1, id: "w" });
  expect(problem({ ...head, kind: "chart" })).toContain("kind: must be one of");
  expect(problem({ ...ledger, accounts: undefined, entries: [{ lines: [{ account: "Cash", debit: 500 }, { account: "Sales", credit: 400 }] }] })).toContain("entries[0]: does not balance (debits 500, credits 400)");
  expect(problem({ ...ledger, accounts: undefined, entries: [{ lines: [{ account: "Cash", debit: 5, credit: 5 }, { account: "Sales", credit: 5 }] }] })).toContain("entries[0].lines[0]: give a debit or a credit");
  expect(problem({ ...ledger, accounts: ["Cash"] })).toContain('entries[0].lines[1].account: "Sales Revenue" is not in accounts');
  expect(problem({ ...ledger, entries: [{ lines: [{ account: "Cash" }] }] })).toContain("entries[0].lines");
  expect(problem({ ...ledger, extra: 1 })).toContain('remove "extra"');
  expect(problem({ ...tree, nodes: [tree.nodes[0], { id: "s", text: "ser" }, { id: "e", text: "estar" }, { id: "x", text: "lost" }] })).toContain('nodes: "x" cannot be reached');
  expect(problem({ ...tree, case: { text: "c", path: ["maybe"] } })).toContain('case.path[0]: node "a" has no option labeled "maybe" (it has "yes", "no")');
  expect(problem({ ...tree, case: undefined })).toContain("case: mode walk needs a case");
  expect(problem({ ...tree, nodes: [{ ...tree.nodes[0], options: [{ label: "yes", to: "zz" }, { label: "no", to: "e" }] }, tree.nodes[1], tree.nodes[2]] })).toContain('nodes[0].options[0].to: no node with id "zz"');
  expect(problem({ ...recall, rows: [["a", "b"], ["c"]] })).toContain("rows[1]");
  expect(problem({ ...compare, options: [compare.options[0], { ...compare.options[0] }] })).toContain("two options have the same name");
});

test("a question can carry a practice widget, and a ledger widget is the layout a journal entry needs", async () => {
  const { questionWidgetProblem } = await import("./study-widgets.ts");
  const { layoutProblem } = await import("./answer-fields.ts");
  expect(questionWidgetProblem(ledger)).toBeUndefined();
  expect(questionWidgetProblem({ ...ledger, mode: "nope" })).toContain("mode");
  expect(layoutProblem("**Prepare the journal entry** for the sale.")).not.toBe("");
  expect(layoutProblem("**Prepare the journal entry** for the sale.", undefined, ledger)).toBe("");
});

test("ledger rows are marked in any order, T-account sides by their column, and amounts like homework writes them", async () => {
  const { checkEntry, tRows, ledgerAnswer, hiddenCells, recallAnswer, treeAnswer, walked, stepsAnswer, same } = await import("./widget-practice.ts");
  const key = { lines: [{ account: "Cash", debit: 500 }, { account: "Sales Revenue", credit: 500 }] };
  const row = (account: string, debit = "", credit = "") => ({ account, debit, credit });
  const ok = checkEntry([row("sales revenue ", "", "$500.00"), row("cash", "500")], key);
  expect(ok).toMatchObject({ right: [true, true], missing: 0, wrong: 0, balanced: true });
  const bad = checkEntry([row("Cash", "", "500"), row("Sales Revenue", "", "500")], key);
  expect(bad).toMatchObject({ right: [false, true], missing: 1, wrong: 1, balanced: false });
  expect(checkEntry([row("Cash", "500")], key)).toMatchObject({ missing: 1, balanced: false });
  expect(tRows({ Cash: { d: ["500", ""], c: [""] }, "Sales Revenue": { d: [""], c: ["500"] } })).toEqual([row("Cash", "500"), row("Sales Revenue", "", "500")]);
  const w = studyWidgetResult("w", ledger).details.studyWidget as any;
  expect(ledgerAnswer(w, [[row("Cash", "500"), row("Sales Revenue", "", "400")]])).toContain("| Cash | 500 |  |\n| Sales Revenue |  | 400 |\nTotal debits 500, total credits 400: NOT balanced");
  expect(same("1,200", "1200")).toBe(true);
  expect(same("Estar", "ser|estar")).toBe(true);
  expect(same("", "x")).toBe(false);
  // recall: a higher level hides everything a lower level did; the first column never hides
  const r = studyWidgetResult("r", { ...recall, rows: [["a", "1", "2"], ["b", "3", "4"], ["c", "5", "6"]], columns: ["x", "y", "z"] }).details.studyWidget as any;
  const [l1, l2, l3] = [1, 2, 3].map(l => hiddenCells(r, l));
  expect([l1!.size, l2!.size, l3!.size]).toEqual([3, 5, 6]);
  expect([...l1!].every(k => l2!.has(k)) && [...l2!].every(k => l3!.has(k)) && [...l3!].every(k => !k.endsWith(",0"))).toBe(true);
  expect(recallAnswer(r, l3!, { "0,1": "1" })).toContain("| a | 1 | … |");
  // tree walk: the answer lists what was asked, chosen and reached
  const t = studyWidgetResult("t", tree).details.studyWidget as any;
  expect(walked(t, ["no"]).map((n: any) => n.id)).toEqual(["a", "e"]);
  expect(treeAnswer(t, ["no"], {})).toBe("Case: La sopa ___ fría.\nAsked: Lasting trait?\nChose: no\nAsked: estar\nReached the outcome: estar");
  expect(treeAnswer(t, [], {})).toContain("(did not reach an outcome)");
  expect(treeAnswer({ ...t, mode: "blank" }, [], { s: "ser" })).toBe("Decision tree filled from memory (… = left empty):\n- Lasting trait?\n  - [yes] ser\n  - [no] …");
  expect(stepsAnswer(studyWidgetResult("s", steps).details.studyWidget as any, ["2x=6"])).toBe("Problem: Solve 2x+3=9\nStep 1 (Subtract 3): 2x=6\nStep 2 (Divide by 2): (no answer)");
});
