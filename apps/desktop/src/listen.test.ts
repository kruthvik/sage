import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import ListenPage from "./components/ListenPage.svelte";
import { parseListen } from "./lib/listen.ts";
import { tts, wav } from "./lib/tts.svelte.ts";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const SCRIPT = "# Accruals recap\n\nAccruals match costs to the period. They are **not** cash.\n\n## Wages\n\nUnpaid wages are a liability.\n\n> [!PAUSE] Where do unpaid wages go?\n> A liability, until paid.\n\n## Next\n\nThat is all.";

test("a listening script: title, sections of sentences, and pause questions with their answers", () => {
  const s = parseListen(SCRIPT);
  expect(s.title).toBe("Accruals recap");
  expect(s.parts.map(p => p.title)).toEqual(["", "Wages", "Next"]);
  expect(s.parts[0]!.items).toHaveLength(2); // one sentence each
  expect(s.parts[1]!.items.at(-1)).toEqual({ pause: "Where do unpaid wages go?", answer: "A liability, until paid." });
});

test("the player reads line by line and stops at a pause question until you go on", async () => {
  const said: string[] = [];
  vi.spyOn(tts, "narrate").mockImplementation(async (t: string) => (said.push(t), true));
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(SCRIPT));
  const { getByRole, findByText } = render(ListenPage, { tab: { id: 1, title: "Recap", src: "x.listen.md", url: "", rev: 0 } as any, shown: true });
  await findByText("Accruals recap");
  await fireEvent.click(getByRole("button", { name: "Play" }));
  await waitFor(() => expect(getByRole("button", { name: "Show answer" })).toBeTruthy());
  expect(said.at(-1)).toBe("Where do unpaid wages go?");
  await fireEvent.click(getByRole("button", { name: "Show answer" }));
  expect(said.at(-1)).toBe("A liability, until paid.");
  await fireEvent.click(getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(said.at(-1)).toBe("That is all."));
});

test("Save audio writes a 16-bit mono WAV with the right sizes and clipped samples", () => {
  const v = new DataView(wav(new Float32Array([0, 1, -2]), 24000));
  expect(String.fromCharCode(...new Uint8Array(v.buffer, 0, 4))).toBe("RIFF");
  expect([v.getUint32(24, true), v.getUint32(40, true), v.byteLength]).toEqual([24000, 6, 50]);
  expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32767]);
});
