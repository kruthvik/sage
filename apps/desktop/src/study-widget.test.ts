import { fireEvent, render, within } from "@testing-library/svelte";
import { expect, test, vi } from "vitest";
import StudyWidget from "./components/StudyWidget.svelte";
import Message from "./components/Message.svelte";
import { store, type Dialog } from "./lib/store.svelte.ts";
import { sliceRadius } from "./lib/study-solid.ts";
import { activityWidget, orderAnswer, REVISE, startOrder, studyWidgetResult } from "../../sage/study-widgets.ts";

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

test("an inline activity moves freely and only Submit sends one answer for grading", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const ask = { id: "q1", method: "editor", title: "Put the stages in order.", ask: true, tool: "act-1" } as Dialog;
  store.dialogs = [ask];
  try {
    const widget = activityWidget("act-1", steps)!;
    const view = render(StudyWidget, { descriptor: widget, ask });
    const first = startOrder(widget)[0]!;
    await fireEvent.click(view.getByRole("button", { name: `Move “${first}” down` }));
    await fireEvent.click(view.getByRole("button", { name: `Move “${first}” up` }));
    await fireEvent.click(view.getByRole("button", { name: `Move “${first}” down` }));
    expect(send).not.toHaveBeenCalled();
    const shown = [...view.container.querySelectorAll(".item")].map(e => e.textContent ?? "");
    expect(shown[1]).toBe(first);
    await fireEvent.click(view.getByRole("button", { name: "Submit order" }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: "extension_ui_response", id: "q1", value: orderAnswer(shown) });
    expect(store.dialogs).toEqual([]);
    expect(store.sent["act-1"]?.text).toBe(orderAnswer(shown)); // shown as the learner's answer in the chat
  } finally { send.mockRestore(); store.dialogs = []; }
});

test("asking for a change answers the waiting activity once; a closed one asks in the chat", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const call = vi.spyOn(store.pi, "call").mockResolvedValue({});
  const ask = { id: "q2", method: "editor", title: "Order", ask: true, tool: "act-2" } as Dialog;
  store.dialogs = [ask]; store.status = { state: "ready" };
  try {
    const view = render(StudyWidget, { descriptor: activityWidget("act-2", steps), ask });
    await fireEvent.click(view.getByRole("button", { name: "Ask for a change" }));
    await fireEvent.input(view.getByRole("textbox", { name: /What should change/ }), { target: { value: "add cytokinesis" } });
    await fireEvent.click(view.getByRole("button", { name: "Send request" }));
    expect(send).toHaveBeenCalledWith({ type: "extension_ui_response", id: "q2", value: `${REVISE}add cytokinesis` });
    await view.rerender({ descriptor: activityWidget("act-2", steps), ask: undefined });
    expect(view.queryByRole("button", { name: "Submit order" })).toBeNull();
    expect(view.getByText(/This activity is closed/)).toBeTruthy();
    await fireEvent.click(view.getByRole("button", { name: "Ask for a change" }));
    await fireEvent.input(view.getByRole("textbox", { name: /What should change/ }), { target: { value: "fewer steps" } });
    await fireEvent.click(view.getByRole("button", { name: "Send request" }));
    await vi.waitFor(() => expect(call).toHaveBeenCalledWith(expect.objectContaining({ type: "prompt", message: 'Change the activity "Steps of mitosis": fewer steps' })));
    expect(send).toHaveBeenCalledTimes(1);
  } finally { send.mockRestore(); call.mockRestore(); store.dialogs = []; store.pending = null; store.starting = false; }
});

test("a failed revision leaves the earlier activity in the same chat", () => {
  const m = { role: "assistant", timestamp: 5, content: [
    { type: "toolCall", id: "v1", name: "activity", arguments: steps },
    { type: "toolCall", id: "v2", name: "activity", arguments: { ...steps, data: { items: ["only one"] } } },
  ] };
  const results = {
    v1: { role: "toolResult", toolCallId: "v1", content: [{ type: "text", text: "Instead of answering, the learner asked to change this activity." }] },
    v2: { role: "toolResult", toolCallId: "v2", content: [{ type: "text", text: "This inline activity was not shown." }] },
  };
  const view = render(Message, { m, results });
  expect(view.getAllByRole("list", { name: "Items to order" })).toHaveLength(1);
  expect(view.getAllByRole("button", { name: /Move “prophase”/ })).toHaveLength(2); // still arrangeable
});
