import { expect, test } from "bun:test";
import { latestNote, mayHoldRequest, parseRequests, trimStale, withNote } from "./context.ts";
import { layoutProblem } from "./answer-fields.ts";
import { checkItems, clientItem, optionCue, type FormItem } from "./forms.ts";
import type { Lesson } from "./lesson.ts";

const user = (t: string) => ({ role: "user", content: [{ type: "text", text: t }] });
const read = (n: number) => ({ role: "toolResult", toolName: "read", content: [{ type: "text", text: `page ${n} `.repeat(200) }] });
const lesson = (over: Partial<Lesson> = {}): Lesson => ({ topic: "t", why: "", level: "", minutes: "", files: [], longTerm: false, current: 0, attempts: [],
  nodes: [{ title: "Cash controls", done: false } as Lesson["nodes"][number]], ...over });

test("old source reads become stubs; recent ones and the transcript stay whole", () => {
  const msgs = Array.from({ length: 12 }, (_, i) => [user(`q${i}`), read(i)]).flat();
  const out = trimStale(msgs);
  const stubbed = out.filter(m => m.role === "toolResult" && JSON.stringify(m.content).includes("left out to keep your context focused"));
  expect(stubbed.length).toBe(6); // cut at the 6th learner turn: 12 turns - 4 kept, rounded down to a step of 6
  expect(out.at(-1)).toBe(msgs.at(-1)); // the latest read is untouched
  expect(JSON.stringify(msgs[1])).not.toContain("left out"); // a copy: the saved messages never change
  // Few turns: nothing is cut.
  expect(trimStale(msgs.slice(0, 8))).toEqual(msgs.slice(0, 8));
});

test("standing requests and a bare continue ride on the latest learner message", () => {
  const l = lesson({ requests: ["Base practice on my Wiley screenshots, not the book"] });
  const out = withNote([user("first"), { role: "assistant", content: [] }, user("continue")], l);
  const last = JSON.stringify(out.at(-1));
  expect(last).toContain("Wiley screenshots");
  expect(last).toContain("go on with the LESSON"); // node not taught yet
  expect(JSON.stringify(out[0])).not.toContain("host_note");
  expect(latestNote({ ...l, nodes: [{ ...l.nodes[0]!, taughtAt: "x" }] }, "continue")).toContain("next activity");
  expect(latestNote(lesson(), "what is a voucher?")).toBe("");
});

test("the requests helper's reply is read safely, and only real learner words go to it", () => {
  expect(parseRequests('Sure: {"list": ["Keep lessons thorough", "  Make activities faster  "]}')).toEqual(["Keep lessons thorough", "Make activities faster"]);
  expect(parseRequests("no json")).toBeUndefined();
  expect(parseRequests('{"list": [1]}')).toBeUndefined();
  expect(mayHoldRequest("continue", "rpc")).toBe(false);
  expect(mayHoldRequest("/sage-state", "rpc")).toBe(false);
  expect(mayHoldRequest("give me questions from the sources, not the book", "rpc")).toBe(true);
  expect(mayHoldRequest("Practice session. Due reviews first.", "extension")).toBe(false);
  expect(mayHoldRequest('The learner wants to change the plan: "make the questions highly conceptual". Call set_plan.', "extension")).toBe(true);
});

test("a journal entry or reconciliation must be asked as a table", () => {
  expect(layoutProblem("**Prepare the journal entry** to record the cash shortage.")).toContain("table field");
  expect(layoutProblem("A clerk counts $1,282.\n\n**Record the entry** for the overage in the journal entries.")).toContain("table field");
  expect(layoutProblem("Explain why the company must record a journal entry for the NSF check.")).toBe("");
  expect(layoutProblem("**Prepare the bank reconciliation.**", [{ label: "Reconciliation", type: "table", columns: ["Item", "Amount"], rows: [["", ""]] }])).toBe("");
  const asked: FormItem = { type: "open", kind: "apply", question: "**Prepare the journal entry** for the deposit." };
  expect(checkItems([asked])).toContain("Question 1");
  const table = { ...asked, fields: [{ label: "Entry", type: "table" as const, columns: ["Account", "Debit", "Credit"], rows: [["", "", ""], ["", "", ""]] }] };
  expect(checkItems([table])).toBe("");
  expect((clientItem(table) as { fields?: unknown[] }).fields).toHaveLength(1); // the app draws the table
  expect(checkItems([{ ...table, fields: [{ ...table.fields[0]!, rows: [["", ""]] }] }])).toContain("cannot be drawn");
});

test("a multiple-choice key that gives itself away is caught", () => {
  // From the 2026-12-07 accounting cram: the only hedged option among absolutes.
  expect(optionCue(["It did not meet that flagging condition, but it could still be improper.", "It was authorized because the program did not flag it.",
    "It was independently audited and found correct.", "It must be fraudulent because automated controls are unreliable."], 0)).toBe("");
  expect(optionCue(["The expected benefit of a control should justify its cost.", "A control should be adopted only if it eliminates all losses.",
    "Every control must cost less than the loss from one fraudulent transaction.", "A company with controls does not need to assess risk."], 0)).toContain("absolutes");
  expect(optionCue(["Monitoring", "Risk assessment", "Control environment", "Control activities"], 0)).toBe(""); // terms are fine
  expect(optionCue(["Separate custody of checks from recording receipts, and compare deposits to records daily", "Hire more staff", "Buy a safe", "Use pens"], 0)).toContain("longer");
  expect(optionCue(["a", "b"], [0])).toBe(""); // select-all: left to the checker
});

test("a number of questions the learner asks for goes with their message as a count to meet", async () => {
  const { askedCount, latestNote } = await import("./context.ts");
  expect(askedCount("so why is it that I asked you for 25 questions")).toBe(25);
  expect(askedCount("give me ten more practice questions please")).toBe(10);
  expect(askedCount("make 40 exam-style problems")).toBe(40);
  expect(askedCount("one question about 2025 questions")).toBe(undefined); // a year is not a count
  expect(askedCount("explain question 3")).toBe(undefined);
  expect(latestNote(undefined, "give me 25 questions")).toContain("give exactly 25");
});
