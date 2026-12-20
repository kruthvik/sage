// Study resources the learner asks for (/make, or the app's "Make" menu): cheat sheets, study guides, flashcards,
// practice tests and more, written from the lesson, the learner's real mistakes and their sources. Saved as files in
// study/resources and shown in the browser pane. They never change mastery: only graded activities do.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Type } from "typebox";
import * as pi from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { PASS } from "./mastery.ts";
import { examSoon, retests } from "./cram.ts";
import { hostAction, lessonStore, ownerSession, refreshFooter, show, slug, sourcesDir, text, type Lesson } from "./lesson.ts";
import { KINDS, type ResourceType } from "./resource-kinds.ts";
import { addedThemeCss, addPageTheme, BASE_CSS, DARK_THEMES, FONTS, PAGE_KIT, THEMED, THEMES, themeCss, withBase } from "./page-kit.ts";
import { findImage } from "./images.ts";
import { apkg } from "./anki.ts";
import { POSTER, POSTER_KINDS, checkPoster, isPoster, posterHtml, resolvePosterPictures, type Poster } from "./poster.ts";
import { MAKER_RULES, POSTER_GUIDE, PRACTICE_PAGE, RECIPES } from "./resource-prompts.ts";
export type { ResourceType };

export { PRACTICE_PAGE };

/** type → [menu label, how it is delivered, what to write]. "file" types are saved as files (make_resource); "lesson" runs in
 *  the lesson chat (a host action, never a prompt typed as the learner). The recipes are in resource-prompts.ts. */
export const RESOURCES = Object.fromEntries((Object.keys(RECIPES) as ResourceType[]).map(k => [k, [KINDS[k].label, "lesson" in KINDS[k] ? "lesson" : "file", RECIPES[k]]])) as unknown as Record<ResourceType, readonly [string, "file" | "lesson", string]>;
const FILE_TYPES = (Object.keys(RESOURCES) as ResourceType[]).filter(k => RESOURCES[k][1] === "file");
/** What the tutor and a resource chat can save with make_resource. */
const TOOL_TYPES = FILE_TYPES;

/** Filed by itself: one folder per lesson, so the learner never sorts anything. Made before the session has a lesson:
 *  one folder per session, so a new session never shows another session's files. */
export const resourcesDir = (study: string, lesson?: Lesson) => join(study, "resources", ...(lesson ? [slug(lesson.topic)] : ownerSession(study) ? ["sessions", ownerSession(study)] : []));
/** Cut at a word, never mid-word. */
const clip = (s: string, n: number) => { if (s.length <= n) return s; const c = s.slice(0, n), i = c.lastIndexOf(" "); return `${(i > n / 2 ? c.slice(0, i) : c).replace(/[ ,;:.·-]+$/, "")}…`; };
/** The one name every resource gets (its file, its entry in the list, its tab): `<Kind> · <topic>`, e.g.
 *  "Cheat sheet · Bank reconciliation". `subject` is the topic the maker gave, cut at a word; the kind's name inside it is
 *  dropped. The lesson's own folder already groups the files, so its name is not repeated. */
export function resourceName(type: ResourceType, subject = "") {
  const kind = type === "other" ? "" : KINDS[type].label;
  const sub = subject.replace(new RegExp(`\\s*\\b${(kind || "$^").replace(/[-\\^$*+?.()|[\]{}]/g, "\\$&")}\\b\\s*`, "gi"), " ").replace(/\s+/g, " ").trim();
  return [kind, clip(sub, 60)].filter(Boolean).join(" · ") || "Resource";
}
/** A name as a file name: the same words, without what Windows forbids. */
const fileName = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "");
const sheetFile = (study: string, lesson: Lesson) => join(resourcesDir(study, lesson), `${fileName(resourceName("cheatsheet", lesson.topic))}.html`);

/** This lesson's saved resources plus the ones this session made before it had a lesson, newest first. */
export function listResources(study: string, lesson?: Lesson) {
  const dirs = [...new Set([resourcesDir(study, lesson), resourcesDir(study)])].filter(d => existsSync(d));
  // A Markdown source with its page beside it is listed once, as the page.
  const paged = (f: string, all: string[]) => f.endsWith(".md") && !f.endsWith(".listen.md") && all.includes(`${f.slice(0, -3)}.html`);
  return dirs.flatMap(dir => { const all = readdirSync(dir); return all.filter(f => /\.(md|html|pdf)$/.test(f) && statSync(join(dir, f)).isFile() && !f.endsWith(".cards.md") && !paged(f, all))
    .map(f => ({ file: join(dir, f), name: f.endsWith(".pdf") ? `${f.slice(0, -4)} (PDF)` : f.replace(/(\.listen)?\.(md|html)$/, ""), at: statSync(join(dir, f)).mtimeMs })); })
    .sort((a, b) => b.at - a.at).slice(0, 30).map(({ file, name }) => ({ file, name }));
}

/** The learner's graded misses (newest last, capped): what a mistakes sheet and a cheat sheet are built from. */
export function missesText(lesson: Lesson | undefined, max = 15) {
  const misses = (lesson?.attempts ?? []).filter(a => a.score !== undefined && (a.score < PASS || a.supported)).slice(-max);
  if (!misses.length) return "No graded misses yet.";
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\s+/g, " ");
  return misses.map(a => `- node ${a.node + 1} (${lesson!.nodes[a.node]?.title ?? "?"}), ${a.activity}: Q: ${cut(a.question, 220)} | they wrote: "${cut(a.answer, 220)}" | score ${a.score}${a.supported ? ", with help" : ""}`).join("\n");
}

/** When a lesson is done (every node, or the cram exit check): make its cheat sheet once, unasked. "" if it exists.
 *  A one-time exam lesson adds its re-test list (cram.ts retests), and the morning check if the learner wants one. */
export function endSheetTask(study: string, lesson: Lesson) {
  const sheet = sheetFile(study, lesson);
  if (existsSync(sheet) || existsSync(sheet.replace(/\.html$/, ".md"))) return "";
  const exam = examSoon(lesson) ? `\n\nIf the learner said yes to the morning check, the poster OPENS with a section titled "Morning check" (a quiz block, before the others): ${MORNING}\n\n${morningLists(lesson)}` : "";
  return `Now make the end-of-lesson cheat sheet, unasked, and save it with make_resource (type "cheatsheet", title "${lesson.topic}", the spec in \`poster\`). Write it to the learner (I = the learner):\n${MAKER_RULES}\n\n${POSTER_GUIDE}\n\n${RECIPES.cheatsheet}\n\nThe learner's graded misses:\n${missesText(lesson)}${exam}`;
}

/** The optional morning check after a cram exit check (cramming-report §3.4): active recall, never a reread. */
const MORNING = "a 10-minute closed-book self-test for the morning of the exam. Questions first, numbered, in the exam's format; the answers only under `## Answers` at the very end, so I can cover them. Ask about every point on the re-test list and every exit-check miss below, in a new form, then one new question per topic.";
const morningLists = (lesson: Lesson) => {
  const cut = (s: string) => s.replace(/\s+/g, " ").slice(0, 200);
  const slips = retests(lesson).map(r => `- node ${r.attempt.node + 1}, ${r.why}: ${cut(r.attempt.question)}`);
  const exitMisses = lesson.attempts.filter(a => a.exit && a.score !== undefined && (a.supported || a.score < PASS)).map(a => `- node ${a.node + 1}: ${cut(a.question)}`);
  return `Re-test list (confident misses and lucky guesses not yet fixed):\n${slips.join("\n") || "- none"}\nExit-check misses:\n${exitMisses.join("\n") || "- none"}\nTopics: ${lesson.nodes.map((n, i) => `${i + 1}. ${n.title}`).join("; ")}`;
};

/** What follows a finished exit check, step by step: the report, each miss fixed on a fresh unaided question (kept
 *  apart from the check's result; ED-34), the learner's choice of a morning check, then the cheat sheet. A one-time exam
 *  lesson schedules no reviews, so the morning check is the only later practice, and only if they want it. */
export function exitFinishText(study: string, lesson: Lesson) {
  const sheet = endSheetTask(study, lesson);
  return ["Now, in this order:",
    "1. Show the learner this report as is.",
    "2. Go through each missed exit-check question: their answer, the exact error, and the fix with the reason for each step. Right after each miss's review, ask ONE fresh question on exactly that sub-skill: a new form and a new case, not the same question, unaided, with review_node set to its topic. Give feedback after it. These answers are kept apart: they never change the exit-check result.",
    "3. Then ask with choose whether they want a morning check, a 10-minute closed-book self-test to take before the exam (\"Yes, make me a morning check\" / \"No thanks\"). Ask; don't push: most people cramming the night before skip it. No: nothing else is scheduled.",
    `4. ${sheet ? `Then the cheat sheet. ${sheet}` : `The cheat sheet already exists. If they said yes, make the morning check on its own with make_resource (type "test", title "Morning check"): ${MORNING}\n\n${morningLists(lesson)}`}`].join("\n");
}

/** Who wrote what: the learner's own words are marked, the rest is Sage's. */
const stamp = () => `\n\n---\n*Made by Sage on ${new Date().toISOString().slice(0, 10)}. Lines that start “You wrote” are your own words; the rest is Sage's.*\n`;

const esc = (s: string) => s.replace(/[<&]/g, c => (c === "<" ? "&lt;" : "&amp;"));

/** A recall drill (KINDS.recall): write what you remember, check it against the key points (the ones whose key words
 *  you wrote are marked for you), then closed-book questions on each gap, missed ones again at the end (up to 3 tries),
 *  and the gaps left with where to reread them. Self-checked; nothing is graded. */
export interface Drill { prompt: string; points: { point: string; keys: string[]; source?: string; questions: { q: string; a: string }[] }[] }
const DRILL_SCRIPT = String.raw`const d=__DATA__,$=s=>document.querySelector(s),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const marks=d.points.map(()=>"");let queue=[],cur=null,failed=new Set(),tries={};
const show=id=>{for(const s of document.querySelectorAll("section"))s.hidden=s.id!==id;window.scrollTo(0,0)};
$("#prompt").textContent=d.prompt;
$("#check").onclick=()=>{const dump=$("#dump").value.toLowerCase(),list=$("#points");list.textContent="";
 d.points.forEach((p,i)=>{const keys=(p.keys||[]).filter(Boolean),hit=keys.length>0&&keys.filter(k=>dump.includes(String(k).toLowerCase())).length*2>=keys.length;
  marks[i]=hit?"had":"";const li=el("li"),row=el("div","row");li.append(el("div","pt",p.point));
  if(p.source)li.append(el("small",""," "+p.source));if(hit)li.append(el("small","found"," · your words match"));
  [["had","I had it"],["missed","I missed it"],["wrong","I got it wrong"]].forEach(([v,l])=>{const b=el("button","",l);b.type="button";b.setAttribute("aria-pressed",String(marks[i]===v));
   b.onclick=()=>{marks[i]=v;row.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)))};row.append(b)});
  li.append(row);list.append(li)});show("mark")};
const gaps=()=>d.points.map((p,i)=>i).filter(i=>marks[i]!=="had");
const next=()=>{cur=queue.shift();if(!cur)return finish();$("#q").textContent=cur.q.q;$("#ans").value="";$("#reveal").hidden=true;$("#show").hidden=false;$("#left").textContent=(queue.length+1)+" to go";$("#ans").focus()};
$("#fix").onclick=()=>{queue=gaps().flatMap(i=>(d.points[i].questions||[]).map(q=>({i,q})));show("drill");next()};
$("#show").onclick=()=>{const p=d.points[cur.i];$("#a").textContent=cur.q.a;$("#kp").textContent=p.point+(p.source?" ("+p.source+")":"");$("#reveal").hidden=false;$("#show").hidden=true;$("#yes").focus()};
$("#yes").onclick=next;
$("#no").onclick=()=>{const k=cur.i+"|"+cur.q.q;tries[k]=(tries[k]||0)+1;if(tries[k]<3)queue.push(cur);else failed.add(cur.i);next()};
$("#ans").onkeydown=e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey))$("#show").click()};
function finish(){const g=gaps(),ul=$("#gaps");ul.textContent="";
 $("#sum").textContent=g.length?(d.points.length-g.length)+" of "+d.points.length+" points recalled on your own. Your gaps:":"You recalled every point on your own.";
 g.forEach(i=>{const p=d.points[i],li=el("li",failed.has(i)?"open":"fixed");li.append(el("span","",p.point));li.append(el("small",""," · "+(failed.has(i)?"still shaky":"fixed now")+(p.source?" · reread "+p.source:"")));ul.append(li)});
 show("done")}
$("#copy").onclick=()=>navigator.clipboard&&navigator.clipboard.writeText([...$("#gaps").children].map(li=>"- "+li.textContent).join("\n"));
$("#again").onclick=()=>{$("#dump").value="";failed.clear();tries={};show("write")};`;
export function recallPage(title: string, drill: Drill) {
  const data = JSON.stringify(drill).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${BASE_CSS}
.steps{display:flex;gap:.4rem;margin:.2rem 0 1.2rem;font-size:.8rem;color:var(--muted)}#points,#gaps{list-style:none;padding:0;display:grid;gap:.6rem}
#points li{border:1px solid var(--line);border-radius:10px;padding:.7rem .85rem;display:grid;gap:.4rem}.pt{font-weight:600}.found{color:var(--good)}
#q{font-size:1.15rem;font-weight:600}#reveal{border:1px solid color-mix(in srgb,var(--accent) 35%,var(--line));background:var(--soft);padding:.7rem .9rem;border-radius:8px;margin:.8rem 0}
#gaps li{padding:.5rem .7rem;border-radius:8px;border:1px solid var(--line)}#gaps li.open{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 10%,var(--paper))}#gaps li.fixed{border-color:var(--good);background:color-mix(in srgb,var(--good) 10%,var(--paper))}</style>${THEMED}</head><body><main>
<h1>${esc(title)}</h1><p class="sub">Write first, then check, then fix the gaps. Nothing here is graded.</p>
<section id="write"><div class="steps">1 Write · 2 Check · 3 Fix</div><p id="prompt"></p>
<textarea id="dump" aria-label="Everything you remember" placeholder="Write everything you remember, in any order. No notes."></textarea>
<div class="row"><button class="primary" id="check">Check what I remembered</button></div></section>
<section id="mark" hidden><div class="steps">1 Write · <b>2 Check</b> · 3 Fix</div><p>These are the points you should recall. Mark each one honestly.</p><ul id="points"></ul>
<div class="row"><button class="primary" id="fix">Fix my gaps</button></div></section>
<section id="drill" hidden><div class="steps">1 Write · 2 Check · <b>3 Fix</b> · <span id="left"></span></div><p id="q"></p>
<textarea id="ans" aria-label="Your answer" placeholder="Answer from memory, then show the answer (Ctrl+Enter)"></textarea>
<div class="row"><button id="show">Show answer</button></div>
<div id="reveal" hidden><p id="a"></p><small>Key point: <span id="kp"></span></small><div class="row" style="margin-top:.6rem"><button class="primary" id="yes">I got it</button><button id="no">Not yet: ask again later</button></div></div></section>
<section id="done" hidden><h2>Your gaps</h2><p id="sum"></p><ul id="gaps"></ul><div class="row"><button id="copy">Copy the gap list</button><button id="again">Start again</button></div></section>
</main><script>${DRILL_SCRIPT.replace("__DATA__", () => data)}</script></body></html>`;
}

/** A slide deck (KINDS.slides): the print page's Markdown, cut at each --- into slides. ← → or Space to move;
 *  an [!ANSWER] callout stays blurred until clicked. Printing gives one slide per page. */
const SLIDES_CSS = `@page{size:A4 landscape;margin:10mm}body{margin:0;font-size:15pt}#doc{position:relative;height:calc(100vh - 3.2rem);max-width:none;padding:0}
.slide{position:absolute;inset:1rem;visibility:hidden;background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:2.2rem 3rem;overflow:auto;display:flex;flex-direction:column;justify-content:center}
.slide.on{visibility:visible}.slide h1{font-size:30pt}.slide h2{font-size:24pt;margin:0 0 .6em}
.c-answer{cursor:pointer}.c-answer:not(.open)>:not(.c-label){filter:blur(6px)}.c-answer:not(.open) .c-label::after{content:" · click to show"}
nav{display:flex;justify-content:center;align-items:center;gap:.8rem;height:3.2rem;font-size:11pt}nav button{font:inherit;padding:.35rem .9rem;border:1px solid var(--line);border-radius:8px;background:var(--paper);color:var(--ink);cursor:pointer}
@media print{nav{display:none}#doc{height:auto}.slide{position:static;visibility:visible;break-after:page;border:0;min-height:180mm}}`;
const SLIDES_SCRIPT = `{const kids=[...doc.childNodes],parts=[[]];for(const k of kids){if(k.nodeName==="HR")parts.push([]);else parts.at(-1).push(k)}
doc.textContent="";const slides=parts.filter(p=>p.some(n=>n.nodeType===1)).map(p=>{const s=document.createElement("section");s.className="slide";p.forEach(n=>s.append(n));doc.append(s);return s});
let i=0;const nav=document.createElement("nav"),n=document.createElement("span"),b=(t,d)=>{const x=document.createElement("button");x.textContent=t;x.onclick=()=>go(d);return x};
nav.append(b("← Back",-1),n,b("Next →",1));document.body.append(nav);
const go=d=>{i=Math.max(0,Math.min(slides.length-1,i+d));slides.forEach((s,k)=>s.classList.toggle("on",k===i));n.textContent=(i+1)+" / "+slides.length};
addEventListener("keydown",e=>{if(e.key==="ArrowRight"||e.key===" "||e.key==="PageDown"){e.preventDefault();go(1)}else if(e.key==="ArrowLeft"||e.key==="PageUp")go(-1)});
doc.addEventListener("click",e=>{const a=e.target.closest(".c-answer");if(a)a.classList.toggle("open")});go(0)}`;
export const slidesPage = (title: string, md: string, theme?: string) => printPage(title, md, { css: SLIDES_CSS, script: SLIDES_SCRIPT }, theme);

/** Flashcards as a page: flip with a click or Space, ← → to move. Plain text only (no maths typesetting). */
export function flashcardPage(title: string, cards: { front: string; back: string }[]) {
  const data = JSON.stringify(cards).replace(/</g, "\\u003c");
  const t = esc(title);
  return `<!doctype html><meta charset="utf-8"><title>${t}</title>
<style>${BASE_CSS}
body{display:grid;gap:1rem;justify-items:center}h2{margin:0;color:var(--accent)}#c{width:min(36rem,100%);min-height:15rem;border:1px solid var(--line);border-radius:14px;background:var(--paper);display:grid;place-items:center;padding:1.75rem;font-size:1.3rem;text-align:center;cursor:pointer;white-space:pre-wrap;box-shadow:0 2px 8px #0000000f}#c.back{background:var(--soft)}</style>${THEMED}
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

// Code first (left as is), then the chat's maths rule (desktop src/lib/md.ts): $$…$$, \[…\], \(…\), and $…$ when it
// holds a command, ^, _ or braces, or has no space just inside either $ ($x$ is maths), so "$500 and $200" stays text.
const PRINT_MATH = String.raw`(\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60\n]+\x60)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\p{N}])\$((?:\\.|[^$\n\\])+?)\$(?!\p{N})`;
const PRINT_SCRIPT = String.raw`const md=__MD__,doc=document.getElementById("doc"),math=[];
const held=md.replace(new RegExp(__RE__,"gu"),(all,code,dd,br,pa,d)=>{
  if(code!==undefined||(d!==undefined&&!/\\[a-zA-Z]|[\^_{]|^\S(?:.*\S)?$/.test(d)))return all;
  return "@@M"+(math.push([(dd??br??pa??d).trim(),dd!==undefined||br!==undefined])-1)+"@@"});
const esc=t=>t.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
const flat=items=>{let out="",buf=[];const flush=()=>{if(buf.length)out+=marked.parse(buf.join("\n"));buf=[]};for(const x of items){if(typeof x==="string")buf.push(x);else{flush();out+=x.html}}flush();return out};
const wrap=b=>({html:'<section class="blk '+b.k+'">'+(b.t?'<div class="blk-t">'+esc(b.t)+"</div>":"")+flat(b.b)+"</section>"});
function blocks(src){const st=[{b:[]}];let fence=false;for(const line of src.split("\n")){if(/^\s*\x60\x60\x60/.test(line))fence=!fence;const m=!fence&&line.match(/^:::\s*([a-z]+)\s*(.*)$/);
  if(m){st.push({k:m[1],t:m[2].trim(),b:[]});continue}if(!fence&&/^:::\s*$/.test(line)&&st.length>1){const b=st.pop();st.at(-1).b.push(wrap(b));continue}st.at(-1).b.push(line)}
  while(st.length>1){const b=st.pop();st.at(-1).b.push(wrap(b))}return flat(st[0].b)}
try{doc.innerHTML=blocks(held.replace(/\[([^\]\n]{1,400})\]\{lang=[a-zA-Z-]+\}/g,"$1")).replace(/@@M(\d+)@@/g,(_,k)=>{const[s,d]=math[k];try{return katex.renderToString(s,{displayMode:d,throwOnError:false,strict:"ignore"})}catch(e){return s}})}
catch(e){doc.style.whiteSpace="pre-wrap";doc.textContent=md}
for(const c of doc.querySelectorAll("pre>code.language-mermaid")){const p=document.createElement("pre");p.className="mermaid";p.textContent=c.textContent;c.parentElement.replaceWith(p)}
for(const q of doc.querySelectorAll("blockquote")){const p=q.querySelector("p");const m=p&&p.innerHTML.match(/^\s*\[!(\w+)\]\s*/);if(!m)continue;const k=m[1].toLowerCase();q.classList.add("c-"+k);p.innerHTML='<span class="c-label">'+k+"</span>"+p.innerHTML.slice(m[0].length)}
doc.innerHTML=doc.innerHTML.replace(/==(?=\S)([^=<\n]+?)(?<=\S)==/g,"<mark>$1</mark>");
for(const s of doc.querySelectorAll(".blk.cards,.blk.cols,.blk.compare,.blk.steps")){const g=document.createElement("div");g.className="cells";let cell=null;for(const c of [...s.children]){if(c.classList.contains("blk-t"))continue;if(c.tagName==="H3"){cell=document.createElement("div");cell.className="cell";g.append(cell)}if(cell)cell.append(c)}if(g.children.length)s.append(g)}
for(const im of doc.querySelectorAll("img")){const fig=document.createElement("figure"),host=im.parentElement.tagName==="P"&&im.parentElement.childNodes.length===1?im.parentElement:im;host.replaceWith(fig);fig.append(im);
  if(im.alt||im.title){const c=document.createElement("figcaption");c.textContent=im.alt;if(im.title){const a=document.createElement("small");a.textContent=" · "+im.title;c.append(a)}fig.append(c)}im.loading="eager";im.onerror=()=>fig.remove()}
const root=document.documentElement,bar=document.createElement("div");bar.className="themes";bar.setAttribute("aria-label","Page theme");
try{const saved=localStorage.getItem("sage-page-theme");if(saved&&__THEMES__.includes(saved))root.dataset.theme=saved}catch(e){}
const sync=()=>{for(const b of bar.children)b.setAttribute("aria-pressed",String(b.dataset.t===root.dataset.theme))};
for(const t of __THEMES__){const b=document.createElement("button");b.title=t[0].toUpperCase()+t.slice(1);b.setAttribute("aria-label","Theme: "+b.title);b.dataset.t=t;b.onclick=()=>{root.dataset.theme=t;try{localStorage.setItem("sage-page-theme",t)}catch(e){}sync()};bar.append(b)}
sync();document.body.append(bar);
if(window.hljs)hljs.highlightAll();
if(window.mermaid){mermaid.initialize({startOnLoad:false,theme:__DARK__.includes(root.dataset.theme)?"dark":"neutral"});mermaid.run()}`;

/** The document layout of a long read (guides, textbooks, worked examples, tests, FAQs): a contents box after the title and
 *  numbered sections, so a long page is easy to find your way in. Posters have their own renderer (poster.ts). */
const DOC_SCRIPT = `{const hs=[...doc.querySelectorAll(":scope>h2")];hs.forEach((h,i)=>{h.id="s"+(i+1);h.dataset.n=String(i+1).padStart(2,"0")});
if(hs.length>=3){const nav=document.createElement("nav"),t=document.createElement("div"),ol=document.createElement("ol");nav.className="toc";t.className="toc-t";t.textContent="Contents";
for(const h of hs){const li=document.createElement("li"),a=document.createElement("a");a.href="#"+h.id;a.textContent=h.textContent;li.append(a);ol.append(li)}nav.append(t,ol);doc.insertBefore(nav,hs[0])}doc.classList.add("doc")}`;

const SERIF = `"Instrument Serif",Georgia,serif`;
/** The designed look of every Markdown page Sage shows or prints (guides, textbooks, slides): the design system's
 *  type, a quiet dot grid, cards, and layout blocks. Colours come from the chosen theme (page-kit.ts THEMES). */
const PAGE_CSS = `${FONTS}${themeCss()}@page{size:A4;margin:12mm}*{box-sizing:border-box}
body{margin:0;color:var(--ink);font:15.5px/1.62 "Instrument Sans","Segoe UI",system-ui,sans-serif;background:var(--bg) radial-gradient(color-mix(in srgb,var(--ink) 8%,transparent) 1px,transparent 1px) 0 0/24px 24px}
main{max-width:62rem;margin:0 auto;padding:3rem 2rem 4rem}
h1{font:400 clamp(2.4rem,5vw,3.5rem)/1.05 ${SERIF};letter-spacing:-.01em;margin:0 0 .6rem}h1+p{font-size:1.08rem;color:var(--muted);max-width:44rem;margin:0 0 2rem}
h2{font:400 1.85rem/1.15 ${SERIF};margin:2.6rem 0 .9rem;display:flex;align-items:center;gap:.65rem}h2::before{content:"";width:.5rem;height:.5rem;border-radius:50%;background:var(--accent);flex:none}
h3{font-size:1.02rem;font-weight:600;margin:1.2rem 0 .35rem}p,ul,ol{margin:.45rem 0}li{margin:.2rem 0}li::marker{color:var(--accent)}a{color:var(--accent)}strong{font-weight:650}
mark{background:color-mix(in srgb,var(--accent) 22%,transparent);color:inherit;padding:0 .2em;border-radius:3px}hr{border:0;border-top:1px dashed var(--line);margin:2rem 0}
table{width:100%;border-collapse:separate;border-spacing:0;margin:.8rem 0;font-size:.93rem;background:var(--paper);border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{padding:.55rem .8rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:0}th{font-weight:600;font-size:.76rem;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);background:color-mix(in srgb,var(--soft) 55%,var(--paper))}
code{font:.88em Consolas,monospace;background:var(--soft);padding:.05em .3em;border-radius:4px}pre{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:.9rem 1rem;overflow:auto;font-size:.85rem}pre code,pre code.hljs{background:none;padding:0}pre.mermaid{text-align:center}
.katex-display{overflow-x:auto;overflow-y:hidden;padding:.2rem 0}
blockquote{margin:1rem 0;padding:.9rem 1.1rem;background:var(--paper);border:1px solid color-mix(in srgb,var(--c,var(--muted)) 35%,var(--line));border-radius:10px}blockquote[class*=c-]{background:color-mix(in srgb,var(--c) 7%,var(--paper))}blockquote>p:first-child{margin-top:0}blockquote>p:last-child{margin-bottom:0}
.c-label{display:block;font-size:.72rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-bottom:.25rem;color:var(--c)}
.c-tip{--c:#059669}.c-note,.c-definition,.c-summary{--c:var(--accent)}.c-rule,.c-important{--c:var(--accent2)}.c-example{--c:#b45309}.c-mistake,.c-warning,.c-caution{--c:#dc2626}
figure{margin:1rem 0;background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:.6rem}figure img{display:block;width:100%;max-height:22rem;object-fit:contain;border-radius:8px}figcaption{font-size:.85rem;color:var(--muted);padding:.45rem .2rem 0}
.blk{margin:1.4rem 0}.blk-t{font:400 1.5rem/1.2 ${SERIF};margin-bottom:.6rem}
.hero{background:var(--ink);color:var(--bg);border-radius:18px;padding:2rem 2.2rem;font-size:1.1rem}.hero .blk-t{font-size:2rem}.hero strong,.hero a{color:inherit}.hero mark{background:color-mix(in srgb,var(--accent) 45%,transparent)}
.cells{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))}.cell{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:1rem 1.15rem}.cell>h3:first-child{margin-top:0;font:400 1.35rem/1.2 ${SERIF}}.cell>:last-child{margin-bottom:0}
.cols .cells,.compare .cells{grid-template-columns:repeat(auto-fit,minmax(18rem,1fr))}.compare .cell:nth-child(odd){border-top:3px solid var(--accent)}.compare .cell:nth-child(even){border-top:3px solid var(--accent2)}
.steps .cells{counter-reset:st;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))}.steps .cell{counter-increment:st;position:relative;padding-top:2.7rem}.steps .cell::before{content:counter(st);position:absolute;top:.9rem;left:1.15rem;width:1.5rem;height:1.5rem;border-radius:50%;background:var(--accent);color:var(--paper);font-size:.8rem;font-weight:700;display:grid;place-items:center}
.stats ul{list-style:none;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))}.stats li{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:1rem;margin:0;color:var(--muted);font-size:.9rem}.stats li>strong:first-child{display:block;font:400 2.4rem/1 ${SERIF};color:var(--accent);margin-bottom:.35rem}
.key{background:var(--soft);border-radius:16px;padding:1.3rem 1.5rem;font-size:1.06rem}.key .blk-t{color:var(--accent)}
.themes{position:fixed;top:.8rem;right:.8rem;display:flex;gap:.4rem;padding:.4rem .5rem;background:var(--paper);border:1px solid var(--line);border-radius:999px;z-index:5}
${Object.entries(THEMES).map(([k, v]) => `.themes [data-t=${k}]{background:linear-gradient(135deg,${v[1]} 50%,${v[5]} 50%)}`).join("")}.themes button{width:1.05rem;height:1.05rem;border-radius:50%;border:1px solid var(--line);padding:0;cursor:pointer}.themes button[aria-pressed=true]{outline:2px solid var(--ink);outline-offset:1px}
main.doc{max-width:52rem}.doc>h2[data-n]::before{content:attr(data-n);width:auto;height:auto;border-radius:0;background:none;color:var(--accent);font:700 .95rem/1 "Instrument Sans","Segoe UI",system-ui,sans-serif;letter-spacing:.04em}
.toc{margin:0 0 2rem;padding:1rem 1.3rem;background:var(--paper);border:1px solid var(--line);border-radius:12px}.toc-t{font-size:.72rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:.4rem}.toc ol{margin:0;padding-left:1.3rem;columns:2 16rem;column-gap:2rem}.toc li{margin:.15rem 0;break-inside:avoid}.toc a{color:var(--ink);text-decoration:none}.toc a:hover{color:var(--accent)}
@media (max-width:640px){main{padding:1.5rem 1rem 3rem}}
@media print{.themes{display:none}body{font-size:10.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}main{padding:0;max-width:none}h1{font-size:28pt}h2{font-size:17pt;margin-top:16pt}h2,h3,.blk-t{break-after:avoid}.cell,tr,li,blockquote,pre,figure,.katex-display,.stats li,.hero,.key,.toc{break-inside:avoid}}`;

/** Markdown → a designed page (shown in the app, printed to PDF): GitHub Markdown, layout blocks, pictures, LaTeX maths and
 *  chemistry (KaTeX + mhchem), mermaid diagrams and highlighted code, from the CDN as activities use. Maths and code are held
 *  out while Markdown runs, so their underscores and stars survive. Offline, the plain text is shown. */
export function printPage(title: string, md: string, extra?: { css: string; script: string }, theme = "sage") {
  const data = JSON.stringify(md).replace(/</g, "\\u003c");
  const script = PRINT_SCRIPT.replace("if(window.hljs)", () => `${extra?.script ?? DOC_SCRIPT}
if(window.hljs)`).replaceAll("__THEMES__", () => JSON.stringify(Object.keys(THEMES))).replace("__DARK__", () => JSON.stringify([...DARK_THEMES])).replace("__RE__", () => JSON.stringify(PRINT_MATH)).replace("__MD__", () => data); // the learner's text last, so it is never searched
  const t = title.replace(/[<&]/g, c => (c === "<" ? "&lt;" : "&amp;"));
  return `<!doctype html><html data-theme="${THEMES[theme] ? theme : "sage"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.10.0/styles/github.min.css">
<style>${PAGE_CSS}${addedThemeCss()}${extra?.css ?? ""}</style>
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

/** `![caption](find:query)` → a real Wikimedia Commons picture with its credit; a picture that cannot be found is dropped. */
export async function resolvePictures(md: string, fetcher: typeof fetch = fetch) {
  const re = /!\[([^\]\n]*)\]\((find(?:-drawing)?):([^)\n]+)\)/g;
  const asks = [...md.matchAll(re)].slice(0, 8);
  const found = await Promise.all(asks.map(m => findImage(m[3]!.trim(), AbortSignal.timeout(15_000), fetcher, m[2] === "find-drawing").catch(() => null)));
  const url = new Map(asks.map((m, i) => [m[0], found[i]]));
  return md.replace(re, (all, cap: string) => { const f = url.get(all); return f ? `![${cap}](${f.url} "${`${f.credit} · ${f.license}`.replace(/"/g, "'")}")` : ""; });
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

type Saved = { file: string; name: string; pdfError?: string } | { error: string };
/** Save a resource in this lesson's folder: Markdown (optionally also printed to PDF), a page of its own, flashcards
 *  (a page plus an Anki import file), a recall drill or slides (pages), or a listening script (.listen.md, which the
 *  app plays aloud). The file to show is the PDF when one was made. */
async function saveResource(study: string, type: ResourceType, subject: string, r: { markdown?: string; html?: string; cards?: { front: string; back: string }[]; drill?: Drill; poster?: Poster; pdf?: boolean; theme?: string }): Promise<Saved> {
  const lesson = lessonStore(study).load(), title = resourceName(type, subject);
  const dir = resourcesDir(study, lesson); mkdirSync(dir, { recursive: true });
  const base = join(dir, fileName(title));
  const withPdf = async (md: string, page: string): Promise<Saved> => {
    if (!r.pdf) return { file: page, name: title };
    try { await printPdf(printPage(title, md, undefined, "sage"), `${base}.pdf`); return { file: `${base}.pdf`, name: title }; }
    catch (e) { return { file: page, name: title, pdfError: (e as Error).message }; }
  };
  if (r.poster && isPoster(type)) {
    const spec = await resolvePosterPictures(r.poster), page = `${base}.html`, kind = KINDS[type].label, made = `Made by Sage on ${new Date().toISOString().slice(0, 10)}`;
    writeFileSync(`${base}.poster.json`, JSON.stringify(r.poster, null, 2)); // the source: a revision starts from it
    writeFileSync(page, posterHtml(spec, r.theme, kind, made, type === "onepage"));
    if (!r.pdf) return { file: page, name: title };
    try { await printPdf(posterHtml(spec, "sage", kind, made, type === "onepage"), `${base}.pdf`); return { file: `${base}.pdf`, name: title }; } // paper is always light
    catch (e) { return { file: page, name: title, pdfError: (e as Error).message }; }
  }
  if (type === "flashcards") {
    if (!r.cards?.length) return { error: "Flashcards need `cards` ({front, back} pairs)." };
    const one = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();
    writeFileSync(`${base}.tsv`, r.cards.map(c => `${one(c.front)}\t${one(c.back)}`).join("\n") + "\n"); // imports into Anki as is
    writeFileSync(`${base}.apkg`, apkg(title, r.cards)); // or open this one: Anki makes the deck itself
    const md = `# ${title}\n\n${r.cards.map((c, i) => `**${i + 1}. ${c.front}**\n\n${c.back}`).join("\n\n")}\n`;
    writeFileSync(`${base}.cards.md`, md);
    writeFileSync(`${base}.html`, flashcardPage(title, r.cards));
    return withPdf(md, `${base}.html`);
  }
  if (type === "recall") {
    if (!r.drill?.points.length) return { error: "A recall drill needs its points (the JSON format in the task)." };
    writeFileSync(`${base}.html`, recallPage(title, r.drill));
    return { file: `${base}.html`, name: title };
  }
  if (r.html?.trim()) { writeFileSync(`${base}.html`, withBase(r.html)); return { file: `${base}.html`, name: title }; }
  if (!r.markdown?.trim()) return { error: "Give the resource as `markdown` (or a page as `html`)." };
  const body = r.markdown.replace(/\s*$/, "");
  if (type === "slides") { writeFileSync(`${base}.html`, slidesPage(title, await resolvePictures(body), r.theme)); return { file: `${base}.html`, name: title }; }
  if (type === "audio") { writeFileSync(`${base}.listen.md`, `${body}\n`); return { file: `${base}.listen.md`, name: title }; } // read aloud: no stamp
  const md = (/\]\(find(-drawing)?:/.test(body) ? await resolvePictures(body) : body) + stamp();
  writeFileSync(`${base}.md`, md);
  writeFileSync(`${base}.html`, printPage(title, md, undefined, r.theme)); // the page to read; the .md stays its source
  return withPdf(md, `${base}.html`);
}

const BLOCKS = ["hero", "cards", "compare", "steps", "stats", "key", "cols"];
// A plural names the same thing ("CAFOs" = "CAFO"), so a final s goes before the cut.
const stem = (w: string) => w.toLowerCase().replace(/(?<!s)s$/, "").slice(0, 5);
/** Plan subtopics a text never names: each of their words of 4+ letters, by its stem, or their initials ("IPM" names
 *  "integrated pest management"). */
export function missingSubtopics(text: string, subtopics: string[]) {
  const all = text.toLowerCase().match(/\p{L}+/gu) ?? [], words = new Set(all.filter(w => w.length >= 4).map(stem)), bare = new Set(all);
  return subtopics.filter(t => {
    const w = t.match(/\p{L}{4,}/gu) ?? [], initials = (t.match(/\p{L}+/gu) ?? []).map(x => x[0]!.toLowerCase()).join("");
    return w.length > 0 && !w.every(x => words.has(stem(x))) && !(initials.length >= 2 && bare.has(initials));
  });
}
/** Sage's own check of a Markdown draft, with no model call: plan subtopics it leaves out (whole-lesson resources only),
 *  broken layout blocks or maths, and empty sections. Each problem is one line for the maker. */
export function checkDraft(md: string, o: { subtopics?: string[] } = {}) {
  const out: string[] = [], text = md.replace(/```[\s\S]*?```/g, "");
  const missing = missingSubtopics(text, o.subtopics ?? []);
  if (missing.length) out.push(`These plan subtopics are missing: ${missing.join("; ")}. Teach each one.`);
  const opens = [...text.matchAll(/^:::\s*([a-z]+)/gm)].map(m => m[1]!), closes = (text.match(/^:::\s*$/gm) ?? []).length;
  if (opens.length !== closes) out.push(`${opens.length} layout blocks open but ${closes} close: end each with a line ":::".`);
  const bad = opens.filter(k => !BLOCKS.includes(k));
  if (bad.length) out.push(`Unknown blocks: ${[...new Set(bad)].join(", ")}. Use only ${BLOCKS.join(", ")}.`);
  if ((text.match(/\$\$/g) ?? []).length % 2) out.push("A $$ display formula is not closed.");
  const empty = [...text.matchAll(/^(#{2,3} .+)\n+(?=#{1,3} )/gm)].map(m => m[1]!.trim());
  if (empty.length) out.push(`Empty sections: ${empty.slice(0, 5).join("; ")}.`);
  return out;
}

/** about: what to cover in the learner's own words (From: Custom in the Generate box), e.g. one subtopic. */
export type MakeAsk = { type: ResourceType; focus?: string; scope?: string; about?: string; length?: string; level?: string; interactive?: boolean; pdf?: boolean; theme?: string };
/** The whole brief for a maker session (a /make tab, side-chat.ts): the kind's goal, the options, the learner's own words
 *  (they win over the goal's traits), the lesson plan with its subtopics, what the exam tests, the misses and the sources. */
export function makeTask(study: string, p: MakeAsk) {
  const { type } = p, focus = (p.focus ?? "").trim().slice(0, 500), about = (p.about ?? "").trim().slice(0, 300);
  const lesson = lessonStore(study).load(), [label, , what] = RESOURCES[type];
  const node = lesson?.nodes[lesson.current];
  const scope = about ? `only this, in the learner's words: "${about}"` : { node: node ? `only the current node, "${node.title}"` : "", mistakes: "only the learner's graded misses below and the ideas behind them", sources: "only the learner's source files, not the lesson" }[String(p.scope)] ?? "";
  const ask = type === "other" ? `Make what the learner asked for: ${focus}` : `Make: ${label}, on ${about ? `"${about}"` : focus || scope || (lesson ? `the lesson "${lesson.topic}" (all nodes so far)` : "what the learner has studied")}.`;
  const request = focus && type !== "other" ? `The learner's own words: "${focus}". Where they ask for more than a topic (a form, a length, a mix, leaving something out), do that: it wins over the kind's traits.` : "";
  const length = { short: "Keep it short: about half the usual length, only the essentials.", long: "Make it thorough: about twice the usual length, with more items and examples." }[String(p.length)] ?? "";
  const level = { easier: "Pitch it easier than the lesson: plain words, more scaffolding.", harder: "Pitch it harder than the lesson: exam-level and stretch items, fewer hints." }[String(p.level)] ?? "";
  const fixedFormat = ["flashcards", "recall", "slides", "audio", "practice"].includes(type);
  const poster = isPoster(type);
  // The design rules and the poster guide are in the make tab's own prompt (side-chat.ts makePrompt), so they survive a restart.
  return [ask, request,
    poster ? `Save it with make_resource, type "${type}". Its usual form is a poster: the spec in \`poster\` (see the poster guide in your instructions). Use a document (markdown) or an interactive page (html) instead only when that serves the goal or the learner's request better.` : `Save it with make_resource, type "${type}".`,
    `title = the short topic only (a few words); Sage adds the kind's name. To revise it, call make_resource again with the same title: that replaces the file. If make_resource lists problems, fix them and call it again.`,
    what, (focus || about) && scope && type !== "other" ? `Scope: ${scope}.` : "", WHOLE.includes(type) && !focus && !scope ? "It covers the whole lesson: save it with whole_lesson: true." : "", length, level,
    p.interactive && !fixedFormat && !poster ? "Make it interactive: save one complete HTML page (self-check, reveal answers, score) with `html`, not Markdown." : "",
    p.pdf ? "Also print it to PDF (pdf: true)." : "", p.theme && THEMES[p.theme] ? `On-screen theme: ${p.theme} (theme: "${p.theme}"). The PDF is always light.` : "",
    lesson ? `Lesson plan (each node's subtopics in brackets):\n${lesson.nodes.map((n, i) => `${i + 1}. ${n.title}${n.subtopics?.length ? ` [${n.subtopics.join("; ")}]` : ""}`).join("\n")}${lesson.target ? `\nWhat the exam tests: ${lesson.target}` : ""}` : "",
    `Source files are in ${sourcesDir(study)} (read what you need).`, `The learner's graded misses:\n${missesText(lesson)}`].filter(Boolean).join("\n\n");
}

/** A brain dump runs in the lesson (brain_dump): the chat shows a status line; the instruction goes to the tutor. */
export function brainDump(study: string, api: ExtensionAPI, ctx: ExtensionContext, focus: string) {
  const lesson = lessonStore(study).load();
  if (!lesson?.nodes.length) { ctx.ui.notify("Start a lesson first: a brain dump checks what you remember of it.", "warning"); return; }
  hostAction(api, ctx, `Brain dump${focus ? `: ${focus.slice(0, 80)}` : ""}`, `${RESOURCES.braindump[2]} Scope: ${focus || "every topic studied so far"}.`);
}

/** App themes used for resources, kept so a revision after a restart still finds its theme: {id: {colors, dark}}. */
const pageThemesFile = (study: string) => join(study, "page-themes.json");
export function loadPageThemes(study: string) {
  try { for (const [id, t] of Object.entries(JSON.parse(readFileSync(pageThemesFile(study), "utf8")) as Record<string, { colors?: unknown; dark?: unknown }>)) addPageTheme(id, t?.colors, t?.dark === true); }
  catch { /* none yet, or unreadable: the built-in themes still work */ }
}
/** Register an app theme the learner chose in the Generate box and remember it. False when its colours are not usable. */
export function rememberPageTheme(study: string, id: string, colors: unknown, dark: boolean) {
  if (!addPageTheme(id, colors, dark)) return false;
  let all: Record<string, unknown> = {};
  try { all = JSON.parse(readFileSync(pageThemesFile(study), "utf8")); } catch { /* new file */ }
  writeFileSync(pageThemesFile(study), JSON.stringify({ ...all, [id]: { colors, dark } }, null, 1));
  return true;
}

export function resourceFeatures(study: string) {
  loadPageThemes(study);
  return (api: ExtensionAPI) => {
    api.registerCommand("sage-braindump", { description: "Write everything you remember; Sage finds the gaps and asks about each", handler: async (args, ctx) => brainDump(study, api, ctx, args.trim()) });
    // /make is registered by the side chat (side-chat.ts): every resource is made in a side-chat tab.
    api.registerTool(makeResourceTool(study));
  };
}

/** Kinds that cover every plan subtopic when made for the whole lesson (Sage checks it: vet). */
const WHOLE: ResourceType[] = ["guide", "textbook", "cheatsheet", "summary", "glossary"];
const notSaved = (problems: string[]) => `Not saved. Fix these and call make_resource again:\n- ${problems.join("\n- ")}`;
/** Sage's checks before anything is saved: poster kinds need a valid poster spec; Markdown must pass checkDraft (and cover
 *  the plan's subtopics for a whole-lesson guide or textbook). A message goes back to the maker, who fixes it and calls again. */
function vet(study: string, type: ResourceType, r: { markdown?: string; html?: string; poster?: unknown; whole?: boolean }) {
  // A poster kind is usually a poster, but the maker may choose a document or a page (MAKER_RULES: goals, not means).
  if (isPoster(type) && !r.poster && !r.markdown?.trim() && !r.html?.trim()) return `Give the ${KINDS[type].label.toLowerCase()} as a \`poster\` spec (its usual form, see the poster guide), or as \`markdown\` or \`html\`.`;
  if (isPoster(type) && r.poster) {
    const problems = checkPoster(r.poster, type), lesson = r.whole ? lessonStore(study).load() : undefined;
    const missing = lesson && !problems.length ? missingSubtopics(JSON.stringify(r.poster), lesson.nodes.flatMap(n => n.subtopics ?? [])) : [];
    if (missing.length) problems.push(`These plan subtopics are missing: ${missing.join("; ")}. Give each its line or box.`);
    return problems.length ? notSaved(problems) : undefined;
  }
  if (!r.markdown || type === "slides" || type === "audio") return undefined;
  const lesson = lessonStore(study).load(), whole = lesson && r.whole && ["guide", "textbook"].includes(type);
  const problems = checkDraft(r.markdown, { subtopics: whole ? lesson.nodes.flatMap(n => n.subtopics ?? []) : [] });
  return problems.length ? notSaved(problems) : undefined;
}

/** make_resource: the tutor's tool, and the side chat's (side-chat.ts), which passes the lesson session's context so
 *  the resource shows in the app's side pane and lesson panel. */
export function makeResourceTool(study: string, parent?: () => ExtensionContext) {
  return pi.defineTool({
    name: "make_resource", label: "Study resource",
    description: `Save a study resource the learner asked for (cheat sheet, study guide, flashcards, practice test, or anything else as type "other") to their resources folder, list it in their lesson panel and show it in the browser pane. Only when the learner asks (/make, or in words). Cover everything they asked for, item by item as they scoped it; leave out empty entries and filler (no "no direct antonym", "none", "N/A" lines). Poster kinds (${POSTER_KINDS.join(", ")}) are usually saved as a \`poster\` spec that Sage draws (a document or page when that serves the learner better); flashcards as cards; a recall drill as drill; the rest as GitHub Markdown with LaTeX maths ($…$ inline, $$…$$ display), chemistry as $\\ce{…}$, diagrams as mermaid code blocks and fenced code; an interactive review page (self-check drill, game, sortable table, question generator) as html. ${PRACTICE_PAGE} ${PAGE_KIT} If it returns problems, nothing was saved: fix them and call again. The same title replaces the earlier file (that is how you revise). pdf: true also prints it to a PDF (A4) and shows that: use it whenever the learner wants a PDF, a printout or a file to keep. Always save resources with this tool, never with write or bash: only this tool files, lists, stamps and prints them. Never put a question the learner is about to be graded on in it.`,
    parameters: Type.Object({
      type: Type.Union(TOOL_TYPES.map(k => Type.Literal(k))), title: Type.String({ description: "the topic only, e.g. 'Bank reconciliation'; Sage names the resource '<Kind> · <topic>'" }),
      poster: Type.Optional(POSTER),
      markdown: Type.Optional(Type.String({ description: "the resource as Markdown (not for flashcards or poster kinds)" })),
      html: Type.Optional(Type.String({ description: "a complete HTML page instead of markdown, for an interactive resource (CDN libraries are fine)" })),
      cards: Type.Optional(Type.Array(Type.Object({ front: Type.String(), back: Type.String() }), { description: "flashcards only" })),
      drill: Type.Optional(Type.Object({ prompt: Type.String(), points: Type.Array(Type.Object({ point: Type.String(), keys: Type.Array(Type.String()), source: Type.Optional(Type.String()), questions: Type.Array(Type.Object({ q: Type.String(), a: Type.String() })) })) }, { description: "recall drill only: the brain-dump prompt and the key points to check it against" })),
      pdf: Type.Optional(Type.Boolean({ description: "also print it to PDF (always light)" })),
      whole_lesson: Type.Optional(Type.Boolean({ description: "true when a guide, textbook, cheat sheet, summary or glossary covers the whole lesson: Sage then checks that every plan subtopic is in it" })),
      theme: Type.Optional(Type.String({ description: `on-screen theme: ${Object.keys(THEMES).join(", ")}` })),
    }),
    async execute(_id, { type, title, markdown, html, cards, drill, poster, pdf, whole_lesson, theme }, _signal, _update, own) {
      const ctx = parent?.() ?? own;
      const refused = vet(study, type, { markdown, html, poster, whole: whole_lesson });
      if (refused) return text(refused);
      const saved = await saveResource(study, type, title, { markdown, html, cards, drill, poster, pdf, theme });
      if ("error" in saved) return text(saved.error);
      show(ctx, { title: saved.name, file: saved.file });
      refreshFooter(study, ctx); // the lesson panel's Resources list picks it up
      const what = type === "flashcards" ? `${cards!.length} flashcards (an Anki import file, .tsv, is beside them)` : "it";
      return text(`Saved ${what} to ${saved.file} and showed it in the browser pane.${saved.pdfError ? ` The PDF could not be made (${saved.pdfError}): tell the learner they can print the page instead.` : ""} Tell the learner in one line (don't repeat it in chat), then carry on where you were.`);
    },
  });
}
