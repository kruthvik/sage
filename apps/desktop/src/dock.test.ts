// The answer card sends everything as one answer: text, scratch work, attached files and images.
import { expect, test, vi } from "vitest";
import { render, fireEvent } from "@testing-library/svelte";
import { tick } from "svelte";
import { store } from "./lib/store.svelte.ts";
import Dock from "./components/Dock.svelte";

test("answer card: text, scratch work and dropped files go in one answer, and the chat keeps it", async () => {
  const sent: any[] = [];
  vi.spyOn(store.pi, "send").mockImplementation(async (m: any) => { sent.push(m); });
  store.dialogs.push({ id: "q1", method: "editor", title: "What is 2x = 8?", held: false, ask: true, tool: "t1" } as any);
  const d = store.dialogs.at(-1)!;
  const { getByLabelText, getByText, container } = render(Dock, { d });
  await fireEvent.input(container.querySelector("textarea")!, { target: { value: "x = 4" } });
  await fireEvent.click(getByText(/Scratch work/));
  await fireEvent.input(getByLabelText("Scratch work"), { target: { value: "2x = 8\nx = 8 / 2" } });
  container.querySelector("[data-drop=answer]")!.dispatchEvent(new CustomEvent("sagedrop", { detail: ["C:/work/photo.jpg"] }));
  await tick();
  await fireEvent.click(getByText(/^Send/));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].value).toBe("x = 4\n\nScratch work:\n2x = 8\nx = 8 / 2\n\n[attached file: C:/work/photo.jpg]");
  expect(store.sent.t1).toEqual({ text: "x = 4\n\nScratch work:\n2x = 8\nx = 8 / 2", images: [], files: ["C:/work/photo.jpg"] });
});
