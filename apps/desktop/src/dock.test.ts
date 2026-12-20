// The answer card sends everything as one answer: text, scratch work, attached files and images.
import { expect, test, vi } from "vitest";
import { answerText, typeAnswer } from "./test-editor.ts";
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
  await typeAnswer(container.querySelector(".cm-content")!, "x = 4");
  await fireEvent.click(getByText(/Show work/));
  await fireEvent.input(getByLabelText("Your work"), { target: { value: "2x = 8\nx = 8 / 2" } });
  container.querySelector("[data-drop=answer]")!.dispatchEvent(new CustomEvent("sagedrop", { detail: ["C:/work/photo.jpg"] }));
  await tick();
  await fireEvent.click(getByRole("button", { name: /^Submit answer/ }));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].value).toBe("x = 4\n\nWork:\n2x = 8\nx = 8 / 2\n\n[attached file: C:/work/photo.jpg]\n\n[confidence: 80%]"); // untouched confidence is 80 %
  expect(store.sent.t1).toEqual({ text: "x = 4\n\nWork:\n2x = 8\nx = 8 / 2", images: [], files: ["C:/work/photo.jpg"] });
  vi.restoreAllMocks();
  store.dialogs = [];
});

test("answer image previews release on remove and unmount but stay valid after sending", async () => {
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValueOnce("blob:removed").mockReturnValueOnce("blob:sent").mockReturnValueOnce("blob:abandoned");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  const d = { id: "img", method: "editor", title: "Attach your work", held: false, ask: true, tool: "img-tool" } as const;
  const file = new File(["example"], "work.png", { type: "image/png" });
  const paste = (el: Element) => fireEvent.paste(el, { clipboardData: { items: [{ type: file.type, getAsFile: () => file }] } });
  try {
    const first = render(Dock, { d });
    await paste(first.getByRole("textbox"));
    await fireEvent.click(await first.findByRole("button", { name: "Remove image" }));
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:removed");
    await paste(first.getByRole("textbox"));
    await first.findByRole("img", { name: "Your work" });
    await fireEvent.click(first.getByRole("button", { name: /^Submit answer/ }));
    first.unmount();
    expect(store.sent[d.tool]?.images).toEqual(["blob:sent"]);
    expect(revoke).not.toHaveBeenCalledWith("blob:sent");
    const last = render(Dock, { d });
    await paste(last.getByRole("textbox"));
    await last.findByRole("img", { name: "Your work" });
    last.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:abandoned");
    expect(create).toHaveBeenCalledTimes(3);
  } finally { vi.restoreAllMocks(); delete store.sent[d.tool]; }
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
  expect(view.getByRole("button", { name: /Show work/ })).toBeTruthy();
  expect(view.queryByRole("button", { name: /^Send/ })).toBeNull(); // not the chat's Send
  expect(send).not.toHaveBeenCalled();
  send.mockRestore();
  store.dialogs = [];
});

test("a question with fields shows one input per part and a work area, and sends them as labelled lines", async () => {
  const sent: any[] = [];
  vi.spyOn(store.pi, "send").mockImplementation(async (m: any) => { sent.push(m); });
  store.dialogs = [{ id: "q3", method: "editor", title: "Quick check", held: false, ask: true, tool: "t3" } as any];
  const spec = { question: "Let $f(x,y)=x^2+2y$.", work: true, fields: [
    { label: "Find $f(1,4)$", type: "number", prefix: "$f(1,4) =$" },
    { label: "The matching point on the surface", type: "point", coords: 3 },
  ] };
  const view = render(Dock, { d: store.dialogs[0]!, spec, tool: "lesson_check" });
  expect(view.getByText("Quick check")).toBeTruthy();
  expect(view.getByText("Not graded · 2 parts")).toBeTruthy();
  await fireEvent.input(view.getByRole("textbox", { name: /Find/ }), { target: { value: "9" } });
  for (const [axis, v] of [["x", "1"], ["y", "4"], ["z", "9"]]) await fireEvent.input(view.getByRole("textbox", { name: `${axis} coordinate` }), { target: { value: v } });
  await fireEvent.input(view.getByLabelText("Your work"), { target: { value: "1 + 8 = 9" } }); // open from the start: work: true
  await fireEvent.click(view.getByRole("button", { name: /^Submit answer/ }));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].value).toBe("1. Find f(1,4) f(1,4) = 9\n2. The matching point on the surface: (1, 4, 9)\n\nWork:\n1 + 8 = 9\n\n[confidence: 80%]");
  vi.restoreAllMocks();
  store.dialogs = [];
});
