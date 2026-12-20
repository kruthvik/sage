// Keeps a long lesson's tutor sharp (context rot). Two causes, seen in the 2026-12-07 accounting cram (3 h, ~80k tokens):
// 1. Old source reads filled the context: about 60% of it was `read` results (textbook pages, screenshots) the tutor had
//    long since taught from. They are re-fetchable, so the model sees a short stub instead (tool-result clearing; the
//    saved transcript keeps everything, so the chat the learner scrolls is unchanged).
// 2. The learner's standing requests ("questions from the Wiley screenshots, not the book", "thorough lessons, fast
//    activities") lived only deep in the history, and the tutor drifted from them (multi-turn drift: Laban et al. 2025).
//    A helper keeps them as a short list on the lesson; the list goes with the learner's latest message every turn,
//    and the learner sees and edits it in the lesson panel.
// A bare "continue" is also read against the lesson's state, so it resumes the lesson instead of starting practice.
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { lessonStore, MAX_REQUESTS, parkedSet, refreshFooter, type Lesson } from "./lesson.ts";
import { subagent } from "./tools.ts";
import { definePrompt } from "./prompts.ts";

/** Tool results the tutor can fetch again: past these, an old result is only weight. */
const REFETCHABLE = new Set(["read", "read_source", "bash", "grep", "find", "ls", "run", "web", "codemode"]);
/** Learner turns kept whole; the cut moves in steps, so the cached prompt prefix changes only every few turns. */
const KEEP_TURNS = 4, STEP = 6;

type Msg = { role: string; content?: unknown; toolName?: string };
const textOf = (content: unknown) => typeof content === "string" ? content
  : Array.isArray(content) ? content.map(c => (c as { type?: string; text?: string })?.type === "text" ? (c as { text: string }).text : "").join("") : "";

/** The context the model sees: refetchable tool results older than the kept turns become a short stub. */
export function trimStale<M extends Msg>(messages: M[]): M[] {
  const users = messages.flatMap((m, i) => m.role === "user" ? [i] : []);
  const keepFrom = Math.floor(Math.max(0, users.length - KEEP_TURNS) / STEP) * STEP;
  const cut = keepFrom > 0 ? users[keepFrom]! : 0;
  return messages.map((m, i) => {
    if (i >= cut || m.role !== "toolResult" || !REFETCHABLE.has(m.toolName ?? "")) return m;
    const body = textOf(m.content), images = Array.isArray(m.content) && m.content.some(c => (c as { type?: string })?.type === "image");
    if (body.length < 600 && !images) return m;
    return { ...m, content: [{ type: "text", text: `[Earlier ${m.toolName} result (${images ? "an image" : `${body.length} characters`}), left out to keep your context focused. It began: ${body.slice(0, 160).replace(/\s+/g, " ")}… Your replies after it hold what you took from it; call the tool again for the exact text.]` }] };
  });
}

const BARE = /^\s*(ok(ay)?[,.]?\s*)?(continue|go on|keep going|carry on|next|proceed|go ahead|resume)\s*(please|pls)?\s*[.!]*\s*$/i;
const WORDS: Record<string, number> = { five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50 };
const COUNT = new RegExp(`\\b(\\d{1,3}|${Object.keys(WORDS).join("|")})\\s+(?:more\\s+|new\\s+|other\\s+)?(?:[a-z-]+\\s+){0,2}?(questions|qs|problems|exercises|mcqs|flashcards)\\b`, "i");
/** The number of questions the learner asked for in this message, if any ("give me 25 questions"; 2026-12-01: "I asked
 *  you for 25 questions, and you still give me 6"). Between 2 and 200, so "1 question" or a year is not a count. */
export function askedCount(said: string) {
  const m = said.match(COUNT), n = m ? WORDS[m[1]!.toLowerCase()] ?? Number(m[1]) : NaN;
  return n >= 2 && n <= 200 ? n : undefined;
}
/** What the latest learner message needs beside it: their standing requests, and what a bare "continue" means now. */
export function latestNote(lesson: Lesson | undefined, said: string, parked?: string) {
  const parts: string[] = [];
  // 2026-12-14 (drill, Spanish pronouns): writing while a set was open was blocked, so the learner closed the set to
  // write and lost it. Now the set waits and the app shows Back to the questions (lesson.ts parkedSet).
  if (parked !== undefined) parts.push(`They wrote this while your question set "${parked}" was open. That set is set aside, not lost: the app shows them a Back to the questions button that reopens it with their answers kept. Answer what they wrote fully, then END your reply: no new question, activity or question_set. Only if what they wrote changes what the set should ask (a new focus, mix or difficulty), call question_set with a new set instead; it replaces the old one.`);
  if (lesson?.requests?.length) parts.push(`The learner's standing requests for this lesson (they still hold; follow each one in this reply; a newer request wins over an older one):\n${lesson.requests.map(r => `- ${r}`).join("\n")}`);
  const count = askedCount(said);
  if (count) parts.push(`They asked for ${count} questions: give exactly ${count}, not fewer. One question_set holds up to 30; more go on back-to-back forms. If a limit really forces fewer, say so in one line.`);
  const node = lesson?.nodes[lesson.current];
  if (BARE.test(said) && node) parts.push(node.taughtAt || node.shortTermAt
    ? `"${said.trim()}" = go on with what was running before the last detour: the next activity on this node (or the next section, if you stopped mid-explanation).`
    : `"${said.trim()}" = go on with the LESSON where it stopped: teach the next part of this node. Not a practice question.`);
  return parts.length ? `\n\n<host_note>(From the app, not typed by the learner.)\n${parts.join("\n\n")}\n</host_note>` : "";
}

/** The note on the latest learner message only (a deep copy: the saved transcript never changes). */
export function withNote<M extends Msg>(messages: M[], lesson: Lesson | undefined): M[] {
  // A host action (lesson.ts hostAction) reaches the model as a user turn too: the note goes on the newest of either.
  const at = messages.findLastIndex(m => m.role === "user" || m.role === "custom");
  if (at < 0) return messages;
  const m = messages[at]!, set = m.role === "user" ? parkedSet(messages as any[]) : null;
  const note = latestNote(lesson, textOf(m.content), set ? String(set.args.title ?? "Question set") : undefined);
  if (!note) return messages;
  const content = typeof m.content === "string" ? m.content + note : [...(Array.isArray(m.content) ? m.content : []), { type: "text", text: note }];
  return messages.map((x, i) => i === at ? { ...x, content } : x);
}

const REQUESTS_PROMPT = definePrompt("requests", "Standing requests", "Keeps the short list of the learner's lasting requests for the open lesson, which the tutor sees with every message.",
  `You keep the list of a learner's STANDING REQUESTS for one lesson with an AI tutor: lasting instructions about how to teach, pace, question, word, format or source the rest of the lesson. Examples: "Base practice questions on my Wiley screenshots and PDFs, not the textbook", "Keep lessons thorough; make activities faster", "Word questions plainly; never write 'the textbook's'", "Use journal-entry tables for entries".
Not standing requests: questions about the subject, one-off requests ("explain that again", "give me an example"), answers to questions, "continue", complaints about one reply with nothing to keep.
You get the current list and the learner's newest message. Update the list:
- Add each new standing request as one short imperative sentence in plain words, keeping their key words (names of sources, formats).
- When the message refines, corrects or contradicts an item ("no, I meant everything but the book"), rewrite that item; do not keep both.
- Remove an item only when they drop it.
- At most ${MAX_REQUESTS} items; merge close ones.
Reply with JSON only: {"list": ["...", "..."]}. When nothing changes, reply with the current list as it is.`);

/** The helper's list, or undefined when its reply cannot be read (the old list then stays). */
export function parseRequests(reply: string): string[] | undefined {
  try {
    const list = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)).list;
    if (!Array.isArray(list) || !list.every(x => typeof x === "string")) return undefined;
    return list.map(s => s.trim().replace(/\s+/g, " ").slice(0, 240)).filter(Boolean).slice(0, MAX_REQUESTS);
  } catch { return undefined; }
}

/** Is this input worth asking the helper about? The learner's own typed words; a host message only when it quotes them. */
export function mayHoldRequest(text: string, source: string) {
  const t = text.trim();
  if (!t || t.startsWith("/") || BARE.test(t) || t.length < 12) return false;
  return source !== "extension" || /\blearner\b[^"]{0,80}"[^"]{15,}"/.test(t);
}

export type Asker = (ctx: ExtensionContext, system: string, input: string) => Promise<string>;
export function contextFeatures(study: string, agentDir: string, ask: Asker = (ctx, system, input) => subagent(ctx, agentDir, study, system, input, undefined, [])) {
  return (api: ExtensionAPI) => {
    const store = lessonStore(study);
    let queue = Promise.resolve();
    api.on("context", e => ({ messages: withNote(trimStale(e.messages as Msg[]), store.load()) as typeof e.messages }));
    api.on("input", (e, ctx) => {
      if (!mayHoldRequest(e.text, e.source)) return;
      const topic = store.load()?.topic;
      if (!topic) return;
      // One at a time, in order, in the background: the lesson's own turn never waits for it.
      queue = queue.then(async () => {
        const before = store.load()?.requests ?? [];
        const reply = await ask(ctx, REQUESTS_PROMPT(study), `Current list:\n${JSON.stringify(before)}\n\nNewest message:\n${e.text.slice(0, 4000)}`).catch(() => "");
        const list = parseRequests(reply);
        const fresh = store.load(); // the lesson may have changed while the helper ran
        if (!list || !fresh || fresh.topic !== topic || JSON.stringify(list) === JSON.stringify(fresh.requests ?? [])) return;
        fresh.requests = list;
        store.save(fresh);
        refreshFooter(study, ctx); // the lesson panel shows the new list
      });
    });
  };
}
