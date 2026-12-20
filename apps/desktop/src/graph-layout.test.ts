import { expect, test } from "vitest";
import { layoutGraph } from "./lib/graph-layout.ts";

test("the concept map layout keeps nodes apart, linked nodes closer, and is the same every time", () => {
  const ids = ["a", "b", "c", "d", "e"], edges = [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "x" }];
  const p = layoutGraph(ids, edges, 300), q = layoutGraph(ids, edges, 300);
  const d = (u: string, v: string) => Math.hypot(p.get(u)!.x - p.get(v)!.x, p.get(u)!.y - p.get(v)!.y);
  for (const u of ids) { expect(Number.isFinite(p.get(u)!.x + p.get(u)!.y)).toBe(true); expect(q.get(u)).toEqual(p.get(u)); }
  for (const u of ids) for (const v of ids) if (u < v) expect(d(u, v)).toBeGreaterThan(20);
  expect(d("a", "b")).toBeLessThan(d("a", "e")); // a linked pair sits closer than an unlinked one
});
