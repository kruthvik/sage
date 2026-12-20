import { fireEvent, render } from "@testing-library/svelte";
import { expect, test, vi } from "vitest";
import { store, type Dialog } from "./lib/store.svelte.ts";
import QuestionCard from "./components/QuestionCard.svelte";

// 2026-12-07: questions with several choice inputs could not be sent.
test("a question with two choice inputs sends both picks", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const ask = { id: "q9", method: "editor", title: "Adjustments", ask: true, tool: "chk-9" } as Dialog;
  store.dialogs = [ask];
  const spec = { question: "**Identify the book-side adjustment for each item.**", fields: [
    { label: "Electronic collection of $400", type: "choice", options: ["Add $400", "Subtract $400", "No adjustment"] },
    { label: "Returned NSF check of $150", type: "choice", options: ["Add $150", "Subtract $150", "No adjustment"] },
  ] };
  try {
    const view = render(QuestionCard, { d: ask, spec, tool: "lesson_check" });
    await fireEvent.click(view.getByRole("radio", { name: "Add $400" }));
    await fireEvent.click(view.getByRole("radio", { name: "Subtract $150" }));
    expect(view.getByText("2 of 2 answered")).toBeTruthy();
    await fireEvent.click(view.getByRole("button", { name: /Submit answer/ }));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const value = (send.mock.calls[0]![0] as { value: string }).value;
    expect(value).toContain("Add $400");
    expect(value).toContain("Subtract $150");
  } finally { send.mockRestore(); store.dialogs = []; }
});

// "I don't know" is an answer (Sage teaches it, then asks again); Skip is not (Sage moves on and never asks it again).
test("I don't know sends its own answer, apart from Skip", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const ask = { id: "q10", method: "editor", title: "Why", ask: true, tool: "chk-10" } as Dialog;
  store.dialogs = [ask];
  try {
    const { IDK } = await import("../../sage/practice.ts");
    const view = render(QuestionCard, { d: ask, spec: { question: "Why is a credit to revenue an increase?" }, tool: "ask_question" });
    await fireEvent.click(view.getByRole("button", { name: "I don't know" }));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect((send.mock.calls[0]![0] as { value: string }).value).toBe(IDK);
  } finally { send.mockRestore(); store.dialogs = []; }
});
