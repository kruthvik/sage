import { expect, test } from "bun:test";
import { cleanLinks, lessonGraph, marginals, topicEstimates, validConcepts, weakPrerequisite } from "./graph.ts";
import type { Attempt, Node } from "./mastery.ts";

const at = (node: number, score: number, concepts?: string[]): Attempt => ({ id: Math.random().toString(36).slice(2), node, activity: "apply", question: "q", answer: "a", at: "", score, ...(concepts ? { concepts } : {}) });
const lesson = (nodes: Node[], attempts: Attempt[] = [], current = 0) => ({ nodes, attempts, current });

test("one answer moves what it depends on, softly, and the joint never counts an answer twice", () => {
  const prior = marginals(2, [[0, 1]], []);
  expect(prior[0]).toBeCloseTo(.606061, 5); // a "needs" edge alone already makes the prerequisite likelier
  expect(marginals(2, [[0, 1]], [{ vars: [1], correct: true }])[0]).toBeCloseTo(.700637, 5);
  expect(marginals(2, [[0, 1]], [{ vars: [1], correct: false }])[0]).toBeCloseTo(.520231, 5);
  // Without the edge, an answer on one says nothing about the other.
  expect(marginals(2, [], [{ vars: [1], correct: true }])[0]).toBeCloseTo(.5, 9);
  // An answer that needs both ideas is one piece of evidence, not one per idea.
  const both = marginals(2, [], [{ vars: [0, 1], correct: false }]);
  expect(both[0]).toBeLessThan(.5); expect(both[0]).toBeGreaterThan(marginals(1, [], [{ vars: [0], correct: false }])[0]!);
  expect(() => marginals(13, [], [])).toThrow();
});

test("links are checked: unknown ids, self-links, duplicates and cycles are dropped", () => {
  const l = lesson([{ title: "A", subtopics: ["a1", "a2"] }, { title: "B", subtopics: ["b1", "b2"] }]);
  expect(validConcepts(l, ["1.2", "2.3", "3", "2", 7])).toEqual(["1.2", "2"]);
  expect(cleanLinks(l, [{ from: "1.1", to: "2.1", kind: "needs" }, { from: "2.1", to: "1.1", kind: "needs" }, { from: "1.1", to: "1.1", kind: "needs" },
    { from: "1.1", to: "2.1", kind: "needs" }, { from: "1.2", to: "9.9", kind: "needs" }, { from: "1.2", to: "2.2", kind: "related" }]))
    .toEqual([{ from: "1.1", to: "2.1", kind: "needs" }, { from: "1.2", to: "2.2", kind: "related" }]);
});

test("the map: topics, ideas and links, with estimates that follow the answers and a shaky prerequisite flagged", () => {
  const nodes: Node[] = [{ title: "Fractions", subtopics: ["add", "multiply"], shortTermAt: "x" }, { title: "Ratios", subtopics: ["simplify", "scale"] }, { title: "Rates", needs: [2] }];
  // Fractions was mastered by the rules, but its last answers went wrong: the estimate drops and Ratios should check it.
  const l = { ...lesson(nodes, [at(0, 90), at(0, 30), at(0, 20), at(0, 10), at(1, 90, ["2.1"])], 1), links: [{ from: "2.1", to: "2.2", kind: "needs" as const }] };
  const t = topicEstimates(l);
  expect(t.p[0]).toBeLessThan(.6);
  expect(t.ready[0]).toBe(1); // nothing before it
  expect(weakPrerequisite(l, 1)).toBe("1");
  expect(weakPrerequisite(l, 2)).toBeUndefined(); // Rates needs Ratios, which has no shaky evidence
  const g = lessonGraph(l);
  expect(g.nodes.map(n => n.id)).toEqual(["1", "1.1", "1.2", "2", "2.1", "2.2", "3"]);
  expect(g.nodes.find(n => n.id === "1")!.state).toBe("mastered"); // progress still follows the tutor's rules
  expect(g.nodes.find(n => n.id === "2.1")!.state).toBe("learning");
  expect(g.nodes.find(n => n.id === "2.1")!.p).toBeGreaterThan(g.nodes.find(n => n.id === "2.2")!.p);
  expect(g.links).toContainEqual({ from: "1", to: "2", kind: "needs" });
  expect(g.links).toContainEqual({ from: "2", to: "3", kind: "needs" });
  expect(g.links).toContainEqual({ from: "2", to: "2.1", kind: "part" });
  expect(g.links).toContainEqual({ from: "2.1", to: "2.2", kind: "needs" });
  expect(g.next).toBe("1");
});
