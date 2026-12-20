import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("side chat tabs: replies arrive without waiting, each tab is its own chat, Sage's side work shares one tab, all survive a restart", async () => {
  const { sideChatFeatures, loadTabs, earlier, titleOf } = await import("./side-chat.ts");
  const study = mkdtempSync(join(tmpdir(), "sage-side-"));
  try {
    const prompts: string[] = [];
    const open = async () => ({ messages: [] as any[], subscribe: () => () => {}, async abort() {}, async prompt(t: string) { prompts.push(t); this.messages.push({ role: "assistant", content: [{ type: "text", text: `re: ${t.slice(-5)}` }] }); }, dispose() {} });
    const shown: any[] = [];
    const ctx = { hasUI: true, mode: "rpc", ui: { setWidget: (_k: string, lines: string[]) => shown.push(JSON.parse(lines[0]!)) } };
    const start = (o: any) => {
      const cmds = new Map<string, any>(), on = new Map<string, any>();
      sideChatFeatures(study, "", o as any)({ registerCommand: (n: string, c: any) => cmds.set(n, c), on: (n: string, f: any) => on.set(n, f) } as any);
      return { cmd: cmds.get("sage-side"), on };
    };
    const { cmd, on } = start(open);
    await cmd.handler(JSON.stringify({ text: "hello" }), ctx); // returns at once, in a new tab named from the message
    expect(shown.at(-1).tabs).toMatchObject([{ title: "hello", kind: "chat", busy: true, turns: [{ role: "user", text: "hello" }] }]);
    await Bun.sleep(10);
    expect(shown.at(-1).tabs[0]).toMatchObject({ busy: false, turns: [{ role: "user" }, { role: "assistant", text: "re: hello" }] });
    // A second tab: its own conversation.
    await cmd.handler(JSON.stringify({ tab: "t2", text: "Make a practice test on bank reconciliations" }), ctx);
    await Bun.sleep(10);
    expect(shown.at(-1).tabs.map((t: any) => t.title)).toEqual(["hello", "Make a practice test on bank…"]);
    expect(prompts.at(-1)).toBe("Make a practice test on bank reconciliations"); // nothing from the first tab
    // Sage's jobs, even overlapping ones, share ONE "Sage's work" tab: each brief, then its result, named after the job.
    on.get("tool_execution_start")({ toolCallId: "c1", toolName: "delegate", args: { task: "Read the screenshots and list the question types" } }, ctx);
    on.get("tool_execution_start")({ toolCallId: "c2", toolName: "delegate", args: { task: "Find page 3" } }, ctx);
    expect(shown.at(-1).tabs).toHaveLength(3);
    expect(shown.at(-1).tabs.at(-1)).toMatchObject({ id: "work", kind: "task", busy: true, title: "Sage's work", turns: [{ role: "user", task: "Read the screenshots and list the…" }, { role: "user", task: "Find page 3" }] });
    on.get("tool_execution_end")({ toolCallId: "c1", toolName: "delegate", result: { content: [{ type: "text", text: "1. Journal entries" }] }, isError: false }, ctx);
    expect(shown.at(-1).tabs.at(-1)).toMatchObject({ busy: true }); // c2 still runs
    on.get("tool_execution_end")({ toolCallId: "c2", toolName: "delegate", result: { content: [{ type: "text", text: "Page 3: Q3" }] }, isError: false }, ctx);
    expect(shown.at(-1).tabs.at(-1)).toMatchObject({ busy: false, turns: [{}, {}, { role: "assistant", text: "1. Journal entries", task: "Read the screenshots and list the…" }, { role: "assistant", text: "Page 3: Q3", task: "Find page 3" }] });
    // A new process: a new child session for a tab, seeded with what was said in it before.
    const again = start(open).cmd;
    await again.handler(JSON.stringify({ tab: "work", text: "which is hardest?" }), ctx);
    await Bun.sleep(10);
    expect(prompts.at(-1)).toContain("Learner: Read the screenshots");
    expect(loadTabs(study, "none")).toHaveLength(3);
    // Edit and retry: a learner turn and the later ones are dropped, a fresh session is seeded with what stays.
    await again.handler(JSON.stringify({ tab: "t2", text: "second", model: "openai/gpt-x" }), ctx);
    await Bun.sleep(10);
    await again.handler(JSON.stringify({ tab: "t2", text: "second, edited", from: 2 }), ctx);
    await Bun.sleep(10);
    expect(shown.at(-1).tabs.find((t: any) => t.id === "t2")).toMatchObject({ model: "openai/gpt-x", turns: [{ text: "Make a practice test on bank reconciliations" }, { role: "assistant" }, { text: "second, edited" }, { role: "assistant" }] });
    expect(prompts.at(-1)).toContain("Learner: Make a practice test");
    await again.handler(JSON.stringify({ tab: "t2", text: "x", from: 1 }), ctx); // an assistant turn is not editable
    await Bun.sleep(10);
    expect(loadTabs(study, "none").find(t => t.id === "t2")!.turns).toHaveLength(6);
    await again.handler(JSON.stringify({ tab: "t2", model: "openai/other" }), ctx); // a model alone changes only that tab
    expect(loadTabs(study, "none").map(t => t.model)).toEqual([undefined, "openai/other", undefined, undefined]);
    // A message with no tab (the lesson panel asking for a resource) opens its own tab, never the first chat.
    await again.handler(JSON.stringify({ text: "Make flashcards" }), ctx);
    await Bun.sleep(10);
    expect(loadTabs(study, "none").map(t => t.title)).toEqual(["hello", "Make a practice test on bank…", "Sage's work", "Make flashcards"]);
    await again.handler(JSON.stringify({ close: "t2" }), ctx);
    expect(loadTabs(study, "none").map(t => t.id)).not.toContain("t2");
    await again.handler(JSON.stringify({ clear: true }), ctx);
    expect(loadTabs(study, "none")).toEqual([]);
    // A transcript saved before tabs becomes one tab.
    mkdirSync(join(study, "lessons", "sessions"), { recursive: true });
    writeFileSync(join(study, "lessons", "sessions", "old.side.json"), JSON.stringify([{ role: "user", text: "debit memo?" }, { role: "assistant", text: "A bank charge." }]));
    expect(loadTabs(study, "old")).toMatchObject([{ title: "debit memo?", kind: "chat", turns: [{}, {}] }]);
    expect(earlier([{ role: "user", text: "a".repeat(50) }, { role: "assistant", text: "b" }], 20)).toBe("You: b\n\n"); // newest kept
    expect(titleOf("")).toBe("New chat");
    const { stepLine } = await import("./side-chat.ts");
    expect(stepLine("read", { path: "C:\\x\\Unit 5 HW packet.md" })).toBe("Reading Unit 5 HW packet.md…");
  } finally { rmSync(study, { recursive: true, force: true }); }
});

test("side chat /make: the learner sees one plain line, the model gets the whole brief, the tab is a chat that can revise", async () => {
  const { sideChatFeatures, parseMake, loadTabs } = await import("./side-chat.ts");
  const { lessonStore } = await import("./lesson.ts");
  const study = mkdtempSync(join(tmpdir(), "sage-side-make-"));
  try {
    lessonStore(study).save({ topic: "Calc", nodes: [{ title: "Limits", subtopics: ["epsilon-delta"] }], current: 0, attempts: [] } as any);
    const prompts: string[] = [], systems: string[] = [];
    const open = async (_c: any, _d: string, _s: string, system: string) => (systems.push(system), { messages: [] as any[], subscribe: () => () => {}, async abort() {}, async prompt(t: string) { prompts.push(t); this.messages.push({ role: "assistant", content: [{ type: "text", text: "made" }] }); }, dispose() {} });
    const shown: any[] = [], cmds = new Map<string, any>();
    sideChatFeatures(study, "", open as any)({ registerCommand: (n: string, c: any) => cmds.set(n, c), on: () => {} } as any);
    const ctx = { hasUI: true, mode: "rpc", ui: { setWidget: (_k: string, l: string[]) => shown.push(JSON.parse(l[0]!)) } };
    expect(parseMake('/make cheatsheet node 1 {"pdf":true,"scope":"node"}')).toEqual({ type: "cheatsheet", focus: "node 1", opts: { pdf: true, scope: "node" } });
    await cmds.get("sage-side").handler(JSON.stringify({ text: '/make cheatsheet {"pdf":true}' }), ctx);
    await Bun.sleep(10);
    const tab = shown.at(-1).tabs[0];
    expect(tab).toMatchObject({ title: "Cheat sheet: whole lesson", kind: "chat", busy: false, turns: [{ role: "user", text: "Make a cheat sheet on the whole lesson (PDF)" }, { role: "assistant", text: "made" }] });
    expect(prompts[0]).toContain("epsilon-delta"); expect(prompts[0]).toContain('type "cheatsheet"'); expect(prompts[0]).toContain("pdf: true");
    expect(systems[0]).toContain("This tab makes resources");
    // A follow-up in the tab is a normal message.
    await cmds.get("sage-side").handler(JSON.stringify({ tab: tab.id, text: "make it shorter" }), ctx);
    await Bun.sleep(10);
    expect(prompts.at(-1)).toBe("make it shorter");
    expect(loadTabs(study, "none")[0]!.make).toBe(true);
    // An unknown kind is answered in the tab with the list; the model is not asked.
    await cmds.get("sage-side").handler(JSON.stringify({ text: "/make poem" }), ctx);
    expect(shown.at(-1).tabs.at(-1).turns.at(-1).text).toContain("cheatsheet");
    expect(prompts).toHaveLength(2);
  } finally { rmSync(study, { recursive: true, force: true }); }
});
