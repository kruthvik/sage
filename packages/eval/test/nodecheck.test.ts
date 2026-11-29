// Owner 2026-11-11: a failed node check retests only the failed subskills (option 1), with three guards:
// (a) a failed subskill goes back to the node loop before it is checked again, (b) retry items come from new families,
// (c) checks draw at the level the gate required, and the gate requires a pass at that level.
import { expect, test } from "bun:test";
import { bank, plan, runSession, type Persona } from "../src/fixture.ts";
import { checkLevel, gate } from "../../engine/src/evidence.ts";
import { passed } from "../../engine/src/items.ts";
import type { Attempt, Item, Plan } from "../../core/src/types.ts";

const twoSub: Plan = { ...plan, nodes: plan.nodes.map(n => n.id !== "n1" ? n : { ...n, subskills: [
  { id: "s1", nodeId: "n1", statement: "Differentiate x^n", kind: "procedural", selectionRelevant: false, requiredDimensions: [] },
  { id: "s1b", nodeId: "n1", statement: "Differentiate a constant times x^n", kind: "procedural", selectionRelevant: false, requiredDimensions: [] },
] }) };
// Practice tops out at difficulty 3, so 3 is the check level. Extra assessment items: two fresh families at the check level,
// and a cosmetic twin of a4 (numbers swapped) that intake aliases into a4's family.
const levelBank: typeof bank = (n, sub) => {
  const a1 = bank(n, sub).find(i => i.id.endsWith("-a1"))!;
  const extra = (id: string, fam: string, stem: string, difficulty: Item["difficulty"]): Item => ({ ...a1, id: `${sub}-${id}`, familyId: `${sub}-${fam}`, stem, difficulty });
  return [...bank(n, sub),
    extra("a4", "famx4", `Level three: find the gradient value at input 7 for the ${sub} check function`, 3),
    extra("a5", "famx5", `Level three: a different task, the slope of the ${sub} tangent line where the input is 2`, 3),
    extra("a4v", "famcos", `Level three: find the gradient value at input 9 for the ${sub} check function`, 3)];
};
const correct = (i: Item) => ({ input: { kind: "text" as const, text: i.key?.kind === "numeric" ? String(i.key.value) : "Bring the exponent down and reduce it by one, because of the limit definition." }, quality: "good" as const });

function failOneS1bCheckItem() {
  let failedId: string | undefined;
  const persona: Persona = i => {
    if (!failedId && i.partition === "assessment" && i.subskillIds.includes("s1b")) { failedId = i.id; return { input: { kind: "text", text: "-1" } }; }
    return correct(i);
  };
  const r = runSession(persona, { plan: twoSub, bank: levelBank, maxSteps: 1500 });
  const s = r.state, item = (a: Attempt) => s.items.get(a.itemId)!;
  const failIdx = s.attempts.findIndex(a => a.itemId === failedId);
  const checks = s.attempts.map((a, i) => ({ a, i })).filter(({ a }) => a.check === "node_check" && item(a).nodeId === "n1");
  const n2Start = s.attempts.findIndex(a => item(a).nodeId === "n2"); // n2's check reuses n1 items as its earlier-node share
  const firstEnd = s.attempts.findIndex((a, i) => i > failIdx && !a.check); // the rest of the first check runs on after the failure
  const retry = checks.filter(({ i }) => i > firstEnd && i < n2Start).map(({ a }) => a);
  return { r, s, item, failIdx, firstCheck: checks.filter(({ i }) => i < firstEnd).map(({ a }) => a), retry };
}

test("option 1: after a failed check only the failed subskill is retested, and the node passes on that retest", () => {
  const { r, s, item, failIdx, retry } = failOneS1bCheckItem();
  expect(r.errors).toEqual([]);
  expect(failIdx).toBeGreaterThanOrEqual(0);
  expect(retry.length).toBe(1);
  expect(item(retry[0]!).subskillIds).toEqual(["s1b"]);
  expect(s.plan!.nodes.find(n => n.id === "n1")!.status).toBe("passed");
});

test("guard a: a failed subskill needs a fresh independent practice pass before it is checked again", () => {
  const { s, item, failIdx, retry } = failOneS1bCheckItem();
  const retryIdx = s.attempts.indexOf(retry[0]!);
  const between = s.attempts.slice(failIdx + 1, retryIdx);
  expect(between.some(a => !a.check && !a.isRepair && a.independent && passed(a.grade) && item(a).subskillIds.includes("s1b"))).toBe(true);
});

test("guard b: a retry item comes from a family the subskill was never shown, never a cosmetic twin", () => {
  const { s, item, retry } = failOneS1bCheckItem();
  expect(s.items.get("s1b-a4v")!.familyId).toBe(s.items.get("s1b-a4")!.familyId); // intake aliased the twin
  const retryAt = s.deliveredAt.get(retry[0]!.itemId)!;
  const shownBefore = new Set([...s.deliveredAt].filter(([id, at]) => at < retryAt && s.items.get(id)!.subskillIds.includes("s1b")).map(([id]) => s.items.get(id)!.familyId));
  expect(shownBefore.has(s.items.get("s1b-a4")!.familyId)).toBe(true); // the failed item's family (and its twin's) was shown
  expect(shownBefore.has(item(retry[0]!).familyId)).toBe(false);
});

test("guard c: checks draw at the check level, not the hardest unseen item", () => {
  const { s, item, firstCheck } = failOneS1bCheckItem();
  expect(checkLevel("s1", s.items)).toBe(3);
  expect(item(firstCheck[0]!).difficulty).toBe(3);
  expect(firstCheck.some(a => item(a).difficulty === 5)).toBe(false); // a1 (difficulty 5) used to be picked first
});

test("guard c: when no unseen practice item is left at the check level, the generator is asked for some, once per gap", () => {
  // One practice item at difficulty 4 sets the level; the learner fails it, so nothing unseen at level 4 is left.
  const oneHard: typeof bank = (n, sub) => bank(n, sub).map(i => i.id === `${sub}-p3` ? { ...i, difficulty: 4 as const } : i);
  const persona: Persona = i => i.id.endsWith("-p3") ? { input: { kind: "text", text: "-1" } } : correct(i);
  const r = runSession(persona, { bank: oneHard, maxSteps: 400 });
  const asks = r.effects.filter(f => f.kind === "call_role" && f.role === "generator" && f.purpose === "replace" && (f.input as { difficulty?: number }).difficulty === 4);
  expect(asks.length).toBe(1); // the fixture's generator never answers, so the same gap isn't asked again
  expect((asks[0] as unknown as { input: { subskillIds: string[]; partition: string } }).input).toMatchObject({ subskillIds: ["s1"], partition: "practice" });
});

test("guard c: the gate requires an independent pass at the check level (top practice difficulty; assessment items don't set it)", () => {
  const sub = twoSub.nodes[0]!.subskills[0]!;
  const it = (id: string, difficulty: Item["difficulty"], partition: Item["partition"] = "practice"): Item =>
    ({ id, nodeId: "n1", subskillIds: ["s1"], activityType: "apply_problem", difficulty, partition, familyId: `f-${id}`, evidences: ["execution"], stem: id, key: { kind: "numeric", value: 1, tolerance: 0 } });
  const items = new Map([it("easy", 2), it("hard", 4), it("exam", 5, "assessment")].map(i => [i.id, i]));
  const pass = (itemId: string, n: number): Attempt => ({ id: `a${n}`, itemId, responseEventId: `r${n}`, response: "1", at: `2026-11-07T09:0${n}:00Z`, assistance: [], independent: true, isRepair: false, cueLevel: 0, latencyMs: 1000,
    grade: { score0to100: 100, criterionEvidence: [], flaws: [], dimensionsObserved: ["execution"], feedback: "Correct.", grader: "deterministic" } });
  const v = (attempts: Attempt[]) => ({ items, attempts, hypotheses: new Map(), deliveredAt: new Map() });
  expect(checkLevel("s1", items)).toBe(4);
  expect(gate(sub, "cram", "normal", v([pass("easy", 1)])).missing).toContain("level:4");
  expect(gate(sub, "cram", "normal", v([pass("easy", 1), pass("hard", 2)])).missing).not.toContain("level:4");
});
