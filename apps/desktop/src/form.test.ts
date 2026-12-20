// The question form: every widget the tutor can define, answered and sent as one JSON list (apps/sage/forms.ts).
import { expect, test, vi } from "vitest";
import { answerText, typeAnswer } from "./test-editor.ts";
import { render, fireEvent, type RenderResult } from "@testing-library/svelte";
import { tick } from "svelte";
import { store, type Dialog } from "./lib/store.svelte.ts";
import QuestionForm from "./components/QuestionForm.svelte";
import { draftKey, unconfirmedSubmissions } from "./lib/assessment.ts";

/** Review is the only place to submit: open it from the navigator, then submit. */
async function submitAll(form: Pick<RenderResult<any>, "getByRole">) {
  await fireEvent.click(form.getByRole("button", { name: "Review" }));
  await fireEvent.click(form.getByRole("button", { name: /^Submit (all|anyway)$/ }));
}

const questions = [
  { type: "mcq", question: "**Pick one**", options: ["es", "está"] },
  { type: "multi", question: "**Select all**", options: ["origin", "location", "feelings"] },
  { type: "blanks", question: "**Fill in**", text: "Ahora [[ser|estar]] lista; antes [[ ]] tímida." },
  { type: "open", question: "**Explain**" },
];

test("mcq, select-all, fill-in-the-blanks and written answers go back with a confidence each", async () => {
  const sent: any[] = [];
  vi.spyOn(store.pi, "send").mockImplementation(async (m: any) => { sent.push(m); });
  const d = { id: "f1", method: "editor", title: "Sage form\nRound 1", prefill: JSON.stringify({ questions }), ask: true } as any;
  store.dialogs.push(d);
  const form = render(QuestionForm, { d, heading: "Round 1" });
  const { getByText, getByLabelText, getByRole, container } = form;
  // Out of order: the written answer first, then back to the start.
  await fireEvent.click(getByRole("button", { name: "Question 4: Not answered" }));
  await typeAnswer(container.querySelector(".cm-content")!, "Because…");
  await fireEvent.click(getByRole("button", { name: "Question 1: Not answered" }));
  await fireEvent.click(getByRole("radio", { name: /está/ }));
  await fireEvent.click(getByText("Next →"));
  await fireEvent.click(getByRole("checkbox", { name: "location" }));
  await fireEvent.click(getByRole("checkbox", { name: "feelings" }));
  await fireEvent.click(getByText("Next →"));
  await fireEvent.change(getByLabelText("Gap 1"), { target: { value: "estar" } });
  await fireEvent.input(getByLabelText("Gap 2"), { target: { value: "era" } });
  await tick();
  expect(getByText("4 of 4 answered")).toBeTruthy();
  expect(sent).toHaveLength(0); // nothing goes anywhere before the final submission
  await submitAll(form);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(JSON.parse(sent[0].value).answers).toEqual([
    "está\n\n[confidence: 80%]",
    "location\nfeelings\n\n[confidence: 80%]",
    "Ahora «estar» lista; antes «era» tímida.\n\n[confidence: 80%]",
    "Because…\n\n[confidence: 80%]",
  ]);
  vi.restoreAllMocks();
  store.dialogs = [];
});

test("a survey: select several, write your own, long answers; no 'I don't know' and no confidence", async () => {
  const sent: any[] = [];
  vi.spyOn(store.pi, "send").mockImplementation(async (m: any) => { sent.push(m); });
  const survey = [
    { type: "multi", question: "What helps?", options: ["Examples first", "Pictures"], other: true },
    { type: "mcq", question: "Pace?", options: ["Slow", "Fast"], other: true },
    { type: "open", question: "What made studying hard?" },
  ];
  const d = { id: "s1", method: "editor", title: "Sage form\nHow you learn", prefill: JSON.stringify({ questions: survey, survey: true }), ask: true } as any;
  store.dialogs = [d];
  const form = render(QuestionForm, { d, heading: "How you learn" });
  const { getByText, getByRole, getByLabelText, queryByText, queryByRole, container } = form;
  await fireEvent.click(getByRole("checkbox", { name: "Examples first" }));
  await fireEvent.click(getByRole("checkbox", { name: "Pictures" }));
  await typeAnswer(getByLabelText("Your own answer or more detail for question 1"), "short videos");
  expect(queryByRole("slider")).toBeNull();
  await fireEvent.click(getByText("Next →"));
  expect(queryByText("I don't know")).toBeNull();
  await typeAnswer(getByLabelText("Your own answer or more detail for question 2"), "depends on the topic");
  await fireEvent.click(getByText("Next →"));
  await typeAnswer(container.querySelector(".cm-content")!, "Walls of text.");
  await submitAll(form);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(JSON.parse(sent[0].value).answers).toEqual(["Examples first\nPictures\nOther: short videos", "Other: depends on the topic", "Walls of text."]);
  vi.restoreAllMocks();
  store.dialogs = [];
});

test("partial blanks, confidence and edits from review show in text, and nothing is graded early", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const call = vi.spyOn(store.pi, "call").mockResolvedValue({});
  const d = { id: "f2", method: "editor", title: "Sage form\nCheck", prefill: JSON.stringify({ questions }), ask: true } as any;
  store.dialogs = [d];
  try {
    const form = render(QuestionForm, { d, heading: "Check" });
    await fireEvent.click(form.getByRole("button", { name: "Question 3: Not answered" }));
    await fireEvent.change(form.getByLabelText("Gap 1"), { target: { value: "estar" } });
    expect(form.getByRole("button", { name: "Question 3: Partly answered: 1 of 2 gaps" })).toBeTruthy();
    expect(form.getByText("0 of 4 answered")).toBeTruthy(); // a partly filled passage is not counted as answered
    await fireEvent.input(form.getByRole("slider"), { target: { value: "60" } });
    await fireEvent.click(form.getByRole("button", { name: "Question 1: Not answered" }));
    await fireEvent.click(form.getByRole("radio", { name: "es" }));
    await fireEvent.click(form.getByRole("button", { name: "Review" }));
    const review = form.getByRole("heading", { name: "Review your answers" });
    expect(document.activeElement).toBe(review);
    expect(form.getByText("Partly answered: 1 of 2 gaps")).toBeTruthy();
    expect(form.getAllByText("Not answered")).toHaveLength(2);
    expect(form.getByText(/60% sure/)).toBeTruthy();
    // Edit from review: back to that question with its answer, then fix it.
    await fireEvent.click(form.getByRole("button", { name: "Edit question 1" }));
    expect((form.getByRole("radio", { name: "es" }) as HTMLInputElement).checked).toBe(true);
    await fireEvent.click(form.getByRole("radio", { name: /está/ }));
    await fireEvent.click(form.getByRole("button", { name: "Review" }));
    expect(form.getByText(/está · 80% sure/)).toBeTruthy();
    // Incomplete: the first Submit asks to confirm; only the second sends, once.
    await fireEvent.click(form.getByRole("button", { name: "Submit all" }));
    expect(form.getByRole("alert").textContent).toContain("3 not fully answered");
    expect(send).not.toHaveBeenCalled();
    expect(call).not.toHaveBeenCalled();
    await fireEvent.click(form.getByRole("button", { name: "Submit anyway" }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0]![0].value).answers).toEqual([
      "está\n\n[confidence: 80%]", null, "Ahora «estar» lista; antes «…» tímida.\n\n[confidence: 60%]", null,
    ]);
  } finally { send.mockRestore(); call.mockRestore(); store.dialogs = []; }
});

test("Ctrl+Enter moves to the next question, then to Review, and never submits", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const d = { id: "f3", method: "editor", title: "Sage form\nKeys", prefill: JSON.stringify({ questions }), ask: true } as any;
  store.dialogs = [d];
  try {
    const form = render(QuestionForm, { d, heading: "Keys" });
    await fireEvent.click(form.getByRole("radio", { name: /está/ }));
    const at = () => (form.container.contains(document.activeElement) ? document.activeElement! : form.container.querySelector(".form")!);
    for (let i = 0; i < 4; i++) await fireEvent.keyDown(at(), { key: "Enter", ctrlKey: true });
    expect(form.getByRole("heading", { name: "Review your answers" })).toBeTruthy();
    await fireEvent.keyDown(at(), { key: "Enter", ctrlKey: true });
    expect(form.getByRole("heading", { name: "Review your answers" })).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  } finally { send.mockRestore(); store.dialogs = []; }
});

function writtenForm(sessionId: string, attemptId: string, revision = "v1") {
  const d: Dialog = { id: "live", method: "editor", title: "Sage form\nRound", prefill: JSON.stringify({
    questions: [{ type: "open", question: "Explain your reasoning. ".repeat(12) }], assessment: { sessionId, attemptId, revision },
  }) };
  return render(QuestionForm, { d, heading: "Round" });
}

test("only the same assessment revision restores answers and confidence", async () => {
  localStorage.clear();
  const first = writtenForm("session-a", "attempt-a");
  await typeAnswer(first.getByRole("textbox"), "My draft");
  await fireEvent.input(first.getByRole("slider"), { target: { value: "85" } });
  first.unmount();
  for (const args of [["session-b", "attempt-a", "v1"], ["session-a", "attempt-b", "v1"], ["session-a", "attempt-a", "v2"]] as const) {
    const other = writtenForm(args[0], args[1], args[2]);
    expect(answerText(other.getByRole("textbox"))).toBe("");
    other.unmount();
  }
  const restored = writtenForm("session-a", "attempt-a");
  expect(answerText(restored.getByRole("textbox"))).toBe("My draft");
  expect((restored.getByRole("slider") as HTMLInputElement).value).toBe("85");
});

test("unavailable storage is announced without removing editable answers", async () => {
  const save = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage unavailable"); });
  try {
    const form = writtenForm("blocked-storage", "attempt");
    const input = form.getByRole("textbox");
    await typeAnswer(input, "Still here");
    expect(form.getByRole("status").textContent).toContain("cannot save");
    expect(answerText(input)).toBe("Still here");
  } finally { save.mockRestore(); }
});

test("failed transport and fresh RPC input keep the same draft until the tutor confirms", async () => {
  const identity = { sessionId: "retry-session", attemptId: "a", revision: "v1" };
  const prefill = JSON.stringify({ assessment: identity, questions: [{ type: "open", question: "Explain" }] });
  const d: Dialog = { id: "old", method: "input", title: "Sage form\nRound", prefill, ask: true };
  const state = store.state;
  store.state = { sessionId: identity.sessionId };
  store.status = { state: "ready" };
  store.dialogs = [d];
  const send = vi.spyOn(store.pi, "send").mockRejectedValueOnce(new Error("pipe closed")).mockResolvedValue(undefined);
  const call = vi.spyOn(store.pi, "call").mockResolvedValue({});
  const receipt = (status: string) => store.apply({ type: "extension_ui_request", method: "setWidget", widgetKey: "sage-assessment", widgetLines: [JSON.stringify({ ...identity, status })] });
  try {
    const form = render(QuestionForm, { d, heading: "Round" });
    await typeAnswer(form.getByRole("textbox"), "Stay put");
    await submitAll(form);
    expect(form.getByRole("status").textContent).toContain("has not confirmed");
    expect(call).toHaveBeenCalledWith(expect.objectContaining({ message: `/sage-assessment-status ${JSON.stringify(identity)}` }));
    expect(localStorage.getItem(draftKey(identity))).toContain("Stay put");
    expect(unconfirmedSubmissions(identity.sessionId)).toEqual([identity]);
    expect(unconfirmedSubmissions("other-session")).toEqual([]);
    store.apply({ type: "extension_ui_request", id: "fresh", method: "input", title: d.title, placeholder: prefill });
    expect(store.dialogs.map(item => item.id)).toEqual(["fresh"]);
    await form.rerender({ d: store.dialogs[0]! });
    await fireEvent.click(form.getByRole("button", { name: /Question 1/ }));
    expect(answerText(form.getByRole("textbox"))).toBe("Stay put");
    await submitAll(form);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ id: "fresh", value: expect.stringContaining("Stay put") }));
    expect(localStorage.getItem(draftKey(identity))).toContain("Stay put");
    form.unmount(); // original confirmation lost; a status reply arrives after the form is gone
    receipt("recorded");
    expect(localStorage.getItem(draftKey(identity))).toBeNull();
    expect(unconfirmedSubmissions(identity.sessionId)).toEqual([]);
    expect(store.dialogs).toEqual([]);
  } finally { send.mockRestore(); call.mockRestore(); store.state = state; store.dialogs = []; }
});

test("help, two session switches and confirmation keep one attempt's answers and grade it once", async () => {
  localStorage.clear();
  const same = [{ type: "mcq", question: "Which verb shows location?", options: ["ser", "estar"] }, { type: "open", question: "Why?" }];
  const ids = { a: { sessionId: "switch-a", attemptId: "t1", revision: "v1" }, b: { sessionId: "switch-b", attemptId: "t1", revision: "v1" } };
  const dialog = (s: "a" | "b", id: string): Dialog => ({ id, method: "editor", title: "Sage form\nQuiz", ask: true, prefill: JSON.stringify({ questions: same, assessment: ids[s] }) });
  const state = store.state;
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const call = vi.spyOn(store.pi, "call").mockResolvedValue({});
  store.status = { state: "ready" };
  try {
    store.state = { sessionId: "switch-a" };
    let d = dialog("a", "a1"); store.dialogs = [d];
    let form = render(QuestionForm, { d, heading: "Quiz" });
    await fireEvent.click(form.getByRole("radio", { name: /estar/ }));
    await fireEvent.input(form.getByRole("slider"), { target: { value: "90" } });
    // A message typed while the set waits sets it aside (the turn stops, the message goes to Sage); its draft is kept,
    // so going back to the same set later shows the answers again.
    call.mockImplementation(async (c: any) => c.type === "clear_queue" ? { steering: [], followUp: [] } : {});
    await store.send("I'm stuck, can you give me a hint");
    expect(call.mock.calls.map(c => (c[0] as any).type)).toEqual(["clear_queue", "abort", "prompt"]);
    expect(send).not.toHaveBeenCalled();
    expect(localStorage.getItem(draftKey(ids.a))).not.toBeNull();
    store.draft = ""; store.pending = null; store.starting = false;
    for (let cycle = 0; cycle < 2; cycle++) {
      form.unmount();
      store.state = { sessionId: "switch-b" };
      form = render(QuestionForm, { d: dialog("b", `b${cycle}`), heading: "Quiz" });
      expect(form.getAllByRole("radio").some(r => (r as HTMLInputElement).checked)).toBe(false); // the other session's draft never shows
      form.unmount();
      store.state = { sessionId: "switch-a" };
      d = dialog("a", `a${cycle + 2}`); store.dialogs = [d];
      form = render(QuestionForm, { d, heading: "Quiz" });
      expect((form.getByRole("radio", { name: /estar/ }) as HTMLInputElement).checked).toBe(true);
      expect((form.getByRole("slider") as HTMLInputElement).value).toBe("90");
    }
    await submitAll(form);
    await fireEvent.click(form.getByRole("button", { name: /^Submit (all|anyway)$/ })); // a second press while waiting does nothing
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0]![0].value).answers[0]).toBe("estar\n\n[confidence: 90%]");
    store.apply({ type: "extension_ui_request", method: "setWidget", widgetKey: "sage-assessment", widgetLines: [JSON.stringify({ ...ids.a, status: "recorded" })] });
    expect(localStorage.getItem(draftKey(ids.a))).toBeNull();
    expect(unconfirmedSubmissions("switch-a")).toEqual([]);
  } finally { send.mockRestore(); call.mockRestore(); store.state = state; store.dialogs = []; }
});

test("Next puts the focus in the next question's input, and a journal-entry table goes back as a grid", async () => {
  const sent: any[] = [];
  vi.spyOn(store.pi, "send").mockImplementation(async (m: any) => { sent.push(m); });
  const qs = [
    { type: "mcq", question: "**Which principle?**", options: ["Physical controls", "Documentation procedures"] },
    { type: "open", question: "**Prepare the journal entry.**", fields: [{ label: "Entry", type: "table", columns: ["Account", "Debit", "Credit"], rows: [["Cash", "", ""], ["", "", "1,275"]] }] },
  ];
  const d = { id: "f9", method: "editor", title: "Sage form\nEntries", prefill: JSON.stringify({ questions: qs }), ask: true } as any;
  store.dialogs = [d];
  const form = render(QuestionForm, { d, heading: "Entries" });
  await fireEvent.click(form.getByRole("radio", { name: /Physical/ }));
  await fireEvent.click(form.getByText("Next →"));
  await tick();
  expect(document.activeElement).toBe(form.getByLabelText("Debit, row 1")); // the first blank cell, not the question text
  await fireEvent.input(form.getByLabelText("Debit, row 1"), { target: { value: "1,275" } });
  await fireEvent.input(form.getByLabelText("Account, row 2"), { target: { value: "Sales Revenue" } });
  await submitAll(form);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  const entry = JSON.parse(sent[0].value).answers[1];
  expect(entry).toContain("| Account | Debit | Credit |");
  expect(entry).toContain("| Cash | 1,275 |  |");
  expect(entry).toContain("| Sales Revenue |  | 1,275 |");
  vi.restoreAllMocks();
  store.dialogs = [];
});

// "I don't know" is an answer (Sage teaches it); an empty answer is a skip in practice and wrong in a test. A question on
// an earlier topic carries its label, except in a test.
test("practice form: I don't know apart from a skip, the review label, and what an empty answer means", async () => {
  const sent: any[] = [];
  vi.spyOn(store.pi, "send").mockImplementation(async (m: any) => { sent.push(m); });
  store.lesson = { lesson: { nodes: [{ title: "Internal control" }, { title: "Bank reconciliations" }], current: 1 }, due: [], sources: [], home: "" } as any;
  const qs = [{ type: "open", question: "**Explain bonding**", review_node: 1 }, { type: "open", question: "**Explain NSF**" }];
  const d = { id: "f9", method: "editor", title: "Sage form\nPractice", prefill: JSON.stringify({ questions: qs }), ask: true } as any;
  store.dialogs.push(d);
  const form = render(QuestionForm, { d, heading: "Practice" });
  expect(form.getByText("Review · topic 1: Internal control")).toBeTruthy();
  await fireEvent.click(form.getByRole("button", { name: "I don't know" }));
  await fireEvent.click(form.getByRole("button", { name: "Review" }));
  await fireEvent.click(form.getByRole("button", { name: "Submit all" }));
  expect(form.getByRole("alert").textContent).toContain("Unanswered questions are skipped");
  await fireEvent.click(form.getByRole("button", { name: "Submit anyway" }));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  const { IDK } = await import("../../sage/practice.ts");
  expect(JSON.parse(sent[0].value).answers).toEqual([IDK, null]);
  form.unmount();
  // The same form as a test: no label, and empty answers count as wrong.
  const t = { ...d, id: "f10", prefill: JSON.stringify({ questions: qs, test: true }) };
  const exam = render(QuestionForm, { d: t, heading: "Exit check" });
  expect(exam.queryByText(/Review · topic/)).toBeNull();
  await fireEvent.click(exam.getByRole("button", { name: "Review" }));
  await fireEvent.click(exam.getByRole("button", { name: "Submit all" }));
  expect(exam.getByRole("alert").textContent).toContain("Empty answers count as wrong");
  vi.restoreAllMocks();
  store.dialogs = []; store.lesson = null;
});
