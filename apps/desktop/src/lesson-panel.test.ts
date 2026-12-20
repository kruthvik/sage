import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import LessonPanel from "./components/LessonPanel.svelte";
import { store } from "./lib/store.svelte.ts";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test("Generate: each kind says what it is, a fixed-form kind offers no unavailable format, and nothing is typed into the lesson chat", async () => {
  const side = vi.spyOn(store, "sideChat").mockResolvedValue(undefined); // every resource is made in a make tab of the side chat (apps/sage/side-chat.ts /make)
  const send = vi.spyOn(store, "send").mockResolvedValue(undefined);
  const { getByRole } = render(LessonPanel, { section: "resources" });
  const form = getByRole("form", { name: "Generate a study resource" });
  expect(getByRole("radio", { name: "Recall drill" }).getAttribute("aria-describedby")).toBe("about-recall");
  expect(document.getElementById("about-recall")?.textContent).toContain("fix each gap");
  // No format choice: Sage picks the form (2026-12-14); a PDF is a switch.
  expect(() => getByRole("radio", { name: "Interactive" })).toThrow();
  await fireEvent.click(getByRole("checkbox", { name: "Also save a PDF" }));
  await fireEvent.click(getByRole("radio", { name: "Flashcards" }));
  expect(document.body.textContent).toContain("Anki deck (.apkg)");
  await fireEvent.submit(form);
  expect(side).toHaveBeenCalledExactlyOnceWith({ tab: expect.stringMatching(/^chat-/), text: '/make flashcards {"pdf":true}' });
  // From: Custom makes it on exactly what the learner types.
  await fireEvent.click(getByRole("radio", { name: "Cheat sheet" }));
  await fireEvent.click(getByRole("checkbox", { name: "Also save a PDF" }));
  await fireEvent.click(getByRole("radio", { name: "Custom" }));
  await fireEvent.input(getByRole("textbox", { name: "What to cover" }), { target: { value: "ser vs estar {preterite}" } });
  await fireEvent.submit(form);
  expect(side).toHaveBeenLastCalledWith({ tab: expect.stringMatching(/^chat-/), text: expect.stringMatching(/^\/make cheatsheet \{"about":"ser vs estar +preterite","theme":/) });
  await fireEvent.click(getByRole("radio", { name: "Whole lesson" }));
  // Every kind goes the same way: a make tab.
  await fireEvent.click(getByRole("radio", { name: "Recall drill" }));
  await fireEvent.submit(form);
  expect(side).toHaveBeenLastCalledWith({ tab: expect.stringMatching(/^chat-/), text: "/make recall" });
  // A brain dump runs in the lesson, as a host action (a status line), not a typed prompt.
  await fireEvent.click(getByRole("radio", { name: "Brain dump" }));
  await fireEvent.submit(form);
  expect(send).toHaveBeenCalledExactlyOnceWith("/sage-braindump");
  expect(send.mock.calls.some(c => String(c[0]).startsWith("/make"))).toBe(false);
});
