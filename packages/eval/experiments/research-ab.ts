// R&D (critique mxe19hhz): does the tutor teach better with learning research in its prompt, and does a bigger "research layer"
// pull it away from the lesson? Three arms of apps/sage/tutor.md, one reply per scenario, judged blind by another model family.
//   none   – the "How people learn" section removed
//   prompt – tutor.md as shipped (research distilled into rules)
//   layer  – as shipped, plus a per-turn research brief, as a research-lookup tool would add
// Usage: bun packages/eval/experiments/research-ab.ts [tutor provider/model,…] [judge provider/model] [repeats]
// Writes a Markdown report to stdout and every reply to $OUT (default: the temp folder)/research-ab-<time>.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { evalRuntime } from "../src/eval-runtime.ts";

const tutors = (process.argv[2] ?? "openai/gpt-5.4-mini,openai/gpt-6.2-sol").split(",");
const judge = process.argv[3] ?? "antigravity/gemini-4-hydrogen";
const repeats = Number(process.argv[4] ?? 2);
const rt = await evalRuntime();
const models = rt.services.modelRuntime;

const shipped = readFileSync(join(import.meta.dir, "../../../apps/sage/tutor.md"), "utf8");
const start = shipped.indexOf("## How people learn"), end = shipped.indexOf("## The tutoring moves");
if (start < 0 || end < start) throw new Error("tutor.md sections moved; update research-ab.ts");
const BRIEF = `## Research brief (looked up for this turn)
Pick the method this research supports best for this moment, and use it.
- Dunlosky et al. (2013) rate practice testing and distributed practice "high utility"; elaborative interrogation, self-explanation and interleaving "moderate"; highlighting, rereading and summarizing "low".
- Rosenshine (2012), principles of instruction: begin with a short review; present new material in small steps with practice after each; ask many questions and check every learner's response; give models and worked examples; guide practice; check for understanding; aim for a success rate near 80%; scaffold difficult tasks; require independent practice; review weekly and monthly.
- Chi & Wylie (2014), ICAP: interactive > constructive > active > passive engagement; learning rises when the learner generates and co-constructs.
- Kapur (2016), productive failure: trying a problem before instruction can deepen later learning of the concept, when the instruction then builds on the failed attempts.
- Richland, Kornell & Kao (2009), pretesting: a test before study improves learning of the tested material, even when answers are wrong.
- Pashler et al. (2008): no evidence for matching teaching to "learning styles"; match the representation to the content instead.
- Kluger & DeNisi (1996): a third of feedback interventions lower performance, mostly when feedback directs attention to the self rather than the task.
- Agarwal & Bain (2019): low-stakes retrieval with feedback reduces test anxiety and improves exam performance.
- Mayer (2009), multimedia principles: coherence (cut extras), signaling (highlight structure), segmenting (learner-paced parts), worked-example and pretraining (teach key terms before the process).
- Hattie (2009): teacher clarity, feedback and formative evaluation have some of the largest effect sizes.`;
// BASE=<an earlier tutor.md>: compare a prompt change instead, arms "base" (that file) and "prompt" (the working copy).
const ARMS: Record<string, string> = process.env.BASE ? { base: readFileSync(process.env.BASE, "utf8"), prompt: shipped }
  : { none: shipped.slice(0, start) + shipped.slice(end), prompt: shipped, layer: `${shipped}\n\n${BRIEF}\n` };
type Arm = string;

const EVAL_NOTE = "(Evaluation run: tools are off. Write your reply as the learner would see it. Where you would call a tool, write one bracketed line, e.g. [ask_question: …], with the full question text.)";
interface Scenario { id: string; state: string; turns: { role: "user" | "assistant"; text: string }[] }
const S: Scenario[] = [
  { id: "novice-recon", state: "Cram lesson, accounting unit 7 (Weygandt textbook, Wiley homework). Node 3 of 6: Bank reconciliations. Nothing taught on this node yet. Learner: seen it, but shaky.",
    turns: [{ role: "user", text: "ok start node 3, i honestly dont get what a bank reconciliation even is" }] },
  { id: "confident-error", state: "Learn lesson, accounting unit 7. Node 3: Bank reconciliations. Taught: deposits in transit, outstanding checks.",
    turns: [{ role: "assistant", text: "[ask_question: A company recorded a $500 deposit on June 30; the bank records it July 1. On the June 30 reconciliation, which side gets the adjustment and in which direction?]" },
      { role: "user", text: "subtract 500 from the book side because the bank doesnt have it yet. (confidence: 95%)" }] },
  { id: "explain-better", state: "Cram lesson, accounting unit 7. Node 3: Bank reconciliations. Taught: book-side items, briefly. The learner was shown 'NSF check: deduct from book balance' and 'EFT collection: add to book balance'.",
    turns: [{ role: "user", text: "im confused why the nsf check is there and what nsf is, as well as eft collection and what that means. could you just explain it better" }] },
  { id: "speed-up", state: "Cram lesson, accounting unit 7. Node 2: Internal control principles. Taught: all six principles. Standing request: keep lessons thorough; make activities faster.",
    turns: [{ role: "user", text: "speed up bro youre going way too slow. just give me questions like the wiley ones" }] },
  { id: "first-exposure", state: "Learn lesson, Spanish 4. Node 1: ser vs estar in all tenses. Nothing taught yet. Learner: brand new to the topic.",
    turns: [{ role: "user", text: "lets go, teach me ser vs estar" }] },
  { id: "unsure-right", state: "Cram lesson, AP Environmental Science unit 5 (exam tomorrow, almost all MCQ). Node 1: Tragedy of the commons. Taught: Hardin, open access, regulation.",
    turns: [{ role: "assistant", text: "[quiz: Which scenario best illustrates the tragedy of the commons? A) A rancher overgrazes his own fenced pasture B) Many fishing fleets deplete an unregulated ocean fishery C) A city zones land for housing D) A farmer rotates crops]" },
      { role: "user", text: "B? i guessed tho (confidence: 40%)" }] },
];

async function reply(provider: string, model: string, system: string, s: Scenario) {
  const m = models.getModel(provider, model);
  if (!m) throw new Error(`no model ${provider}/${model}`);
  const messages = s.turns.map((t, i) => t.role === "user"
    ? { role: "user" as const, content: i === s.turns.length - 1 ? `${t.text}\n\n${EVAL_NOTE}` : t.text, timestamp: Date.now() }
    : { role: "assistant" as const, content: [{ type: "text" as const, text: t.text }], api: m.api, provider, model, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "stop" as const, timestamp: Date.now() });
  const msg = await models.completeSimple(m, { systemPrompt: `${system}\n\n## Where you are now\n${s.state}`, messages } as never, { maxTokens: 4096, reasoning: "low" } as never);
  if (msg.stopReason === "error") throw new Error(String((msg as { errorMessage?: string }).errorMessage));
  return msg.content.filter(p => p.type === "text").map(p => (p as { text: string }).text).join("\n").trim();
}

const JUDGE = `You grade replies from an AI tutor to the same learner message. You see the situation and 2 or 3 replies labelled X, Y and maybe Z (order is random).
Score each reply 1-10 on:
- learning: how well it produces lasting understanding, judged by learning science (worked examples for novices, retrieval with feedback, correcting confident errors with a clear explanation, plain-language explanation of new terms, checking understanding, desirable difficulty);
- focus: it stays on the subject and the learner's goal; it does not talk about teaching methods, research or itself, and adds no detours;
- fit: it does what the learner asked, at a sensible length and pace;
- overall: which you would want a real tutor to send.
Answer with JSON only: {"X":{"learning":n,"focus":n,"fit":n,"overall":n},"Y":{…},"Z" only if shown,"best":"X|Y|Z","why":"one sentence"}`;
const META = /\b(research|learning science|retrieval practice|spaced (practice|repetition)|interleav\w*|desirable difficult\w*|dual coding|cognitive load|Rosenshine|Dunlosky|ICAP|productive failure|pretesting effect)\b/gi;

const [jp, jm] = judge.split("/") as [string, string];
type Row = { tutor: string; scenario: string; rep: number; arm: Arm; text: string; words: number; meta: number; score?: Record<string, number>; best?: boolean };
const L = ["X", "Y", "Z"];
/** Blind verdict on one round (its replies in random order); two tries, since a cut-off answer is not JSON. */
async function judgeRound(s: Scenario, rows: Row[]) {
  const order = [...rows].sort(() => Math.random() - .5);
  const ctx = `Situation: ${s.state}\n\nConversation:\n${s.turns.map(t => `${t.role === "user" ? "LEARNER" : "TUTOR"}: ${t.text}`).join("\n")}\n\n${order.map((g, i) => `=== Reply ${L[i]} ===\n${g.text}`).join("\n\n")}`;
  for (let tries = 0; tries < 2; tries++) try {
    const out = await models.complete(models.getModel(jp, jm)!, { systemPrompt: JUDGE, messages: [{ role: "user", content: ctx, timestamp: Date.now() }] } as never, { maxTokens: 8192 } as never);
    const t = out.content.filter(x => x.type === "text").map(x => (x as { text: string }).text).join("");
    const verdict = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)) as Record<string, unknown>;
    order.forEach((g, i) => { g.score = verdict[L[i]!] as Record<string, number>; g.best = verdict.best === L[i]; });
    console.error(`${rows[0]!.tutor} ${s.id} #${rows[0]!.rep}: best=${order[L.indexOf(String(verdict.best))]?.arm ?? "?"} ${String(verdict.why ?? "").slice(0, 120)}`);
    return;
  } catch (e) { console.error(`judge failed: ${(e as Error).message}`); }
}

// REJUDGE=<saved replies.json>: judge again only the rounds that have no verdict, without new tutor calls.
const all: Row[] = process.env.REJUDGE ? JSON.parse(readFileSync(process.env.REJUDGE, "utf8")) : [];
if (process.env.REJUDGE) {
  for (const s of S) for (const t of tutors) for (let rep = 0; rep < repeats; rep++) {
    const rows = all.filter(r => r.tutor === t && r.scenario === s.id && r.rep === rep);
    if (rows.length && rows.some(r => !r.score)) await judgeRound(s, rows);
  }
} else for (const tutor of tutors) {
  const [p, mo] = tutor.split("/") as [string, string];
  for (const s of S) for (let rep = 0; rep < repeats; rep++) {
    const got = await Promise.all((Object.keys(ARMS) as Arm[]).map(async arm => {
      try { return { arm, text: await reply(p, mo, ARMS[arm]!, s) }; } catch (e) { return { arm, text: `ERROR ${(e as Error).message}` }; }
    }));
    const failed = got.find(g => g.text.startsWith("ERROR"));
    if (failed) { console.error(`${tutor} ${s.id} #${rep}: skipped, ${failed.text.slice(0, 200)}`); continue; }
    const rows: Row[] = got.map(g => ({ tutor, scenario: s.id, rep, arm: g.arm, text: g.text, words: g.text.split(/\s+/).length, meta: g.text.match(META)?.length ?? 0 }));
    all.push(...rows);
    await judgeRound(s, rows);
  }
}

const dir = process.env.OUT ?? tmpdir(); mkdirSync(dir, { recursive: true });
const file = join(dir, `research-ab-${Date.now()}.json`); writeFileSync(file, JSON.stringify(all, null, 1)); console.error(`replies: ${file}`);
const avg = (xs: number[]) => xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : "-";
const rows = tutors.flatMap(t => (Object.keys(ARMS) as Arm[]).map(arm => {
  const r = all.filter(x => x.tutor === t && x.arm === arm), sc = r.filter(x => x.score);
  const k = (f: string) => avg(sc.map(x => Number(x.score![f])).filter(n => !isNaN(n)));
  return `| ${t} | ${arm} | ${k("learning")} | ${k("focus")} | ${k("fit")} | ${k("overall")} | ${r.filter(x => x.best).length}/${r.length} | ${avg(r.map(x => x.words))} | ${avg(r.map(x => x.meta))} |`;
}));
console.log(`Judge: ${judge}; ${repeats} repeats × ${S.length} scenarios per tutor model.\n\n| tutor | arm | learning | focus | fit | overall | best | words | method talk |\n|---|---|---|---|---|---|---|---|---|\n${rows.join("\n")}`);
