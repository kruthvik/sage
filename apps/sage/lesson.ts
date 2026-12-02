// A lesson = nodes (the plan) + the learner's attempts. Menus appear only at real decision points:
// intake (/learn), plan review (set_plan, /plan) and node checkpoints. Mastery rules live in mastery.ts.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { dueNodes, FINAL_GAP, level, METHODS, nextNode, nodeGaps, PASS, RULES, type Attempt, type Method, type Node, type Strictness } from "./mastery.ts";
import { clockText, cramNote, hm, pace } from "./cram.ts";
import { endSheetTask } from "./resources.ts";

export interface Lesson {
  topic: string; why: string; level: string; minutes: string; files: string[];
  longTerm: boolean;        // remember for weeks+ → FSRS scheduling
  nodes: Node[]; current: number; attempts: Attempt[];
  masteryReported?: true; // local guard against counting the same completed plan again
  assessmentResults?: Record<string, "graded" | "partial" | "unavailable">;
  strictness?: Strictness;  // how much evidence mastery needs (mastery.ts RULES); older lessons: strict for cram, else normal
  planDraft?: boolean;      // the first plan, shown in chat and not yet agreed by the learner: nothing is taught
  observedNodes?: number;   // learner.ts habit observer: taught topics finished, and answers given, at its last review
  observedAttempts?: number;
  // Cram only (see cram.ts): time budget in minutes from startedAt, what the exam tests, the exit check.
  mode?: "cram"; budget?: number; startedAt?: string; target?: string;
  method?: Method;          // the default for every node (a node's own method wins): teach, ptasd, drill or cram (mastery.ts Method)
  goal?: number;            // drill: the accuracy (%) the learner aims for; default the mastery level's mark
  difficulty?: Difficulty;  // how hard the questions and the material are; the learner sets it, default standard
  exit?: { startedAt: string; done?: string };
  test?: { id: string; node: number; startedAt: string; done?: boolean; pre?: boolean; out?: boolean };  // the running (or last) node final test; pre = PTASD pretest, out = the learner tests out of a node to skip it
}

export type Difficulty = "easier" | "standard" | "harder" | "challenge";
export const DIFFICULTY: Record<Difficulty, string> = {
  easier: "EASIER: plainer language, smaller steps, more worked examples and scaffolding; questions one step at a time with familiar numbers and contexts; no trick options.",
  standard: "STANDARD: the level of a good course or the learner's exam.",
  harder: "HARDER: go deeper (edge cases, why it works, derivations, links to other ideas); questions multi-step, less scaffolding, unfamiliar contexts, distractors built on real misconceptions.",
  challenge: "CHALLENGE: beyond the exam: hardest-question-on-the-paper level, proofs or open-ended problems, transfer to new domains, combining several nodes; minimal scaffolding.",
};
export const difficultyOf = (lesson: Lesson): Difficulty => lesson.difficulty ?? "standard";
/** How node `i` is studied: its own method, else the lesson's, else teach (cram lessons: cram). */
export const methodOf = (lesson: Lesson, i = lesson.current): Method => lesson.nodes[i]?.method ?? lesson.method ?? (lesson.mode === "cram" ? "cram" : "teach");
export const goalOf = (lesson: Lesson) => lesson.goal ?? RULES[strictnessOf(lesson)].score;
const METHOD_NAME: Record<Method, string> = { teach: "teach first", ptasd: "PTASD", drill: "drill", cram: "cram (exam-only)" };
export const strictnessOf = (lesson: Lesson): Strictness => lesson.strictness ?? (lesson.mode === "cram" ? "strict" : "normal");

export const text = (value: string) => ({ content: [{ type: "text" as const, text: value }], details: undefined });
export const slug = (topic: string) => topic.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "lesson";
const LEVEL_MARK = { new: "○", learning: "◐", short_term: "●", long_term: "★" } as const;
const EXIT_OPTION = "Start the exit check (exam conditions, no help)";
const EXIT_GO = 'The learner is starting the exit check now: call exit_check(action="start").';

export function open(file: string) {
  const cmd = process.platform === "win32" ? ["cmd", "/c", "start", "", file] : [process.platform === "darwin" ? "open" : "xdg-open", file];
  try { Bun.spawn(cmd, { stdout: "ignore", stderr: "ignore" }); } catch { /* the path is still returned */ }
}

/** Put a page in front of the learner: the desktop app's browser pane (RPC mode), else the system browser. */
export function show(ctx: ExtensionContext, page: { title: string; file?: string; url?: string }) {
  if (ctx.mode === "rpc") ctx.ui.setWidget("sage-browser", [JSON.stringify({ ...page, at: Date.now() })]);
  else open(page.file ?? page.url!);
}

/** Lets an activity page hand the learner's answer to Sage: `sage.submit(text)` sends it straight to grading. The page
 *  also takes the app's theme: it asks, and the app answers with its colour and font tokens (BrowserPane.svelte). */
export const SUBMIT_HELPER = `<script>window.sage={submit:function(t){parent.postMessage({sage:"submit",text:String(t)},"*")}};addEventListener("message",function(e){if(e.source===parent&&e.data&&e.data.sage==="theme"){var r=document.documentElement.style;for(var k in e.data.vars)r.setProperty(k,e.data.vars[k]);if(e.data.dark)r.colorScheme="dark"}});parent.postMessage({sage:"theme?"},"*");</script>`;
/** Theme tokens an activity page should style with; the app fills them with the learner's theme. */
export const THEME_TOKENS = "--paper (page background), --surface (cards, inputs), --ink (text), --muted, --line (borders), --accent, --accent-soft, --primary and --on-primary (main button), --font, --display (headings), --mono";

export function lessonStore(study: string, pinnedOwner?: string) {
  const dir = join(study, "lessons");
  // An asynchronous assessment can pin its owner before a session switch.
  const owner = () => pinnedOwner ?? ownerSession(study);
  const pointerOf = (id = owner()) => id ? join(dir, "sessions", `${id}.txt`) : join(dir, "current.txt");
  const read = (name: string): Lesson | undefined => {
    try {
      const raw = JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
      // Lessons saved by the earlier plan-only version had `plan` steps and no attempts.
      raw.nodes ??= (raw.plan ?? []).map((s: { title: string; done: boolean; needs?: number[] }) => ({ title: s.title, done: s.done, needs: s.needs }));
      raw.attempts ??= []; raw.longTerm ??= false; delete raw.plan;
      return raw;
    } catch { return undefined; }
  };
  const all = (): Lesson[] => existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".json")).map(f => read(f.slice(0, -5))).filter((l): l is Lesson => !!l) : [];
  return {
    load: () => {
      const p = pointerOf();
      if (existsSync(p)) return read(readFileSync(p, "utf8").trim());
      // Sage 0.4.0 Alpha 3 and earlier kept one lesson for all sessions in current.txt. A session that started before
      // that pointer's last write keeps showing it; its next save gives it its own file. Pi session IDs are UUIDv7, whose
      // first 48 bits are the start time in milliseconds. A session started later has no legacy lesson.
      const id = owner(), legacy = join(dir, "current.txt");
      if (!id || id[14] !== "7" || !existsSync(legacy)) return undefined;
      const started = parseInt(id.replace(/-/g, "").slice(0, 12), 16);
      return started <= statSync(legacy).mtimeMs ? read(readFileSync(legacy, "utf8").trim()) : undefined;
    },
    /** A lesson on this topic from any session, the one with the most work in it. */
    find: (topic: string) => all().filter(l => slug(l.topic) === slug(topic)).sort((a, b) => b.attempts.length - a.attempts.length)[0],
    all,
    save(lesson: Lesson, masteryCheck?: ExtensionContext) {
      // Each session's lesson has its own file: two sessions on the same topic (say a cram and a PTASD one) never
      // overwrite each other's method, plan or answers.
      const id = owner();
      const name = id ? `${slug(lesson.topic)}-${id.slice(-12)}` : slug(lesson.topic);
      const previous = read(name);
      const mastered = (l?: Lesson) => !!l?.nodes.length && l.nodes.every(n => n.done && n.shortTermAt);
      const completed = !!masteryCheck && !!previous && !previous.masteryReported && !mastered(previous) && mastered(lesson);
      if (completed || previous?.masteryReported || mastered(previous)) lesson.masteryReported = true;
      const pointer = pointerOf(id);
      mkdirSync(dirname(pointer), { recursive: true });
      const path = join(dir, `${name}.json`);
      if (pinnedOwner !== undefined) {
        // Commit assessment results and their completion marker in the same file replacement.
        const next = `${path}.next`;
        writeFileSync(next, JSON.stringify(lesson, null, 2));
        renameSync(next, path);
      } else writeFileSync(path, JSON.stringify(lesson, null, 2));
      writeFileSync(pointer, name);
      if (completed && masteryCheck?.mode === "rpc") masteryCheck.ui.setWidget("sage-lesson-completed", ["1"]);
    },
  };
}

export type MethodScope = "node" | "rest" | "lesson";
/** Change how a running lesson is studied, without starting it over. Mastery and answers stay. Returns what changed. */
export function switchMethod(lesson: Lesson, method: Method, scope: MethodScope = "node") {
  const from = scope === "lesson" ? 0 : lesson.current, to = scope === "node" ? lesson.current : lesson.nodes.length - 1;
  for (let i = from; i <= to; i++) lesson.nodes[i]!.method = method;
  const where = scope === "node" ? `node ${lesson.current + 1} "${lesson.nodes[lesson.current]!.title}"` : scope === "rest" ? `nodes ${from + 1}-${to + 1}` : "every node";
  return `${where} → ${METHOD_NAME[method]}`;
}
/** What the tutor does right after a switch: the new method starts at once, on the same node. */
export const switchNote = (method: Method, what: string) => `The learner switched the study method: ${what}. Keep the lesson, the plan and everything already mastered. Start the current node's new method now, from where we are: ${
  { drill: "drill round 1 at once (no lesson first).", ptasd: "the preread, then the pretest form.", cram: "an exam-focused full lesson of what is not yet solid, then exam-format practice.", teach: "a full lesson of what is not yet solid, then practice." }[method]}`;

/** The node list the tutor and learner see. ○ new ◐ learning ● short-term ★ long-term. */
export function planText(lesson: Lesson) {
  if (!lesson.nodes.length) return `Lesson "${lesson.topic}": no plan yet.`;
  const mixed = new Set(lesson.nodes.map((_, i) => methodOf(lesson, i))).size > 1;
  const rows = lesson.nodes.map((n, i) => `${i + 1}. ${LEVEL_MARK[level(n, lesson.attempts, i)]}${i === lesson.current ? " →" : ""} ${n.title}${mixed ? ` [${METHOD_NAME[methodOf(lesson, i)]}]` : ""}${n.done && !n.shortTermAt ? " (moved on with gaps)" : ""}`);
  const cram = lesson.mode === "cram";
  const facts = [cram && `CRAM${lesson.budget ? `, planned ~${hm(lesson.budget)}` : ""}`, !mixed && methodOf(lesson, 0) !== "teach" && `method: ${METHOD_NAME[methodOf(lesson, 0)]}`, lesson.nodes.some((_, i) => methodOf(lesson, i) === "drill") && `drill goal: ${goalOf(lesson)}% accuracy`, `difficulty: ${difficultyOf(lesson)}`, lesson.why, lesson.level, lesson.minutes, `mastery: ${strictnessOf(lesson)}`, lesson.longTerm && "long-term, FSRS reviews", lesson.files.length && `sources: ${lesson.files.join(", ")}`].filter(Boolean);
  const target = lesson.target ? `\nWhat the exam tests:\n${lesson.target}` : "";
  return `${cram ? "Cram" : "Lesson"} "${lesson.topic}" (${facts.join("; ")})${target}\n${lesson.planDraft ? "DRAFT PLAN, not agreed yet: discuss it with the learner; teach nothing until they agree (set_plan agreed: true).\n" : ""}Nodes (○ new ◐ learning ● short-term mastery ★ long-term mastery):\n${rows.join("\n")}`;
}

/** Reviews to slip in, across every saved lesson. */
export function reviewsDue(lessons: Lesson[], now = new Date()) {
  return lessons.flatMap(l => dueNodes(l.nodes, now).map(({ n, i }) => ({ lesson: l.topic, node: i + 1, title: n.title })));
}

// ENGINEERING_DEFAULT: an earlier mastered node comes back after this many answers elsewhere (2 if it was last missed).
export const MIX_GAP = 4;

/** The earlier mastered node to mix in now: the one asked least recently, once at least `gap` answers have passed since. */
export function mixDue(lesson: Lesson, gap = MIX_GAP) {
  const graded = lesson.attempts.filter(a => a.score !== undefined && !a.exit);
  let best: { i: number; since: number } | undefined;
  lesson.nodes.forEach((n, i) => {
    if (!n.shortTermAt || i === lesson.current) return;
    const last = graded.map(a => a.node).lastIndexOf(i), since = graded.length - 1 - last;
    const missed = last >= 0 && (graded[last]!.supported || graded[last]!.score! < PASS);
    if (since >= Math.min(gap, missed ? 2 : gap) && (!best || since > best.since)) best = { i, since };
  });
  return best?.i;
}

/** Reviews and mix-ins to slip into the flow, appended to tool results (never during a test). */
export function reviewNudge(lesson: Lesson, now = new Date()) {
  if (lesson.test && !lesson.test.done) return "";
  const due = dueNodes(lesson.nodes, now).filter(({ i }) => i !== lesson.current)[0];
  const mix = due || lesson.exit ? undefined : mixDue(lesson);
  const mixLine = mix === undefined ? "" : `\nMix in an earlier topic: after this question, ask ONE new question on node ${mix + 1} ("${lesson.nodes[mix]!.title}") in a fresh context, without naming it, a different kind from last time; pass review_node=${mix + 1}. Then return to the current node.`;
  const review = due && !lesson.exit ? `\nReview due: when this question is wrapped up, slip in ONE question on node ${due.i + 1} ("${due.n.title}") without announcing a review or naming the topic first; pass review_node=${due.i + 1}. Set it in a fresh context so it has to be recalled, not recognised.` : "";
  return review + mixLine + cramNote(lesson, now);
}

export function footerText(lesson: Lesson | undefined, now = new Date()) {
  const node = lesson?.nodes[lesson.current];
  if (!lesson || !node) return lesson?.mode === "cram" && lesson.nodes.length ? clockText(lesson, now) : undefined;
  const gaps = nodeGaps(node, lesson.attempts, lesson.current, strictnessOf(lesson));
  const short = lesson.nodes.filter(n => n.shortTermAt).length;
  const long = lesson.nodes.filter((n, i) => level(n, lesson.attempts, i) === "long_term").length;
  const due = dueNodes(lesson.nodes, now).length;
  return `${lesson.mode === "cram" ? `${clockText(lesson, now)} · ` : ""}Node ${lesson.current + 1}/${lesson.nodes.length} · ${node.title} · ${node.shortTermAt ? "● mastered (short-term)" : methodOf(lesson) === "drill" ? (d => `drill ${d.accuracy}% (goal ${d.goal}%)`)(drillStatus(lesson, lesson.current)) : gaps[0] === FINAL_GAP ? "final test next" : `${gaps.length} to go`}  ·  ●${short} ★${long}/${lesson.nodes.length}${due ? ` · ${due} review${due > 1 ? "s" : ""} due` : ""}`;
}

/** Mermaid dependency map; nodes without `needs` follow the previous node. */
export function planMermaid(lesson: Lesson) {
  const ICON: Record<string, string> = { new: "○", learning: "◐", short_term: "●", long_term: "★" };
  const lv = lesson.nodes.map((n, i) => level(n, lesson.attempts, i));
  const lines = lesson.nodes.map((n, i) => `  s${i}("${ICON[lv[i]!] ?? ""} ${i + 1}. ${n.title.replace(/["<>]/g, "'")}")`);
  lesson.nodes.forEach((n, i) => { for (const d of n.needs ?? (i ? [i] : [])) if (d >= 1 && d <= lesson.nodes.length && d - 1 !== i) lines.push(`  s${d - 1} --> s${i}`); });
  // One class name per `class` line: mermaid rejects "class s1 learning now".
  lesson.nodes.forEach((_, i) => lines.push(`  class s${i} ${lv[i]}`, ...(i === lesson.current ? [`  class s${i} now`] : [])));
  // Colours live in mapPage's CSS (light and dark); these only mark the classes.
  return `flowchart TD\n${lines.join("\n")}\n  classDef new stroke-width:1.5px\n  classDef learning stroke-width:1.5px\n  classDef short_term stroke-width:1.5px\n  classDef long_term stroke-width:1.5px\n  classDef now stroke-width:2.5px`;
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Quote bare [labels] that hold characters mermaid treats as syntax: A[Cash (asset)] → A["Cash (asset)"]. */
export const quoteLabels = (src: string) =>
  src.replace(/(\b[A-Za-z][\w-]*)\[(?![\[("])([^\]"\n]*[():;,&#|<>%{}=/+'-][^\]"\n]*)\](?!\])/g, (_, id, label) => `${id}["${label.replace(/"/g, "'")}"]`);

/** A mermaid diagram as a page in the browser pane. The source goes in as JSON data (never parsed as HTML); a
 *  diagram that fails to draw shows a short note and its text instead of mermaid's error graphic. */
export function mapPage(study: string, ctx: ExtensionContext, name: string, title: string, mermaid: string) {
  const dir = join(study, "visuals"); mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.html`);
  const src = JSON.stringify(quoteLabels(mermaid)).replace(/</g, "\\u003c");
  // A canvas in the app's palette: dot grid, soft cards coloured by mastery, curved links, pan and zoom.
  writeFileSync(file, `<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(title)}</title>
<style>
:root{--paper:#f4efe3;--surface:#fbf8f1;--ink:#1c1b18;--muted:#5f5a4f;--line:#d8cfba;--dot:#d9d0bb;--edge:#a49b86;--accent:#1f4fa0;--glow:rgba(31,79,160,.35);
 --new:#fbf8f1;--new-b:#cfc6b1;--learn:#fcefc7;--learn-b:#e0a92a;--short:#dcefd9;--short-b:#4c9a58;--long:#dbe7f7;--long-b:#3b73c4;--shadow:rgba(60,48,20,.13);color-scheme:light}
@media (prefers-color-scheme:dark){:root{--paper:#161513;--surface:#1e1d1a;--ink:#ece6d8;--muted:#a59f92;--line:#34312b;--dot:#2c2a25;--edge:#6d675a;--accent:#8fb0ea;--glow:rgba(143,176,234,.4);
 --new:#22211d;--new-b:#45413a;--learn:#3a321b;--learn-b:#e8b53a;--short:#1f3221;--short-b:#6cc27a;--long:#1d2a3d;--long-b:#7aa6ea;--shadow:rgba(0,0,0,.5);color-scheme:dark}}
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden}
body{font-family:"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--paper) radial-gradient(var(--dot) 1.1px,transparent 1.2px) 0 0/22px 22px}
#view{position:fixed;inset:0;cursor:grab;touch-action:none}#view.drag{cursor:grabbing}#stage{transform-origin:0 0;position:absolute;left:0;top:0;opacity:0;transition:opacity .4s}#stage.on{opacity:1}
header{position:fixed;left:16px;top:16px;max-width:min(420px,calc(100% - 32px));padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:color-mix(in srgb,var(--surface) 88%,transparent);backdrop-filter:blur(8px);box-shadow:0 6px 24px var(--shadow);z-index:2}
h1{margin:0;font-size:1.05rem;letter-spacing:-.01em}.sub{margin:.2rem 0 0;color:var(--muted);font-size:.8rem}
.bar{height:6px;margin:.7rem 0 .25rem;border-radius:9px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;width:0;border-radius:9px;background:linear-gradient(90deg,var(--short-b),var(--long-b));transition:width .8s cubic-bezier(.2,.8,.2,1)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:.6rem}.chip{display:inline-flex;align-items:center;gap:5px;padding:2px 9px 2px 7px;border-radius:99px;border:1px solid var(--line);font-size:.72rem;color:var(--muted);background:var(--surface)}
.chip b{width:9px;height:9px;border-radius:50%;border:1.5px solid}[hidden]{display:none!important}
.tools{position:fixed;right:16px;bottom:16px;display:flex;gap:4px;padding:4px;border:1px solid var(--line);border-radius:12px;background:var(--surface);box-shadow:0 6px 24px var(--shadow);z-index:2}
.tools button{width:34px;height:34px;border:0;border-radius:8px;background:none;color:var(--ink);font:inherit;font-size:1rem;cursor:pointer}.tools button:hover{background:var(--line)}.tools button:focus-visible{outline:2px solid var(--accent)}
#m .node rect,#m .node path,#m .node polygon,#m .node circle{fill:var(--new)!important;stroke:var(--new-b)!important;stroke-width:1.5px!important;rx:14px;ry:14px}
#m .node{filter:drop-shadow(0 3px 8px var(--shadow));transition:filter .2s}#m .node:hover{filter:drop-shadow(0 8px 18px var(--shadow))}
#m .node .label,#m .nodeLabel,#m .node text{color:var(--ink)!important;fill:var(--ink)!important;font-weight:550}
#m .node.new .nodeLabel{color:var(--muted)!important}
#m .node.learning>*{fill:var(--learn)!important;stroke:var(--learn-b)!important}#m .node.short_term>*{fill:var(--short)!important;stroke:var(--short-b)!important}#m .node.long_term>*{fill:var(--long)!important;stroke:var(--long-b)!important}
#m .node.now>rect,#m .node.now>path{stroke:var(--accent)!important;stroke-width:2.5px!important}#m .node.now{animation:now 2.4s ease-in-out infinite}
@keyframes now{50%{filter:drop-shadow(0 0 14px var(--glow)) drop-shadow(0 3px 8px var(--shadow))}}
@media (prefers-reduced-motion:reduce){#m .node.now{animation:none;filter:drop-shadow(0 0 10px var(--glow))}.bar i,#stage{transition:none}}
#m .flowchart-link,#m .edgePath path,#m .relation{stroke:var(--edge)!important;stroke-width:1.6px!important}#m marker path,#m .arrowheadPath{fill:var(--edge)!important;stroke:var(--edge)!important}
#m .edgeLabel,#m .edgeLabel p,#m .edgeLabel span{background:var(--paper)!important;color:var(--muted)!important;font-size:.8em}
#m .cluster rect{fill:color-mix(in srgb,var(--surface) 70%,transparent)!important;stroke:var(--line)!important;stroke-dasharray:5 4;rx:20px;ry:20px}#m .cluster .nodeLabel,#m .cluster-label span{font-weight:700;color:var(--muted)!important;letter-spacing:.02em}
#m .mindmap-node rect,#m .mindmap-node path,#m .mindmap-node circle{stroke:var(--line);filter:drop-shadow(0 3px 8px var(--shadow))}
.err{position:fixed;left:50%;top:50%;transform:translate(-50%,-40%);width:min(560px,calc(100% - 32px));border:1px solid var(--line);background:var(--surface);border-radius:14px;padding:16px 18px;box-shadow:0 6px 24px var(--shadow)}pre{white-space:pre-wrap;font-size:.8rem;color:var(--muted);max-height:50vh;overflow:auto}
</style>
<div id="view"><div id="stage"><div id="m"></div></div></div>
<header><h1>${escHtml(title)}</h1><p class="sub" id="sub">Drawing…</p><div class="bar" id="bar" hidden><i></i></div>
<div class="chips" id="chips" hidden><span class="chip"><b style="border-color:var(--new-b);background:var(--new)"></b>New</span><span class="chip"><b style="border-color:var(--learn-b);background:var(--learn)"></b>Learning</span><span class="chip"><b style="border-color:var(--short-b);background:var(--short)"></b>Mastered</span><span class="chip"><b style="border-color:var(--long-b);background:var(--long)"></b>Long-term</span><span class="chip"><b style="border-color:var(--accent);box-shadow:0 0 6px var(--glow)"></b>Now</span></div></header>
<div class="tools"><button id="zo" title="Zoom out" aria-label="Zoom out">−</button><button id="fit" title="Fit to screen" aria-label="Fit to screen">⤢</button><button id="zi" title="Zoom in" aria-label="Zoom in">+</button></div>
<script type="module">
const src = ${src};
const $ = id => document.getElementById(id), box = $("m"), stage = $("stage"), view = $("view");
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// Mastery from the plan's class lines: how much of the map is learned.
const lv = [...src.matchAll(/^\\s*class \\S+ (new|learning|short_term|long_term)\\s*$/gm)].map(x => x[1]);
let t = { x: 0, y: 0, k: 1 };
const apply = () => { stage.style.transform = "translate(" + t.x + "px," + t.y + "px) scale(" + t.k + ")"; };
const zoom = (f, cx = innerWidth / 2, cy = innerHeight / 2) => { const k = Math.min(3, Math.max(.2, t.k * f)); t.x = cx - (cx - t.x) * k / t.k; t.y = cy - (cy - t.y) * k / t.k; t.k = k; apply(); };
function fit() {
  const s = box.querySelector("svg"); if (!s) return;
  const w = s.getBoundingClientRect().width / t.k, h = s.getBoundingClientRect().height / t.k, top = $("chips").hidden ? 90 : 150;
  const k = Math.min((innerWidth - 48) / w, (innerHeight - top - 70) / h, 1.5);
  t = { k, x: (innerWidth - w * k) / 2, y: top + Math.max(0, (innerHeight - top - 70 - h * k) / 2) }; apply();
}
try {
  const { default: m } = await import("https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs");
  m.initialize({ startOnLoad: false, securityLevel: "strict", theme: "base",
    fontFamily: getComputedStyle(document.body).fontFamily,
    themeVariables: { fontSize: "15px", primaryColor: css("--surface"), primaryBorderColor: css("--line"), primaryTextColor: css("--ink"), lineColor: css("--edge"), background: css("--paper"), mainBkg: css("--surface"), clusterBkg: css("--surface"), clusterBorder: css("--line"), edgeLabelBackground: css("--paper"), tertiaryColor: css("--paper") },
    flowchart: { curve: "basis", nodeSpacing: 38, rankSpacing: 62, padding: 18, htmlLabels: true, useMaxWidth: false },
    mindmap: { padding: 18, useMaxWidth: false } });
  box.innerHTML = (await m.render("map", src)).svg;
  if (lv.length) {
    const done = lv.filter(x => x === "short_term" || x === "long_term").length;
    $("sub").textContent = done + " of " + lv.length + " mastered" + (lv.includes("learning") ? " · " + lv.filter(x => x === "learning").length + " in progress" : "");
    $("bar").hidden = $("chips").hidden = false;
    requestAnimationFrame(() => { $("bar").firstChild.style.width = (100 * done / lv.length) + "%"; });
  } else $("sub").textContent = "Drag to move · scroll to zoom";
  fit(); stage.classList.add("on");
} catch (e) {
  $("sub").textContent = "";
  box.innerHTML = '<div class="err"><strong>This map could not be drawn.</strong> Here is its outline instead:<pre></pre></div>';
  box.querySelector("pre").textContent = src; stage.classList.add("on"); stage.style.transform = "none";
}
let drag = null;
view.onpointerdown = e => { drag = { x: e.clientX - t.x, y: e.clientY - t.y }; view.setPointerCapture(e.pointerId); view.classList.add("drag"); };
view.onpointermove = e => { if (drag) { t.x = e.clientX - drag.x; t.y = e.clientY - drag.y; apply(); } };
view.onpointerup = view.onpointercancel = () => { drag = null; view.classList.remove("drag"); };
view.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
$("zi").onclick = () => zoom(1.25); $("zo").onclick = () => zoom(.8); $("fit").onclick = fit;
addEventListener("resize", fit);
</script></html>`);
  show(ctx, { title, file });
  return file;
}
/** Every lesson as one map, each a box of its nodes coloured by mastery: what the learner knows, growing over time. */
export function allMermaid(lessons: Lesson[]) {
  const isClass = (x: string) => /^\s*class /.test(x);
  const body = lessons.flatMap((l, j) => {
    const lines = planMermaid(l).split("\n").slice(1).filter(x => !x.includes("classDef")).map(x => x.replace(/\bs(\d+)\b/g, `l${j}s$1`));
    return [`  subgraph L${j}["${l.topic.replace(/["<>]/g, "'")}"]`, ...lines.filter(x => !isClass(x)).map(x => `  ${x}`), "  end", ...lines.filter(isClass)];
  });
  return ["flowchart LR", ...body, ...planMermaid(lessons[0]!).split("\n").filter(x => x.includes("classDef"))].join("\n");
}

const showMap = (study: string, lesson: Lesson, ctx: ExtensionContext) =>
  mapPage(study, ctx, `plan-${slug(lesson.topic)}`, `${lesson.topic} plan`, planMermaid(lesson));

/** PTASD (preread → test → assess → study → again): what a node starts with. */
export const PTASD_START = 'PTASD node. 1) PREREAD, a real review of the whole node (not a teaser): a `##` heading, the key terms each with a one-line definition, every main idea as a short headline with 2-4 sentences, the rules or formulas, one fully worked example step by step, the most common mistake and how to avoid it, and a 3-5 bullet summary. Build it from the learner’s sources when there are any (cite the pages, or open them). Tell them to read it at their own pace and ask anything. 2) TEST: call pretest(action="start"), then ask ALL its questions in one question_set form, with no teaching and no feedback; "I don’t know" is a fine answer. Do not teach the node before the pretest.';
/** A node's practice answers: not exit checks, reviews or final tests. */
export const practiceOf = (lesson: Lesson, node: number) => lesson.attempts.filter(a => a.node === node && !a.exit && !a.review && !a.final);
const practice = practiceOf;
// ENGINEERING_DEFAULT: drill accuracy is measured over this many latest answers, and needs at least DRILL_MIN of them.
export const DRILL_WINDOW = 12, DRILL_MIN = 8;
/** A drill node's accuracy over its latest answers, and whether the learner's goal is reached. */
export function drillStatus(lesson: Lesson, i: number) {
  const recent = practice(lesson, i).filter(a => a.score !== undefined).slice(-DRILL_WINDOW);
  const pass = RULES[strictnessOf(lesson)].score;
  const right = recent.filter(a => !a.supported && a.score! >= pass).length, goal = goalOf(lesson);
  const accuracy = recent.length ? Math.round(right * 100 / recent.length) : 0;
  return { accuracy, answers: recent.length, goal, reached: recent.length >= DRILL_MIN && accuracy >= goal };
}

export const DRILL_START = 'DRILL node: no lesson. Run rounds with question_set: as many questions per round as the learner asked for (one form holds up to 30; split a bigger number into back-to-back rounds), otherwise 8-12 mixed questions per round in the format the learner needs (exam format if there is one), at the lesson difficulty, never repeating one. After each round the host returns every result: go through each miss (their answer, the exact error, the right method, a one-line rule to remember), then briefly re-teach the weakest area with one short worked example, then the next round, weighted toward what was missed (about half on the weak spots, the rest fresh coverage). Keep going until the learner stops; reaching the goal accuracy is announced by the host, and they may keep drilling.';

/** Move to another node (or the next ready one). Returns what the tutor should do. */
/** `study` given: a finished lesson also gets its cheat sheet (once). */
export function goTo(lesson: Lesson, target: number, study?: string) {
  if (target < 0) {
    lesson.current = lesson.nodes.length;
    return lesson.mode === "cram" && !lesson.exit ? 'Every node is done. Tell the learner the exit check is next (exam format, no help, feedback at the end), then call exit_check(action="start").'
      : `Every node is done. Offer a mixed review across the whole topic.${study ? ` ${endSheetTask(study, lesson)}` : ""}`;
  }
  lesson.current = target;
  const node = lesson.nodes[target]!;
  const missing = (node.needs ?? (target ? [target] : [])).filter(d => lesson.nodes[d - 1] && !lesson.nodes[d - 1]!.shortTermAt).map(d => `${d}. ${lesson.nodes[d - 1]!.title}`);
  const earlier = mixDue(lesson, 0);
  const opener = earlier === undefined || node.shortTermAt ? "" : ` Open the node with ONE quick question on earlier node ${earlier + 1} ("${lesson.nodes[earlier]!.title}"), review_node=${earlier + 1}, before teaching.`;
  const m = methodOf(lesson, target);
  const step = node.shortTermAt ? "" : m === "ptasd" && !node.pretest ? PTASD_START : m === "drill" ? DRILL_START : m === "cram" ? "Teach the full lesson first, but only what the exam tests on this node, in the exam's own format, then practice and its final test." : "";
  return `Now on node ${target + 1}: ${node.title}.${opener} ${step || (node.shortTermAt ? "Already mastered short-term: a brief recap and harder practice." : "Teach the full lesson first, in sections, checking the learner follows each with lesson_check; then start_practice, then activities. It is mastered only after its final test.")}${missing.length ? ` Note: it builds on ${missing.join(", ")}, not yet mastered; recap what's needed as you go.` : ""}`;
}

/** The open session's id. A process runs one session at a time; sage.ts sets it whenever Pi builds a session. */
let sourcesSession = "";
export const setSourcesSession = (id: string) => { sourcesSession = id.replace(/[^\w-]+/g, "").slice(0, 80); };
export const sessionKey = () => sourcesSession;

/** A resource chat (Generate → a new conversation, studio.ts) works for the lesson session it was opened from. */
export interface Studio { origin: string; type: string; label: string; focus: string; opts: Record<string, unknown> }
const studioFile = (study: string) => join(study, "lessons", "sessions", `${sourcesSession}.studio.json`);
export function studioOf(study: string): Studio | undefined {
  if (!sourcesSession) return undefined;
  try { return JSON.parse(readFileSync(studioFile(study), "utf8")) as Studio; } catch { return undefined; }
}
export function linkStudio(study: string, s: Studio) { mkdirSync(dirname(studioFile(study)), { recursive: true }); writeFileSync(studioFile(study), JSON.stringify(s)); }
/** The session whose lesson and resources this one uses: itself, or a resource chat's lesson session. */
export const ownerSession = (study: string) => studioOf(study)?.origin ?? sourcesSession;
/** A session that continues another one's course (a new lesson started from inside a running one) shares its sources. */
const sourcesLinkFile = (study: string, id = sourcesSession) => join(study, "lessons", "sessions", `${id}.sources.txt`);
export function linkSources(study: string, from: string) {
  const origin = from.replace(/[^\w-]+/g, "").slice(0, 80);
  if (!sourcesSession || !origin || origin === sourcesSession) return;
  mkdirSync(dirname(sourcesLinkFile(study)), { recursive: true }); writeFileSync(sourcesLinkFile(study), origin);
}
/** Whose sources folder this session uses: its lesson owner's, or the session it links to, else its own. */
export function sourcesOwner(study: string) {
  const owner = ownerSession(study);
  try { return readFileSync(sourcesLinkFile(study, owner), "utf8").trim() || owner; } catch { return owner; }
}

/** This session's sources folder (~/.sage/sources/<session id>): notes, study guides, past papers, and files the tutor
 *  saves there itself. Each course has its own, so one course's files never leak into another; a session that
 *  continues a course (linkSources) or makes resources for it (studio.ts) uses that course's folder. */
export const sourcesDir = (study: string) => join(dirname(study), "sources", ...(sourcesSession ? [sourcesOwner(study)] : []));
export const SOURCE_FILES = /\.(pdf|md|txt|docx?|pptx?|png|jpe?g)$/i;
export const listSources = (study: string) => existsSync(sourcesDir(study)) ? readdirSync(sourcesDir(study)).filter(f => SOURCE_FILES.test(f)) : [];

/** Sage's lesson tools, shown to the model only at the stage where they can do something, so fewer tools compete for
 *  its attention. Pi's own tools and the learner's extension tools are never touched. */
export const STAGE_TOOLS = ["quiz", "ask_question", "activity", "teach_back", "lesson_check", "start_practice", "final_test", "checkpoint", "skip_node", "test_out", "pretest", "exit_check", "question_set"];
export function hiddenTools(lesson?: Lesson) {
  if (!lesson?.nodes.length || lesson.planDraft) return new Set(STAGE_TOOLS); // nothing to teach or test yet
  const hide = new Set<string>();
  if (methodOf(lesson) !== "ptasd") hide.add("pretest");
  if (lesson.mode !== "cram") hide.add("exit_check");
  if (!lesson.test?.out || lesson.test.done) hide.add("test_out");
  return hide;
}

// Activity tools whose call means the tutor kept the lesson moving (they wait for the learner or show a menu).
const KEEPS_GOING = ["set_method", "quiz", "ask_question", "activity", "teach_back", "checkpoint", "set_plan", "exit_check", "final_test", "lesson_check", "start_practice", "test_out", "skip_node", "question_set", "choose", "pretest"];
export const CONTINUE_NOTE = "You ended your reply without giving the learner anything to do, so they are stuck waiting. You drive the lesson: continue now. Wrong answer: a retry with ask_question. Right answer: the next small teaching step or the next activity. Node mastered: checkpoint. New node or plan: start teaching it. You answered their side question: go back to the lesson where you left it.";
export const QUESTION_NOTE = "You ended your reply on a question typed into the chat. In a running lesson every question to the learner goes through a tool, so their answer is recorded and the app shows an answer card: ask that same question now with the right tool (lesson_check while teaching, ask_question / quiz / question_set for practice, choose for a decision about how to go on) and do not repeat it as text. If it was only rhetorical, carry on with the lesson instead.";
// Nudges in a row with no activity in between; past this the model is not listening, so stop instead of looping.
const MAX_NUDGES = 3;
export const CUT_NOTE = "Your last reply was cut off by the model service before it finished. Continue exactly where it stopped: do not repeat what is already shown; finish the thought, then carry on with the lesson (call the tool you were about to call).";

/** Called after the lesson is saved and the footer redrawn (the desktop app re-sends its lesson view here). */
export const lessonChanged = new Set<(ctx: ExtensionContext) => void>();
export function refreshFooter(study: string, ctx: ExtensionContext) {
  if (ctx.hasUI) ctx.ui.setStatus("sage", footerText(lessonStore(study).load()));
  for (const fn of lessonChanged) fn(ctx);
}

export function lessonFeatures(study: string) {
  const store = lessonStore(study);
  const refresh = (ctx: ExtensionContext) => refreshFooter(study, ctx);
  return (api: ExtensionAPI) => {
    api.on("session_start", (_e, ctx) => refresh(ctx));
    api.on("agent_end", (_e, ctx) => refresh(ctx));
    // Safety net: activity tools block until the learner answers, so in a running lesson a turn may only end on a
    // question in chat. Models often stop after teaching, feedback or a side answer instead: make them continue.
    let nudges = 0;
    api.on("input", () => { nudges = 0; });
    api.on("tool_execution_start", e => { if (KEEPS_GOING.includes(e.toolName)) nudges = 0; });
    api.on("agent_before_settle", e => {
      if (nudges >= MAX_NUDGES) return;
      // The model service dropped the reply mid-stream ("stream ended before a terminal response"). Pi does not retry an
      // aborted reply, and a Stop by the learner never reaches this handler, so this is always the service: pick it up again.
      if (e.outcome === "aborted") {
        nudges++;
        return { entries: [...e.entries, { type: "custom_message" as const, customType: "sage-continue", content: CUT_NOTE, display: false }], continue: true };
      }
      // Not context.canContinue: it is false whenever the reply ended on the model's own text, the very case to fix. The
      // note added below is a new message, so Pi can continue from it.
      if (e.outcome !== "completed" || studioOf(study)) return; // a resource chat is a normal conversation
      const lesson = store.load();
      if (!lesson?.nodes.some(n => !n.done) || lesson.exit?.done || lesson.planDraft) return; // no plan yet, plan under discussion, or the lesson is over
      // It ended on a question typed into the chat: the answer would not be recorded and the app shows no answer card,
      // so the learner sees the lesson stop. Questions go through the tools.
      const last = e.context.llmMessages.filter(m => m.role === "assistant").at(-1);
      const said = Array.isArray(last?.content) ? last.content.map(p => p.type === "text" ? p.text : "").join("").replace(/[\s*_"'”’)\]]+$/, "") : "";
      nudges++;
      return { entries: [...e.entries, { type: "custom_message" as const, customType: "sage-continue", content: said.endsWith("?") ? QUESTION_NOTE : CONTINUE_NOTE, display: false }], continue: true };
    });

    api.registerCommand("sources", { description: "Open your sources folder (notes, study guides, past papers)", handler: async (_args, ctx) => {
      mkdirSync(sourcesDir(study), { recursive: true }); open(sourcesDir(study));
      ctx.ui.notify(`Opened ${sourcesDir(study)}. Files you put here show up when you start /learn or /cram.`, "info");
    } });
    api.registerCommand("add-source", { description: "Add a source: /add-source <path to a PDF, Word, slides, notes or image file>, or no path to paste text", handler: async (args, ctx) => {
      mkdirSync(sourcesDir(study), { recursive: true });
      const path = args.trim().replace(/^["']|["']$/g, "");
      if (path) {
        if (!existsSync(path) || !statSync(path).isFile() || !SOURCE_FILES.test(path)) { ctx.ui.notify(`Not a source file (PDF, Word, slides, notes or image): ${path}`, "error"); return; }
        copyFileSync(path, join(sourcesDir(study), basename(path)));
        ctx.ui.notify(`Added ${basename(path)} to your sources.`, "info"); return;
      }
      if (!ctx.hasUI) return;
      const name = (await ctx.ui.input("Name for this source", "e.g. lecture-notes"))?.trim().replace(/[^\w.-]+/g, "-").replace(/\.(md|txt)$/i, "");
      if (!name) return;
      const body = (await ctx.ui.editor(`Paste or type the text for "${name}"`))?.trim();
      if (!body) { ctx.ui.notify("Nothing added (empty text).", "info"); return; }
      const file = join(sourcesDir(study), `${name}.md`);
      if (existsSync(file) && !await ctx.ui.confirm("Replace?", `${name}.md already exists. Replace it?`)) return;
      writeFileSync(file, `${body}\n`);
      ctx.ui.notify(`Added ${name}.md to your sources.`, "info");
    } });
    const changePlan = async (ctx: ExtensionContext) => {
      const how = await ctx.ui.input("How should the plan change?", "e.g. add integration by parts, skip node 3, split node 2");
      return how?.trim() ? `The learner wants to change the plan: "${how.trim()}". Call set_plan with the revised nodes (keep titles of nodes that stay, so their mastery is kept).` : "Carry on with the current node.";
    };
    const pickNode = async (ctx: ExtensionContext, lesson: Lesson) => {
      const labels = lesson.nodes.map((n, i) => `${i + 1}. ${LEVEL_MARK[level(n, lesson.attempts, i)]} ${n.title}`);
      const picked = await ctx.ui.select("Go to which node?", labels);
      return picked === undefined ? undefined : labels.indexOf(picked);
    };

    const cancel = (ctx: ExtensionContext) => { ctx.ui.notify("Cancelled. Nothing was saved.", "info"); };
    const pick = async <T extends string>(ctx: ExtensionContext, title: string, options: Record<string, T>) => {
      const labels = Object.keys(options);
      const choice = await ctx.ui.select(title, labels);
      return choice === undefined ? undefined : options[choice];
    };
    const BACK = "← Back"; // the desktop app (Dock.svelte) shows this option as its Back button
    const DIFFICULTY_PICK: Record<string, Difficulty> = { "Standard  ·  the level of a good course or your exam": "standard", "Easier  ·  smaller steps, more examples, gentler questions": "easier", "Harder  ·  deeper material, multi-step questions, less help": "harder", "Challenge  ·  beyond the exam: the hardest problems, proofs, transfer": "challenge" };
    const LEVELS: Record<string, string> = { "New to me  ·  full lesson from scratch": "Brand new to me", "Seen it, but shaky  ·  full lesson, quicker on the basics": "Seen it, but shaky", "Know it  ·  shorter refresher lesson, then practice": "Know it, want practice" };
    const CRAM_TIMES = { "About 1 hour": "60", "About 2 hours": "120", "About 3 hours": "180", "About 4 hours": "240", "No idea / no limit": "" };
    // An existing lesson on this topic: resume it (true = handled, stop the intake) or start over (false).
    const existing = async (topic: string, ctx: ExtensionContext) => {
      const saved = store.find(topic);
      if (!saved) return false;
      const mastered = saved.nodes.filter(n => n.shortTermAt).length;
      const again = await pick(ctx, `You already have "${saved.topic}" (${mastered}/${saved.nodes.length} topics mastered).`, { "Pick up where I left off": "resume", "Start over": "new" });
      if (!again) { cancel(ctx); return true; }
      if (again === "new") return false;
      if (saved.mode === "cram") saved.startedAt = new Date().toISOString(); // pace is measured per sitting
      saved.files = listSources(study).map(f => join(sourcesDir(study), f));
      store.save(saved); refresh(ctx);
      api.sendUserMessage(`Resume my lesson.\n${planText(saved)}\nRecap the current node in two lines, then continue.${reviewNudge(saved)}`);
      return true;
    };
    const intake = async (args: string, ctx: ExtensionContext, cram: boolean, ptasd = false, drill = false) => {
      const running = store.load(), scopeWord = args.trim().toLowerCase();
      const name = cram ? "Cram" : ptasd ? "PTASD" : drill ? "Drill" : "Learn";
      if (running?.nodes.length && !running.planDraft && (!scopeWord || /^(this|here|node|rest|all|lesson|everything)$/.test(scopeWord))) {
        const method: Method = cram ? "cram" : ptasd ? "ptasd" : drill ? "drill" : "teach";
        const what = switchMethod(running, method, /^(all|lesson|everything)$/.test(scopeWord) ? "lesson" : scopeWord === "rest" ? "rest" : "node");
        store.save(running); refreshFooter(study, ctx);
        ctx.ui.notify(`Switched: ${what}. Type a topic after the command to start a new lesson instead.`, "info");
        const m = switchNote(method, what);
        if (ctx.isIdle()) api.sendUserMessage(m); else api.sendUserMessage(m, { deliverAs: "steer" });
        return;
      }
      if (running?.nodes.length && !running.planDraft && ctx.hasUI) {
        const method: Method = cram ? "cram" : ptasd ? "ptasd" : drill ? "drill" : "teach", cmd = cram ? "cram" : ptasd ? "ptasd" : drill ? "drill" : "learn";
        const choice = await pick(ctx, `You're in the middle of "${running.topic}". What should /${cmd} do?`, {
          [`${name} inside this lesson  ·  keeps your plan and progress`]: "switch",
          [`A new ${name} lesson in a new session  ·  this one stays as it is, same sources`]: "new",
        });
        if (!choice) { cancel(ctx); return; }
        if (choice === "switch") {
          const what = switchMethod(running, method, "node");
          store.save(running); refreshFooter(study, ctx);
          const m = `${switchNote(method, what)}\nWhat the learner asked for: ${args.trim()}`;
          if (ctx.isIdle()) api.sendUserMessage(m); else api.sendUserMessage(m, { deliverAs: "steer" });
          return;
        }
        // The app opens the new session, links it to these sources and runs the command there (store.svelte.ts).
        ctx.ui.setWidget("sage-new-session", [JSON.stringify({ sourcesFrom: sourcesOwner(study), command: `/${cmd} ${args.trim()}` })]);
        return;
      }
      if (!ctx.hasUI) { api.sendUserMessage(`I want to ${cram ? "cram for an exam on" : ptasd ? "study with PTASD (preread, test, assess, study, again)" : drill ? "drill" : "learn"}: ${args.trim() || "something new"}`); return; }
      let topic = args.trim(), why = cram ? "Exam or test" : "", exam = "", familiarity = "", last = "", strictness: Strictness = "normal", difficulty: Difficulty = "standard", goal = 0;
      if (topic && await existing(topic, ctx)) return;
      const rule = (k: Strictness) => `${RULES[k].passes} right answers (${RULES[k].score}+), ${RULES[k].kinds} kinds of question`;
      const label: Record<Strictness, string> = {
        strict: `Strict  ·  ${rule("strict")}, last 2 in a row${cram ? "  (recommended for exams)" : ""}`,
        normal: `Normal  ·  ${rule("normal")}`,
        lenient: `Lenient  ·  ${rule("lenient")}`,
      };
      const order: Strictness[] = cram ? ["strict", "normal", "lenient"] : ["normal", "strict", "lenient"]; // first = default
      // The steps shown depend on earlier answers; every step after the first offers BACK.
      type Step = "topic" | "why" | "exam" | "level" | "difficulty" | "last" | "strict" | "goal";
      const steps = (): Step[] => [...(args.trim() ? [] : ["topic" as const]), ...(cram ? [] : ["why" as const]), ...(why === "Exam or test" ? ["exam" as const] : []), "level", "difficulty", ...(drill ? ["goal" as const] : ["last" as const, "strict" as const])];
      for (let i = 0; i < steps().length;) {
        const list = steps(), head = (q: string) => `${name}  ·  step ${i + 1} of ${list.length}\n${q}`;
        const opts = (o: Record<string, string>) => (i ? { ...o, [BACK]: BACK } : o);
        let v: string | undefined;
        switch (list[i]) {
          case "topic":
            v = (await ctx.ui.input(head(cram ? "What's the exam on?" : "What do you want to learn?"), "A subject, a unit or the topics on your study guide"))?.trim() || undefined;
            if (v && v !== BACK) { if (await existing(v, ctx)) return; topic = v; }
            break;
          case "why": v = await pick(ctx, head("What's it for?"), opts({ "An exam or test": "Exam or test", "A course or homework": "Course / homework", "A project or job": "A project or job", "Just to understand it": "Just to understand it" })); if (v && v !== BACK) why = v; break;
          case "exam": v = (await ctx.ui.input(head("Tell me about the exam: when it is, its format, and what you may bring (Enter to skip)"), "e.g. Friday 9am, 1 hour, multiple choice and short answers, no notes"))?.trim(); if (v !== undefined && v !== BACK) exam = v; break;
          case "level": v = await pick(ctx, head("How well do you know it already?"), opts(LEVELS)); if (v && v !== BACK) familiarity = v; break;
          case "difficulty": v = await pick(ctx, head("How hard should the questions and material be? You can change it any time."), opts(DIFFICULTY_PICK)); if (v && v !== BACK) difficulty = v as Difficulty; break;
          case "goal": v = await pick(ctx, head("What accuracy are you aiming for? Drilling goes on until you stop, and you can keep going after you reach it."), opts({ "70 %": "70", "80 %": "80", "90 %": "90", "95 %": "95" })); if (v && v !== BACK) goal = Number(v); break;
          case "last":
            v = cram
              ? await pick(ctx, head("Roughly how long do you want to spend? It's only a guide: nothing gets cut off."), opts(CRAM_TIMES))
              : await pick(ctx, head("How long should it stick?"), opts({ "Until a test soon (days)": "days", "For weeks or longer": "weeks" }));
            if (v !== undefined && v !== BACK) last = v;
            break;
          case "strict": v = await pick(ctx, head("How strict should mastery be before moving to the next topic?"), opts(Object.fromEntries(order.map(k => [label[k], k])))); if (v && v !== BACK) strictness = v as Strictness; break;
        }
        if (v === undefined) return cancel(ctx);
        i += v === BACK ? -1 : 1;
      }
      if (why !== "Exam or test") exam = ""; // answered, then went back and changed the purpose
      // Every file in the sources folder is used: no picking.
      const sources = listSources(study);
      const lesson: Lesson = { topic, why: exam ? `${why}: ${exam}` : why, level: familiarity, minutes: cram && last ? `about ${Number(last) / 60} h` : "", files: sources.map(f => join(sourcesDir(study), f)), longTerm: last === "weeks", nodes: [], current: 0, attempts: [], strictness,
        ...(cram ? { mode: "cram" as const, budget: Number(last) || undefined, startedAt: new Date().toISOString() } : {}), ...(ptasd ? { method: "ptasd" as const } : drill ? { method: "drill" as const, goal: goal || undefined } : {}), ...(difficulty !== "standard" ? { difficulty } : {}) };
      store.save(lesson); refresh(ctx);
      ctx.ui.notify(`Starting ${name.toLowerCase()}: "${topic}"  ·  ${sources.length ? `using all ${sources.length} source${sources.length === 1 ? "" : "s"}` : "no sources yet (add some any time with /add-source or /sources)"}`, "info");
      const start = drill
        ? `I want to drill NOW, not discuss a plan: call set_plan with the areas to drill (one node unless I listed separate areas) and agreed: true, show the plan in one line, and start round 1 in the same reply: no lesson, rounds of mixed questions with question_set, then go through my mistakes and the weak areas after each round.${sources.length ? " Read my sources first and drill what they cover, in their style." : ""}`
        : ptasd
        ? `Propose nodes with set_plan and talk the plan through with me. Once I agree, start node 1 the PTASD way: a short preread, then the pretest, then study what the pretest showed is missing.${sources.length ? " Read my sources first and build the preread and questions from them." : ""}`
        : cram
        ? `Work out what the exam tests${sources.length ? " from my sources (read them first)" : ""}, call set_plan with target and the nodes, and talk the plan through with me. Once I agree, TEACH node 1: a long, focused lesson covering everything the exam needs on it, checking I follow each part, before any practice. ${familiarity === "Brand new to me" ? "I'm new to this: start from zero." : familiarity === "Seen it, but shaky" ? "I've seen this: still teach it fully, just quicker on the basics." : "I know the basics: a shorter refresher lesson, but still a lesson."}`
        : `Propose nodes with set_plan and talk the plan through with me. Once I agree, teach node 1, checking I follow each part, before any practice. ${familiarity === "Know it, want practice" ? "I know the basics, so a shorter refresher lesson." : "Teach it properly, with examples and pictures where they help."}${sources.length ? " Read my sources first and teach from them." : ""}`;
      api.sendUserMessage(`New ${cram ? "cram" : ptasd ? "PTASD lesson" : drill ? "drill" : "lesson"}.\n${planText(lesson)}\n${start}`);
    };
    api.registerCommand("sage-link-sources", { description: "(desktop app) use another session's sources folder in this new session: JSON {from}", handler: async (args, ctx) => {
      let from = "";
      try { from = String(JSON.parse(args).from ?? ""); } catch { return; }
      if (store.load()) { ctx.ui.notify("This session already has a lesson; its sources stay as they are.", "info"); return; }
      linkSources(study, from); refreshFooter(study, ctx);
    } });
    api.registerCommand("learn", { description: "Start or resume a lesson: /learn <topic>", handler: (args, ctx) => intake(args, ctx, false) });
    api.registerCommand("drill", { description: "Drill questions only: rounds of mixed questions, then your mistakes explained, until you stop or reach your goal accuracy: /drill <topic>", handler: (args, ctx) => intake(args, ctx, false, false, true) });
    api.registerCommand("ptasd", { description: "Study the PTASD way, node by node: preread, test, assess, study, test again: /ptasd <topic>", handler: (args, ctx) => intake(args, ctx, false, true) });
    // Desktop app: change the lesson's intake choices mid-lesson. JSON of the fields to change; each one is validated.
    api.registerCommand("sage-lesson-set", { description: "(desktop app) change lesson settings", handler: async (args, ctx) => {
      const lesson = store.load();
      if (!lesson) { ctx.ui.notify("No lesson yet.", "info"); return; }
      let p: Record<string, unknown>;
      try { p = JSON.parse(args); } catch { ctx.ui.notify("Could not read the settings.", "error"); return; }
      const changed: string[] = [];
      if (typeof p.strictness === "string" && p.strictness in RULES && p.strictness !== strictnessOf(lesson)) { lesson.strictness = p.strictness as Strictness; changed.push(`mastery level → ${p.strictness}`); }
      if (typeof p.level === "string" && Object.values(LEVELS).includes(p.level) && p.level !== lesson.level) { lesson.level = p.level; changed.push(`familiarity → ${p.level}`); }
      if (typeof p.longTerm === "boolean" && p.longTerm !== lesson.longTerm) { lesson.longTerm = p.longTerm; changed.push(p.longTerm ? "remember for weeks (FSRS reviews)" : "remember until a test soon"); }
      const method = p.method === "normal" ? "teach" : p.method;
      if (typeof method === "string" && (METHODS as string[]).includes(method) && method !== (lesson.method ?? "teach")) {
        if (method === "teach") delete lesson.method; else lesson.method = method as Method;
        changed.push(`study method → ${METHOD_NAME[method as Method]} (nodes without their own method, from the next one)`);
      }
      // One node's own method: {node: 3, method: "drill"}; method null = follow the lesson again.
      const nm = p.nodeMethod as { node?: unknown; method?: unknown } | undefined, ni = Number(nm?.node) - 1;
      if (nm && lesson.nodes[ni] && (nm.method === null || (METHODS as unknown[]).includes(nm.method))) {
        if (nm.method === null) delete lesson.nodes[ni]!.method; else lesson.nodes[ni]!.method = nm.method as Method;
        changed.push(`node ${ni + 1} "${lesson.nodes[ni]!.title}" → ${METHOD_NAME[methodOf(lesson, ni)]}`);
      }
      if (typeof p.difficulty === "string" && p.difficulty in DIFFICULTY && p.difficulty !== difficultyOf(lesson)) { lesson.difficulty = p.difficulty as Difficulty; changed.push(`difficulty → ${p.difficulty}`); }
      if (typeof p.goal === "number" && p.goal >= 50 && p.goal <= 100 && p.goal !== goalOf(lesson)) { lesson.goal = Math.round(p.goal); changed.push(`drill goal → ${lesson.goal}%`); }
      if (lesson.mode === "cram" && typeof p.budget === "number" && p.budget >= 0 && p.budget <= 24 * 60 && p.budget !== (lesson.budget ?? 0)) {
        lesson.budget = p.budget || undefined; lesson.minutes = p.budget ? `about ${p.budget / 60} h` : ""; changed.push(p.budget ? `time → about ${hm(p.budget)}` : "time → no limit");
      }
      if (typeof p.exam === "string" && lesson.why.startsWith("Exam or test")) {
        const why = p.exam.trim() ? `Exam or test: ${p.exam.trim().slice(0, 300)}` : "Exam or test";
        if (why !== lesson.why) { lesson.why = why; changed.push("exam details updated"); }
      }
      if (!changed.length) { ctx.ui.notify("Nothing changed.", "info"); return; }
      // A node already taught the normal way keeps its lesson; PTASD applies to nodes not yet started.
      lesson.nodes.forEach((n, i) => { if (methodOf(lesson, i) === "ptasd" && n.taughtAt && !n.pretest) n.pretest = { at: n.taughtAt, right: 0, total: 0, missed: [] }; });
      store.save(lesson); refresh(ctx);
      ctx.ui.notify(`Lesson settings saved: ${changed.join("; ")}. Sage uses them from its next reply.`, "info");
      api.sendMessage({ customType: "sage-settings", content: `The learner changed the lesson settings: ${changed.join("; ")}. Adapt from now on (current plan below).`, display: false }, { deliverAs: "nextTurn" });
    } });
    api.registerCommand("map", { description: "Show the lesson plan as a map; /map all: every lesson", handler: async (args, ctx) => {
      if (args.trim() === "all") {
        const all = store.all().filter(l => l.nodes.length);
        if (!all.length) { ctx.ui.notify("No lessons yet. Start one with /learn.", "info"); return; }
        mapPage(study, ctx, "map-all-lessons", "Everything you're learning", allMermaid(all));
        return;
      }
      const lesson = store.load();
      if (!lesson?.nodes.length) { ctx.ui.notify("No lesson plan yet. Start one with /learn.", "info"); return; }
      showMap(study, lesson, ctx);
    } });
    api.registerCommand("cram", { description: "Get exam-ready in a few hours, ending with an unaided exit check: /cram <topic>", handler: (args, ctx) => intake(args, ctx, true) });

    api.registerCommand("plan", { description: "See nodes and mastery, jump to a node, or change the plan", handler: async (_args, ctx) => {
      const lesson = store.load();
      if (!lesson?.nodes.length || !ctx.hasUI) { ctx.ui.notify("No lesson plan yet. Start one with /learn.", "info"); return; }
      const exitOpen = lesson.mode === "cram" && !lesson.exit;
      const choice = await ctx.ui.select(planText(lesson), ["Keep going", "Go to a node", "Change the plan", "See it as a map", ...(exitOpen ? [EXIT_OPTION] : [])]);
      if (choice === EXIT_OPTION) api.sendUserMessage(EXIT_GO);
      else if (choice === "See it as a map") showMap(study, lesson, ctx);
      else if (choice === "Go to a node") {
        const target = await pickNode(ctx, lesson);
        if (target === undefined) return;
        const next = goTo(lesson, target, study); store.save(lesson); refresh(ctx); api.sendUserMessage(next);
      } else if (choice === "Change the plan") api.sendUserMessage(await changePlan(ctx));
    } });

    api.registerCommand("practice", { description: "Practice and review what you've learned: /practice [topic]", handler: async args => {
      const due = reviewsDue(store.all());
      api.sendUserMessage(`Practice session${args.trim() ? ` on ${args.trim()}` : ""}. ${due.length ? `Due reviews first: ${due.map(d => `${d.lesson} node ${d.node} (${d.title})`).join("; ")}; use review_node for those.` : "Nothing is due, so mix nodes I mastered short-term with shaky ones."} One varied problem at a time through the activity tools, without naming the idea it needs. After grading, give the worked solution. No new teaching unless I'm stuck.`);
    } });
    // NotebookLM-style grounded answers: only from the learner's files, with citations they can see.
    api.registerCommand("ask-sources", { description: "Ask your sources: an answer only from your files, with citations: /ask-sources <question>", handler: async (args, ctx) => {
      const question = args.trim() || (ctx.hasUI ? (await ctx.ui.input("Ask your sources"))?.trim() : "");
      if (!question) return;
      const m = `Answer from my sources only (the files in ${sourcesDir(study)}): ${question}
Read the relevant pages first (read_source for PDFs, read for other files; delegate the reading when there are many). Put a visible citation right after every claim, like [notes.pdf p.12]. Quote the source when the exact wording matters. If my sources do not answer it, say so plainly, then give your own answer clearly marked "Not from your sources". Then carry on where we were.`;
      if (ctx.isIdle()) api.sendUserMessage(m); else api.sendUserMessage(m, { deliverAs: "steer" });
    } });
    api.registerCommand("ask", { description: "Quick side question without derailing the lesson: /ask <question>", handler: async (args, ctx) => {
      const question = args.trim() || (ctx.hasUI ? (await ctx.ui.input("Side question"))?.trim() : "");
      if (question) api.sendUserMessage(`Side question (answer in 1-3 sentences, no new question, then carry on exactly where we were): ${question}`);
    } });

    api.registerTool({
      name: "set_method", label: "Study method",
      description: "Switch how the learner studies, mid-lesson, the moment they ask in any words (\"drill me\", \"let's PTASD this\", \"cram the rest\", \"just teach it\"). Keeps the lesson, plan and mastery; never start a new lesson for this. scope: node (the current one, default), rest (current to last), lesson (every node). Then start the new method on the current node at once.",
      parameters: Type.Object({
        method: Type.Union(METHODS.map(m => Type.Literal(m))),
        scope: Type.Optional(Type.Union([Type.Literal("node"), Type.Literal("rest"), Type.Literal("lesson")])),
      }),
      async execute(_id, { method, scope }, _signal, _update, ctx) {
        const lesson = store.load();
        if (!lesson?.nodes.length) return text("No lesson yet: plan one first (set_plan).");
        const what = switchMethod(lesson, method, scope ?? "node");
        store.save(lesson); refreshFooter(study, ctx);
        return text(`Switched: ${what}. ${switchNote(method, what).split(". ").slice(1).join(". ")}`);
      },
    });

    api.registerTool({
      name: "map", label: "Concept map",
      description: "Show a concept map (a mermaid flowchart or mindmap) in the learner's browser pane: how this node's ideas connect to each other and to what they already know. Use it when the links between ideas are the point: opening a node, tying a node together, or comparing look-alikes. Keep it small (at most ~12 boxes), labels in quotes.",
      parameters: Type.Object({ title: Type.String(), mermaid: Type.String({ description: 'mermaid source, e.g. flowchart LR\n a["Assets"] --> b["= Liabilities + Equity"]' }) }),
      async execute(_id, { title, mermaid }, _signal, _update, ctx) {
        mapPage(study, ctx, `map-${slug(title)}`, title, mermaid);
        return text("Map shown in the browser pane. Refer to it in one line; don't repeat it in words.");
      },
    });

    api.registerTool({
      name: "set_plan", label: "Lesson nodes",
      description: "Save the lesson's nodes (3-7 short, teachable ideas) in the order they will be taught: the order the learner listed topics in, closely related nodes next to each other, foundations before what builds on them. A first plan is a draft: show it in your reply, let the learner change it in chat, and start only once they agree (agreed: true). Pass `needs` when a node builds on something other than the previous node. Keeping a node's exact title keeps its mastery.",
      parameters: Type.Object({
        nodes: Type.Array(Type.String(), { minItems: 1, maxItems: 12 }),
        needs: Type.Optional(Type.Array(Type.Array(Type.Integer({ minimum: 1 })), { description: "per node, the node numbers it builds on (default: the previous node)" })),
        target: Type.Optional(Type.String({ description: "cram only: what the exam asks the learner to do, one task per line (e.g. 'interpret a velocity-time graph'), each tagged [materials] or [inferred]" })),
        agreed: Type.Optional(Type.Boolean({ description: "true only after the learner said, in their own words, that this plan is fine; starts the lesson" })),
        methods: Type.Optional(Type.Array(Type.Union([...METHODS.map(m => Type.Literal(m)), Type.Null()]), { description: "per node, only when the learner wants a node studied differently from the rest (e.g. PTASD for node 2, drill for node 4): teach, ptasd, drill or cram; null = the lesson's method" })),
      }),
      async execute(_id, { nodes, needs, target, agreed, methods }, _signal, _update, ctx) {
        const lesson: Lesson = store.load() ?? { topic: "Lesson", why: "", level: "", minutes: "", files: [], longTerm: false, nodes: [], current: 0, attempts: [] };
        if (target?.trim()) lesson.target = target.trim();
        // Mastery follows the node by title; attempts are re-pointed to the new numbering.
        const oldIndex = new Map(lesson.nodes.map((n, i) => [n.title, i]));
        const kept = nodes.map(title => oldIndex.get(title));
        lesson.nodes = nodes.map((title, i) => {
          const n: Node = { ...(kept[i] !== undefined ? lesson.nodes[kept[i]!] : {}), title, needs: needs?.[i] };
          if (methods?.[i] === null) delete n.method; else if (methods?.[i]) n.method = methods[i] as Method;
          return n;
        });
        lesson.attempts = lesson.attempts.filter(a => kept.includes(a.node)).map(a => ({ ...a, node: kept.indexOf(a.node) }));
        lesson.current = Math.max(0, nextNode(lesson.nodes, -1));
        // Before any teaching, the plan is a draft the learner discusses in chat, in their own words. Once the lesson
        // runs, a new plan came from the learner's own request (or /plan), so it starts at once.
        const fresh = !lesson.attempts.length && !lesson.nodes.some(n => n.done || n.shortTermAt || n.taughtAt);
        if (fresh && ctx.hasUI && !agreed) {
          lesson.planDraft = true;
          store.save(lesson); refresh(ctx);
          return text(`Draft plan saved; nothing is taught yet.\n${planText(lesson)}\nIn your reply, show the plan as a numbered list: each topic in one line with a few words on what it covers${lesson.target ? ", then what the exam tests" : ""}. Then ask whether they want to change anything (add, drop, reorder or split topics, more or less depth) or whether it looks right, and stop to wait for their answer. When they answer: approval in any words ("looks good", "fine", "let's go") → call set_plan with the same nodes and agreed: true. Changes → call set_plan with the revised nodes and show the new plan the same way. Unclear → ask one short question.`);
        }
        delete lesson.planDraft;
        const go = goTo(lesson, lesson.current, study);
        store.save(lesson); refresh(ctx);
        return text(`Plan saved.\n${planText(lesson)}\n${agreed ? "The learner agreed to it: don't list it again, start straight away." : "Show the nodes as a short list in one line each, then start straight away."} ${go}`);
      },
    });

    api.registerTool({
      name: "checkpoint", label: "Node checkpoint",
      description: "Call when you believe the current node is learned. The host checks short-term mastery from the recorded answers: if mastered it advances to the next node by itself; if not, it tells you exactly what evidence is still missing. Follow the returned instruction straight away.",
      parameters: Type.Object({ summary: Type.String({ description: "one line: how the learner did on this node" }) }),
      async execute(_id, { summary }, _signal, _update, ctx) {
        const lesson = store.load();
        const node = lesson?.nodes[lesson.current];
        if (!lesson || !node) return text("No current node; call set_plan first.");
        const gaps = nodeGaps(node, lesson.attempts, lesson.current, strictnessOf(lesson));
        // Sage-active: the host decides. Not mastered → keep working on the gaps; mastered → advance. No menu.
        if (gaps[0] === FINAL_GAP) return text(`"${node.title}" has all its practice evidence. Run its final test now: final_test(action="start").`);
        if (gaps.length) return text(`"${node.title}" is not mastered yet. Still needed: ${gaps.join("; ")}. Continue now with activities that fill exactly those gaps (re-teach from a new angle if the same idea was missed twice).${reviewNudge(lesson)}`);
        node.done = true;
        const result = goTo(lesson, nextNode(lesson.nodes, lesson.current), study);
        store.save(lesson, ctx); refresh(ctx);
        const next = lesson.nodes[lesson.current];
        const { rest } = pace(lesson);
        if (ctx.hasUI) ctx.ui.notify(`● ${node.title} mastered — ${summary}${next ? `. Next: ${next.title}` : ""}${lesson.mode === "cram" && rest !== undefined && next ? ` (about ${rest} min left at your pace)` : ""}`, "info");
        return text(`Mastered. Tell the learner in one line, then go on without asking. ${result}${reviewNudge(lesson)}`);
      },
    });
  };
}
