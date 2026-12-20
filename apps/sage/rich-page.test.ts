import { expect, test } from "bun:test";
import { PAGE_KIT, PAGE_RICH, THEMED, withBase } from "./page-kit.ts";
import { SUBMIT_HELPER } from "./lesson.ts";

test("every themed or activity page carries the maths and picture script", () => {
  expect(THEMED).toContain(PAGE_RICH);
  expect(SUBMIT_HELPER("a1")).toContain(PAGE_RICH);
  expect(withBase("<html><head></head><body></body></html>")).toContain(PAGE_RICH);
});

test("the script is valid JavaScript", () => {
  expect(() => new Function(PAGE_RICH.replace(/^<script>|<\/script>$/g, ""))).not.toThrow();
});

test("the kit tells the model that maths and pictures render by themselves", () => {
  expect(PAGE_KIT).toContain("$...$");
  expect(PAGE_KIT).toContain("data-picture");
});
