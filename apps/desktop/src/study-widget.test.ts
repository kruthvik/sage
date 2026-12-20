import { fireEvent, render, within } from "@testing-library/svelte";
import { expect, test, vi } from "vitest";
import StudyWidget from "./components/StudyWidget.svelte";
import Message from "./components/Message.svelte";
import { store, type Dialog } from "./lib/store.svelte.ts";
import { sliceRadius } from "./lib/study-solid.ts";
import { studyWidgetResult } from "../../sage/study-widgets.ts";
import { activityPractice, REVISE } from "../../sage/practice.ts";
import QuestionCard from "./components/QuestionCard.svelte";

// jsdom has no modal dialogs: enough of one for open, close and its close event.
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { if (!this.open) return; this.open = false; this.dispatchEvent(new Event("close")); };

const plot = { kind: "plot", title: "Slope and intercept", summary: "Change the slope to tilt the line.", family: "linear", a: 1, b: 0 };
const solid = { kind: "cross-section", title: "Slicing a sphere", summary: "A slice through the center is widest.", solid: "sphere", radius: 2 };
const steps = { kind: "sequence", title: "Steps of mitosis", question: "Put the stages in order.", expected: "", template: "order", data: { items: ["prophase", "metaphase", "anaphase", "telophase"] } };

test("a persisted widget renders its title and readable alternative", () => {
  const saved = JSON.parse(JSON.stringify(studyWidgetResult("fixture", plot)));
  const view = render(StudyWidget, { descriptor: saved.details.studyWidget });
  expect(view.getByText(plot.title)).toBeTruthy();
  expect(view.getByText(plot.summary)).toBeTruthy();
});

test("unsupported records cannot introduce a widget or HTML", () => {
  const view = render(StudyWidget, { descriptor: { ...plot, version: 99, id: "fixture" }, fallback: "<b>Read the explanation instead.</b>" });
  expect(view.getByText("<b>Read the explanation instead.</b>")).toBeTruthy();
  expect(view.queryByText(plot.title)).toBeNull();
  expect(view.container.querySelector("b")).toBeNull();
});

test("plot controls update numerical readouts without calling the tutor", async () => {
  const call = vi.spyOn(store.pi, "call");
  const send = vi.spyOn(store.pi, "send");
  try {
    const view = render(StudyWidget, { descriptor: studyWidgetResult("plot", { ...plot, family: "quadratic", a: 2, b: -1 }).details.studyWidget });
    expect(view.getByRole("status").textContent).toContain("At x = 0, y = -1. At x = 2, y = 7.");
    await fireEvent.input(view.getByRole("slider", { name: /Curvature/ }), { target: { value: "3" } });
    expect(view.getByRole("status").textContent).toContain("At x = 2, y = 11.");
    expect(call).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  } finally { call.mockRestore(); send.mockRestore(); }
});

test("cross-sections match known geometry", () => {
  expect(sliceRadius("sphere", 0)).toBe(1);
  expect(sliceRadius("sphere", 0.6)).toBeCloseTo(0.8);
  expect(sliceRadius("sphere", 1)).toBe(0);
  expect([sliceRadius("cone", -1), sliceRadius("cone", 0), sliceRadius("cone", 1)]).toEqual([1, 0.5, 0]);
  expect(sliceRadius("cylinder", 0.9)).toBe(1);
});

test("the 3D demo loads on request, reads out the slice, and runs no animation loop", async () => {
  const frame = vi.spyOn(window, "requestAnimationFrame");
  const call = vi.spyOn(store.pi, "call");
  try {
    const view = render(StudyWidget, { descriptor: studyWidgetResult("solid", solid).details.studyWidget });
    expect(view.queryByRole("slider")).toBeNull(); // not loaded until asked for
    await fireEvent.click(view.getByRole("button", { name: "Open 3D demo" }));
    const slice = await view.findByRole("slider", { name: /Slice height/ });
    expect(view.getByRole("status").textContent).toContain("slice radius 2 units");
    await fireEvent.input(slice, { target: { value: "0.6" } });
    expect(view.getByRole("status").textContent).toContain("slice radius 1.6 units; area 8.04 square units");
    await fireEvent.input(view.getByRole("slider", { name: /Rotate/ }), { target: { value: "90" } });
    expect(frame).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
  } finally { frame.mockRestore(); call.mockRestore(); }
});

test("expanding keeps the controls, Escape closes, and focus returns to Expand", async () => {
  store.state = { sessionId: "expand-session" };
  try {
    const view = render(StudyWidget, { descriptor: studyWidgetResult("expand", plot).details.studyWidget });
    await fireEvent.input(view.getByRole("slider", { name: /Slope/ }), { target: { value: "3" } });
    await fireEvent.click(view.getByRole("button", { name: "Expand" }));
    const dialog = view.container.querySelector("dialog")!;
    expect(dialog.open).toBe(true);
    expect(store.widgetOpen).toBe(true); // a native source page hides under it
    const large = within(dialog);
    expect((large.getByRole("slider", { name: /Slope/ }) as HTMLInputElement).value).toBe("3");
    await fireEvent.input(large.getByRole("slider", { name: /intercept/ }), { target: { value: "-2" } });
    await fireEvent.keyDown(dialog, { key: "Escape" });
    expect(dialog.open).toBe(false);
    expect(store.widgetOpen).toBe(false);
    expect(document.activeElement).toBe(view.getByRole("button", { name: "Expand" }));
    expect(view.getAllByRole("slider", { name: /intercept/ })).toHaveLength(1); // the large copy is gone
    expect((view.getByRole("slider", { name: /intercept/ }) as HTMLInputElement).value).toBe("-2");
    // The state belongs to the session and widget, not the component: a re-render keeps it; another session starts fresh.
    view.unmount();
    const again = render(StudyWidget, { descriptor: studyWidgetResult("expand", plot).details.studyWidget });
    expect((again.getByRole("slider", { name: /Slope/ }) as HTMLInputElement).value).toBe("3");
    again.unmount();
    store.state = { sessionId: "other-session" };
    const other = render(StudyWidget, { descriptor: studyWidgetResult("expand", plot).details.studyWidget });
    expect((other.getByRole("slider", { name: /Slope/ }) as HTMLInputElement).value).toBe("1");
  } finally { store.state = {}; }
});

test("an activity runs inside its question card: it moves freely and only Submit sends one answer", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const ask = { id: "q1", method: "editor", title: "Put the stages in order.", ask: true, tool: "act-1" } as Dialog;
  store.dialogs = [ask];
  try {
    const p = activityPractice("act-1", steps)!;
    if (p.template !== "order") throw new Error("order");
    const view = render(QuestionCard, { d: ask, spec: steps, tool: "activity" });
    const first = p.items[0]!;
    await fireEvent.click(view.getByRole("button", { name: `Move “${first}” down` }));
    await fireEvent.click(view.getByRole("button", { name: `Move “${first}” up` }));
    await fireEvent.click(view.getByRole("button", { name: `Move “${first}” down` }));
    expect(send).not.toHaveBeenCalled();
    const shown = [...view.container.querySelectorAll(".order .item")].map(e => e.textContent ?? "");
    expect(shown[1]).toBe(first);
    await fireEvent.click(view.getByRole("button", { name: /Submit answer/ }));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const text = shown.map((x, i) => `${i + 1}. ${x}`).join("\n");
    expect(send).toHaveBeenCalledWith({ type: "extension_ui_response", id: "q1", value: `${text}\n\n[confidence: 80%]` });
    expect(store.sent["act-1"]?.text).toBe(text); // shown as the learner's answer in the chat
  } finally { send.mockRestore(); store.dialogs = []; }
});

test("asking for a change answers the waiting activity once, never graded", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const ask = { id: "q2", method: "editor", title: "Order", ask: true, tool: "act-2" } as Dialog;
  store.dialogs = [ask];
  try {
    const view = render(QuestionCard, { d: ask, spec: steps, tool: "activity" });
    await fireEvent.click(view.getByRole("button", { name: "Ask for a change" }));
    await fireEvent.input(view.getByRole("textbox", { name: /What should change/ }), { target: { value: "add cytokinesis" } });
    await fireEvent.click(view.getByRole("button", { name: "Send request" }));
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: "extension_ui_response", id: "q2", value: `${REVISE}add cytokinesis` });
  } finally { send.mockRestore(); store.dialogs = []; }
});

test("a graph, a 3D surface with traces and a concept map render in the chat with working controls", async () => {
  if (!("ResizeObserver" in globalThis)) (globalThis as any).ResizeObserver = class { observe() {} disconnect() {} };
  const graph = studyWidgetResult("g", { kind: "graph", title: "Waves", summary: "Change k.", curves: [{ y: "a*sin(k*x)" }], x: [-6, 6], params: [{ name: "a", min: 0, max: 3, value: 1 }, { name: "k", min: 0.5, max: 4, value: 1, animate: true }] }).details.studyWidget;
  const g = render(StudyWidget, { descriptor: graph });
  expect(g.container.querySelectorAll("polyline").length).toBeGreaterThan(0);
  expect(g.getByRole("button", { name: /Play/ })).toBeTruthy();
  expect(within(g.container).getByRole("slider", { name: /k = 1/ })).toBeTruthy(); // the animated slider keeps its label
  const surface = studyWidgetResult("s", { kind: "surface", title: "Saddle", summary: "Move the point.", z: "x^2 - y^2", x: [-2, 2], y: [-2, 2], traces: true }).details.studyWidget;
  const s = render(StudyWidget, { descriptor: surface });
  expect(s.container.querySelectorAll("polygon").length).toBeGreaterThan(500);
  expect(within(s.container).getByRole("status").textContent).toContain("∂f/∂x ≈ 0"); // the saddle point is flat
  const [a] = within(s.container).getAllByRole("slider"); // render() queries the whole page; the graph is still on it
  await fireEvent.input(a!, { target: { value: "1" } });
  expect(within(s.container).getByRole("status").textContent).toContain("∂f/∂x ≈ 2");
  const { mermaidMap } = await import("../../sage/study-widgets.ts");
  const m = render(StudyWidget, { descriptor: mermaidMap("m", "Map", 'flowchart LR\na["Start"] --> b["End"]') });
  expect(m.getByText("Start")).toBeTruthy();
  // A mermaid mind map (indent = child) becomes the same kind of map: centre → branches → leaves.
  const mind = mermaidMap("mm", "Mind", "mindmap\n  root((Cells))\n    Organelles\n      ::icon(fa fa-book)\n      Mitochondria[Mitochondria]\n    Membrane(Membrane)\n");
  expect(mind?.kind === "map" && mind.nodes.map(n => n.label)).toEqual(["Cells", "Organelles", "Mitochondria", "Membrane"]);
  expect(mind?.kind === "map" && mind.edges).toEqual([{ from: "m0", to: "m1" }, { from: "m1", to: "m2" }, { from: "m0", to: "m3" }]);
});

const hd = { title: "Sale", summary: "Record it." };
const journal = { ...hd, kind: "ledger", mode: "blank", accounts: ["Cash", "Sales Revenue"], entries: [{ label: "May 3", lines: [{ account: "Cash", debit: 500 }, { account: "Sales Revenue", credit: 500 }] }] };

test("a worked journal entry shows one line at a time, then the learner does it blank and checks it in any order", async () => {
  const view = render(StudyWidget, { descriptor: studyWidgetResult("led", { ...journal, mode: "worked", entries: [{ lines: [{ account: "Cash", debit: 500, why: "cash comes in" }, { account: "Sales Revenue", credit: 500 }] }] }).details.studyWidget });
  expect(view.getByText("cash comes in")).toBeTruthy();
  expect(view.queryByText("Sales Revenue")).toBeNull();
  await fireEvent.click(view.getByRole("button", { name: "Show next line" }));
  expect(view.getByText("Sales Revenue")).toBeTruthy();
  await fireEvent.click(view.getByRole("button", { name: "Now try it blank" }));
  const rows = [1, 2].map(n => ({ account: view.getByRole("combobox", { name: `Account, line ${n}` }), debit: view.getByRole("textbox", { name: `Debit, line ${n}` }), credit: view.getByRole("textbox", { name: `Credit, line ${n}` }) }));
  // credit line first: the order does not matter
  await fireEvent.change(rows[0]!.account, { target: { value: "Sales Revenue" } }); await fireEvent.input(rows[0]!.credit, { target: { value: "500" } });
  await fireEvent.change(rows[1]!.account, { target: { value: "Cash" } }); await fireEvent.input(rows[1]!.debit, { target: { value: "500" } });
  expect(view.getByText(/Debits 500 · Credits 500 — balanced/)).toBeTruthy();
  await fireEvent.click(view.getByRole("button", { name: "Check" }));
  expect(view.getByText(/All lines right/)).toBeTruthy();
});

test("a practice widget in a question card is the answer box: its work is the graded answer", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const ask = { id: "q3", method: "editor", title: "Record the sale", ask: true, tool: "ask-3" } as Dialog;
  store.dialogs = [ask];
  try {
    const view = render(QuestionCard, { d: ask, spec: { question: "Record the sale.", widget: journal }, tool: "ask_question" });
    expect(view.queryByRole("textbox", { name: /Record the sale/ })).toBeNull(); // no second answer box
    expect(view.queryByRole("button", { name: "Check" })).toBeNull(); // not checked here: the grader marks it
    await fireEvent.change(view.getByRole("combobox", { name: "Account, line 1" }), { target: { value: "Cash" } });
    await fireEvent.input(view.getByRole("textbox", { name: "Debit, line 1" }), { target: { value: "500" } });
    await fireEvent.click(view.getByRole("button", { name: /Submit answer/ }));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const sent = (send.mock.calls[0]![0] as { value: string }).value;
    expect(sent).toContain("**May 3**\n| Account | Debit | Credit |");
    expect(sent).toContain("| Cash | 500 |  |");
    expect(sent).toContain("NOT balanced");
  } finally { send.mockRestore(); store.dialogs = []; }
});

test("a case walks down a decision tree and a wrong branch is refused", async () => {
  const w = { ...hd, kind: "tree", mode: "walk", nodes: [{ id: "a", text: "Lasting trait?", options: [{ label: "yes", to: "s" }, { label: "no", to: "e" }] }, { id: "s", text: "ser" }, { id: "e", text: "estar" }], case: { text: "La sopa ___ fría.", path: ["no"] } };
  const view = render(StudyWidget, { descriptor: studyWidgetResult("tr", w).details.studyWidget });
  await fireEvent.click(view.getByRole("button", { name: "yes" }));
  expect(view.getByText(/Not “yes”/)).toBeTruthy();
  await fireEvent.click(view.getByRole("button", { name: "no" }));
  expect(view.getByText("That is the right path.")).toBeTruthy();
  expect(view.getByText("estar")).toBeTruthy();
});

test("recall hides cells, marks them, and shows the answer for a miss; steps stay hidden until tried", async () => {
  const w = { ...hd, kind: "recall", level: 3, columns: ["Method", "Effect"], rows: [["Clear-cutting", "Habitat loss"], ["Selective cutting", "Keeps canopy"]] };
  const view = render(StudyWidget, { descriptor: studyWidgetResult("rc", w).details.studyWidget });
  expect(view.queryByText("Habitat loss")).toBeNull();
  await fireEvent.input(view.getByRole("textbox", { name: "Clear-cutting, Effect" }), { target: { value: "habitat loss." } });
  await fireEvent.click(view.getByRole("button", { name: "Check" }));
  expect(view.getByText("1 of 2 right")).toBeTruthy();
  expect(view.getByText("Keeps canopy")).toBeTruthy();

  const s = { ...hd, kind: "steps", problem: "Solve 2x+3=9", steps: [{ prompt: "Subtract 3", answer: "2x=6" }, { prompt: "Divide by 2", answer: "x=3" }] };
  const st = render(StudyWidget, { descriptor: studyWidgetResult("st", s).details.studyWidget });
  expect(st.queryByText("Divide by 2")).toBeNull();
  expect((st.getByRole("button", { name: "Show the step" }) as HTMLButtonElement).disabled).toBe(true);
  await fireEvent.input(st.getByRole("textbox", { name: "Step 1: your attempt" }), { target: { value: "2x=6" } });
  await fireEvent.click(st.getByRole("button", { name: "Show the step" }));
  expect(st.getByText("Divide by 2")).toBeTruthy();
});
