import { describe, expect, it } from "vitest";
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
