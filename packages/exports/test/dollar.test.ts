import { expect, test } from "bun:test";
import { splitMath } from "../src/latex.ts";

test("an escaped dollar inside maths stays inside it; dollar amounts stay text", () => {
  const parts = splitMath(String.raw`$8{,}000/80=\$100$ and $9{,}500/95=\$100$; costs $8,000 and $9,500`);
  expect(parts.filter(p => typeof p !== "string").map(p => (p as { tex: string }).tex)).toEqual([String.raw`8{,}000/80=\$100`, String.raw`9{,}500/95=\$100`]);
  expect(parts.at(-1)).toBe("; costs $8,000 and $9,500");
});
