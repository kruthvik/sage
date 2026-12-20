// The activity tool's ready-made templates. The tutor sends data, not HTML, so common activities are fast and always
// work. All but "code" are drawn inside the question card (practice.ts); "code" runs as a page in the card, because
// it runs the learner's program. No answer key ever goes into a page. The page calls sage.submit(text) (SUBMIT_HELPER).

// use: when the template is the right test; data: its shape and a small example, so the tutor never guesses the format.
export const TEMPLATES = {
  match: { use: "terms ↔ meanings, causes ↔ effects, symbols ↔ names (both lists are shuffled for the learner)", data: '{ left: string[], right: string[] }, e.g. { "left": ["mitosis", "meiosis"], "right": ["two identical cells", "four varied cells"] }' },
  order: { use: "the steps of a method, a process or a timeline (give them in the right order; the learner sees them shuffled)", data: '{ items: string[] }, e.g. { "items": ["read the question", "pick the method", "solve", "check units"] }' },
  sort: { use: "grouping cases by the rule, type or category they belong to", data: '{ items: string[], categories: string[] }, e.g. { "items": ["3/4", "π", "√2"], "categories": ["rational", "irrational"] }' },
  cloze: { use: "key terms or forms recalled in context (write each gap as ___)", data: '{ text: string }, e.g. { "text": "Force equals ___ times ___." }' },
  table: { use: "a side-by-side comparison or a grid to fill (first column = row labels)", data: '{ columns: string[], rows: string[] }, e.g. { "columns": ["", "mitosis", "meiosis"], "rows": ["cells made", "identical?"] }' },
  plot: { use: "reading, sketching or predicting a graph (the learner clicks to place points)", data: '{ xmin, xmax, ymin, ymax: number, xlabel?: string, ylabel?: string }, e.g. { "xmin": 0, "xmax": 10, "ymin": 0, "ymax": 50, "xlabel": "time (s)", "ylabel": "distance (m)" }' },
  code: { use: "writing, running or fixing a short program (JavaScript; console output is submitted with the code)", data: '{ starter?: string }, e.g. { "starter": "function sum(a) {\\n  // your code\\n}" }' },
} as const;
export type Template = keyof typeof TEMPLATES;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const STYLE = `<style>
:root{color-scheme:light;--ink:#262923;--muted:#62685f;--line:#d2d5ca;--paper:#f6f3ed;--surface:#fffdf8;--accent:#355e48;--soft:#e3ece5}
*{box-sizing:border-box}body{margin:0;padding:.25rem;background:var(--paper);color:var(--ink);font:15px/1.55 var(--font,system-ui,"Segoe UI",sans-serif)}
.card{background:var(--surface);border:1px solid var(--line);border-radius:.6rem;padding:1rem;margin-bottom:1rem}
button{font:inherit;font-weight:600;padding:.4rem .8rem;border:1px solid var(--line);border-radius:.45rem;background:var(--surface);color:var(--ink);cursor:pointer}
button.primary{background:var(--primary,var(--accent));border-color:var(--primary,var(--accent));color:var(--on-primary,#fff)}button:hover{border-color:var(--muted)}
select,input,textarea{font:inherit;padding:.35rem .5rem;border:1px solid var(--line);border-radius:.4rem;background:var(--surface);color:var(--ink)}
.row{display:flex;gap:.6rem;align-items:center;margin:.35rem 0;flex-wrap:wrap}.grow{flex:1}
.item{background:var(--surface);border:1px solid var(--line);border-radius:.45rem;padding:.45rem .7rem}
table{border-collapse:collapse}td,th{border:1px solid var(--line);padding:.3rem}th{background:var(--accent-soft,var(--soft))}
pre{background:#1e221e;color:#eeeae1;padding:.7rem;border-radius:.45rem;white-space:pre-wrap;min-height:2.5rem}
.done{color:var(--accent);font-weight:600}</style>`;

const SUBMIT_BAR = `<div class="row"><button class="primary" id="go">Submit to Sage</button><span id="ok" class="done" hidden>Sent to Sage.</span></div>
<script>function done(t){sage.submit(t);document.getElementById("ok").hidden=false}document.getElementById("go").onclick=function(){done(answer())}</script>`;

/** The page for the code template. Missing or malformed data still gives a working page (an empty editor). */
export function codePage(data: Record<string, unknown>, title: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${STYLE}</head>
<body><div class="card"><textarea id="code" rows="12" style="width:100%;font-family:ui-monospace,Consolas,monospace" spellcheck="false">${esc(data?.starter)}</textarea>
<div class="row"><button onclick="run()">Run</button></div><pre id="out" aria-live="polite"></pre></div>
<script>function run(){var o=[],log=function(){o.push([].map.call(arguments,function(a){return typeof a==="object"?JSON.stringify(a):String(a)}).join(" "))};try{new Function("console",document.getElementById("code").value)({log:log,error:log,warn:log})}catch(e){o.push("Error: "+e.message)}document.getElementById("out").textContent=o.join("\\n");return o.join("\\n")}
function answer(){var out=run();return "Code:\\n"+document.getElementById("code").value+"\\n\\nOutput:\\n"+(out||"(none)")}</script>${SUBMIT_BAR}</body></html>`;
}
