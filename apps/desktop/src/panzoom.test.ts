import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { expect, test } from "vitest";
import StudyMap from "./components/StudyMap.svelte";
import { MAX_ZOOM, MIN_ZOOM, zoomAt } from "./lib/panzoom.svelte.ts";

test("zooming keeps the point under the pointer fixed and stays within limits", () => {
  const v = zoomAt({ k: 1, x: 10, y: 20 }, 2, 100, 100);
  expect((100 - v.x) / v.k).toBeCloseTo(90);
  expect((100 - v.y) / v.k).toBeCloseTo(80);
  expect(zoomAt({ k: 1, x: 0, y: 0 }, 100, 0, 0).k).toBe(MAX_ZOOM);
  expect(zoomAt({ k: 1, x: 0, y: 0 }, 0.001, 0, 0).k).toBe(MIN_ZOOM);
});

test("the map's plain wheel scrolls the page and shows a hint, Ctrl + wheel zooms, Fit resets", async () => {
  const w = { nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }], edges: [{ from: "a", to: "b" }] };
  const view = render(StudyMap, { w, onexpand: () => {} });
  const box = view.getByRole("group"), layer = () => box.querySelector("svg > g")!.getAttribute("transform");
  const start = layer();
  const plain = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true });
  box.dispatchEvent(plain);
  expect(plain.defaultPrevented).toBe(false);
  expect(layer()).toBe(start);
  expect(await view.findByText(/Ctrl \+ scroll to zoom/)).toBeTruthy();
  const ctrl = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true });
  box.dispatchEvent(ctrl);
  await tick();
  expect(ctrl.defaultPrevented).toBe(true);
  expect(layer()).not.toBe(start);
  await fireEvent.click(view.getByRole("button", { name: "Fit the whole map in view" }));
  expect(layer()).toBe(start);
  expect(view.getByRole("button", { name: "Expand the map to a full pane" })).toBeTruthy();
});
