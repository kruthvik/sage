import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { readStudyWidget, studyWidgetResult } from "./study-widgets.ts";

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

test("the order activity becomes a bounded widget that is smaller than its legacy page", async () => {
  const { activityWidget, startOrder, orderAnswer } = await import("./study-widgets.ts");
  const { templatePage } = await import("./templates.ts");
  // A representative model-authored payload: the same tool arguments feed both paths.
  const args = { kind: "sequence", title: "Steps of mitosis", question: "Put the stages of mitosis in order.", expected: "prophase, metaphase, anaphase, telophase",
    template: "order", data: { items: ["prophase", "metaphase", "anaphase", "telophase"] } };
  const widget = activityWidget("call-1", args)!;
  expect(widget).toMatchObject({ kind: "order", title: args.title, summary: args.question, items: args.data.items, version: 1, id: "call-1" });
  const html = templatePage("order", args.data, args.title, args.question).length, descriptor = JSON.stringify(widget).length;
  expect(descriptor * 5).toBeLessThan(html);
  expect(startOrder(widget)).not.toEqual(args.data.items);
  expect(startOrder(widget)).toEqual(startOrder(widget)); // the same start order after a reload
  expect([...startOrder(widget)].sort()).toEqual([...args.data.items].sort());
  expect(orderAnswer(["b", "a"])).toBe("1. b\n2. a"); // the legacy page's answer format
  for (const bad of [{ items: ["one"] }, { items: ["a", "a"] }, { items: Array.from({ length: 13 }, (_, i) => `s${i}`) }, {}]) {
    expect(activityWidget("call-1", { ...args, data: bad })).toBeUndefined();
  }
  expect(activityWidget("call-1", { ...args, template: "match" })).toBeUndefined(); // other templates keep their page
  expect(studyWidgetResult("call-1", { kind: "order", title: "t", summary: "s", items: ["a", "b"] }).details.studyWidget).toBeNull(); // demos only
});
