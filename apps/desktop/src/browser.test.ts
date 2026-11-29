import { expect, test } from "vitest";
import { browser, LIVE_TABS } from "./lib/browser.svelte.ts";

test("only the most recently shown tabs keep their page loaded; closing drops it", async () => {
  for (const f of ["a", "b", "c", "d"]) await browser.open({ title: f, file: `/fixture/study/visuals/${f}.html` });
  const id = (t: string) => browser.tabs.find(x => x.title === t)!.id;
  expect(browser.tabs).toHaveLength(4);
  expect(browser.live).toEqual([id("d"), id("c")]);
  expect(browser.live).toHaveLength(LIVE_TABS);
  browser.active = id("a"); // opening an unloaded tab loads it again and unloads the oldest
  expect(browser.live).toEqual([id("a"), id("d")]);
  browser.active = "lesson";
  expect(browser.live).toHaveLength(LIVE_TABS);
  browser.close(id("d"));
  expect(browser.live).toEqual([id("a")]);
});

test("web tabs can open: the main window keeps WebView2's default browser arguments", async () => {
  // Child webviews (NativePage.svelte) cannot set browser arguments from JS, and WebView2 refuses to make webviews whose
  // arguments differ from the window's. So the window must not set additionalBrowserArgs either.
  const { readFileSync } = await import("node:fs");
  const conf = JSON.parse(readFileSync(`${process.cwd()}/src-tauri/tauri.conf.json`, "utf8"));
  for (const w of conf.app.windows) expect(w.additionalBrowserArgs).toBeUndefined();
});
