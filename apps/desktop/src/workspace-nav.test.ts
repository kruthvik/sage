import { cleanup, fireEvent, render, within } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import { tick } from "svelte";
import App from "./App.svelte";
import { browser } from "./lib/browser.svelte.ts";
import { store } from "./lib/store.svelte.ts";

const scrollMethods = ["scrollTo", "scrollIntoView"] as const;

afterEach(() => {
  cleanup();
  for (const method of scrollMethods) Reflect.deleteProperty(HTMLElement.prototype, method);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function workspace(compact = false) {
  for (const method of scrollMethods) Object.defineProperty(HTMLElement.prototype, method, { configurable: true, value: () => {} });
  vi.stubGlobal("matchMedia", (media: string) => ({ media, matches: compact && media === "(max-width: 1000px)", addEventListener() {}, removeEventListener() {} }));
  store.state = {};
  store.status = { state: "ready" };
  store.loaded = true;
  store.opening = null;
  store.messages = [];
  store.pending = null;
  store.lesson = null;
  store.view = "chat";
  store.busy = false;
  store.sessions = [];
  store.sessionsLoading = false;
  store.sessionsFailed = false;
  store.prefs.sideHidden = false;
  browser.tabs = [];
  browser.live = [];
  browser.visible = false;
  browser.active = "lesson";
  return render(App);
}

test("resumes a session and identifies it after hiding the list", async () => {
  const ui = workspace();
  const row = { path: "fixture.jsonl", title: "Learn: Moon phases", modified: 0 };
  store.sessions = [row];
  const open = vi.spyOn(store, "openSession").mockImplementation(async path => { store.state = { sessionFile: path }; return true; });
  await fireEvent.click(await ui.findByRole("button", { name: row.title }));
  expect(open).toHaveBeenCalledExactlyOnceWith(row.path);
  const switcher = ui.getByRole("button", { name: "Sessions" });
  await fireEvent.click(switcher);
  expect(switcher.getAttribute("aria-expanded")).toBe("false");
  expect(ui.getByRole("navigation", { name: "Workspace" }).textContent).toContain(row.title);
  await fireEvent.click(switcher);
  expect(ui.getByRole("button", { name: "New session" })).toBeTruthy();
});

test("switches with a visible loading state and blocks a second session change", async () => {
  const ui = workspace();
  store.state = { sessionFile: "old.jsonl" };
  store.sessions = [{ path: "next.jsonl", title: "Next lesson", modified: 0 }];
  let complete!: (value: { cancelled: boolean }) => void;
  const rpc = new Promise<{ cancelled: boolean }>(resolve => { complete = resolve; });
  const call = vi.spyOn(store.pi, "call").mockReturnValue(rpc);
  const refresh = vi.spyOn(store, "refresh").mockImplementation(async () => {
    store.state = { sessionFile: "next.jsonl" };
    return true;
  });
  const row = await ui.findByRole("button", { name: "Next lesson" });
  await fireEvent.click(row);
  expect(await ui.findByText("Loading your session…")).toBeTruthy();
  expect(row.getAttribute("aria-busy")).toBe("true");
  expect(await store.newSession()).toBe(false);
  expect(call).toHaveBeenCalledExactlyOnceWith({ type: "switch_session", sessionPath: "next.jsonl" });
  complete({ cancelled: false });
  await vi.waitFor(() => expect(row.getAttribute("aria-current")).toBe("true"));
  expect(refresh).toHaveBeenCalledOnce();
  expect(ui.queryByText("Loading your session…")).toBeNull();
});

test("keeps only saved rows while an unsaved session gains a message or refresh fails", async () => {
  const ui = workspace();
  store.state = { sessionFile: "unsaved.jsonl" };
  store.pending = { text: "First question", images: [] };
  store.sessions = [{ path: "saved.jsonl", title: "Saved lesson", modified: 0 }];
  store.sessionsFailed = true;
  expect(await ui.findByRole("button", { name: "Saved lesson" })).toBeTruthy();
  expect(ui.container.querySelector("[data-session=\"unsaved.jsonl\"]")).toBeNull();
  expect(ui.getByText("Could not load sessions.")).toBeTruthy();
});

test("retries a failed session list without opening or creating a session", async () => {
  const ui = workspace();
  store.sessionsFailed = true;
  const retry = vi.spyOn(store, "loadSessions").mockImplementation(async () => { store.sessionsFailed = false; });
  const open = vi.spyOn(store, "openSession");
  const create = vi.spyOn(store, "newSession");
  await fireEvent.click(await ui.findByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
  expect(open).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(ui.getByText("Your sessions show here.")).toBeTruthy();
});

test("compact More consumes Escape and Settings returns focus to More", async () => {
  const ui = workspace(true);
  const more = ui.getByText("More");
  vi.spyOn(more, "getClientRects").mockReturnValue(Object.assign([new DOMRect(0, 0, 50, 30)], { item: (i: number) => i === 0 ? new DOMRect(0, 0, 50, 30) : null }));
  const disclosure = more.closest("details")!;
  disclosure.open = true;
  store.busy = true;
  const stop = vi.spyOn(store, "stop").mockResolvedValue(undefined);
  more.focus();
  await fireEvent.keyDown(more, { key: "Escape" });
  expect(disclosure.open).toBe(false);
  expect(stop).not.toHaveBeenCalled();
  disclosure.open = true;
  await fireEvent.click(disclosure.querySelector("button:last-child")!);
  expect(document.activeElement?.id).toBe("settings-title");
  await fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  expect(document.activeElement).toBe(more);
});

test("the study panel opens on one toggle and its Browser view is reachable without creating a tab", async () => {
  const ui = workspace(true);
  const toggle = ui.getByRole("button", { name: "Study panel" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  await fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  await fireEvent.click(within(ui.getByRole("group", { name: "Study views" })).getByRole("button", { name: "Pages" }));
  expect(ui.getByRole("heading", { name: "No pages open" })).toBeTruthy();
  expect(browser.tabs).toHaveLength(0);
  await fireEvent.click(within(ui.getByRole("group", { name: "Study views" })).getByRole("button", { name: "Plan" }));
  expect(ui.queryByRole("heading", { name: "No pages open" })).toBeNull();
  await fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
});

test("resizes both panes with the keyboard and resets their widths", async () => {
  // Both side columns show together only when the chat keeps a readable width.
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1600 });
  const ui = workspace();
  store.prefs.sideW = 288;
  store.prefs.lessonW = 340;
  await fireEvent.click(ui.getByRole("button", { name: "Study panel" }));
  const side = ui.getByRole("separator", { name: "Resize the sidebar" });
  const pane = ui.getByRole("separator", { name: "Resize the side panel" });
  expect(side.getAttribute("tabindex")).toBe("0");
  expect(pane.getAttribute("tabindex")).toBe("0");
  await fireEvent.keyDown(side, { key: "ArrowRight" });
  expect(store.prefs.sideW).toBe(298);
  expect(side.getAttribute("aria-valuenow")).toBe("298");
  await fireEvent.keyDown(pane, { key: "ArrowLeft" });
  expect(store.prefs.lessonW).toBe(350);
  await fireEvent.keyDown(pane, { key: "Home" });
  await fireEvent.keyDown(side, { key: "Home" });
  expect(store.prefs.lessonW).toBe(340);
  expect(store.prefs.sideW).toBe(288);
});

test("marks a resumed Windows session when separators differ", async () => {
  const ui = workspace();
  store.sessions = [{ path: "C:\\Sage\\study-sessions\\learn.jsonl", title: "Learn", modified: 0 }];
  store.state = { sessionFile: "C:/Sage/study-sessions/learn.jsonl" };
  expect((await ui.findByRole("button", { name: "Learn", current: true })).getAttribute("aria-current")).toBe("true");
});

test("keeps the lesson and local activity mounted through pane changes and Settings", async () => {
  const ui = workspace(true);
  const lesson = ui.container.querySelector("aside.lesson");
  expect(lesson).not.toBeNull();
  await browser.open({ file: "synthetic-activity.html", title: "Practice diagram" });
  const activity = () => ui.container.querySelector('iframe[title="Practice diagram"]');
  const frame = activity();
  expect(frame).not.toBeNull();
  const draft = ui.getByRole("textbox", { name: "Message" });
  await fireEvent.input(draft, { target: { value: "Unsaved work" } });
  await fireEvent.click(ui.container.querySelector("#workspace-study")!);
  await fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  await fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  await fireEvent.click(ui.container.querySelector("#workspace-study")!);
  expect(activity()).toBe(frame);
  expect(frame!.hasAttribute("hidden")).toBe(false);
  expect(ui.container.querySelector("aside.lesson")).toBe(lesson);
  expect(store.draft).toBe("Unsaved work");
});

test("preserves lesson commands and exposes distinct source, resource, and browser controls", async () => {
  const ui = workspace();
  const send = vi.spyOn(store, "send").mockResolvedValue(undefined);
  store.lesson = { lesson: { topic: "Moon phases", current: 0, nodes: [{ title: "Viewing angles", level: "new" }] }, due: [], sources: [], home: "" };
  await fireEvent.click(ui.container.querySelector("#workspace-study")!);
  for (const [name, command] of [["Map", "/map"], ["All lessons", "/map all"], ["Practice", "/practice"]]) {
    const button = within(ui.getByRole("group", { name: "Lesson actions" })).getByRole("button", { name });
    if (name === "Map") expect(button.querySelector("svg")).not.toBeNull();
    await fireEvent.click(button);
    expect(send).toHaveBeenLastCalledWith(command);
  }
  // With the lesson's graph (apps/sage/graph.ts), Map shows the concept map in the panel instead of a chat message.
  const { lessonGraph } = await import("../../sage/graph.ts");
  const withGraph = { topic: "Moon phases", current: 0, attempts: [], nodes: [{ title: "Viewing angles", level: "new" }] };
  store.lesson = { lesson: { ...withGraph, graph: lessonGraph(withGraph as any) }, due: [], sources: [], home: "" };
  await tick();
  send.mockClear();
  await fireEvent.click(within(ui.getByRole("group", { name: "Lesson actions" })).getByRole("button", { name: "Map" }));
  expect(send).not.toHaveBeenCalled();
  expect(ui.getByRole("group", { name: /Lesson map/ })).toBeTruthy();
  await fireEvent.click(ui.getByRole("radio", { name: "List" }));
  store.lesson = { lesson: { topic: "Moon phases", current: 0, nodes: [{ title: "Viewing angles", level: "new" }] }, due: [], sources: [], home: "" };
  await tick();
  // Edit plan opens the plan as an editable document in place of the topic list.
  await fireEvent.click(within(ui.getByRole("group", { name: "Lesson actions" })).getByRole("button", { name: "Edit plan" }));
  const editor = ui.getByRole("region", { name: "Edit the plan" });
  expect(editor.textContent).toContain("1. Viewing angles"); // the live editor hides "##" away from the cursor
  await fireEvent.click(within(editor).getByRole("button", { name: "Close" }));
  const view = (name: string) => within(ui.getByRole("group", { name: "Study views" })).getByRole("button", { name, pressed: false });
  await fireEvent.click(view("Resources"));
  expect(ui.getByRole("form", { name: "Generate a study resource" })).toBeTruthy();
  await fireEvent.click(view("Sources"));
  expect(ui.getByRole("button", { name: "Copied text" })).toBeTruthy();
  expect(ui.getByRole("textbox", { name: "Search the web for new sources" })).toBeTruthy();
  await fireEvent.click(view("Pages"));
  expect(ui.getByRole("button", { name: "New tab" })).toBeTruthy();
  expect(browser.tabs).toHaveLength(0);
});
