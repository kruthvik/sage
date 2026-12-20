import { describe, expect, it, test } from "vitest";
import { next, positions, prev, visibleAt, type Board } from "./lib/board.ts";

const board: Board = {
  title: "t",
  scenes: [
    { heading: "A", layout: "rows", elements: [{ id: "a", type: "box" }, { id: "b", type: "box" }, { id: "ab", type: "arrow", from: "a", to: "b" }, { id: "c", type: "text" }],
      steps: [{ say: "1", show: ["a"] }, { say: "2", show: ["b"] }, { say: "3", show: [] }] },
    { heading: "B", layout: "flow", elements: [{ id: "x", type: "text" }], steps: [{ say: "4", show: ["x"] }] },
  ],
};

describe("whiteboard helpers", () => {
  it("shows arrows once both ends show, and everything on the last step", () => {
    const s = board.scenes[0]!;
    expect([...visibleAt(s, 0)]).toEqual(["a"]);
    expect(visibleAt(s, 1).has("ab")).toBe(true);
    expect(visibleAt(s, 1).has("c")).toBe(false);
    expect(visibleAt(s, 2).has("c")).toBe(true);
  });
  it("moves across scene boundaries", () => {
    const ps = positions(board);
    expect(ps).toHaveLength(4);
    expect(next(ps, { scene: 0, step: 2 })).toEqual({ scene: 1, step: 0 });
    expect(prev(ps, { scene: 1, step: 0 })).toEqual({ scene: 0, step: 2 });
    expect(prev(ps, ps[0]!)).toBeUndefined();
    expect(next(ps, ps[3]!)).toBeUndefined();
  });
});

test("inline maths renders for single letters and pairs, while prices stay text", async () => {
  const { md } = await import("./lib/md.ts");
  expect(md("hold $y$ fixed at $(1,2)$")).toContain("katex");
  expect(md("hold $y$ fixed").match(/class="katex"/g)?.length).toBe(1);
  expect(md("costs $500 and $200 today")).not.toContain("katex");
  expect(md("| Debit ($) | Credit ($) |")).not.toContain("katex"); // money in a table heading, twice
});

test("whiteboard view plays teaching sections, not an answer about one question", async () => {
  const { teachesSection } = await import("./lib/board.ts");
  const clarify = "The key is that the question presents **two separate issues**.\n\n- The **tuna catch limit** concerns how many tuna are removed. ".repeat(6);
  expect(teachesSection(clarify)).toBe(false);
  expect(teachesSection(`## Commons\n\n${clarify}`)).toBe(true);
});

test("the bundled icon set is a small, offline set of drawable shapes", async () => {
  const { ICONS, ICON_NAMES } = await import("../../sage/board-icons.ts");
  expect(ICON_NAMES.length).toBeGreaterThan(200);
  expect(ICON_NAMES.length).toBeLessThan(400);
  expect(ICON_NAMES).toContain("trees");
  for (const n of ICON_NAMES) expect(ICONS[n]).toMatch(/^<(path|circle|rect|line|polyline|polygon|ellipse)\b/);
});
