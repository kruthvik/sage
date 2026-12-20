import { render } from "@testing-library/svelte";
import { expect, test } from "vitest";
import Message from "./components/Message.svelte";
import { joinSteps } from "./lib/steps.ts";

const tool = (id: string, name: string, args: object = {}) => ({ type: "toolCall", id, name, arguments: args });
const done = (id: string) => ({ role: "toolResult", toolCallId: id, content: [{ type: "text", text: "ok" }] });

test("wordless tool steps join the reply after them; a reply with words, an error or a stop is never joined", () => {
  const rows = joinSteps([
    { role: "assistant", content: [tool("a", "read", { path: "notes.pdf" })] },
    { role: "assistant", content: [tool("b", "grep")] },
    { role: "assistant", content: [{ type: "text", text: "Here is the idea." }], timestamp: 3 },
    { role: "user", content: "ok" },
    { role: "assistant", content: [tool("c", "read")], stopReason: "aborted" },
    { role: "assistant", content: [{ type: "text", text: "Again." }] },
  ]);
  expect(rows).toHaveLength(4);
  expect((rows[0]!.content as any[]).map(b => b.id ?? b.type)).toEqual(["a", "b", "text"]);
  expect(rows[0]!.timestamp).toBe(3); // the reply's own time, so read-aloud finds it
});

test("two or more plain steps fold into one row; a step with something to show stays on its own", () => {
  const m = { role: "assistant", content: [tool("a", "read", { path: "notes.pdf" }), tool("b", "grep", { query: "accrual" }), tool("c", "web", { query: "x" }), { type: "text", text: "Done." }] };
  const view = render(Message, { m, results: { a: done("a"), b: done("b"), c: done("c") } });
  const summaries = [...view.container.querySelectorAll("details.tool > summary")].map(s => s.textContent?.replace(/\s+/g, " ").trim());
  expect(summaries[0]).toContain("Sage worked: Read a file · Searched files · Read a web page");
  expect(summaries[0]).toContain("3 steps");
  expect(view.container.querySelectorAll(".steplist > details.tool")).toHaveLength(3);
});

test("a step Sage took for the learner shows as a status line, not as their message", () => {
  const view = render(Message, { m: { role: "custom", customType: "sage-action", display: true, content: "long instruction for the tutor", details: { label: "Skipped topic 2: Deferrals" } }, results: {} });
  expect(view.getByRole("status").textContent).toContain("Skipped topic 2: Deferrals");
  expect(view.container.textContent).not.toContain("long instruction");
});
