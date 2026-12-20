// Posters: the cheat sheets, summaries, comparison charts and other one-glance resources. The maker writes a structured
// spec (sections of typed blocks), never free Markdown, and Sage draws it. So every poster has the same organized look:
// boxes in balanced columns, each with an icon and a colour, and visual blocks (cards, flows, trees, term grids) instead
// of walls of bullets. 2026-12-09: free Markdown kept coming out as one long text column (an APES cheat sheet put seven
// topics under one heading), and nothing in Markdown can require a visual.
import { Type, type Static, type TLiteral, type TProperties, type TSchema } from "typebox";
import { Value } from "typebox/value";
import { ICONS } from "./board-icons.ts";
import { iconName } from "./board.ts";
import { findImage } from "./images.ts";
import { addedThemeCss, FONTS, THEMES, themeCss } from "./page-kit.ts";
import type { ResourceType } from "./resource-kinds.ts";

/** The kinds made as posters; the long reads (guide, textbook, worked examples, tests, FAQ) stay Markdown documents. */
export const POSTER_KINDS = ["cheatsheet", "onepage", "summary", "compare", "decision", "formulas", "conceptmap", "timeline", "mindmap", "mistakes", "glossary"] as const satisfies readonly ResourceType[];
export const isPoster = (t: string) => (POSTER_KINDS as readonly string[]).includes(t);

const S = (description: string) => Type.String({ minLength: 1, description });
const list = <T extends TSchema>(item: T, min: number, max: number, description: string) => Type.Array(item, { minItems: min, maxItems: max, description });
const B = <K extends string, P extends TProperties>(type: K, props: P, description: string) => Type.Object({ type: Type.Literal(type), ...props } as { type: TLiteral<K> } & P, { description });

const BRANCH = Type.Object({ answer: S("the answer to the question, 1-4 words"), result: Type.Optional(S("where it leads: the rule or method, a few words")),
  then: Type.Optional(Type.Object({ question: S("the next question"), branches: Type.Array(Type.Object({ answer: S("1-4 words"), result: S("the outcome") }), { minItems: 2, maxItems: 4 }) })) });

export const BLOCK = Type.Union([
  B("points", { items: list(Type.Object({ term: Type.Optional(S("the bold lead word(s)")), text: S("one line") }), 1, 7, "one idea per item") }, "a short list: a bold lead term and one line each"),
  B("terms", { items: list(Type.Object({ term: S("the term"), meaning: S("its meaning in one plain line") }), 2, 10, "") }, "a key-term grid"),
  B("table", { headers: list(S("column heading"), 2, 5, ""), rows: list(Type.Array(Type.String(), { minItems: 2, maxItems: 5 }), 1, 8, "each row as many cells as headers") }, "a table: comparisons, forms, data"),
  B("compare", { items: list(Type.Object({ name: S("the thing"), icon: Type.Optional(S("an icon name from the list")), points: list(S("a short attribute: 'Cost: low'"), 2, 5, "same attributes, same order, in every card") }), 2, 4, ""),
    differs: Type.Optional(S("the one feature that tells them apart")) }, "look-alikes side by side as cards"),
  B("flow", { steps: list(Type.Object({ label: S("2-5 words"), text: Type.Optional(S("one short line")) }), 2, 7, "") }, "a process or cause-and-effect chain, left to right"),
  B("cycle", { steps: list(Type.Object({ label: S("2-5 words"), text: Type.Optional(S("one short line")) }), 3, 6, "") }, "a loop that returns to its start"),
  B("tree", { question: S("the first question"), branches: list(BRANCH, 2, 4, "") }, "a decision tree: which rule or method applies"),
  B("timeline", { events: list(Type.Object({ when: S("date or stage"), what: S("what happens, one line") }), 2, 8, "") }, "events or stages in order"),
  B("formula", { latex: S("the formula in LaTeX, no $ signs"), name: Type.Optional(S("its name")), symbols: Type.Optional(list(Type.Object({ symbol: S("LaTeX symbol"), meaning: S("meaning and unit") }), 1, 6, "")), when: Type.Optional(S("when to use it: the trigger in a question")) }, "one formula with its symbols"),
  B("example", { problem: S("the question, in the exam's style"), steps: list(S("one move and its reason"), 1, 5, ""), answer: S("the answer") }, "a short worked example"),
  B("callout", { tone: Type.Union([Type.Literal("rule"), Type.Literal("tip"), Type.Literal("mistake"), Type.Literal("remember"), Type.Literal("example")]), text: S("1-2 lines") }, "the one thing to notice"),
  B("mistakes", { items: list(Type.Object({ wrong: S("the mistake (for the learner's own: their words, quoted)"), fix: S("the fix as a one-line rule"), mine: Type.Optional(Type.Boolean({ description: "true when the learner really wrote it" })) }), 1, 6, "") }, "mistakes and their fixes"),
  B("checklist", { items: list(S("one check"), 2, 7, "") }, "what to check every time"),
  B("quiz", { items: list(Type.Object({ q: S("a short closed-book question"), a: S("its answer, one line") }), 2, 10, "") }, "self-test questions; the answers go to an Answers box at the end"),
  B("stats", { items: list(Type.Object({ value: S("a number, % or short formula"), label: S("what it is") }), 1, 4, "") }, "key numbers to remember"),
  B("image", { find: S("a precise Wikimedia Commons search"), caption: S("what it shows"), drawing: Type.Optional(Type.Boolean({ description: "a diagram or drawing, not a photo" })) }, "a real picture, only where it teaches"),
  B("diagram", { mermaid: S("mermaid code, at most 12 nodes"), caption: Type.Optional(S("")) }, "a mermaid diagram, only when no block above fits (e.g. a concept map with labelled links)"),
  B("text", { text: S("at most 2 sentences") }, "a short lead line; never the main content"),
]);
/** Each block kind's own schema, by its type name. */
const KINDS_OF_BLOCK = new Map(BLOCK.anyOf.map(s => [String((s.properties.type as { const: string }).const), s as TSchema]));
export const SECTION =Type.Object({ title: S("2-5 words"), icon: Type.Optional(S("an icon name from the list")), wide: Type.Optional(Type.Boolean({ description: "spans the whole width: only for a wide table, a long flow or a big tree" })),
  blocks: list(BLOCK, 1, 4, "the box's content, densest form first") });
export const POSTER = Type.Object({ title: S("what it is about, e.g. 'APES Unit 5: land and water use'"), subtitle: Type.Optional(S("one line: what it covers and for which exam")),
  sections: list(SECTION, 3, 14, "one box per idea") });
export type Poster = Static<typeof POSTER>;
type Block = Static<typeof BLOCK>;

const LIMIT = { words: 32, text: 40, problem: 60 } as const;
const VISUAL = new Set(["terms", "table", "compare", "flow", "cycle", "tree", "timeline", "formula", "example", "mistakes", "quiz", "stats", "image", "diagram"]);
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

// The one-page sheet prints on one A4 page only within these (2026-12-09: "the one-page cheat sheet is way more than one page").
export const ONE_PAGE = { words: 600, sections: 8 } as const;
/** Every word a poster shows (not its LaTeX, mermaid code or picture searches). */
export const posterWords = (v: unknown): number => typeof v === "string" ? words(v) : Array.isArray(v) ? v.reduce((n: number, x) => n + posterWords(x), 0)
  : v && typeof v === "object" ? Object.entries(v).reduce((n, [k, x]) => n + (["latex", "mermaid", "find", "type", "icon", "tone"].includes(k) ? 0 : posterWords(x)), 0) : 0;

/** Every problem with a spec, one line each with where it is and the fix; [] when it can be drawn. */
export function checkPoster(raw: unknown, kind = ""): string[] {
  if (!Value.Check(POSTER, raw)) {
    const seen = new Set<string>(), where = (path: string) => (path || "/").replace(/\/(\d+)/g, "[$1]").replace(/\//g, ".").replace(/^\./, "") || "the spec";
    // A bad block fails every kind of block in the union ("must be equal to constant" many times): check it against its
    // own kind instead, so the maker reads what is wrong with it (2026-12-09 eval: a weak model could not fix the former).
    const blocks: string[] = [];
    ((raw as Poster)?.sections ?? []).forEach((s, i) => (Array.isArray(s?.blocks) ? s.blocks : []).forEach((b, j) => {
      const at = `sections[${i}].blocks[${j}]`, own = KINDS_OF_BLOCK.get((b as { type?: string })?.type ?? "");
      if (!own) blocks.push(`${at}: unknown block type "${(b as { type?: string })?.type}". Use one of: ${[...KINDS_OF_BLOCK.keys()].join(", ")}.`);
      else blocks.push(...[...Value.Errors(own, b)].map(e => `${at}${where(e.instancePath) === "the spec" ? "" : `.${where(e.instancePath)}`}: ${e.message}`));
    }));
    const rest = [...Value.Errors(POSTER, raw)].filter(e => !/^\/sections\/\d+\/blocks\/\d+/.test(e.instancePath)).map(e => `${where(e.instancePath)}: ${e.message}`);
    return [...blocks, ...rest].filter(l => !seen.has(l) && seen.add(l)).slice(0, 12);
  }
  const p = raw as Poster, out: string[] = [];
  // Long strings make text walls: every string is a line on a poster.
  const walk = (v: unknown, at: string, cap: number) => {
    if (typeof v === "string") { if (words(v) > cap) out.push(`${at}: ${words(v)} words; at most ${cap}. Cut it to the point, or split it into items.`); }
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`, cap));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "latex" && k !== "mermaid" && k !== "find") walk(x, `${at}.${k}`, k === "problem" ? LIMIT.problem : k === "text" && at.endsWith("]") && (v as Block).type === "text" ? LIMIT.text : cap);
  };
  p.sections.forEach((s, i) => s.blocks.forEach((b, j) => walk(b, `sections[${i}].blocks[${j}]`, LIMIT.words)));
  p.sections.forEach((s, i) => s.blocks.forEach((b, j) => {
    if (b.type === "table" && b.rows.some(r => r.length !== b.headers.length)) out.push(`sections[${i}].blocks[${j}]: every row needs ${b.headers.length} cells, one per header.`);
    if (b.type === "compare") { const n = b.items.map(x => x.points.length); if (new Set(n).size > 1) out.push(`sections[${i}].blocks[${j}]: give every card the same attributes in the same order (now ${n.join(", ")}).`); }
  }));
  const visual = p.sections.flatMap(s => s.blocks).filter(b => VISUAL.has(b.type)).length;
  if (visual < Math.min(3, p.sections.length)) out.push(`Only ${visual} visual blocks: a poster shows, it does not tell. Turn lists into terms, table, compare, flow, tree, example or quiz blocks where they fit.`);
  let run = 0;
  p.sections.forEach((s, i) => { run = s.blocks.every(b => b.type === "points" || b.type === "text") ? run + 1 : 0; if (run === 3) out.push(`sections[${i - 2}]-[${i}]: three boxes in a row are only lists. Make at least one of them a visual block.`); });
  if (kind === "onepage") {
    const n = posterWords(p.sections);
    if (n > ONE_PAGE.words) out.unshift(`${n} words: a one-page sheet holds at most ${ONE_PAGE.words} to fit one printed page. Cut the least important lines and boxes (keep the mistakes and the check).`);
    if (p.sections.length > ONE_PAGE.sections) out.unshift(`${p.sections.length} boxes: a one-page sheet holds at most ${ONE_PAGE.sections}. Merge or cut the least important.`);
    if (p.sections.some(s => s.blocks.some(b => b.type === "image" || b.type === "diagram"))) out.unshift("No pictures or diagrams on a one-page sheet: they take a third of the page. Use a flow, tree or table.");
  }
  return out.slice(0, 15);
}

/** Pictures asked as Wikimedia searches → real files with their credit; one that cannot be found is dropped. */
export async function resolvePosterPictures(p: Poster, fetcher: typeof fetch = fetch): Promise<Poster> {
  const asks = p.sections.flatMap(s => s.blocks).filter((b): b is Extract<Block, { type: "image" }> => b.type === "image").slice(0, 6);
  const found = new Map(await Promise.all(asks.map(async b => [b, await findImage(b.find, AbortSignal.timeout(15_000), fetcher, !!b.drawing).catch(() => null)] as const)));
  return { ...p, sections: p.sections.map(s => ({ ...s, blocks: s.blocks.flatMap(b => b.type !== "image" ? [b] : found.get(b) ? [{ ...b, find: found.get(b)!.url, credit: `${found.get(b)!.credit} · ${found.get(b)!.license}` } as Block] : []) })).filter(s => s.blocks.length) };
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** A line of poster text: **bold**, ==highlight==, `code`; maths stays for KaTeX ($$…$$, \(…\)); a single $ is money. */
const t = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/==(.+?)==/g, "<mark>$1</mark>").replace(/`([^`]+)`/g, "<code>$1</code>");
const icon = (name: string | undefined, cls = "ic") => { const n = name ? iconName(name) : undefined; return n ? `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>` : ""; };
const ARROW = `<svg class="arw" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;

function tree(q: string, branches: any[]): string {
  return `<div class="tq">${t(q)}</div><ul class="tb">${branches.map(b => `<li><span class="ta">${t(b.answer)}</span>${b.result ? `<span class="tr">${ARROW}${t(b.result)}</span>` : ""}${b.then ? `<div class="tn">${tree(b.then.question, b.then.branches)}</div>` : ""}</li>`).join("")}</ul>`;
}

function block(b: Block, answers: string[]): string {
  switch (b.type) {
    case "points": return `<ul class="pts">${b.items.map(x => `<li>${x.term ? `<strong>${t(x.term)}</strong> ` : ""}${t(x.text)}</li>`).join("")}</ul>`;
    case "terms": return `<dl class="terms">${b.items.map(x => `<div><dt>${t(x.term)}</dt><dd>${t(x.meaning)}</dd></div>`).join("")}</dl>`;
    case "table": return `<div class="tw"><table><thead><tr>${b.headers.map(h => `<th>${t(h)}</th>`).join("")}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${t(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    case "compare": return `<div class="cmp" style="--n:${b.items.length}">${b.items.map(x => `<div class="card">${icon(x.icon, "ic big")}<div class="cn">${t(x.name)}</div><ul>${x.points.map(p => `<li>${t(p)}</li>`).join("")}</ul></div>`).join("")}</div>${b.differs ? `<p class="differs"><span>Tell them apart</span> ${t(b.differs)}</p>` : ""}`;
    case "flow": case "cycle": return `<ol class="flow${b.type === "cycle" ? " cyc" : ""}">${b.steps.map((s, i) => `${i ? `<li class="sep" aria-hidden="true">${ARROW}</li>` : ""}<li class="st"><b>${i + 1}</b><span class="sl">${t(s.label)}</span>${s.text ? `<span class="sx">${t(s.text)}</span>` : ""}</li>`).join("")}</ol>${b.type === "cycle" ? `<p class="loop">↻ back to step 1</p>` : ""}`;
    case "tree": return `<div class="tree">${tree(b.question, b.branches)}</div>`;
    case "timeline": return `<ol class="tl">${b.events.map(e => `<li><span class="tw1">${t(e.when)}</span><span>${t(e.what)}</span></li>`).join("")}</ol>`;
    case "formula": return `<div class="fx">${b.name ? `<div class="fn">${t(b.name)}</div>` : ""}<div class="fm">$$${esc(b.latex)}$$</div>${b.symbols?.length ? `<ul class="sym">${b.symbols.map(s => `<li>\\(${esc(s.symbol)}\\) ${t(s.meaning)}</li>`).join("")}</ul>` : ""}${b.when ? `<p class="when"><span>Use when</span> ${t(b.when)}</p>` : ""}</div>`;
    case "example": return `<div class="ex"><p class="pq">${t(b.problem)}</p><ol>${b.steps.map(s => `<li>${t(s)}</li>`).join("")}</ol><p class="ans"><span>Answer</span> ${t(b.answer)}</p></div>`;
    case "callout": return `<div class="co co-${b.tone}"><span>${{ rule: "Rule", tip: "Tip", mistake: "Watch out", remember: "Remember", example: "Example" }[b.tone]}</span>${t(b.text)}</div>`;
    case "mistakes": return `<ul class="mis">${b.items.map(m => `<li><div class="wr">✗ ${m.mine ? "<em>You wrote:</em> " : ""}${t(m.wrong)}</div><div class="fx1">✓ ${t(m.fix)}</div></li>`).join("")}</ul>`;
    case "checklist": return `<ul class="chk">${b.items.map(x => `<li>${t(x)}</li>`).join("")}</ul>`;
    case "quiz": return `<ol class="quiz" start="${answers.length + 1}">${b.items.map(x => (answers.push(x.a), `<li>${t(x.q)}</li>`)).join("")}</ol>`;
    case "stats": return `<div class="stats">${b.items.map(x => `<div><strong>${t(x.value)}</strong><span>${t(x.label)}</span></div>`).join("")}</div>`;
    case "image": return /^https:\/\//.test(b.find) ? `<figure><img src="${esc(b.find)}" alt="${esc(b.caption)}" loading="eager" onerror="this.parentElement.remove()"><figcaption>${t(b.caption)}${(b as any).credit ? ` <small>· ${esc((b as any).credit)}</small>` : ""}</figcaption></figure>` : "";
    case "diagram": return `<figure class="dg"><pre class="mermaid">${esc(b.mermaid)}</pre>${b.caption ? `<figcaption>${t(b.caption)}</figcaption>` : ""}</figure>`;
    case "text": return `<p class="lead">${t(b.text)}</p>`;
  }
}

const CSS = `${FONTS}${themeCss()}@page{size:A4;margin:9mm}*{box-sizing:border-box}
:root{--tint:color-mix(in srgb,var(--ink) 4%,var(--paper));--bad:#b91c1c;--good:#15803d}[data-theme=obsidian]{--bad:#f87171;--good:#34d399}
body{margin:0;background:var(--bg) radial-gradient(color-mix(in srgb,var(--ink) 13%,transparent) 1px,transparent 1.3px) 0 0/24px 24px;color:var(--ink);font:15px/1.5 "Instrument Sans","Segoe UI",system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{max-width:84rem;margin:0 auto;padding:1.6rem 1.4rem 3rem}
.top{display:flex;align-items:flex-end;justify-content:space-between;gap:1.5rem;padding:1.4rem 1.6rem;margin-bottom:1.1rem;border-radius:16px;background:var(--paper);border:1px solid var(--line)}
.top h1{margin:0;font:400 clamp(1.9rem,3.6vw,2.7rem)/1.05 "Instrument Serif",Georgia,serif;letter-spacing:-.01em}.top p{margin:.45rem 0 0;color:var(--muted);max-width:52rem}
.top .kind::before{content:"";display:inline-block;width:.45rem;height:.45rem;border-radius:50%;background:var(--accent);margin-right:.45rem;vertical-align:.1em}.top .kind{flex:none;font-size:.72rem;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--accent)}
.grid{columns:3 21rem;column-gap:1rem}
.sec{--h:var(--accent);container-type:inline-size;break-inside:avoid;margin:0 0 1rem;background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:.85rem 1rem .95rem;display:block}
.sec.wide{column-span:all}
.sh{display:flex;align-items:center;gap:.55rem;margin:0 0 .6rem;padding-bottom:.5rem;border-bottom:1px dotted color-mix(in srgb,var(--ink) 28%,transparent)}.sh h2{margin:0;font:400 1.3rem/1.15 "Instrument Serif",Georgia,serif;color:var(--ink)}
.sh .num{flex:none;width:1.65rem;height:1.65rem;display:grid;place-items:center;border-radius:8px;font:600 .7rem Consolas,monospace;color:var(--muted);border:1px solid var(--line)}
.ic{width:1.65rem;height:1.65rem;flex:none;padding:.3rem;border-radius:8px;background:var(--tint);stroke:var(--h);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ic.big{width:2.3rem;height:2.3rem;padding:.42rem;margin-bottom:.35rem}
.sec>*+*{margin-top:.65rem}p{margin:0}strong{font-weight:700;color:var(--ink)}mark{background:color-mix(in srgb,#facc15 38%,transparent);color:inherit;padding:0 .15em;border-radius:3px}
code{font:.86em Consolas,monospace;background:var(--soft);padding:0 .25em;border-radius:4px}
ul,ol{margin:0;padding:0;list-style:none}
.pts li{position:relative;padding-left:.95rem;margin:.28rem 0}.pts li::before{content:"";position:absolute;left:0;top:.6em;width:.38rem;height:.38rem;border-radius:2px;background:var(--h)}
.terms{display:grid;gap:.35rem;margin:0}.terms div{display:grid;grid-template-columns:minmax(6.5rem,32%) 1fr;gap:.6rem;padding:.35rem .5rem;border-radius:7px;background:var(--tint)}.terms dt{font-weight:700;color:var(--ink)}.terms dd{margin:0}
.tw{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:.9rem}th{text-align:left;font-size:.7rem;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:.35rem .45rem;border-bottom:1.5px solid var(--ink)}
td{padding:.4rem .45rem;vertical-align:top;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:0}td:first-child{font-weight:650}
.cmp{display:grid;gap:.55rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,8.5rem),1fr))}.card{padding:.65rem .7rem;border-radius:10px;border:1px solid var(--line);background:var(--tint)}
.cn{font-weight:700;margin-bottom:.3rem}.card li{font-size:.86rem;margin:.18rem 0;padding-left:.7rem;position:relative}.card li::before{content:"·";position:absolute;left:.1rem;color:var(--h);font-weight:700}
.differs,.when,.ans{font-size:.9rem}.differs span,.when span,.ans span,.co span{display:inline-block;margin-right:.35rem;font-size:.66rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--h)}
.flow{display:flex;flex-wrap:wrap;align-items:stretch;gap:.35rem}.flow .st{flex:1 1 7rem;display:flex;flex-direction:column;gap:.1rem;padding:.5rem .6rem;border-radius:9px;background:var(--tint);border:1px solid var(--line)}
.flow .st b{font-size:.68rem;color:var(--h)}.sl{font-weight:700;line-height:1.25}.sx{font-size:.84rem;color:var(--muted)}.flow .sep{display:flex;align-items:center}
@container (max-width:34rem){.flow{flex-direction:column;gap:0}.flow .st{flex:none;flex-direction:row;flex-wrap:wrap;align-items:baseline;column-gap:.45rem;padding:.35rem .6rem}.flow .sep .arw{height:.8rem}.flow .sep{justify-content:center}.flow .sep .arw{transform:rotate(90deg)}}
.arw{width:1rem;height:1rem;stroke:var(--h);fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;flex:none}.loop{font-size:.82rem;color:var(--h);font-weight:600}
.tree .tq{font-weight:700;padding:.4rem .6rem;border-radius:8px;background:var(--tint);display:inline-block}
.tb{margin:.3rem 0 0 .7rem;padding-left:.8rem;border-left:2px solid var(--line)}.tb>li{margin:.4rem 0}
.ta{display:inline-block;font-size:.8rem;font-weight:700;padding:.05rem .45rem;border-radius:999px;border:1px solid var(--line);color:var(--ink)}.tr{display:inline-flex;align-items:center;gap:.3rem;margin-left:.35rem}.tn{margin-top:.35rem}
.tl li{display:grid;grid-template-columns:5.5rem 1fr;gap:.6rem;padding:.3rem 0 .3rem;border-bottom:1px dashed var(--line)}.tl li:last-child{border:0}.tw1{font-weight:700;color:var(--h)}
.fx{padding:.55rem .7rem;border-radius:10px;background:var(--tint)}.fn{font-weight:700}.fm{overflow-x:auto}.sym li{font-size:.86rem;margin:.12rem 0}
.ex{padding:.6rem .7rem;border-radius:10px;border:1px dashed var(--line)}.pq{font-weight:600}.ex ol{counter-reset:s;margin:.35rem 0}.ex ol li{counter-increment:s;font-size:.9rem;padding-left:1.3rem;position:relative;margin:.15rem 0}.ex ol li::before{content:counter(s);position:absolute;left:0;font-size:.72rem;font-weight:700;color:var(--h)}
.co{padding:.5rem .7rem;border-radius:9px;background:color-mix(in srgb,var(--c) 9%,var(--paper));border:1px solid color-mix(in srgb,var(--c) 30%,var(--line))}.co span{color:var(--c);display:block}
.co-rule,.co-remember{--c:var(--accent)}.co-example{--c:var(--muted)}.co-tip{--c:var(--good)}.co-mistake{--c:var(--bad)}
.mis li{margin:.35rem 0;padding:.4rem .55rem;border-radius:8px;background:var(--tint)}.wr{color:var(--bad)}.fx1{color:var(--good);font-weight:600}
.chk li{padding-left:1.45rem;position:relative;margin:.28rem 0}.chk li::before{content:"";position:absolute;left:0;top:.18em;width:.9rem;height:.9rem;border:1.6px solid var(--ink);border-radius:4px}
.quiz{counter-reset:none}.quiz li{margin:.3rem 0;padding-left:1.6rem;position:relative}.quiz li::before{content:counter(list-item);position:absolute;left:0;top:.05rem;width:1.15rem;height:1.15rem;border-radius:50%;background:var(--ink);color:var(--paper);font-size:.68rem;font-weight:700;display:grid;place-items:center}
.stats{display:grid;gap:.5rem;grid-template-columns:repeat(auto-fit,minmax(6rem,1fr))}.stats div{padding:.5rem;border-radius:9px;background:var(--tint);text-align:center}.stats strong{display:block;font:400 1.7rem/1.1 "Instrument Serif",Georgia,serif;color:var(--ink)}.stats span{font-size:.8rem;color:var(--muted)}
figure{margin:0}figure img{display:block;width:100%;max-height:14rem;object-fit:contain;border-radius:8px}figcaption{font-size:.8rem;color:var(--muted);margin-top:.3rem}pre.mermaid{margin:0;text-align:center;background:none}
.lead{color:var(--muted)}.answers ol{columns:2 14rem;column-gap:1.5rem}.answers li{break-inside:avoid;font-size:.88rem;margin:.2rem 0;padding-left:1.5rem;position:relative}.answers li::before{content:counter(list-item) ".";position:absolute;left:0;font-weight:700;color:var(--h)}
.foot{margin-top:1rem;font-size:.75rem;color:var(--muted);text-align:center}
@media (max-width:640px){main{padding:1rem .7rem 2rem}.top{flex-direction:column;align-items:flex-start}}
.one main{max-width:62rem}.one .grid{columns:3 15rem}
@media print{html{font-size:11px}html.one{font-size:8.4px}body{font-size:1rem;background:#fff}.one body{line-height:1.32}.one .grid{columns:3;column-gap:3mm}.one .sec{margin-bottom:2.5mm;padding:2mm 2.5mm;border-radius:6px}.one .sec>*+*{margin-top:1.2mm}.one .top{padding:2.5mm 3.5mm;margin-bottom:2.5mm}.one .top h1{font-size:15pt}.one .sh{margin-bottom:1.2mm;padding-bottom:1mm}.one .sh h2{font-size:10.5pt}.one .ic,.one .sh .num{width:1.25rem;height:1.25rem;padding:.2rem}.one .foot{display:none}main{padding:0;max-width:none}.grid{columns:2;column-gap:4mm;column-fill:auto}.sec.wide{column-span:none}.sec{margin-bottom:4mm;padding:3mm 3.5mm}.top{padding:4mm 5mm;margin-bottom:4mm}.top h1{font-size:21pt}}`;

/** A spec → one self-contained poster page (shown in the app, printed to PDF). Light by default: PDFs always are.
 *  onePage: the one-page sheet, drawn denser so it prints on one A4 page. */
export function posterHtml(p: Poster, theme = "sage", kind = "", stamp = "", onePage = false): string {
  const answers: string[] = [], math = p.sections.some(s => s.blocks.some(b => b.type === "formula")) || /\$\$|\\\(|\\\[/.test(JSON.stringify(p)), mermaid = p.sections.some(s => s.blocks.some(b => b.type === "diagram"));
  // A wide box spans all columns and cuts the flow there: it waits until at least one row of boxes (3) is above it, so no
  // column is left half empty before it.
  const order: { s: Poster["sections"][number]; i: number }[] = [], held: typeof order = [];
  let since = 0;
  p.sections.forEach((s, i) => {
    if (s.wide) { held.push({ s, i }); } else { order.push({ s, i }); since++; }
    if (since >= 3 && held.length) { order.push(...held.splice(0)); since = 0; }
  });
  order.push(...held);
  const secs = order.map(({ s, i }) => `<section class="sec${s.wide ? " wide" : ""}"><div class="sh">${icon(s.icon) || `<span class="num">${String(i + 1).padStart(2, "0")}</span>`}<h2>${t(s.title)}</h2></div>${s.blocks.map(b => block(b, answers)).join("")}</section>`).join("");
  const ans = answers.length ? `<section class="sec${onePage ? "" : " wide"} answers" style="--h:var(--muted)"><div class="sh"><h2>Answers</h2></div><ol>${answers.map(a => `<li>${t(a)}</li>`).join("")}</ol></section>` : "";
  return `<!doctype html><html data-theme="${THEMES[theme] ? theme : "sage"}"${onePage ? ` class="one"` : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title>
${math ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">` : ""}<style>${CSS}${addedThemeCss()}</style></head><body><main>
<header class="top"><div><h1>${t(p.title)}</h1>${p.subtitle ? `<p>${t(p.subtitle)}</p>` : ""}</div>${kind ? `<span class="kind">${esc(kind)}</span>` : ""}</header>
<div class="grid">${secs}${ans}</div>${stamp ? `<p class="foot">${esc(stamp)}</p>` : ""}</main>
${math ? `<script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script><script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"></script><script>renderMathInElement(document.body,{delimiters:[{left:"$$",right:"$$",display:true},{left:"\\\\[",right:"\\\\]",display:true},{left:"\\\\(",right:"\\\\)",display:false}],throwOnError:false})</script>` : ""}
${mermaid ? `<script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script><script>mermaid.initialize({startOnLoad:true,theme:"neutral"})</script>` : ""}
</body></html>`;
}
