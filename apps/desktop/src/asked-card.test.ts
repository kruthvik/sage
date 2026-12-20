import { render } from "@testing-library/svelte";
import { expect, test } from "vitest";
import Message from "./components/Message.svelte";

const call = (id: string, name: string, args: object) => ({ role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }] });
const result = (id: string, text: string, details?: object, isError = false) => ({ role: "toolResult", toolCallId: id, content: [{ type: "text", text }], details, isError });

test("an answered question is one card: question, your answer (a ledger table, money kept), and how it went; no chat bubble", () => {
  const answer = "1. Ledger postings: \n\n| Account | Debit ($) | Credit ($) |\n| --- | --- | --- |\n| Inventory | 90 |  |\n| Cash |  | 90 |\n\n[confidence: 80%]";
  const view = render(Message, { m: call("c1", "lesson_check", { question: "**Complete the ledger postings.**", expected: "Dr Inventory, Cr Cash" }),
    results: { c1: result("c1", `Learner's answer: "${answer}"\nIndependent check: FOLLOWED: right sides.`, { check: { followed: true, reason: "right sides", answer } }) } });
  const card = view.getByRole("group", { name: "Check: Following" });
  expect(card.textContent).toContain("Complete the ledger postings.");
  expect(card.textContent).toContain("Your answer · 80% sure");
  expect([...card.querySelectorAll("th")].map(th => th.textContent)).toEqual(["Account", "Debit ($)", "Credit ($)"]);
  expect(card.querySelector(".katex")).toBeNull();
  expect(view.container.querySelector(".user.answer")).toBeNull();
  expect(view.container.querySelector("details.tool")).toBeNull(); // the card says what it is
});

test("a question the learner wrote past is set aside, not graded", () => {
  const view = render(Message, { m: call("c2", "ask_question", { question: "Why debit inventory?" }), results: { c2: result("c2", "Operation aborted", undefined, true) } });
  expect(view.getByRole("group", { name: "Question: Set aside" }).textContent).not.toContain("Your answer");
});

test("from the moment the answer is sent, it shows in the card (checking), never as a chat bubble", async () => {
  const { store } = await import("./lib/store.svelte.ts");
  store.sent["c3"] = { text: "Dr Inventory 90, Cr Cash 90", images: [], files: [] };
  store.busy = true;
  try {
    const view = render(Message, { m: call("c3", "lesson_check", { question: "Post the purchase.", expected: "x" }), results: {} });
    expect(view.getByRole("group", { name: "Check: Checking…" }).textContent).toContain("Dr Inventory 90, Cr Cash 90");
    expect(view.container.querySelector(".user.answer")).toBeNull();
    expect(view.container.querySelector("details.key")).toBeNull(); // the key waits for the result
  } finally { delete store.sent["c3"]; store.busy = false; }
});

test("an answer with no result after Sage stopped is not left on Checking… for ever", async () => {
  const { store } = await import("./lib/store.svelte.ts");
  store.sent["c4"] = { text: "Dr Inventory 90", images: [], files: [] };
  try {
    const view = render(Message, { m: call("c4", "lesson_check", { question: "Post the purchase.", expected: "x" }), results: {} });
    expect(view.getByRole("group", { name: "Check: Not checked: Sage stopped" })).toBeTruthy();
  } finally { delete store.sent["c4"]; }
});

test("a failed or sent-back step says what happened in plain words; a redrafted set never lists its questions", () => {
  const aborted = render(Message, { m: call("f1", "question_set", { title: "Wiley Group 1", questions: [{ question: "Record the sale" }] }), results: { f1: result("f1", "Operation aborted", undefined, true) } });
  expect(aborted.container.querySelector("summary")?.textContent).toContain("Set aside when you wrote to Sage.");
  const sentBack = render(Message, { m: call("f2", "question_set", { title: "Draft", questions: [{ question: "Secret draft question" }] }), results: { f2: result("f2", "Not shown to the learner: an independent check found problems.") } });
  expect(sentBack.container.textContent).toContain("Redrafted a question set");
  expect(sentBack.container.textContent).toContain("checker found a problem");
  expect(sentBack.container.textContent).not.toContain("Secret draft question");
  const broke = render(Message, { m: call("f3", "web", { url: "https://x.example" }), results: { f3: result("f3", "fetch failed: ECONNRESET\nstack…", undefined, true) } });
  expect(broke.container.querySelector("summary")?.textContent).toContain("It did not work: fetch failed: ECONNRESET");
});
