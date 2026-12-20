import { fireEvent, render } from "@testing-library/svelte";
import { expect, test, vi } from "vitest";
import LessonGraph from "./components/LessonGraph.svelte";
import { lessonGraph } from "../../sage/graph.ts";

test("the lesson map draws topics and ideas with what needs what, a click on a topic selects it and its panel goes there, and it zooms", async () => {
  const lesson = { current: 1, attempts: [], nodes: [{ title: "Fractions", subtopics: ["add", "multiply"], shortTermAt: "x" }, { title: "Ratios", subtopics: ["simplify"] }, { title: "Rates" }] };
  const graph = lessonGraph(lesson as any), ongo = vi.fn();
  const view = render(LessonGraph, { graph, ongo });
  const topics = view.getAllByRole("button", { name: /^Topic / });
  expect(topics).toHaveLength(3);
  expect(topics[0]!.getAttribute("aria-label")).toContain("Mastered");
  expect(topics[1]!.getAttribute("aria-label")).toContain("current topic");
  expect(view.container.querySelectorAll("line.needs")).toHaveLength(2);
  expect(view.container.querySelectorAll("g.idea")).toHaveLength(3);
  // A click selects: the detail panel says what it is and offers to go there.
  await fireEvent.click(topics[2]!);
  expect(ongo).not.toHaveBeenCalled();
  await fireEvent.click(view.getByRole("button", { name: "Go to this topic" }));
  expect(ongo).toHaveBeenCalledWith(2);
  await fireEvent.keyDown(topics[0]!, { key: "Enter" });
  await fireEvent.click(view.getByRole("button", { name: "Go to this topic" }));
  expect(ongo).toHaveBeenCalledWith(0);
  expect(view.getByRole("button", { name: "Zoom in" })).toBeTruthy();
});
