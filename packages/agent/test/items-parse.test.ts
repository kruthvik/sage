import { expect, test } from "bun:test";
import { parseItems } from "../src/roles.ts";

// Regression: ww1/aid evals stored object-shaped rubric criteria as "[object Object]", and the grader scored them 0.
test("rubric criteria given as objects keep their text", () => {
  const reply = JSON.stringify({ items: [{ id: "q1", subskillIds: ["s1"], activityType: "explain_why", difficulty: 2, partition: "practice", familyId: "f1",
    evidences: ["explanation"], stem: "Why did the alliance system turn a local crisis into a general war?",
    rubric: [{ criterion: "Names the alliance obligations that pulled in other powers", points: 1 }, "Links mobilisation timetables to escalation"],
    key: { kind: "reference", text: "model answer" } }] });
  const [item] = parseItems(reply, "n1", "g1");
  expect(item!.rubric).toEqual(["Names the alliance obligations that pulled in other powers", "Links mobilisation timetables to escalation"]);});
