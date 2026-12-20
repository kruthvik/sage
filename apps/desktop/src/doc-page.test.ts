import { render, waitFor } from "@testing-library/svelte";
import { expect, test, vi } from "vitest";
import DocPage from "./components/DocPage.svelte";

// 2026-12-07: a resource's mind map showed as raw mermaid code in the reader.
test("a mermaid mind map in a resource is drawn as a map, not shown as code", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("# Cells\n\n```mermaid\nmindmap\n  root((Cells))\n    Organelles\n      Mitochondria\n    Membrane\n```\n"));
  const view = render(DocPage, { tab: { id: 1, title: "Cells", src: "cells.md", file: "cells.md", url: "", rev: 0 } as any, shown: true });
  await waitFor(() => expect(view.container.querySelector(".doc-map")).toBeTruthy());
  expect(view.container.querySelector("code.language-mermaid")).toBeNull();
  expect(view.getByText("Mitochondria")).toBeTruthy();
  vi.restoreAllMocks();
});
