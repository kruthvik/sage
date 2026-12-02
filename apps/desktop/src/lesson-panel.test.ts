import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import LessonPanel from "./components/LessonPanel.svelte";
import { store } from "./lib/store.svelte.ts";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test("Generate does not send an unavailable format and preserves Tutor routing", async () => {
  const helper = vi.spyOn(store, "studio").mockResolvedValue(undefined); // the default maker: a new chat (apps/sage/studio.ts)
  const tutor = vi.spyOn(store, "send").mockResolvedValue(undefined);
  const { getByRole } = render(LessonPanel);
  const interactive = getByRole("radio", { name: "Interactive" }) as HTMLButtonElement;
  await fireEvent.click(interactive);
  await fireEvent.click(getByRole("radio", { name: "Flashcards" }));
  expect(interactive.disabled).toBe(true);
  expect(getByRole("radio", { name: "Page" }).getAttribute("aria-checked")).toBe("true");
  await fireEvent.submit(getByRole("form", { name: "Generate a study resource" }));
  expect(helper).toHaveBeenCalledExactlyOnceWith("flashcards", "Flashcards", "", expect.objectContaining({ interactive: false, pdf: false }));
  await fireEvent.click(getByRole("radio", { name: "Mind map" }));
  await fireEvent.submit(getByRole("form", { name: "Generate a study resource" }));
  expect(tutor).toHaveBeenCalledExactlyOnceWith("/make mindmap  (interactive)");
});
