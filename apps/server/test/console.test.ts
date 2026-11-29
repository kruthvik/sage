import { expect, test } from "bun:test";
import { CONSOLE_HTML, MATH_JS } from "../src/console.ts";

test("KaTeX is inlined with no external or relative font URLs", () => {
  expect(CONSOLE_HTML).toContain("renderMathInElement");
  expect(CONSOLE_HTML).toContain("data:font/woff2;base64,");
  expect(CONSOLE_HTML).not.toMatch(/url\(fonts\/|https?:\/\/cdn/);
});

test("$…$ becomes \\(…\\) only when it is maths; dollar amounts stay text", () => {
  const dollars = new Function(`${MATH_JS}; return dollars;`)() as (s: string) => string;
  expect(dollars("costs $500 and $200")).toBe("costs $500 and $200");
  expect(dollars("pay $5 then $x^2$")).toBe("pay $5 then \\(x^2\\)");
  expect(dollars("$\\frac{a}{b}$ and $$y_1$$")).toBe("\\(\\frac{a}{b}\\) and $$y_1$$");
});
