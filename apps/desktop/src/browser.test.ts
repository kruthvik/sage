import { cleanup, render } from "@testing-library/svelte";
import { expect, test, vi } from "vitest";
import ActivityFrame from "./components/ActivityFrame.svelte";
import { browser, canBack, canForward, LIVE_TABS, visit, type Tab } from "./lib/browser.svelte.ts";
import { articleMarkdown, parseArticle } from "./lib/reader.ts";
import { store } from "./lib/store.svelte.ts";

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

test("leaving or closing the last expanded tab returns to the lesson", async () => {
  browser.tabs = [];
  await browser.open({ title: "Fixture", file: "/fixture/study/visuals/expanded.html" });
  browser.expanded = true;
  browser.active = "lesson";
  expect(browser.expanded).toBe(false);
  browser.active = browser.tabs[0]!.id;
  browser.expanded = true;
  browser.close(browser.tabs[0]!.id);
  expect(browser.active).toBe("lesson");
  expect(browser.expanded).toBe(false);
});

test("only its own activity frame can answer a card's question", async () => {
  const b = { file: "/fixture/study/activities/b.html", activityId: "b", title: "B" };
  const d = { id: "b-dialog", title: "B", method: "editor", page: b, tool: "call-b" } as any;
  store.dialogs = [d];
  const answer = vi.spyOn(store, "answer").mockImplementation(() => {});
  try {
    const { container } = render(ActivityFrame, { d });
    await vi.waitFor(() => expect(container.querySelector("iframe")).toBeTruthy());
    const frame = container.querySelector("iframe")!;
    const submit = (source: WindowProxy | null, activityId: string, origin = "null") =>
      window.dispatchEvent(new MessageEvent("message", { source, origin, data: { sage: "submit", activityId, text: "answer" } }));
    submit(window, "b"); // not its frame
    submit(frame.contentWindow, "a");
    submit(frame.contentWindow, "b", "https://example.test");
    expect(answer).not.toHaveBeenCalled();
    submit(frame.contentWindow, "b");
    expect(answer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "b-dialog" }), { value: "answer" });
  } finally { cleanup(); answer.mockRestore(); store.dialogs = []; }
});

test("web tabs can open: the main window keeps WebView2's default browser arguments", async () => {
  // Child webviews (NativePage.svelte) cannot set browser arguments from JS, and WebView2 refuses to make webviews whose
  // arguments differ from the window's. So the window must not set additionalBrowserArgs either.
  const { readFileSync } = await import("node:fs");
  const conf = JSON.parse(readFileSync(`${process.cwd()}/src-tauri/tauri.conf.json`, "utf8"));
  for (const w of conf.app.windows) expect(w.additionalBrowserArgs).toBeUndefined();
});

test("a tab keeps its own trail: back and forward follow it, a new page starts a branch, a redirect of the first page replaces it", () => {
  const tab = { id: 1, title: "", url: "", src: "", rev: 0 } as Tab;
  visit(tab, "https://a.test/");
  visit(tab, "https://a.test/home", true); // the first page redirected
  expect(tab.trail).toEqual(["https://a.test/home"]);
  expect(canBack(tab) || canForward(tab)).toBe(false);
  visit(tab, "https://b.test/");
  visit(tab, "https://c.test/");
  expect([canBack(tab), canForward(tab)]).toEqual([true, false]);
  visit(tab, "https://b.test/"); // back
  expect([tab.at, canForward(tab)]).toEqual([1, true]);
  visit(tab, "https://c.test/"); // forward
  expect(tab.at).toBe(2);
  visit(tab, "https://b.test/");
  visit(tab, "https://d.test/"); // a new page drops the forward pages
  expect(tab.trail).toEqual(["https://a.test/home", "https://b.test/", "https://d.test/"]);
  visit(tab, "https://d.test/"); // the same page again changes nothing
  expect(tab.at).toBe(2);
});

test("reader view keeps the article's text blocks and drops the page's chrome", () => {
  const html = `<html><head><title>Cells</title></head><body><nav><a href="/">Home</a></nav><article><h1>Cells</h1>
    ${"<p>The cell is the basic unit of life, and every organism is made of one or more of them. </p>".repeat(8)}
    <h2>Parts</h2><ul><li>Nucleus holds the DNA of the cell and controls what the cell does next.</li></ul><script>alert(1)</script></article></body></html>`;
  const a = parseArticle(html)!;
  expect(a.blocks.some(b => b.tag === "p" && b.text.startsWith("The cell"))).toBe(true);
  expect(a.blocks.some(b => b.tag === "li")).toBe(true);
  expect(JSON.stringify(a)).not.toContain("alert");
  expect(articleMarkdown(a, "https://x.test/")).toContain("Source: https://x.test/");
  expect(parseArticle("<html><body></body></html>")).toBeNull();
});

test("history keeps each page once, newest first; bookmarks toggle; zoom steps and resets; a source opens at its page", async () => {
  const { places, remember, toggleBookmark, bookmarked, clearHistory } = await import("./lib/browser.svelte.ts");
  clearHistory();
  remember("https://a.example/", "A"); remember("https://b.example/", "B"); remember("https://a.example/", "A again");
  expect(places.history.map(p => p.title)).toEqual(["A again", "B"]);
  toggleBookmark("https://a.example/", "A");
  expect(bookmarked("https://a.example/")).toBe(true);
  toggleBookmark("https://a.example/", "A");
  expect(bookmarked("https://a.example/")).toBe(false);
  const tab = { id: 99, title: "t", url: "", src: "", rev: 0 } as Tab;
  await browser.zoom(tab, 1); await browser.zoom(tab, 1);
  expect(tab.zoom).toBe(1.25);
  await browser.zoom(tab, 0);
  expect(tab.zoom).toBe(1);
  await browser.open({ title: "book.pdf", file: "/fixture/study/sources/book.pdf", page: 12 });
  expect(browser.current?.page).toBe(12);
  await browser.open({ title: "book.pdf", file: "/fixture/study/sources/book.pdf", page: 30 });
  expect(browser.current?.page).toBe(30);
});

test("pages belong to a session: a new one starts empty, an earlier one reopens its tabs and bookmarks; history is shared", async () => {
  const { browser, places, remember, toggleBookmark } = await import("./lib/browser.svelte.ts");
  await browser.useSession("C:/s/a.jsonl");
  await browser.open({ title: "Notes", url: "https://notes.example/" });
  await browser.open({ title: "book.pdf", file: "/fixture/study/sources/book.pdf", page: 7 });
  toggleBookmark("https://notes.example/", "Notes");
  remember("https://notes.example/", "Notes");
  await browser.useSession("C:/s/b.jsonl");
  expect(browser.tabs).toHaveLength(0);
  expect(places.bookmarks).toHaveLength(0);
  expect(places.history.some(p => p.url === "https://notes.example/")).toBe(true);
  await browser.useSession("C:/s/a.jsonl");
  expect(browser.tabs.map(t => [t.title, t.page])).toEqual([["Notes", undefined], ["book.pdf", 7]]);
  expect(browser.current?.title).toBe("book.pdf"); // the tab that was shown
  expect(places.bookmarks.map(b => b.url)).toEqual(["https://notes.example/"]);
});
