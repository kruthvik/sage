import { render } from "@testing-library/svelte";
import { afterEach, expect, test } from "vitest";
import Chat from "./components/Chat.svelte";
import { store } from "./lib/store.svelte.ts";

const call = (id: string, name: string, args: object) => ({ role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }] });
const result = (id: string, name: string, details: object) => ({ role: "toolResult", toolCallId: id, toolName: name, content: [{ type: "text", text: "ok" }], details });
Element.prototype.scrollTo ??= function () {} as any; // jsdom has no scrolling
afterEach(() => { store.messages = []; store.loaded = false; });

test("the Next bar sits in the chat under the reply; a self-paced section shows a reading divider with Start", () => {
  store.loaded = true; store.busy = false; store.live = null; store.pending = null; store.dialogs = [];
  store.messages = [call("q1", "ask_question", { question: "Why?" }), result("q1", "ask_question", { verdict: { label: "correct", score: 90 } })] as any;
  const view = render(Chat);
  const bar = view.getByRole("group", { name: "Before the next question" });
  expect(bar.closest(".scroll")).not.toBeNull(); // inside the chat, not above the message box
  view.unmount();
  store.messages = [call("r1", "read_section", { section: "8.2 Valuing Accounts Receivable" }), result("r1", "read_section", { pause: true, reading: "8.2 Valuing Accounts Receivable" })] as any;
  const reading = render(Chat);
  const divider = reading.getByRole("group", { name: "Reading a section" });
  expect(divider.textContent).toContain("8.2 Valuing Accounts Receivable");
  expect(reading.getByRole("button", { name: "Start the questions →" })).toBeTruthy();
});
