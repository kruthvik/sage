// Whiteboard walkthroughs (desktop app): the learner presses "Walk me through it" on a teaching reply, and a helper
// session turns that reply into a short narrated board: scenes of short labels, boxes, arrows, lists and formulas, with
// one spoken sentence per step and a cursor target. The app lays it out (slots, never coordinates), draws each step as it
// is said, and moves the cursor. The script is validated and capped here; a bad script gets one retry with the errors.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { WRITING, definePrompt } from "./prompts.ts";
import { subagent } from "./tools.ts";
import { lessonStore } from "./lesson.ts";
import { compile } from "./expr.ts";
import { findImage } from "./images.ts";
import { ICON_NAMES } from "./board-icons.ts";

export const LAYOUTS = ["rows", "columns", "flow", "grid", "hub"] as const;
export const KINDS = ["text", "box", "list", "math", "code", "arrow", "graph", "table", "note", "icon", "image"] as const;
export const COLORS = ["ink", "blue", "red", "green", "yellow"] as const;
/** graph: curves y = f(x) over x in [x0, x1] with labelled points; table: a small table drawn row by row; note: a sticky
 *  note; icon: one named line icon from board-icons.ts (never an emoji), drawn large, count times as a group; image: a picture from Wikimedia Commons, found here (resolveImages). */
export interface Curve { fx: string; label?: string; color?: typeof COLORS[number] }
export interface El { id: string; type: typeof KINDS[number]; text?: string; items?: string[]; tex?: string; code?: string; from?: string; to?: string; color?: typeof COLORS[number];
  curves?: Curve[]; x?: [number, number]; points?: { x: number; y: number; label?: string }[]; head?: string[]; rows?: string[][];
  query?: string; drawing?: boolean; src?: string; credit?: string; icon?: string; count?: number; label?: string }
export interface Step { say: string; show: string[]; point?: string; mark?: string[] }
export interface Scene { heading: string; layout: typeof LAYOUTS[number]; elements: El[]; steps: Step[] }
export interface Board { title: string; scenes: Scene[] }

/** Bump when the board prompt changes, so replies drawn with the old prompt are drawn again. */
export const BOARD_VERSION = 4;

const LIMITS = { images: 4, scenes: 7, elements: 7, steps: 7, label: 90, item: 70, items: 6, say: 460, code: 600, curves: 3, points: 6, cols: 5, rows: 7, cell: 40, short: 60 };

const BOARD_PROMPT = definePrompt("board", "Whiteboard walkthrough", "Designs a narrated whiteboard lesson from one of Sage's explanations or questions.", `You design a whiteboard lesson from a tutor's explanation: a good teacher at a whiteboard, drawing as they talk and pointing at each part. You are not reading the explanation aloud. You re-teach the same idea the way it works best on a board. The learner may watch the board instead of reading the chat, so the board must teach everything the explanation teaches: every case, rule, example and step, never a summary of it.
Reply with ONE JSON object and nothing else:
{"title": "...", "scenes": [{"heading": "...", "layout": "rows|columns|flow|grid", "elements": [...], "steps": [...]}]}

Elements (each has a unique "id" across the whole board, like "a1"):
- {"id","type":"text","text"}: a short label or keyword
- {"id","type":"box","text","color"?}: a boxed idea; "flow" scenes chain boxes left to right
- {"id","type":"list","items":[...]}: up to 6 short items
- {"id","type":"math","tex"}: a LaTeX formula (no $ signs)
- {"id","type":"code","code"}: a short code or worked-line block
- {"id","type":"arrow","from","to","text"?}: an arrow between two element ids in the same scene
- {"id","type":"graph","curves":[{"fx":"x^2-1","label"?:"f","color"?}],"x":[-3,3],"points"?:[{"x":1,"y":0,"label"?:"root"}]}: a plotted graph of up to 3 curves y = fx, in plain math syntax (x^2, sqrt(x), sin(x), exp(x), ln(x), abs(x), pi), with up to 6 labelled points. Use it whenever a function, rate, slope, growth, intersection or a trend is the point.
- {"id","type":"table","head":["...","..."],"rows":[["...","..."]]}: a small table, up to 5 columns and 7 rows of short cells. Use it for cases side by side, a value table, a ledger or conjugations.
- {"id","type":"note","text"}: a sticky note for a tip, a warning or the common mistake.
- {"id","type":"icon","icon":"cow-name","count"?:10,"label"?:"10 ranchers' cattle"}: a clean line icon, repeated count times (1-12) as a group, with an optional short label under it. "icon" is ONE name from the list at the end. This is how you DRAW the things in an example: people, animals, plants, objects, money, buildings, vehicles. Up to 4 per scene. NEVER use emoji anywhere on the board; they are removed.
- {"id","type":"image","query":"plant cell diagram","text"?:"caption","drawing"?:true}: a real picture found on Wikimedia Commons by 2 to 5 plain English words: a photo of the real thing (an organism, a place, an artwork, an apparatus), or with "drawing": true a clean drawing or clipart. At most 4 on the board; use them where seeing the thing teaches more than words.
color is one of ink, blue, red, green, yellow. Use colour to group or contrast, never to decorate.
Layouts: rows = top to bottom; columns = side by side (compare two things); flow = a process, left to right; grid = 2 per row; hub = the first element in the middle and the others around it (a concept and its parts, causes or examples; join them with arrows).

Steps: {"say": "...", "show": [ids drawn during this sentence], "point": id the cursor points at, "mark": [ids to highlight]}. A board feels smooth when every step shows or points at something new; a step with nothing on screen changing feels like a stall.
- "say" is what you say aloud: two or three natural spoken sentences, at most 70 words, that explain, not announce. Give the why, a concrete example or number, and how it links to what came before ("so this is why...", "compare that with..."). Say formulas in words ("x squared").
- Draw each element in the step where you first talk about it. Everything still hidden at the end of a scene is drawn then.

Why a board at all: the learner pressed "Walk me through it" because reading the chat was not enough. A board earns its place only when it shows what words cannot: where things sit, what moves where, what changes from one line to the next. If a scene could be pasted into the chat as text and lose nothing, it is not doing its job, and learners say the board feels worse than the chat.

Design it for the board:
- Teach the same idea, with the same notation, key examples and numbers. You may reorder it, split it, and add what a board does well: a worked example done line by line, a before/after or right/wrong comparison, a process drawn as a flow, a small diagram of boxes and arrows, a formula built up term by term. Do not add facts that change or go beyond what it teaches.
- Draw, do not write. Anything concrete in the explanation (people, animals, crops, fish, money, a factory, a river, a cell) is drawn as icons or a picture, never as a box with its name in it. A box that says "Shared pasture · 10 ranchers" is text, not a drawing. Draw the pasture instead: an icon "wheat" labelled "shared pasture", an icon "beef" with count 10, an icon "user" labelled "one rancher adds a cow", and arrows for what happens (income → that rancher, less grass → all ten). Numbers you can count (3 firms, 10 boats, 4 cows) are drawn as that many icons. Boxes are for ideas and steps, not for things.
- Show examples, do not tabulate them. An example is a situation, so draw the situation: the things in it as boxes, icons or a picture, and what happens between them as labelled arrows, then the numbers or result beside the part they belong to. A table is the right tool only for a real grid the learner must read across (a value table, a conjugation, a ledger with its columns); it is the wrong tool for "here is one case". For instance, for "a company's bank shows $5,200 but its books show $4,900 because a $300 deposit is still in transit", do not draw a table of balances. Draw two boxes, "Bank: $5,200" and "Books: $4,900", a note "deposit in transit: $300" with an arrow into the bank side, then the adjusted balance both arrive at. Do the same in every subject: forces as arrows on an object, a timeline for events, a number line for an inequality, a graph for change, a labelled picture for anatomy or a place.
- Make every scene visual: each one has at least one box with arrows, graph, picture or formula, not only text and lists. Use flow with arrows for causes and processes, columns for comparisons, hub for a concept and its parts, math built over several steps for derivations, a graph for anything about a function or change. A scene that is only a text list is a last resort.
- Build, do not dump. Reveal one element per step, as you talk about it, and point at it while you do. Mark (highlight) the term that matters at the moment it matters. Draw an arrow when you say "this leads to that". The learner follows the cursor, so a step that shows four things at once loses them.
- Make the scenes one continuous story, not a set of slides. Open each scene (after the first) with a spoken bridge from the last ("We have the two balances; now let's see why they differ."), and when an idea carries on, draw the key element from the last scene again as the first element of the new one, so the learner sees it continue. The heading names what this scene adds.
- The board holds keywords, formulas and shapes; the voice holds the explanation. Never write the spoken sentence on the board. Labels are 1 to 5 words (at most 60 characters); a sentence is a fault.
- One idea per scene and per region. The app lays elements out on a grid in the order you list them: flow = numbered left to right (list them in reading order), rows = top to bottom, columns = one idea each side. Use at most 6 elements. Colour: ink for most things, one accent (blue) for what matters, red only for wrong or danger.
- 3 to 7 scenes, 3 to 7 elements and 3 to 7 steps each; use more scenes rather than cutting content. One idea per scene.
- Teach, do not only show: once or twice, ask a quick question aloud ("What do you think happens if we double x?"), then answer it in the next step. Name the common mistake where there is one, on a note next to the place it happens.
- End with a one-scene recap that points back at each key idea, drawn as a small map of how they connect.
If you are given a question the learner answered, walk through solving it: what it asks, the method, each step to the answer, and, if their answer was wrong or partly right, exactly where it went wrong.

Icon names (use only these): ${ICON_NAMES.join(", ")}`);

/** A JSON object in a model reply (it may wrap it in a fence or a sentence). */
export function jsonIn(reply: string): unknown {
  const a = reply.indexOf("{"), b = reply.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("no JSON object in the reply");
  return JSON.parse(reply.slice(a, b + 1));
}

// Emoji are removed from every board text: the board draws with icons.
const str = (v: unknown, max: number) => typeof v === "string" ? v.replace(/\p{Emoji_Presentation}|\u{FE0F}/gu, "").trim().slice(0, max) : "";
/** The icon a model meant: an exact name, else the first name that starts with (or contains) it. */
export const iconName = (v: unknown) => {
  const n = str(v, 40).toLowerCase().replace(/[\s_]+/g, "-");
  return ICON_NAMES.includes(n) ? n : n.length > 2 ? ICON_NAMES.find(i => i.startsWith(n)) ?? ICON_NAMES.find(i => i.includes(n)) : undefined;
};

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
      else if (type === "graph") {
        // Only curves the app can draw: a formula in x that compiles.
        el.curves = (Array.isArray(e.curves) ? e.curves : []).slice(0, LIMITS.curves).flatMap((c: any) => {
          const fx = str(c?.fx, 120);
          try { compile(fx, ["x"]); } catch { errors.push(`scene ${si + 1}: graph ${id} curve "${fx}" is not a formula in x`); return []; }
          return [{ fx, ...(c.label ? { label: str(c.label, 30) } : {}), ...(COLORS.includes(c.color) ? { color: c.color } : {}) }];
        });
        const [x0, x1] = Array.isArray(e.x) ? e.x.map(Number) : [];
        el.x = Number.isFinite(x0) && Number.isFinite(x1) && x1! > x0! ? [x0!, x1!] : [-5, 5];
        el.points = (Array.isArray(e.points) ? e.points : []).slice(0, LIMITS.points).filter((q: any) => Number.isFinite(Number(q?.x)) && Number.isFinite(Number(q?.y)))
          .map((q: any) => ({ x: Number(q.x), y: Number(q.y), ...(q.label ? { label: str(q.label, 30) } : {}) }));
        if (e.text) el.text = str(e.text, LIMITS.label);
        if (!el.curves!.length && !el.points!.length) { errors.push(`scene ${si + 1}: graph ${id} has nothing to draw`); continue; }
      }
      else if (type === "icon") {
        const name = iconName(e.icon);
        // An unknown name still draws (a plain circle); the error tells the retry what to fix.
        if (!name) errors.push(`scene ${si + 1}: icon ${id} "${str(e.icon ?? e.text, 20)}" is not an icon name from the list (no emoji); use one listed name`);
        el.icon = name ?? "circle";
        const n = Math.round(Number(e.count));
        if (n > 1) el.count = Math.min(n, 12);
        if (e.label) el.label = str(e.label, 40);
      }
      else if (type === "image") {
        el.query = str(e.query, 80); if (e.text) el.text = str(e.text, LIMITS.label); if (e.drawing === true) el.drawing = true;
        if (!el.query) { errors.push(`scene ${si + 1}: image ${id} needs a query`); continue; }
      }
      else if (type === "table") {
        const cell = (v: unknown) => str(typeof v === "number" ? String(v) : v, LIMITS.cell);
        el.head = (Array.isArray(e.head) ? e.head : []).slice(0, LIMITS.cols).map(cell);
        el.rows = (Array.isArray(e.rows) ? e.rows : []).slice(0, LIMITS.rows).filter(Array.isArray).map((r: unknown[]) => r.slice(0, LIMITS.cols).map(cell));
        if (!el.rows!.length) { errors.push(`scene ${si + 1}: table ${id} has no rows`); continue; }
      }
      else {
        el.text = str(e.text, LIMITS.label);
        if ((type === "text" || type === "box") && el.text.length > LIMITS.short) errors.push(`scene ${si + 1}: ${type} ${id} is a sentence; shorten it to a few words`);
      }
      if (!(el.items?.length || el.tex || el.code || el.text || type === "arrow" || type === "graph" || type === "table" || type === "image" || type === "icon")) { errors.push(`scene ${si + 1}: element ${id} is empty`); continue; }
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

/** Find each image element on Wikimedia Commons (at most LIMITS.images, in parallel). One that is not found leaves
 *  the board, with its mentions in the steps; a scene left with nothing to show drops out. */
export async function resolveImages(board: Board, find: typeof findImage = findImage): Promise<Board> {
  const wanted = board.scenes.flatMap(s => s.elements.filter(e => e.type === "image")), keep = wanted.slice(0, LIMITS.images);
  await Promise.all(keep.map(async e => {
    const hit = await find(e.query!, undefined, fetch, e.drawing).catch(() => null);
    if (hit) { e.src = hit.url; e.credit = `${hit.title} · ${hit.credit}${hit.license ? ` · ${hit.license}` : ""}`; }
  }));
  const gone = new Set(wanted.filter(e => !e.src).map(e => e.id));
  if (!gone.size) return board;
  for (const s of board.scenes) for (const e of s.elements) if (e.type === "arrow" && (gone.has(e.from!) || gone.has(e.to!))) gone.add(e.id);
  const ids = (v?: string[]) => v?.filter(x => !gone.has(x));
  const scenes = board.scenes.map(s => {
    const elements = s.elements.filter(e => !gone.has(e.id));
    return { ...s, elements, steps: s.steps.map(t => ({ ...t, show: ids(t.show)!, mark: ids(t.mark), point: t.point && gone.has(t.point) ? undefined : t.point })) };
  }).filter(s => s.elements.length);
  return { ...board, scenes: scenes.length ? scenes : board.scenes };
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
If the question shows a misunderstanding, fix it with a fresh, tiny example. Write formulas in LaTeX ($...$). Do not ask them a question back. ${WRITING}`);

export function boardFeatures(study: string, agentDir: string, make: Maker = (ctx, task, signal) => subagent(ctx, agentDir, study, BOARD_PROMPT(study), task, signal, []),
  answer: Maker = (ctx, task, signal) => subagent(ctx, agentDir, study, ASK_PROMPT(study), task, signal, []), find: typeof findImage = findImage) {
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
      const file = join(dir, `${createHash("sha256").update(`${BOARD_VERSION}\n${body}`).digest("hex").slice(0, 16)}.json`);
      if (existsSync(file)) { try { return reply({ board: JSON.parse(readFileSync(file, "utf8")) }); } catch { /* remake it */ } }
      const lesson = lessonStore(study).load(), topic = lesson?.nodes[lesson.current]?.title;
      void makeBoard(make, ctx, `${topic ? `Lesson topic: ${topic}\n\n` : ""}Explanation to walk through:\n${body}`)
        .then(b => resolveImages(b, find))
        .then(board => { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(board)); reply({ board }); })
        .catch(e => reply({ error: `Sage could not draw this one: ${(e as Error).message}` }));
    } });
  };
}
