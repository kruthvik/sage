import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { THEMES, addPageTheme } from "./page-kit.ts";
import { loadPageThemes, printPage, rememberPageTheme } from "./resources.ts";
import { parseMake } from "./side-chat.ts";

const Y2K = ["#08090c", "#12141b", "#e9eaf2", "#a5a8b9", "#373b4b", "#a7b9ff", "#22283e", "#ff9ba9"];

test("an app theme sent with /make becomes a page theme, drawn dark, and survives a restart", () => {
  const mk = parseMake(`/make cheatsheet ${JSON.stringify({ theme: "user-y2k-void", palette: Y2K, dark: true })}`);
  expect(mk.opts.palette).toEqual(Y2K); // flat options: the palette array parses
  const study = mkdtempSync(join(tmpdir(), "sage-themes-"));
  expect(rememberPageTheme(study, "user-y2k-void", Y2K, true)).toBe(true);
  const page = printPage("Pronouns", "# Pronouns", undefined, "user-y2k-void");
  expect(page).toContain('data-theme="user-y2k-void"');
  expect(page).toContain("[data-theme=user-y2k-void]{--bg:#08090c");
  expect(page).toContain("color-scheme:dark");
  delete THEMES["user-y2k-void"];
  loadPageThemes(study);
  expect(THEMES["user-y2k-void"]).toEqual(Y2K);
  // Built-in names cannot be replaced, and bad colours are refused (the page keeps "sage").
  expect(addPageTheme("sage", Y2K, false)).toBe(false);
  expect(addPageTheme("x", ["red", ...Y2K.slice(1)], false)).toBe(false);
  expect(printPage("t", "x", undefined, "nope")).toContain('data-theme="sage"');
  delete THEMES["user-y2k-void"]; // other test files share this module
});
