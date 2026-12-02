// Study resources the learner asks for (/make, or the app's "Make" menu): cheat sheets, study guides, flashcards,
// practice tests and more, written from the lesson, the learner's real mistakes and their sources. Saved as files in
// study/resources and shown in the browser pane. They never change mastery: only graded activities do.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { PASS } from "./mastery.ts";
import { lessonStore, ownerSession, refreshFooter, show, slug, sourcesDir, text, type Lesson } from "./lesson.ts";
import { definePrompt } from "./prompts.ts";
import { subagent } from "./tools.ts";
import { jsonIn } from "./board.ts";

/** The cheat sheet: a 5-minute review right before the learner uses the topic (the exam, if there is one). Made on
 *  request, and by the host when a lesson ends (endSheetTask). */
export const CHEATSHEET = [
  "A one-page cheat sheet I can review in 5 minutes right before I use this (the exam, if there is one). A compact study map, not an explanation: bullets and tables, no paragraph over two lines, about 400-700 words, only what I need, the points that cost the most marks or mistakes first. These sections, in order:",
  "1. `# <topic>` and one line: what it is, in plain words.",
  "2. **The big picture**: one small table or arrow chain (A → B → C) of how the ideas connect, or the decision path for which rule to use (\"if you see X → use Y\").",
  "3. **Core rules**: per node, its rules, formulas ($…$), steps or definitions, one line each. Bold the trigger words that tell me a rule applies. Put the single most important rule in a `> [!IMPORTANT]` callout.",
  "4. **Tell them apart**: a table of the look-alikes I could confuse: what differs, how to spot which one it is, an example of each.",
  "5. **Examples**: 3-5 short worked examples, in the exam's format if there is one, from real life where it fits: the key step and the **answer**, at most 3 lines each.",
  "6. **My mistakes**: each real miss below as \"You wrote: …\" (my own words, quoted exactly) → the fix as a one-line rule. Then 2-3 common traps I haven't hit yet.",
  "7. **Before you start**: a checklist (`- [ ]`, 4-6 items) of what to check on every question for this topic (what is asked, units, signs, format, allowed aids…).",
  "8. **Rapid recall**: 5-8 numbered quick questions on what I'm most likely to forget (my misses first). One-line answers under `## Answers` at the very end, so I can cover them.",
  "Only facts you are sure of (check the sources), in the terms and methods my sources use, and nothing I wasn't taught.",
].join("\n");

/** type → [menu label, what to write]. "file" types are saved with make_resource; the others are a map or a reply. */
export const RESOURCES = {
  cheatsheet: ["Cheat sheet", "file", CHEATSHEET],
  // guide … other: what a resource chat (studio.ts) and the helper are told to make
  guide: ["Study guide", "file", "Per node: the main ideas in plain words and its key terms. Then 8-12 short-answer questions and 2-3 long-answer questions, with an answer key at the end under '## Answers'."],
  flashcards: ["Flashcards", "file", "15-30 cards, one fact, rule or distinction per card. The front asks for recall (not recognition), the back answers in one or two lines. Pass them as `cards`, not markdown."],
  test: ["Practice test", "file", "A full practice test in the exam's real format, length and mark allocation. If the sources have past papers or sample questions, mimic them (style, wording, traps). New questions, not ones already asked. A '## Mark scheme' at the end with marks per point."],
  worked: ["Worked examples", "file", "4-8 solved problems in the exam's format, each step explained (most on the hardest step), each with the trap to avoid."],
  mistakes: ["My mistakes", "file", "Every real mistake listed below, grouped by node: what I answered (quoted exactly, as \"You wrote: …\"), why it's wrong, the right idea, and a one-line rule to avoid it next time. If there are none, say so in one line and do not call make_resource."],
  faq: ["FAQ", "file", "15-25 questions a learner would really ask about this material, from basic to subtle, grouped by topic, each answered in 2-5 sentences. Cite the source file and page after each answer, like [notes.pdf p.12], when it comes from the sources."],
  summary: ["Summary", "file", "A one-page briefing: what the topic is, the main ideas in order and how they connect, then 5 key takeaways."],
  glossary: ["Glossary", "file", "Every term the lesson uses, A-Z, each with a one-line definition and a short example. Mark terms that are easy to confuse with each other."],
  timeline: ["Timeline", "file", "The events, steps or stages in order, as a table: when or step, what happens, why it matters."],
  other: ["Something else", "file", "Exactly what the learner asked for, in the form that serves it best (a formula sheet, a worksheet, blank templates to fill, a printable checklist, an interactive drill…)."],
  mindmap: ["Mind map", "map", "Call map with a mermaid `mindmap` of the whole topic (at most ~25 boxes). Do not call make_resource."],
  audio: ["Listening recap", "reply", "A spoken-style recap of 300-600 words as a normal reply (no tool, no tables, no symbols: say formulas in words), so I can play it with Read aloud."],
  activity: ["Interactive activity", "activity", "An interactive activity on the current idea with the activity tool (a template or your own page), graded as usual."],
} as const;
export type ResourceType = keyof typeof RESOURCES;
const FILE_TYPES = (Object.keys(RESOURCES) as ResourceType[]).filter(k => RESOURCES[k][1] === "file");

/** Filed by itself: one folder per lesson, so the learner never sorts anything. Made before the session has a lesson:
 *  one folder per session, so a new session never shows another session's files. */
const resourcesDir = (study: string, lesson?: Lesson) => join(study, "resources", ...(lesson ? [slug(lesson.topic)] : ownerSession(study) ? ["sessions", ownerSession(study)] : []));
const sheetFile = (study: string, lesson: Lesson) => join(resourcesDir(study, lesson), `${slug(`${lesson.topic} cheat sheet`)}.md`);

/** This lesson's saved resources plus the ones this session made before it had a lesson, newest first. */
export function listResources(study: string, lesson?: Lesson) {
  const dirs = [...new Set([resourcesDir(study, lesson), resourcesDir(study)])].filter(d => existsSync(d));
  return dirs.flatMap(dir => readdirSync(dir).filter(f => /\.(md|html|pdf)$/.test(f) && statSync(join(dir, f)).isFile() && !f.endsWith(".cards.md"))
    .map(f => ({ file: join(dir, f), name: f.endsWith(".pdf") ? `${f.slice(0, -4)} (PDF)` : f.replace(/\.(md|html)$/, ""), at: statSync(join(dir, f)).mtimeMs })))
    .sort((a, b) => b.at - a.at).slice(0, 30).map(({ file, name }) => ({ file, name }));
}

/** The learner's graded misses (newest last, capped): what a mistakes sheet and a cheat sheet are built from. */
export function missesText(lesson: Lesson | undefined, max = 15) {
  const misses = (lesson?.attempts ?? []).filter(a => a.score !== undefined && (a.score < PASS || a.supported)).slice(-max);
  if (!misses.length) return "No graded misses yet.";
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\s+/g, " ");
  return misses.map(a => `- node ${a.node + 1} (${lesson!.nodes[a.node]?.title ?? "?"}), ${a.activity}: Q: ${cut(a.question, 220)} | they wrote: "${cut(a.answer, 220)}" | score ${a.score}${a.supported ? ", with help" : ""}`).join("\n");
}

export function makePrompt(type: ResourceType, focus: string, lesson: Lesson | undefined) {
  const [label, how, what] = RESOURCES[type];
  const scope = focus || (lesson ? `the lesson "${lesson.topic}" (all nodes so far)` : "what we have covered");
  const save = how === "file" ? ` Then call make_resource with type "${type}" and a short title, and tell me in one line that it's ready (don't repeat it in chat).` : "";
  return `Make me this resource: ${type === "other" ? focus || "ask me in one line what I want" : `${label}, on ${scope}`}. ${what} Use the sources and what we covered; be exact (check facts you are unsure of). This is a resource, not a lesson step: don't grade, don't change the plan, and afterwards carry on where we were.${save}\n\nMy graded misses:\n${missesText(lesson)}`;
}

/** When a lesson is done (every node, or the cram exit check): make its cheat sheet once, unasked. "" if it exists. */
export function endSheetTask(study: string, lesson: Lesson) {
  if (existsSync(sheetFile(study, lesson))) return "";
  return `Now make the end-of-lesson cheat sheet, unasked, and save it with make_resource (type "cheatsheet", title "${lesson.topic} cheat sheet"). Write it to the learner (I = the learner):\n${CHEATSHEET}\n\nThe learner's graded misses:\n${missesText(lesson)}`;
}

/** Who wrote what: the learner's own words are marked, the rest is Sage's. */
const stamp = (lesson?: Lesson) => `\n\n---\n*Made by Sage on ${new Date().toISOString().slice(0, 10)}${lesson ? ` for “${lesson.topic}”` : ""}. Lines that start “You wrote” are your own words; the rest is Sage's.*\n`;

/** Flashcards as a page: flip with a click or Space, ← → to move. Plain text only (no maths typesetting). */
export function flashcardPage(title: string, cards: { front: string; back: string }[]) {
  const data = JSON.stringify(cards).replace(/</g, "\\u003c");
  const t = title.replace(/[<&]/g, c => (c === "<" ? "&lt;" : "&amp;"));
  return `<!doctype html><meta charset="utf-8"><title>${t}</title>
<style>body{font-family:system-ui,"Segoe UI",sans-serif;margin:0;padding:1.5rem;color:#2b2a27;background:#faf9f5;display:grid;gap:1rem;justify-items:center}h2{margin:0}#c{width:min(36rem,100%);min-height:14rem;border:1px solid #d8d4c8;border-radius:1rem;background:#fff;display:grid;place-items:center;padding:1.5rem;font-size:1.25rem;text-align:center;cursor:pointer;white-space:pre-wrap;box-sizing:border-box}#c.back{background:#f3efe4}.row{display:flex;gap:.5rem;align-items:center}button{font:inherit;padding:.4rem .9rem;border-radius:.5rem;border:1px solid #d8d4c8;background:#fff;cursor:pointer}small{color:#6b6a65}</style>
<h2>${t}</h2><div id="c" role="button" tabindex="0" aria-live="polite"></div>
<div class="row"><button id="p">← Back</button><small id="n"></small><button id="f">Flip</button><button id="x">Next →</button><button id="s">Shuffle</button></div>
<small>Click the card or press Space to flip. ← → to move.</small>
<script>
let cards=${data},i=0,back=false;const c=document.getElementById("c"),n=document.getElementById("n");
const draw=()=>{const k=cards[i]||{front:"",back:""};c.textContent=back?k.back:k.front;c.className=back?"back":"";n.textContent=(i+1)+" / "+cards.length};
const flip=()=>{back=!back;draw()},go=d=>{i=(i+d+cards.length)%cards.length;back=false;draw()};
c.onclick=flip;document.getElementById("f").onclick=flip;document.getElementById("p").onclick=()=>go(-1);document.getElementById("x").onclick=()=>go(1);
document.getElementById("s").onclick=()=>{cards=cards.map(v=>[Math.random(),v]).sort((a,b)=>a[0]-b[0]).map(v=>v[1]);i=0;back=false;draw()};
addEventListener("keydown",e=>{if(e.key===" "){e.preventDefault();flip()}else if(e.key==="ArrowRight")go(1);else if(e.key==="ArrowLeft")go(-1)});draw();
</script>`;
}

/** A Chromium browser on this computer (Edge ships with Windows), used to print resources to PDF with no extra packages. */
export function findChromium(): string | undefined {
  const e = process.env, dirs = [e["ProgramFiles(x86)"], e.ProgramFiles, e.LOCALAPPDATA].filter(Boolean) as string[];
  const paths = process.platform === "win32" ? dirs.flatMap(d => [join(d, "Microsoft", "Edge", "Application", "msedge.exe"), join(d, "Google", "Chrome", "Application", "chrome.exe")])
    : process.platform === "darwin" ? ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"]
    : ["chromium", "chromium-browser", "google-chrome", "microsoft-edge"].map(b => Bun.which(b) ?? "");
  return paths.find(p => p && existsSync(p));
}

// Code first (left as is), then the chat's maths rule (desktop src/lib/md.ts): $$…$$, \[…\], \(…\), and $…$ only when it
// holds a command, ^, _ or braces, so "$500 and $200" stays text.
const PRINT_MATH = String.raw`(\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60\n]+\x60)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\p{N}])\$([^$\n]+?)\$(?!\p{N})`;
const PRINT_SCRIPT = String.raw`const md=__MD__,doc=document.getElementById("doc"),math=[];
const held=md.replace(new RegExp(__RE__,"gu"),(all,code,dd,br,pa,d)=>{
  if(code!==undefined||(d!==undefined&&!/\\[a-zA-Z]|[\^_{]/.test(d)))return all;
  return "@@M"+(math.push([(dd??br??pa??d).trim(),dd!==undefined||br!==undefined])-1)+"@@"});
try{doc.innerHTML=marked.parse(held).replace(/@@M(\d+)@@/g,(_,k)=>{const[s,d]=math[k];try{return katex.renderToString(s,{displayMode:d,throwOnError:false,strict:"ignore"})}catch(e){return s}})}
catch(e){doc.style.whiteSpace="pre-wrap";doc.textContent=md}
for(const c of doc.querySelectorAll("pre>code.language-mermaid")){const p=document.createElement("pre");p.className="mermaid";p.textContent=c.textContent;c.parentElement.replaceWith(p)}
for(const q of doc.querySelectorAll("blockquote")){const p=q.querySelector("p");const m=p&&p.innerHTML.match(/^\s*\[!(\w+)\]\s*/);if(!m)continue;const k=m[1].toLowerCase();q.classList.add("c-"+k);p.innerHTML='<span class="c-label">'+k+"</span>"+p.innerHTML.slice(m[0].length)}
doc.innerHTML=doc.innerHTML.replace(/==(?=\S)([^=<\n]+?)(?<=\S)==/g,"<mark>$1</mark>");
if(window.hljs)hljs.highlightAll();
if(window.mermaid){mermaid.initialize({startOnLoad:false,theme:"neutral"});mermaid.run()}`;

/** Markdown → a print-ready page: GitHub Markdown, LaTeX maths and chemistry (KaTeX + mhchem), mermaid diagrams and
 *  highlighted code, from the CDN as activities use. Maths and code are held out while Markdown runs, so their
 *  underscores and stars survive. Offline, the plain text is printed. */
export function printPage(title: string, md: string) {
  const data = JSON.stringify(md).replace(/</g, "\\u003c");
  const script = PRINT_SCRIPT.replace("__RE__", () => JSON.stringify(PRINT_MATH)).replace("__MD__", () => data); // the learner's text last, so it is never searched
  const t = title.replace(/[<&]/g, c => (c === "<" ? "&lt;" : "&amp;"));
  return `<!doctype html><html><head><meta charset="utf-8"><title>${t}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.10.0/styles/github.min.css">
<style>@page{size:A4;margin:14mm 13mm}:root{--ink:#1d2330;--muted:#5d6675;--line:#d9dee7;--accent:#1f6f8b;--soft:#eef5f8}body{font:10.5pt/1.5 "Segoe UI",system-ui,sans-serif;color:var(--ink);margin:0}h1{font-size:19pt;line-height:1.2;margin:0 0 4pt;color:var(--accent)}h1+p{color:var(--muted);margin-bottom:10pt}h2{font-size:13pt;margin:14pt 0 5pt;padding:3pt 0 3pt 8pt;border-left:4pt solid var(--accent);background:var(--soft)}h3{font-size:11pt;margin:10pt 0 3pt;color:var(--accent)}p,ul,ol{margin:3pt 0}li{margin:1.5pt 0}li::marker{color:var(--accent)}strong{color:#0f1720}mark{background:#fff1a8;padding:0 2pt;border-radius:2pt}hr{border:0;border-top:1px solid var(--line);margin:12pt 0}table{border-collapse:collapse;margin:6pt 0;width:100%;font-size:9.8pt}td,th{border:1px solid var(--line);padding:3pt 6pt;vertical-align:top;text-align:left}th{background:var(--accent);color:#fff;font-weight:600}tr:nth-child(even) td{background:#f7f9fb}code{font:9pt Consolas,monospace;background:#f2f4f7;padding:0 2pt;border-radius:2pt}pre{font:9pt/1.35 Consolas,monospace;background:#f2f4f7;padding:6pt;white-space:pre-wrap;border-radius:4pt}pre code{background:none;padding:0}pre code.hljs{padding:0;background:none}pre.mermaid{background:none;text-align:center}.katex-display{margin:5pt 0;overflow:hidden}blockquote{margin:6pt 0;padding:5pt 9pt;border-left:3.5pt solid #9aa4b2;background:#f6f7f9;border-radius:0 4pt 4pt 0}blockquote>p:first-child{margin-top:0}blockquote>p:last-child{margin-bottom:0}.c-label{display:block;font-size:8pt;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:2pt}.c-tip{border-color:#2e8b57;background:#eef8f1}.c-tip .c-label{color:#2e8b57}.c-note,.c-definition,.c-summary{border-color:var(--accent);background:var(--soft)}.c-note .c-label,.c-definition .c-label,.c-summary .c-label{color:var(--accent)}.c-rule,.c-important{border-color:#6b4fbb;background:#f3f0fb}.c-rule .c-label,.c-important .c-label{color:#6b4fbb}.c-example{border-color:#b7791f;background:#fdf6e8}.c-example .c-label{color:#b7791f}.c-mistake,.c-warning,.c-caution{border-color:#c0392b;background:#fdeeec}.c-mistake .c-label,.c-warning .c-label,.c-caution .c-label{color:#c0392b}h2,h3{break-after:avoid}tr,li,blockquote,pre,.katex-display{break-inside:avoid}</style>
</head><body><main id="doc"></main>
<script src="https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/mhchem.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.10.0/highlight.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script>
<script>
${script}
</script></body></html>`;
}

/** Print a page to a PDF with a headless browser (its own throwaway profile, so an open browser window is never touched). */
export async function printPdf(html: string, pdf: string, browser = findChromium()) {
  if (!browser) throw new Error("this computer has no Edge or Chrome to print the PDF with");
  const tmp = mkdtempSync(join(tmpdir(), "sage-pdf-")), page = join(tmp, "page.html");
  writeFileSync(page, html); rmSync(pdf, { force: true });
  try {
    const p = Bun.spawn([browser, "--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--no-pdf-header-footer", `--user-data-dir=${join(tmp, "profile")}`,
      "--virtual-time-budget=15000", `--print-to-pdf=${pdf}`, pathToFileURL(page).href], { stdout: "ignore", stderr: "ignore" });
    const timer = setTimeout(() => p.kill(), 90_000);
    await p.exited; clearTimeout(timer);
    if (!existsSync(pdf) || statSync(pdf).size < 400) throw new Error("the browser made no PDF");
  } finally { try { rmSync(tmp, { recursive: true, force: true }); } catch { /* the browser may still hold its profile: the OS cleans temp */ } }
}

type Saved = { file: string; pdfError?: string } | { error: string };
/** Save a resource in this lesson's folder: Markdown (optionally also printed to PDF), a page of its own, or flashcards
 *  (a page plus an Anki import file). The file to show is the PDF when one was made. */
async function saveResource(study: string, type: ResourceType, title: string, r: { markdown?: string; html?: string; cards?: { front: string; back: string }[]; pdf?: boolean }): Promise<Saved> {
  const lesson = lessonStore(study).load();
  const dir = resourcesDir(study, lesson); mkdirSync(dir, { recursive: true });
  const base = join(dir, slug(title));
  const withPdf = async (md: string, page: string): Promise<Saved> => {
    if (!r.pdf) return { file: page };
    try { await printPdf(printPage(title, md), `${base}.pdf`); return { file: `${base}.pdf` }; }
    catch (e) { return { file: page, pdfError: (e as Error).message }; }
  };
  if (type === "flashcards") {
    if (!r.cards?.length) return { error: "Flashcards need `cards` ({front, back} pairs)." };
    const one = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();
    writeFileSync(`${base}.tsv`, r.cards.map(c => `${one(c.front)}\t${one(c.back)}`).join("\n") + "\n"); // imports into Anki as is
    const md = `# ${title}\n\n${r.cards.map((c, i) => `**${i + 1}. ${c.front}**\n\n${c.back}`).join("\n\n")}\n`;
    writeFileSync(`${base}.cards.md`, md);
    writeFileSync(`${base}.html`, flashcardPage(title, r.cards));
    return withPdf(md, `${base}.html`);
  }
  if (r.html?.trim()) { writeFileSync(`${base}.html`, r.html); return { file: `${base}.html` }; }
  if (!r.markdown?.trim()) return { error: "Give the resource as `markdown` (or a page as `html`)." };
  const md = r.markdown.replace(/\s*$/, "") + stamp(lesson);
  writeFileSync(`${base}.md`, md);
  return withPdf(md, `${base}.md`);
}

const GEN_PROMPT = definePrompt("generate", "Review materials", "Writes the review materials the learner makes from the lesson panel's Generate box, apart from the lesson chat.", `You write one study resource for a learner, from their lesson, their real mistakes and their source files. Read the source files you need with the read tool; be exact, and use the terms and methods the sources use. Teach nothing they were not taught.
Use run to compute or check what you write (that a worked example's numbers add up, that a table balances). Do not write or save files with it or bash: your reply is the resource, and Sage files it, lists it and prints it to PDF when asked.
Make it look designed, not dumped: a one-line subtitle under the title (what it covers and for which exam), ## sections in a logical order, tables for every comparison or list of forms, bold key terms, ==highlight== for the few things to memorise, and callouts as "> [!TIP]", "> [!MISTAKE]", "> [!RULE]", "> [!EXAMPLE]" or "> [!SUMMARY]" for traps, rules and worked examples. Short paragraphs; no walls of text. Leave out empty entries and filler (no "no direct antonym", "none", "N/A" lines).
Reply with the resource only, as GitHub Markdown with LaTeX maths ($…$ inline, $$…$$ display), chemistry as $\\ce{…}$, diagrams as mermaid code blocks and fenced code, starting with "# <short title>". No preface, no closing remarks.
If the learner asked for something interactive (a self-check drill, a sortable table, a small game), reply instead with one complete HTML page (CDN libraries are fine), starting with <!doctype html>.
For flashcards, reply instead with ONE JSON object and nothing else: {"title": "...", "cards": [{"front": "...", "back": "..."}]}.`);

/** The helper's reply → what saveResource takes. */
export function parseGenerated(type: ResourceType, reply: string, fallback: string): { title: string; markdown?: string; html?: string; cards?: { front: string; back: string }[] } {
  if (type === "flashcards") {
    const r = jsonIn(reply) as { title?: unknown; cards?: unknown };
    const cards = (Array.isArray(r?.cards) ? r.cards : []).filter((c: any) => typeof c?.front === "string" && typeof c?.back === "string").map((c: any) => ({ front: c.front, back: c.back }));
    return { title: typeof r?.title === "string" && r.title.trim() ? r.title.trim().slice(0, 80) : fallback, cards };
  }
  const body = reply.replace(/^\s*```(?:markdown|md|html)?\n([\s\S]*?)\n```\s*$/, "$1");
  if (/^\s*(<!doctype html|<html)/i.test(body)) return { title: body.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim().slice(0, 80) || fallback, html: body };
  return { title: body.match(/^#\s+(.+)$/m)?.[1]?.trim().slice(0, 80) || fallback, markdown: body };
}

export function resourceFeatures(study: string, agentDir = "", make = (ctx: ExtensionContext, task: string) => subagent(ctx, agentDir, study, GEN_PROMPT(study), task, undefined, ["read", "ls", "grep", "find", "bash", "run"])) {
  return (api: ExtensionAPI) => {
    // JSON {id, type, focus, pdf, scope, length, level, interactive}: the lesson panel's Generate box. A helper session writes
    // it, apart from the lesson chat, so the tutor's context stays clean. Answers through the "sage-generate" widget
    // ({id, file, title, note} or {id, error}); returns at once.
    api.registerCommand("sage-generate", { description: "(desktop app) make a review resource with a helper, outside the chat", handler: async (args, ctx) => {
      let p: { id?: unknown; type?: unknown; focus?: unknown; pdf?: unknown; scope?: unknown; length?: unknown; level?: unknown; interactive?: unknown };
      try { p = JSON.parse(args); } catch { return; }
      const id = String(p.id ?? ""), type = String(p.type ?? "") as ResourceType, focus = String(p.focus ?? "").trim().slice(0, 500);
      const reply = (v: { file?: string; title?: string; error?: string; note?: string }) => ctx.ui.setWidget("sage-generate", [JSON.stringify({ id, ...v })]);
      if (!FILE_TYPES.includes(type)) return reply({ error: "Sage cannot make that kind of resource here." });
      if (type === "other" && !focus) return reply({ error: "Say what to make in the box first." });
      const lesson = lessonStore(study).load(), [label, , what] = RESOURCES[type];
      const node = lesson?.nodes[lesson.current];
      const scope = { node: node ? `only the current node, "${node.title}"` : "", mistakes: "only the learner's graded misses below and the ideas behind them", sources: "only the learner's source files, not the lesson" }[String(p.scope)] ?? "";
      const ask = type === "other" ? `Make what the learner asked for: ${focus}` : `Make: ${label}, on ${focus || scope || (lesson ? `the lesson "${lesson.topic}" (all nodes so far)` : "what the learner has studied")}.`;
      const length = { short: "Keep it short: about half the usual length, only the essentials.", long: "Make it thorough: about twice the usual length, with more items and examples." }[String(p.length)] ?? "";
      const level = { easier: "Pitch it easier than the lesson: plain words, more scaffolding.", harder: "Pitch it harder than the lesson: exam-level and stretch items, fewer hints." }[String(p.level)] ?? "";
      const task = [ask, what, focus && scope && type !== "other" ? `Scope: ${scope}.` : "", length, level,
        p.interactive && type !== "flashcards" ? "Make it interactive: reply with one complete HTML page (self-check, reveal answers, score), not Markdown." : "",
        p.pdf ? "It will be printed to PDF (A4): write it to read well on paper." : "",
        lesson ? `Lesson plan:\n${lesson.nodes.map((n, i) => `${i + 1}. ${n.title}`).join("\n")}${lesson.target ? `\nWhat the exam tests: ${lesson.target}` : ""}` : "",
        `Source files are in ${sourcesDir(study)} (read what you need).`, `The learner's graded misses:\n${missesText(lesson)}`].filter(Boolean).join("\n\n");
      void make(ctx, task).then(async r => {
        const g = parseGenerated(type, r, `${lesson?.topic ?? "Study"} ${type === "other" ? focus.slice(0, 40) : label.toLowerCase()}`);
        const saved = await saveResource(study, type, g.title, { ...g, pdf: !!p.pdf });
        if ("error" in saved) return reply({ error: `The helper's work could not be saved: ${saved.error}` });
        reply({ file: saved.file, title: g.title, ...(saved.pdfError ? { note: `No PDF (${saved.pdfError}); saved as a page instead.` } : {}) });
        refreshFooter(study, ctx); // the lesson panel's Resources list picks it up
      }).catch(e => reply({ error: `The helper could not make it: ${(e as Error).message}` }));
    } });

    const labels = (Object.keys(RESOURCES) as ResourceType[]).map(k => `${RESOURCES[k][0]} (${k})`);
    api.registerCommand("make", {
      description: `Make a study resource: /make ${Object.keys(RESOURCES).join("|")} [focus]`,
      handler: async (args, ctx) => {
        const [first = "", ...rest] = args.trim().split(/\s+/);
        let type = first.toLowerCase() as ResourceType, focus = rest.join(" ");
        if (!(type in RESOURCES)) {
          focus = args.trim();
          if (!ctx.hasUI) { ctx.ui.notify(`Choose one: ${Object.keys(RESOURCES).join(", ")}`, "warning"); return; }
          const pick = await ctx.ui.select("What should Sage make?", labels);
          if (!pick) return;
          type = pick.match(/\((\w+)\)$/)![1] as ResourceType;
        }
        const m = makePrompt(type, focus, lessonStore(study).load());
        if (ctx.isIdle()) api.sendUserMessage(m); else api.sendUserMessage(m, { deliverAs: "steer" });
      },
    });

    api.registerTool({
      name: "make_resource", label: "Study resource",
      description: `Save a study resource the learner asked for (cheat sheet, study guide, flashcards, practice test, or anything else as type "other") to their resources folder, list it in their lesson panel and show it in the browser pane. Only when the learner asks (/make, or in words). GitHub Markdown with LaTeX maths ($…$ inline, $$…$$ display), chemistry as $\\ce{…}$, diagrams as mermaid code blocks and fenced code; flashcards as cards; an interactive review page (self-check drill, game, sortable table) as html. pdf: true also prints it to a PDF (A4) and shows that: use it whenever the learner wants a PDF, a printout or a file to keep. Always save resources with this tool, never with write or bash: only this tool files, lists, stamps and prints them. Never put a question the learner is about to be graded on in it.`,
      parameters: Type.Object({
        type: Type.Union(FILE_TYPES.map(k => Type.Literal(k))), title: Type.String({ description: "short, e.g. 'Accruals cheat sheet'" }),
        markdown: Type.Optional(Type.String({ description: "the resource as Markdown (not for flashcards)" })),
        html: Type.Optional(Type.String({ description: "a complete HTML page instead of markdown, for an interactive resource (CDN libraries are fine)" })),
        cards: Type.Optional(Type.Array(Type.Object({ front: Type.String(), back: Type.String() }), { description: "flashcards only" })),
        pdf: Type.Optional(Type.Boolean({ description: "also print it to PDF (markdown and flashcards)" })),
      }),
      async execute(_id, { type, title, markdown, html, cards, pdf }, _signal, _update, ctx) {
        const saved = await saveResource(study, type, title, { markdown, html, cards, pdf });
        if ("error" in saved) return text(saved.error);
        show(ctx, { title, file: saved.file });
        refreshFooter(study, ctx); // the lesson panel's Resources list picks it up
        const what = type === "flashcards" ? `${cards!.length} flashcards (an Anki import file, .tsv, is beside them)` : "it";
        return text(`Saved ${what} to ${saved.file} and showed it in the browser pane.${saved.pdfError ? ` The PDF could not be made (${saved.pdfError}): tell the learner they can print the page instead.` : ""} Tell the learner in one line (don't repeat it in chat), then carry on where you were.`);
      },
    });
  };
}
