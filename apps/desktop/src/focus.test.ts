// The focus timer: a focus block ends in a short break, every 4th in a long one, and a break waits for Start after it.
import { expect, test, vi } from "vitest";

test("focus → break (starts by itself) → focus (waits); long break after 4 blocks", async () => {
  vi.useFakeTimers();
  const { focus, PLANS } = await import("./lib/focus.svelte.ts");
  focus.setPlan("starter");
  const p = PLANS.starter;
  for (let n = 1; n <= 4; n++) {
    focus.start();
    vi.advanceTimersByTime(p.focus * 60_000 + 1000);
    expect(focus.done).toBe(n);
    expect(focus.phase).toBe(n === 4 ? "long" : "break");
    expect(focus.running).toBe(true);
    focus.skip();
    expect(focus.phase).toBe("focus");
    expect(focus.running).toBe(false);
    expect(focus.left).toBe(p.focus * 60);
  }
  vi.useRealTimers();
});
