import { expect, test } from "vitest";
import { planSlides, slideAt } from "./lib/video.ts";

test("slides follow the narration: each lasts its line's seconds and the clock picks the right one", () => {
  const s = planSlides([{ heading: "A", show: "one" }, { heading: "A", show: "two" }, { heading: "B", show: "three" }], [2, 5, 0]);
  expect(s.map(x => [x.start, x.end])).toEqual([[0, 2], [2, 7], [7, 7.1]]);
  expect(slideAt(s, 1.9)!.text).toBe("one");
  expect(slideAt(s, 2)!.text).toBe("two");
  expect(slideAt(s, 99)!.text).toBe("three");
});
