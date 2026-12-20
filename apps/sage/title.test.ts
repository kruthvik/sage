import { expect, test } from "bun:test";
import { cleanTitle, openingText } from "./title.ts";

test("a lesson chat that starts with the hidden lesson message and a tool call still gets an opening to name", () => {
  const branch = [
    { type: "custom_message", content: 'New lesson.\nLesson "DOP, IOP in Spanish": no plan yet.' },
    { type: "message", message: { role: "assistant", content: [{ type: "toolCall", name: "bash" }] } },
    { type: "message", message: { role: "toolResult", content: [{ type: "text", text: "ls output" }] } },
  ];
  expect(openingText(branch)).toBe(""); // no text reply yet
  branch.push({ type: "message", message: { role: "assistant", content: [{ type: "text", text: "Here is the plan for direct object pronouns." }] } });
  const t = openingText(branch);
  expect(t).toContain("DOP, IOP in Spanish");
  expect(t).toContain("Sage: Here is the plan");
  expect(t).not.toContain("ls output");
});

test("cleanTitle keeps one short line", () => {
  expect(cleanTitle('Title: "Spanish Object Pronouns".')).toBe("Spanish Object Pronouns");
});
