import { expect, test } from "bun:test";
import { runRole, type RoleModels } from "../src/host.ts";
import { PLANNER_SYSTEM, SCOPE_SYSTEM } from "../src/roles.ts";
import { reduce, initialState, type Effect } from "../../engine/src/index.ts";
import { goal } from "../../eval/src/fixture.ts";
import type { Plan } from "../../core/src/types.ts";
import type { RoleCallInput, RoleCallResult } from "../../pi-adapter/src/runtime.ts";

const M = { provider: "p", model: "m" };
const models: RoleModels = { planner: M, tutor: M, grader: M, generator: M, feynman: M, summarizer: M, researcher: M, checker: M, transcriber: M };
const reply = (text: string): RoleCallResult => ({ text, stopReason: "stop", provider: "p", model: "m", ms: 1, usage: { input: 10, output: 5, costUsd: "unknown" } });
const TOPICS = Array.from({ length: 8 }, (_, i) => `topic ${String.fromCharCode(65 + i)}`);
const node = (id: string, topics: number[]) => ({ id, title: id, topics, prerequisites: [], examWeight: "high", estMinutes: 10, knowledgeConfidence: "high", misconceptionsToProbe: [],
  subskills: [{ id: `${id}.s1`, statement: "can do it", kind: "procedural", selectionRelevant: false }] });

test("a unit with 8 topics and a tight budget still has every topic covered or listed as excluded, and plan.fit shows the excluded ones", async () => {
  const g = goal({ objective: "Cram all eight topics", mode: "cram", timeBudgetMin: 20 });
  let s = reduce(initialState(), { type: "session_created", sessionId: "s", goal: g }, "2026-11-09T10:00:00.000Z", "learner").state;
  const users: Record<string, string> = {};
  const roleCall = async (i: RoleCallInput) => {
    if (i.system === SCOPE_SYSTEM) { users.scope = i.user; return reply(JSON.stringify({ topics: TOPICS })); }
    if (i.system === PLANNER_SYSTEM) { users.plan = i.user; // squeezed by the budget: covers 5, excludes one with a reason, silently drops two
      return reply(JSON.stringify({ nodes: [node("n1", [0, 1, 2]), node("n2", [3, 4, 99])], excluded: [{ topic: 5, reason: "needs a live practical" }] })); }
    throw new Error("unexpected role call");
  };
  const evs = await runRole({ kind: "call_role", role: "planner", purpose: "plan", input: {} }, s, { models, roleCall, researchCall: roleCall }, 1);
  expect(users.scope).not.toContain("timeBudgetMin"); // the scope is listed before the budget is seen
  expect(users.scope).not.toContain("Time cost");
  for (const t of TOPICS) expect(users.plan).toContain(t);

  const proposed = evs.find(e => e.event.type === "plan_proposed")!.event as { type: "plan_proposed"; plan: Plan };
  const step = reduce(s, proposed, "2026-11-09T10:01:00.000Z", "role"); s = step.state;
  const scope = s.plan!.scope!;
  expect(scope.map(t => t.topic)).toEqual(TOPICS);
  for (const t of scope) expect(t.nodeIds.length > 0 !== Boolean(t.excludedReason)).toBe(true); // covered xor excluded
  const fit = (step.effects.find((f: Effect) => f.kind === "plan_fit") as Extract<Effect, { kind: "plan_fit" }>).fit;
  expect(fit.excluded.map(e => e.topic)).toEqual(["topic F", "topic G", "topic H"]);
  expect(fit.excluded[0]!.reason).toBe("needs a live practical");
  for (const e of fit.excluded) expect(fit.text).toContain(e.topic);

  // Merging nodes at plan review keeps every covered topic covered.
  s = reduce(s, { type: "plan_nodes_merged", nodeIds: ["n1", "n2"] }, "2026-11-09T10:02:00.000Z", "learner").state;
  expect(s.plan!.scope!.filter(t => t.nodeIds.length).every(t => t.nodeIds.join() === "n1")).toBe(true);
  expect(s.plan!.scope!.filter(t => t.nodeIds.length)).toHaveLength(5);
});
