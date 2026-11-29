// Whiteboard walkthroughs (desktop app): the learner presses "Walk me through it" on a teaching reply, and a helper
// session turns that reply into a short narrated board: scenes of short labels, boxes, arrows, lists and formulas, with
// one spoken sentence per step and a cursor target. The app lays it out (slots, never coordinates), draws each step as it
// is said, and moves the cursor. The script is validated and capped here; a bad script gets one retry with the errors.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { definePrompt } from "./prompts.ts";
import { subagent } from "./tools.ts";
import { lessonStore } from "./lesson.ts";

export const LAYOUTS = ["rows", "columns", "flow", "grid"] as const;
export const KINDS = ["text", "box", "list", "math", "code", "arrow"] as const;
export const COLORS = ["ink", "blue", "red", "green", "yellow"] as const;
export interface El { id: string; type: typeof KINDS[number]; text?: string; items?: string[]; tex?: string; code?: string; from?: string; to?: string; color?: typeof COLORS[number] }
export interface Step { say: string; show: string[]; point?: string; mark?: string[] }
export interface Scene { heading: string; layout: typeof LAYOUTS[number]; elements: El[]; steps: Step[] }
export interface Board { title: string; scenes: Scene[] }

const LIMITS = { scenes: 7, elements: 7, steps: 7, label: 90, item: 70, items: 6, say: 320, code: 600 };

const BOARD_PROMPT = definePrompt("board", "Whiteboard walkthrough", "Designs a narrated whiteboard lesson from one of Sage's explanations or questions.", `You design a short whiteboard lesson from a tutor's explanation: a good teacher at a whiteboard, drawing as they talk and pointing at each part. You are not reading the explanation aloud. You re-teach the same idea the way it works best on a board.
Reply with ONE JSON object and nothing else:
{"title": "...", "scenes": [{"heading": "...", "layout": "rows|columns|flow|grid", "elements": [...], "steps": [...]}]}

Elements (each has a unique "id" across the whole board, like "a1"):
- {"id","type":"text","text"}: a short label or keyword
- {"id","type":"box","text","color"?}: a boxed idea; "flow" scenes chain boxes left to right
- {"id","type":"list","items":[...]}: up to 6 short items
- {"id","type":"math","tex"}: a LaTeX formula (no $ signs)
- {"id","type":"code","code"}: a short code or worked-line block
- {"id","type":"arrow","from","to","text"?}: an arrow between two element ids in the same scene
color is one of ink, blue, red, green, yellow. Use colour to group or contrast, never to decorate.
Layouts: rows = top to bottom; columns = side by side (compare two things); flow = a process, left to right; grid = 2 per row.

Steps: {"say": "...", "show": [ids drawn during this sentence], "point": id the cursor points at, "mark": [ids to highlight]}.
- "say" is what you say aloud: one or two natural spoken sentences, at most 50 words. Say formulas in words ("x squared").
- Draw each element in the step where you first talk about it. Everything still hidden at the end of a scene is drawn then.

Design it for the board:
- Teach the same idea, with the same notation, key examples and numbers. You may reorder it, split it, and add what a board does well: a worked example done line by line, a before/after or right/wrong comparison, a process drawn as a flow, a small diagram of boxes and arrows, a formula built up term by term. Do not add facts that change or go beyond what it teaches.
- Make every scene visual. Prefer flow with arrows for causes and processes, columns for comparisons, grid for cases, math built over several steps for derivations. A scene that is only a text list is a last resort.
- Use the board's tools while you talk: point at the part you are talking about, mark (highlight) the term that matters, draw arrows as you say "this leads to that", reveal one element per step rather than all at once.
- The board holds keywords, formulas and shapes; the voice holds the explanation. Never write the spoken sentence on the board.
- 2 to 6 scenes, 2 to 6 elements and 2 to 6 steps each. Labels at most 10 words. One idea per scene.
- End with a one-scene recap that points back at the key idea.
If you are given a question the learner answered, walk through solving it: what it asks, the method, each step to the answer, and, if their answer was wrong or partly right, exactly where it went wrong.`);

/** A JSON object in a model reply (it may wrap it in a fence or a sentence). */
export function jsonIn(reply: string): unknown {
  const a = reply.indexOf("{"), b = reply.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("no JSON object in the reply");
  return JSON.parse(reply.slice(a, b + 1));
}

const str = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";

/** Check and cap a board. Fixable faults are fixed (cut, dropped); a board with nothing left to show throws. */
export function checkBoard(raw: unknown): { board: Board; errors: string[] } {
  const errors: string[] = [], r = raw as any;
  const scenes: Scene[] = [];
  const used = new Set<string>();
  for (const [si, s] of (Array.isArray(r?.scenes) ? r.scenes : []).slice(0, LIMITS.scenes).entries()) {
    const elements: El[] = [];
    for (const e of (Array.isArray(s?.elements) ? s.elements : []).slice(0, LIMITS.elements)) {
      const id = str(e?.id, 40), type = KINDS.includes(e?.type) ? e.type as El["type"] : null;
      if (!id || !type || used.has(id)) { errors.push(`scene ${si + 1}: element ${JSON.stringify(e?.id)} has no unique id or an unknown type`); continue; }
      const el: El = { id, type };
      if (COLORS.includes(e.color)) el.color = e.color;
      if (type === "list") el.items = (Array.isArray(e.items) ? e.items : []).map((x: unknown) => str(x, LIMITS.item)).filter(Boolean).slice(0, LIMITS.items);
      else if (type === "math") el.tex = str(e.tex, LIMITS.code).replace(/^\$+|\$+$/g, "");
      else if (type === "code") el.code = str(e.code, LIMITS.code);
      else if (type === "arrow") { el.from = str(e.from, 40); el.to = str(e.to, 40); if (e.text) el.text = str(e.text, LIMITS.label); }
      else el.text = str(e.text, LIMITS.label);
      if (!(el.items?.length || el.tex || el.code || el.text || type === "arrow")) { errors.push(`scene ${si + 1}: element ${id} is empty`); continue; }
      used.add(id); elements.push(el);
    }
    const ids = new Set(elements.map(e => e.id));
    // Arrows join two drawn things in their own scene.
    const kept = elements.filter(e => e.type !== "arrow" || (ids.has(e.from!) && ids.has(e.to!) && e.from !== e.to) || (errors.push(`scene ${si + 1}: arrow ${e.id} must join two element ids of this scene`), false));
    const keptIds = new Set(kept.map(e => e.id));
    const steps: Step[] = [];
    for (const t of (Array.isArray(s?.steps) ? s.steps : []).slice(0, LIMITS.steps)) {
      const say = str(t?.say, LIMITS.say);
      if (!say) continue;
      const list = (v: unknown) => (Array.isArray(v) ? v : []).map(x => String(x)).filter(x => keptIds.has(x));
      const step: Step = { say, show: list(t.show), mark: list(t.mark) };
      if (keptIds.has(String(t.point))) step.point = String(t.point);
      steps.push(step);
    }
    if (!kept.length || !steps.length) { errors.push(`scene ${si + 1} needs at least one element and one step with "say"`); continue; }
    scenes.push({ heading: str(s.heading, LIMITS.label), layout: LAYOUTS.includes(s.layout) ? s.layout : "rows", elements: kept, steps });
  }
  if (!scenes.length) throw new Error(errors.join("; ") || "no scenes");
  return { board: { title: str(r.title, LIMITS.label) || scenes[0]!.heading, scenes }, errors };
}

export type Maker = (ctx: ExtensionContext, task: string, signal?: AbortSignal) => Promise<string>;

/** Ask the helper for a board; on a broken script, ask once more with what was wrong. */
export async function makeBoard(make: Maker, ctx: ExtensionContext, task: string, signal?: AbortSignal): Promise<Board> {
  let reply = await make(ctx, task, signal);
  try {
    const { board, errors } = checkBoard(jsonIn(reply));
    if (errors.length <= 2) return board; // small faults were fixed; not worth a second call
    reply = await make(ctx, `${task}\n\nYour last board had these faults: ${errors.join("; ")}. Fix them and reply with the whole JSON again.`, signal);
    try { return checkBoard(jsonIn(reply)).board; } catch { return board; }
  } catch (e) {
    reply = await make(ctx, `${task}\n\nYour last reply could not be used (${(e as Error).message}). Reply with ONLY the JSON object.`, signal);
    return checkBoard(jsonIn(reply)).board;
  }
}

const ASK_PROMPT = definePrompt("board-ask", "Whiteboard questions", "Answers what you ask under a whiteboard walkthrough.", `You are Sage, the learner's tutor. They are watching a whiteboard walkthrough of one of your explanations and paused it to ask a question.
Answer in Markdown, in 1 to 4 short sentences unless they ask for more. Use the explanation, the board and the step they were on. Keep to its notation and examples.
If the question shows a misunderstanding, fix it with a fresh, tiny example. Write formulas in LaTeX ($...$). Do not ask them a question back.`);

export function boardFeatures(study: string, agentDir: string, make: Maker = (ctx, task, signal) => subagent(ctx, agentDir, study, BOARD_PROMPT(study), task, signal, []),
  answer: Maker = (ctx, task, signal) => subagent(ctx, agentDir, study, ASK_PROMPT(study), task, signal, [])) {
  return (api: ExtensionAPI) => {
    // JSON {id, q, text, at}: a question asked under a whiteboard (text: the reply it draws; at: the step on screen).
    // Answers through the "sage-board-ask" widget. The pair reaches the tutor with the learner's next message.
    api.registerCommand("sage-board-ask", { description: "(desktop app) answer a question about a whiteboard walkthrough", handler: async (args, ctx) => {
      let p: { id?: unknown; q?: unknown; text?: unknown; at?: unknown };
      try { p = JSON.parse(args); } catch { return; }
      const id = String(p.id ?? ""), q = String(p.q ?? "").trim().slice(0, 2000);
      if (!q) return;
      const reply = (a: string, error = false) => ctx.ui.setWidget("sage-board-ask", [JSON.stringify({ id, a, error })]);
      void answer(ctx, `Explanation on the board:\n${String(p.text ?? "").slice(0, 12_000)}\n\nStep on screen: ${String(p.at ?? "").slice(0, 600) || "(start)"}\n\nLearner asks: ${q}`)
        .then(a => {
          reply(a);
          api.sendMessage({ customType: "sage-board-ask", content: `During the whiteboard walkthrough, the learner asked: "${q}"\nThey were told:\n${a}`, display: false }, { deliverAs: "nextTurn" });
        })
        .catch(e => reply(`Sage could not answer that: ${(e as Error).message}`, true));
    } });
    const dir = join(study, "boards");
    // JSON {id, text}: the reply to walk through. Answers through the "sage-board" widget; the RPC call returns at once.
    api.registerCommand("sage-board", { description: "(desktop app) make a whiteboard walkthrough of a reply", handler: async (args, ctx) => {
      let p: { id?: unknown; text?: unknown };
      try { p = JSON.parse(args); } catch { return; }
      const id = String(p.id ?? ""), body = String(p.text ?? "").trim().slice(0, 12_000);
      const reply = (v: { board?: Board; error?: string }) => ctx.ui.setWidget("sage-board", [JSON.stringify({ id, ...v })]);
      if (!body) return reply({ error: "That reply has no text to walk through." });
      // The same reply always gives the same board: replay is instant and free.
      const file = join(dir, `${createHash("sha256").update(body).digest("hex").slice(0, 16)}.json`);
      if (existsSync(file)) { try { return reply({ board: JSON.parse(readFileSync(file, "utf8")) }); } catch { /* remake it */ } }
      const lesson = lessonStore(study).load(), topic = lesson?.nodes[lesson.current]?.title;
      void makeBoard(make, ctx, `${topic ? `Lesson topic: ${topic}\n\n` : ""}Explanation to walk through:\n${body}`)
        .then(board => { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(board)); reply({ board }); })
        .catch(e => reply({ error: `Sage could not draw this one: ${(e as Error).message}` }));
    } });
  };
}
