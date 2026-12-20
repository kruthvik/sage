// Selected text asks like ChatGPT: a quote above the message box, sent as a normal message (no /ask command).
import { expect, test, vi } from "vitest";
import { render, fireEvent } from "@testing-library/svelte";
import { store } from "./lib/store.svelte.ts";
import Composer from "./components/Composer.svelte";

test("a quoted selection goes first in the message, then clears; Esc removes it", async () => {
  const send = vi.spyOn(store, "send").mockResolvedValue(undefined as never);
  try {
    store.quote = "La vi";
    const view = render(Composer);
    expect(view.getByRole("group", { name: "Asking about" }).textContent).toContain("La vi");
    const box = view.getByRole("textbox", { name: "Message" });
    await fireEvent.input(box, { target: { value: "why la?" } });
    await fireEvent.click(view.getByRole("button", { name: "Send" }));
    expect(send).toHaveBeenCalledWith("> La vi\n\nwhy la?", []);
    expect(store.quote).toBe("");
    store.quote = "Le mandé";
    await fireEvent.keyDown(box, { key: "Escape" });
    expect(store.quote).toBe("");
  } finally { send.mockRestore(); store.quote = ""; store.draft = ""; }
});
