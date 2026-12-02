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
  const { getByLabelText, getByText, getByRole, container } = render(Dock, { d });
  await fireEvent.input(container.querySelector("textarea")!, { target: { value: "x = 4" } });
  await fireEvent.click(getByText(/Scratch work/));
  await fireEvent.input(getByLabelText("Scratch work"), { target: { value: "2x = 8\nx = 8 / 2" } });
  container.querySelector("[data-drop=answer]")!.dispatchEvent(new CustomEvent("sagedrop", { detail: ["C:/work/photo.jpg"] }));
  await tick();
  await fireEvent.click(getByRole("button", { name: /^Submit answer/ }));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].value).toBe("x = 4\n\nScratch work:\n2x = 8\nx = 8 / 2\n\n[attached file: C:/work/photo.jpg]\n\n[confidence: 50%]"); // the slider starts in the middle
  expect(store.sent.t1).toEqual({ text: "x = 4\n\nScratch work:\n2x = 8\nx = 8 / 2", images: [], files: ["C:/work/photo.jpg"] });
  vi.restoreAllMocks();
  store.dialogs = [];
});

test("a held question waits behind Start, then opens with the focus in its answer and a distinct answer action", async () => {
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  store.dialogs = [{ id: "q2", method: "editor", title: "Explain why the sky is blue.", held: true, ask: true, tool: "t2" }];
  const d = store.dialogs[0]!;
  const view = render(Dock, { d });
  expect(view.queryByRole("textbox")).toBeNull(); // the question stays held while the lesson is read
  expect(document.activeElement).not.toBe(view.getByRole("button", { name: "Start question →" })); // a held card never takes the focus
  await fireEvent.click(view.getByRole("button", { name: "Start question →" }));
  await tick(); await Promise.resolve();
  const answer = view.getByRole("textbox", { name: "Explain why the sky is blue." });
  expect(document.activeElement).toBe(answer);
  expect(view.getByText("Question")).toBeTruthy();
  expect(view.getByRole("button", { name: /^Submit answer/ })).toBeTruthy();
  expect(view.getByRole("button", { name: "Attach files" })).toBeTruthy();
  expect(view.getByRole("button", { name: /Scratch work/ })).toBeTruthy();
  expect(view.queryByRole("button", { name: /^Send/ })).toBeNull(); // not the chat's Send
  expect(send).not.toHaveBeenCalled();
  send.mockRestore();
  store.dialogs = [];
});
