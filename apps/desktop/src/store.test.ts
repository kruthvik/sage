// The Pi record reducer: streaming reconstruction, tool runs, dialogs and the lesson widget.
import { expect, test, vi } from "vitest";
import { store } from "./lib/store.svelte.ts";

const feed = (...rs: object[]) => { for (const r of rs) store.pi.receive(JSON.stringify(r)); };

test("rebuilds a streamed assistant message, then keeps the final one", () => {
  feed(
    { type: "agent_start" },
    { type: "message_start", message: { role: "assistant", content: [] } },
    { type: "message_update", assistantMessageEvent: { type: "text_start", contentIndex: 0 } },
    { type: "message_update", assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "Hel" } },
    { type: "message_update", assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "lo" } },
  );
  expect(store.busy).toBe(true);
  expect(store.live?.content[0].text).toBe("Hello");
  feed({ type: "message_update", assistantMessageEvent: { type: "toolcall_start", contentIndex: 1, id: "t1", toolName: "bash" } },
    { type: "tool_execution_start", toolCallId: "t1", toolName: "bash", args: { command: "ls" } });
  expect(store.tools.t1?.running).toBe(true);
  feed({ type: "tool_execution_end", toolCallId: "t1", toolName: "bash", result: { content: [{ type: "text", text: "a.txt" }] }, isError: false },
    { type: "message_end", message: { role: "assistant", content: [{ type: "text", text: "Hello!" }] } },
    { type: "agent_settled", aborted: false });
  expect(store.tools.t1?.running).toBe(false);
  expect(store.live).toBeNull();
  expect(store.messages.at(-1)?.content[0].text).toBe("Hello!");
  expect(store.busy).toBe(false);
});

test("dialogs queue until answered; the lesson widget becomes the lesson view", () => {
  feed({ type: "extension_ui_request", id: "u1", method: "select", title: "Pick", options: ["a", "b"] },
    { type: "extension_ui_request", id: "u2", method: "setWidget", widgetKey: "sage-lesson", widgetLines: [JSON.stringify({ lesson: { topic: "Limits", nodes: [] }, due: [], sources: [], home: "/h" })] },
    { type: "extension_ui_request", id: "u3", method: "setStatus", statusKey: "k", statusText: "drawing" });
  expect(store.dialogs.map(d => d.options)).toEqual([["a", "b"]]);
  expect(store.lesson?.lesson.topic).toBe("Limits");
  expect(store.home).toBe("/h");
  expect(store.statuses.k).toBe("drawing");
  feed({ type: "extension_ui_request", id: "u4", method: "setStatus", statusKey: "k" });
  expect(store.statuses.k).toBeUndefined();
});

test("address bar: URLs pass, bare domains get https, other text becomes a search", async () => {
  const { toUrl } = await import("./lib/browser.svelte.ts");
  expect(toUrl("http://a.b/c")).toBe("http://a.b/c");
  expect(toUrl("khanacademy.org/math")).toBe("https://khanacademy.org/math");
  expect(toUrl("chain rule proof")).toBe("https://duckduckgo.com/?q=chain%20rule%20proof");
});

test("a sage-browser widget opens a tab and shows the pane", async () => {
  const { browser } = await import("./lib/browser.svelte.ts");
  store.pi.receive(JSON.stringify({ type: "extension_ui_request", id: "w", method: "setWidget", widgetKey: "sage-browser", widgetLines: [JSON.stringify({ title: "Docs", url: "https://example.com" })] }));
  await new Promise(r => setTimeout(r, 0));
  expect(browser.current?.title).toBe("Docs");
  expect(browser.visible).toBe(true);
});

test("a tutor question waits behind Start; its follow-up and intake dialogs do not", () => {
  store.dialogs.length = 0;
  feed({ type: "tool_execution_start", toolCallId: "q1", toolName: "quiz", args: {} },
    { type: "extension_ui_request", id: "h1", method: "select", title: "Which entry?", options: ["Dr", "Cr"] });
  expect(store.dialogs.at(-1)?.held).toBe(true);
  store.dialogs.shift();
  feed({ type: "extension_ui_request", id: "h2", method: "input", title: "Why? And how sure are you?" }); // same quiz call
  expect(store.dialogs.at(-1)?.held).toBe(false);
  feed({ type: "tool_execution_end", toolCallId: "q1", toolName: "quiz", result: {}, isError: false });
  store.dialogs.length = 0;
  feed({ type: "extension_ui_request", id: "h3", method: "input", title: "What do you want to learn?" }); // /learn intake: no tool running
  expect(store.dialogs.at(-1)?.held).toBe(false);
  store.prefs.holdQuestions = false;
  feed({ type: "tool_execution_start", toolCallId: "q2", toolName: "ask_question", args: {} },
    { type: "extension_ui_request", id: "h4", method: "editor", title: "Explain accruals" });
  expect(store.dialogs.at(-1)?.held).toBe(false);
  store.prefs.holdQuestions = true; store.dialogs.length = 0;
});

test("a question asked again on return shows inside the reply that asked it, and writing to Sage sets it aside", async () => {
  store.dialogs.length = 0;
  const tools = store.tools; store.tools = {};
  store.messages = [
    { role: "user", content: "teach me" },
    { role: "assistant", content: [{ type: "text", text: "Inventory…" }, { type: "toolCall", id: "c9", name: "lesson_check", arguments: { question: "Find the balance." } }] },
    { role: "toolResult", toolCallId: "c9", content: [{ type: "text", text: "Operation aborted" }], isError: true },
  ] as any;
  (store as any).resuming = true;
  feed({ type: "extension_ui_request", id: "r1", method: "editor", title: "Quick check (not graded):\nFind the balance." });
  expect(store.dialogs.at(-1)).toMatchObject({ ask: true, tool: "c9" }); // in place, not a loose card at the bottom
  const call = vi.spyOn(store.pi, "call").mockResolvedValue({ steering: [], followUp: [] } as any);
  store.status = { state: "ready" } as any;
  await store.send("give me a different question");
  expect(store.dialogs).toHaveLength(0); // set aside: it does not come back after the next reply
  call.mockRestore(); store.messages = []; store.pending = null; store.starting = false; store.tools = tools;
});

test("markdown: callouts get their own block; hidden source notes never show", async () => {
  const { md } = await import("./lib/md.ts");
  const html = md("> [!IMPORTANT]\n> Assets = Liabilities + Equity\n\nAccruals match revenue to its period. <!-- src: ch4.pdf p.12 -->");
  expect(html).toContain('<blockquote class="callout important">');
  expect(html).not.toContain("[!IMPORTANT]");
  expect(html).not.toContain("ch4.pdf");
  expect(md("still streaming <!-- src: ch4")).not.toContain("ch4"); // an unfinished comment mid-stream stays hidden too
});

test("markdown: tables scroll in their own wrapper; headings, rules and task lists come through", async () => {
  const { md } = await import("./lib/md.ts");
  const html = md("## Accruals\n### Accrued expenses\n| Dr | Cr |\n|---|---|\n| Wages expense | Wages payable |\n\n---\n- [x] read\n- [ ] practise");
  expect(html).toContain("<h2");
  expect(html).toContain("<h3");
  expect(html).toContain('<div class="table"><table>');
  expect(html).toContain("</table></div>");
  expect(html).toContain("<hr");
  expect(html).toContain('type="checkbox"');
});

test("a graded answer shows a verdict; a silent test answer does not", () => {
  store.verdict = null; store.prefs.showVerdict = true; // opt-in since questions became inline
  feed({ type: "tool_execution_start", toolCallId: "v1", toolName: "quiz", args: {} },
    { type: "tool_execution_end", toolCallId: "v1", toolName: "quiz", result: { content: [], details: { verdict: { right: true, score: 100, label: "correct" } } }, isError: false });
  expect(store.verdict).toMatchObject({ right: true, label: "correct" });
  store.verdict = null;
  feed({ type: "tool_execution_end", toolCallId: "v2", toolName: "ask_question", result: { content: [{ type: "text", text: "Final test answer recorded." }] }, isError: false });
  expect(store.verdict).toBeNull();
});

test("writing to Sage while a question waits sets the question aside: the turn stops, then the message goes to Sage", async () => {
  const sent: any[] = [];
  const realCall = store.pi.call.bind(store.pi);
  const realSend = store.pi.send.bind(store.pi);
  store.pi.call = (async (c: any) => { sent.push(c); return c.type === "clear_queue" ? { steering: [], followUp: [] } : {}; }) as any;
  store.pi.send = (async () => {}) as any;
  store.status = { state: "ready" } as any;
  feed({ type: "tool_execution_start", toolCallId: "q9", toolName: "quiz", args: {} },
    { type: "extension_ui_request", id: "d9", method: "select", title: "Cash sale?", options: ["Dr Cash", "Cr Cash"] });
  expect(store.dialogs[0]!.tool).toBe("q9"); // the card shows inside the reply that asked it
  await store.send("what does Dr mean?");
  expect(sent.map(c => c.type)).toEqual(["clear_queue", "abort", "prompt"]);
  expect(sent.at(-1).message).toBe("what does Dr mean?");
  expect(store.dialogs).toEqual([]); // set aside: its card shows that in the reply (AskedCard)
  store.pending = null; store.starting = false;
  store.pi.call = realCall; store.pi.send = realSend;
});

test("writing while a practice set waits sets it aside and sends the message; during a test the message stays in the box", async () => {
  const call = vi.spyOn(store.pi, "call").mockImplementation(async (c: any) => c.type === "clear_queue" ? { steering: [], followUp: [] } : {});
  const send = vi.spyOn(store.pi, "send").mockResolvedValue(undefined);
  store.status = { state: "ready" }; store.draft = "";
  try {
    // 2026-12-14: chat goes on, and the set waits for Back to the questions (Chat.svelte, apps/sage/lesson.ts parkedSet).
    feed({ type: "extension_ui_request", id: "assessment-help", method: "input", title: "Sage form\nRound", placeholder: '{"questions":[]}' });
    await store.send("I'm confused about question 2");
    expect(call.mock.calls.map(c => (c[0] as any).type)).toEqual(["clear_queue", "abort", "prompt"]);
    expect(store.draft).toBe("");
    store.dialogs = []; store.pending = null; store.starting = false; call.mockClear();
    // A test gives no help while it runs.
    feed({ type: "extension_ui_request", id: "assessment-test", method: "input", title: "Sage form\nFinal test", placeholder: '{"questions":[],"test":true}' });
    await store.send("is question 2 about ser?");
    expect(call).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(store.dialogs.find(d => d.id === "assessment-test")).toBeTruthy();
    expect(store.draft).toBe("is question 2 about ser?");
  } finally {
    store.dialogs = []; store.pending = null; store.starting = false;
    store.draft = "";
    call.mockRestore(); send.mockRestore();
  }
});

test("account updates and stale form requests cannot move an assessment between sessions", async () => {
  const previous = store.state;
  store.state = { sessionId: "a", sessionFile: "a.jsonl" };
  const call = vi.spyOn(store.pi, "call").mockImplementation(async cmd => cmd.type === "get_state" ? { sessionId: "b", sessionFile: "b.jsonl" } : {});
  const form = (sessionId: string) => ({ type: "extension_ui_request", id: `form-${sessionId}`, method: "input", title: "Sage form\nRound",
    placeholder: JSON.stringify({ assessment: { sessionId, attemptId: "same", revision: "v1" }, questions: [] }) });
  try {
    feed({ type: "extension_ui_request", method: "setWidget", widgetKey: "sage-auth", widgetLines: ['{"busy":""}'] });
    await Promise.resolve();
    expect(store.state.sessionId).toBe("a");
    await store.refresh();
    expect(store.state.sessionId).toBe("b");
    feed(form("a"), form("b"));
    expect(store.dialogs.map(d => d.id)).toEqual(["form-b"]);
  } finally { call.mockRestore(); store.state = previous; store.dialogs = []; }
});

test("a question under a whiteboard goes to Sage with the reply and the step; the answer lands on that board", async () => {
  const sent: any[] = [];
  const realCall = store.pi.call.bind(store.pi);
  store.pi.call = (async (c: any) => { sent.push(c); return {}; }) as any;
  store.walk("k1", "Slope is rise over run.");
  store.askBoard("k1", "  ", "x"); // empty: nothing sent
  store.askBoard("k1", "why rise?", "Slope: look here");
  expect(sent).toHaveLength(2);
  expect(JSON.parse(sent[1].message.slice("/sage-board-ask ".length))).toMatchObject({ q: "why rise?", text: "Slope is rise over run.", at: "Slope: look here" });
  const ask = store.boards.k1!.asks[0]!;
  expect(ask.a).toBeUndefined();
  feed({ type: "extension_ui_request", id: "w", method: "setWidget", widgetKey: "sage-board-ask", widgetLines: [JSON.stringify({ id: ask.id, a: "It goes up." })] });
  expect(store.boards.k1!.asks[0]!.a).toBe("It goes up.");
  store.pi.call = realCall;
});

test("an activity's page belongs to its card, never the side pane; a sign-in prompt is marked for Settings", async () => {
  const { browser } = await import("./lib/browser.svelte.ts");
  const opened: any[] = [];
  const realOpen = browser.open.bind(browser);
  browser.open = (async (p: any) => { opened.push(p); }) as any;
  store.dialogs = []; store.prefs.holdQuestions = true;
  feed({ type: "tool_execution_start", toolCallId: "a1", toolName: "activity", args: {} },
    { type: "extension_ui_request", id: "pw", method: "setWidget", widgetKey: "sage-browser", widgetLines: [JSON.stringify({ title: "Order", file: "x.html", activityId: "activity-1", toolCallId: "a1" })] },
    { type: "extension_ui_request", id: "da", method: "editor", title: "Put them in order" });
  expect(opened).toHaveLength(0);
  const d = store.dialogs.find(x => x.id === "da")!;
  expect(d).toMatchObject({ held: true, tool: "a1", page: { title: "Order" } });
  store.startQuestion(d);
  expect(opened).toHaveLength(0); // ActivityFrame.svelte shows it inside the card
  feed({ type: "extension_ui_request", id: "li", method: "input", title: "Sign in · Anthropic: Paste the code" });
  expect(store.dialogs.find(x => x.id === "li")).toMatchObject({ auth: true, ask: false });
  feed({ type: "extension_ui_request", id: "wa", method: "setWidget", widgetKey: "sage-auth", widgetLines: [JSON.stringify({ providers: [], busy: "", step: {} })] });
  expect(store.dialogs.some(x => x.auth)).toBe(false); // a finished sign-in leaves no prompt behind
  browser.open = realOpen; store.dialogs = [];
});

test("a stale-ctx extension error after a session switch shows no toast; other extension errors do", () => {
  store.toasts = [];
  feed({ type: "extension_error", extensionPath: "C:/x/npm/node_modules/pi-usage/dist/index.ts", event: "session_start", error: "This extension ctx is stale after session replacement or reload." });
  expect(store.toasts).toEqual([]);
  feed({ type: "extension_error", extensionPath: "C:/x/ext/notes.ts", event: "agent_end", error: "boom" });
  expect(store.toasts.map(t => t.text)).toEqual(["An extension failed (notes.ts, agent_end): boom"]);
});

test("a message Sage rejects goes back into the empty box", async () => {
  const realCall = store.pi.call.bind(store.pi);
  store.pi.call = (async () => { throw new Error("No API key found for the selected model."); }) as any;
  store.status = { state: "ready" } as any;
  store.dialogs = []; store.draft = "";
  await store.send("What is a derivative?");
  expect(store.draft).toBe("What is a derivative?");
  expect(store.pending).toBeNull();
  store.draft = "";
  await store.send("/sage-state"); // app commands never land in the box
  expect(store.draft).toBe("");
  store.pi.call = realCall;
});