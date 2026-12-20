// A question set set aside by writing to Sage (lesson.ts parkedSet), the pause after a set's review (pausesForNext), and
// the resource request card (side-chat.ts requestRows) and brief (resources.ts makeTask).
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { branchMessages, parkedSet, pausesForNext } from "./lesson.ts";
import { latestNote } from "./context.ts";
import { parseMake, requestRows } from "./side-chat.ts";
import { makeTask } from "./resources.ts";

const set = { role: "assistant", content: [{ type: "toolCall", id: "s1", name: "question_set", arguments: { title: "Drill round 2", questions: [] } }] };
const aborted = { role: "toolResult", toolCallId: "s1", isError: true, content: [{ type: "text", text: "Operation aborted" }] };
const user = { role: "user", content: "only pronouns please" };

test("a practice set the learner wrote past waits until they go back to it", () => {
  expect(parkedSet([set, aborted, user])?.id).toBe("s1");
  expect(parkedSet([set, aborted])).toBeNull(); // nothing written: the session-switch case (waitingQuestion)
  expect(parkedSet([set, aborted, user, { role: "custom", customType: "sage-reask" }])).toBeNull(); // gone back to it
  expect(parkedSet([set, { ...aborted, isError: false, content: "graded" }, user])).toBeNull(); // answered
  const newSet = { role: "assistant", content: [{ type: "toolCall", id: "s2", name: "question_set", arguments: {} }] };
  expect(parkedSet([set, aborted, user, newSet, { ...aborted, toolCallId: "s2", isError: false, content: "graded" }])).toBeNull(); // replaced
  const quiz = { role: "assistant", content: [{ type: "toolCall", id: "q", name: "quiz", arguments: {} }] };
  expect(parkedSet([quiz, { ...aborted, toolCallId: "q" }, user])).toBeNull(); // a single question is set aside, not kept
  // Branch entries read the same.
  const entries = [set, aborted, user].map(message => ({ type: "message", message }));
  expect(parkedSet(branchMessages([...entries, { type: "custom_message", customType: "sage-reask" }]))).toBeNull();
  expect(parkedSet(branchMessages(entries))?.id).toBe("s1");
});

test("the tutor is told the set waits, and to answer and stop", () => {
  const note = latestNote(undefined, "only pronouns please", "Drill round 2");
  expect(note).toContain('question set "Drill round 2" was open');
  expect(note).toContain("Back to the questions");
  expect(latestNote(undefined, "hi")).toBe("");
});

test("a set's review pauses for Next in every mode, like a single answer", () => {
  expect(pausesForNext({ pause: true })).toBe(true);
  expect(pausesForNext({ verdict: {} })).toBe(true);
  expect(pausesForNext({ set: [] })).toBe(false); // a test's set: the tutor finishes the test at once
  expect(pausesForNext(undefined)).toBe(false);
});

test("a resource request shows as the learner's choices, and the brief carries their own words over the kind's traits", () => {
  const mk = parseMake('/make cheatsheet as a table {"about":"ser vs estar","length":"short","pdf":true}');
  expect(requestRows(mk)).toEqual([["Make", "Cheat sheet"], ["From", "ser vs estar"], ["Length", "Short"], ["PDF", "Yes"], ["Your words", "as a table"]]);
  const study = mkdtempSync(join(tmpdir(), "sage-make-"));
  const brief = makeTask(study, { type: "cheatsheet", focus: "as a table", about: "ser vs estar" });
  expect(brief).toContain('Make: Cheat sheet, on "ser vs estar"');
  expect(brief).toContain('The learner\'s own words: "as a table"');
  expect(brief).toContain("it wins over the kind's traits");
  expect(brief).toContain("Use a document (markdown) or an interactive page (html) instead");
});
