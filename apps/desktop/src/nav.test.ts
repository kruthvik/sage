import { describe, expect, it } from "vitest";
import { History } from "./lib/nav.svelte.ts";

describe("back and forward", () => {
  it("works like a browser: back, forward, and a new visit drops what was ahead", () => {
    const h = new History<string>((a, b) => a === b);
    h.visit("a"); h.visit("a"); h.visit("b"); h.visit("c");
    expect(h.list).toEqual(["a", "b", "c"]);                 // a repeat is not a new place
    expect(h.back()).toBe("b"); expect(h.back()).toBe("a"); expect(h.back()).toBeUndefined();
    expect(h.forward()).toBe("b");
    h.visit("d");
    expect(h.list).toEqual(["a", "b", "d"]); expect(h.canForward).toBe(false);
  });
});
