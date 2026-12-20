#!/usr/bin/env bun
// Poster eval: small models write poster specs from the real maker prompt, and Sage's own checks score them. Run it after
// changing poster.ts or resource-prompts.ts (2026-12-09: "run testing with smaller models ... to test and improve this
// continuously"). Each run: the spec, one fix round with Sage's "Not saved" list (as the app does), then the drawn page and
// its PDF; a one-page sheet must print on one page.
//   bun poster-eval.ts [--models haiku,agy,luna,terra] [--kinds onepage,cheatsheet] [--out <dir>]
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checkPoster, posterHtml, posterWords, type Poster } from "./poster.ts";
import { MAKER_RULES, POSTER_GUIDE, RECIPES } from "./resource-prompts.ts";
import { printPdf, missingSubtopics } from "./resources.ts";
import type { ResourceType } from "./resource-kinds.ts";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const out = arg("out", join(tmpdir(), "sage-poster-eval")); mkdirSync(out, { recursive: true });

/** A model run from its CLI: the prompt goes in on stdin (or as the argument for agy), the reply comes back as text. */
const RUNNERS: Record<string, (prompt: string) => string[]> = {
  haiku: () => ["claude", "-p", "--model", "haiku"],
  agy: p => [process.env.AGY_BIN ?? "agy","--model", "gemini-4-hydrogen-low", "--mode", "plan", "--print-timeout", "300s", "-p", p],
  luna: () => ["codex", "exec", "--skip-git-repo-check", "-m", "gpt-6.1-luna", "-"],
  terra: () => ["codex", "exec", "--skip-git-repo-check", "-m", "gpt-6.1-terra", "-"],
};
async function ask(model: string, prompt: string) {
  const cmd = RUNNERS[model]!(prompt), viaArg = cmd.includes(prompt);
  const p = Bun.spawn(cmd, { stdin: viaArg ? "ignore" : new Blob([prompt]), stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => p.kill(), 420_000);
  const [text, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]); clearTimeout(timer);
  return text.trim() ? text : err;
}
/** The first JSON object in a reply (models wrap it in prose or a code fence). */
function specOf(reply: string): unknown {
  const s = reply.replace(/```(?:json)?/g, ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return undefined; }
}

// A real lesson plan (APES unit 5, the 2026-12-07 cram) so coverage is checked the way the app checks it.
const PLAN = [
  ["Tragedy of the commons", ["tragedy of the commons", "bycatch", "fishery quotas"]],
  ["Forestry", ["clear-cutting", "selective cutting", "shelterwood", "reforestation"]],
  ["Agriculture and irrigation", ["drip irrigation", "furrow irrigation", "salinization", "waterlogging", "green revolution"]],
  ["Pest control", ["pesticide resistance", "integrated pest management", "biological control"]],
  ["Meat production and mining", ["CAFOs", "rotational grazing", "surface mining", "mine reclamation"]],
] as const;
const subtopics = PLAN.flatMap(([, s]) => [...s]);
const brief = (kind: ResourceType) => [MAKER_RULES, POSTER_GUIDE, `## Your task\nMake: ${kind}, on the lesson "APES Unit 5: land and water use" (all nodes). ${RECIPES[kind]}`,
  `Lesson plan (each node's subtopics in brackets):\n${PLAN.map(([t, s], i) => `${i + 1}. ${t} [${s.join("; ")}]`).join("\n")}\nWhat the exam tests: AP Environmental Science multiple choice and free response on unit 5.`,
  `The learner's graded misses:\n- "Shelterwood harms habitat right after the first harvest." (wrong: it keeps mature trees)\n- "A bigger total means more per person." (forgot to divide by population)`,
  "You cannot call tools here. Reply with ONLY the poster spec as one JSON object: no prose, no code fence."].join("\n\n");

const problemsOf = (spec: unknown, kind: string) => {
  const p = checkPoster(spec, kind);
  if (!p.length && kind !== "onepage") { const m = missingSubtopics(JSON.stringify(spec), subtopics); if (m.length) p.push(`These plan subtopics are missing: ${m.join("; ")}. Give each its line or box.`); }
  return p;
};

/** The PDF's page count (Chrome writes one /Type /Page object per page). */
async function pagesOf(html: string, pdf: string) {
  try { await printPdf(html, pdf); return String((readFileSync(pdf, "latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length); }
  catch (e) { return `pdf failed: ${(e as Error).message}`; }
}
// --rerender <dir>: draw the specs a run saved again, with no model calls (after a change to the poster's look).
const again = arg("rerender", "");
if (again) {
  for (const f of readdirSync(again).filter(f => f.endsWith(".json")).sort()) {
    const spec = JSON.parse(readFileSync(join(again, f), "utf8")) as Poster, kind = f.replace(/\.json$/, "").split("-").pop()!;
    const html = posterHtml(spec, "sage", kind, "", kind === "onepage"), name = f.replace(/\.json$/, "");
    writeFileSync(join(out, `${name}.html`), html);
    console.log(`${name}: ${spec.sections.length} boxes, ${posterWords(spec.sections)} words, ${await pagesOf(html, join(out, `${name}.pdf`))} PDF pages`);
  }
  process.exit(0);
}

const models = arg("models", "haiku,agy").split(","), kinds = arg("kinds", "onepage,cheatsheet").split(",") as ResourceType[];
const rows: string[] = [];
await Promise.all(models.flatMap(model => kinds.map(async kind => {
  const name = `${model}-${kind}`, t0 = Date.now(), reply = await ask(model, brief(kind));
  let spec = specOf(reply);
  if (spec === undefined) { writeFileSync(join(out, `${name}.reply.txt`), reply); rows.push(`${name}: no JSON in the reply (${reply.trim().slice(0, 120) || "empty"})`); return; }
  const first = spec === undefined ? ["no JSON"] : problemsOf(spec, kind);
  if (first.length && spec !== undefined) spec = specOf(await ask(model, `${brief(kind)}\n\nYour last spec:\n${JSON.stringify(spec)}\n\nNot saved. Fix these and reply with the whole corrected spec:\n- ${first.join("\n- ")}`)) ?? spec;
  const last = spec === undefined ? ["no JSON"] : problemsOf(spec, kind);
  writeFileSync(join(out, `${name}.json`), JSON.stringify(spec, null, 2));
  let pages = "-";
  if (spec !== undefined && Array.isArray((spec as Poster).sections)) {
    const html = posterHtml(spec as Poster, "sage", kind, "", kind === "onepage");
    writeFileSync(join(out, `${name}.html`), html);
    pages = await pagesOf(html, join(out, `${name}.pdf`));
  }
  const s = spec as Poster | undefined;
  rows.push(`${name}: first try ${first.length ? `${first.length} problems (${first[0]!.slice(0, 90)})` : "clean"}; after fix ${last.length ? `${last.length} left (${last.join(" | ").slice(0, 160)})` : "clean"}; ${s?.sections?.length ?? 0} boxes, ${s ? posterWords(s.sections) : 0} words, ${pages} PDF pages; ${Math.round((Date.now() - t0) / 1000)}s`);
})));
console.log(rows.sort().join("\n"));
console.log(`Pages and specs: ${out}`);
