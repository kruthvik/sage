// Ready-made interactive pages for the `activity` tool. The tutor sends data, not HTML, so common activities are fast
// and always work. No answer key ever goes into a page: the learner's work comes back as text and is graded off-page.
// Every page calls sage.submit(text) (SUBMIT_HELPER, added by the tool).

export const TEMPLATES = {
  match: "{ left: string[], right: string[] }: pair each left item with a right item (right list is shuffled)",
  order: "{ items: string[] }: put the steps in order (shuffled for the learner; give them in the right order)",
  sort: "{ items: string[], categories: string[] }: put each item in a category",
  cloze: "{ text: string }: fill the gaps; write each gap as ___ in the text",
  table: "{ columns: string[], rows: string[] }: fill a table (first column = row labels)",
  plot: "{ xmin, xmax, ymin, ymax: number, xlabel?: string, ylabel?: string }: click to place points on axes",
  code: "{ starter?: string }: write and run JavaScript; console output is shown and submitted with the code",
} as const;
export type Template = keyof typeof TEMPLATES;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const strs = (v: unknown) => (Array.isArray(v) ? v : []).map(x => String(x)).slice(0, 40);
const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

const STYLE = `<style>
:root{color-scheme:light;--ink:#262923;--muted:#62685f;--line:#d2d5ca;--paper:#f6f3ed;--surface:#fffdf8;--accent:#355e48;--soft:#e3ece5}
*{box-sizing:border-box}body{margin:0;padding:1.4rem;background:var(--paper);color:var(--ink);font:15px/1.5 system-ui,"Segoe UI",sans-serif}
h1{font-size:1.15rem;margin:0 0 .3rem}.q{color:var(--muted);margin:0 0 1rem}
.card{background:var(--surface);border:1px solid var(--line);border-radius:.6rem;padding:1rem;margin-bottom:1rem}
button{font:inherit;font-weight:600;padding:.4rem .8rem;border:1px solid var(--line);border-radius:.45rem;background:var(--surface);color:var(--ink);cursor:pointer}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}button:hover{border-color:var(--muted)}
select,input,textarea{font:inherit;padding:.35rem .5rem;border:1px solid var(--line);border-radius:.4rem;background:#fff;color:var(--ink)}
.row{display:flex;gap:.6rem;align-items:center;margin:.35rem 0;flex-wrap:wrap}.grow{flex:1}
.item{background:#fff;border:1px solid var(--line);border-radius:.45rem;padding:.45rem .7rem}
table{border-collapse:collapse}td,th{border:1px solid var(--line);padding:.3rem}th{background:var(--soft)}
pre{background:#1e221e;color:#eeeae1;padding:.7rem;border-radius:.45rem;white-space:pre-wrap;min-height:2.5rem}
.done{color:var(--accent);font-weight:600}</style>`;

const SUBMIT_BAR = `<div class="row"><button class="primary" id="go">Submit to Sage</button><span id="ok" class="done" hidden>Sent: check it in the answer box, then send.</span></div>
<script>function done(t){sage.submit(t);document.getElementById("ok").hidden=false}document.getElementById("go").onclick=function(){done(answer())}</script>`;

function body(t: Template, d: Record<string, unknown>): string {
  switch (t) {
    case "match": {
      const left = strs(d.left), right = shuffle(strs(d.right));
      const opts = `<option value="">choose…</option>${right.map(r => `<option>${esc(r)}</option>`).join("")}`;
      return `<div class="card">${left.map((l, i) => `<div class="row"><span class="item grow">${esc(l)}</span>→<select id="m${i}">${opts}</select></div>`).join("")}</div>
<script>var L=${json(left)};function answer(){return L.map(function(l,i){return l+" → "+(document.getElementById("m"+i).value||"(none)")}).join("\\n")}</script>`;
    }
    case "order": {
      const items = shuffle(strs(d.items));
      return `<div class="card" id="list"></div>
<script>var I=${json(items)};function draw(){document.getElementById("list").innerHTML=I.map(function(x,i){return '<div class="row"><b>'+(i+1)+'.</b><span class="item grow"></span><button aria-label="Up" onclick="mv('+i+',-1)">↑</button><button aria-label="Down" onclick="mv('+i+',1)">↓</button></div>'}).join("");document.querySelectorAll("#list .item").forEach(function(e,i){e.textContent=I[i]})}
function mv(i,d){var j=i+d;if(j<0||j>=I.length)return;var t=I[i];I[i]=I[j];I[j]=t;draw()}draw();function answer(){return I.map(function(x,i){return (i+1)+". "+x}).join("\\n")}</script>`;
    }
    case "sort": {
      const items = shuffle(strs(d.items)), cats = strs(d.categories);
      const opts = `<option value="">category…</option>${cats.map(c => `<option>${esc(c)}</option>`).join("")}`;
      return `<div class="card">${items.map((x, i) => `<div class="row"><span class="item grow">${esc(x)}</span><select id="s${i}">${opts}</select></div>`).join("")}</div>
<script>var I=${json(items)};function answer(){return I.map(function(x,i){return x+": "+(document.getElementById("s"+i).value||"(none)")}).join("\\n")}</script>`;
    }
    case "cloze": {
      const parts = String(d.text ?? "").split(/_{3,}/);
      return `<div class="card" style="line-height:2.2">${parts.map((p, i) => esc(p) + (i < parts.length - 1 ? `<input id="c${i}" size="12" aria-label="Gap ${i + 1}">` : "")).join("")}</div>
<script>var P=${json(parts)};function answer(){return P.map(function(p,i){return p+(i<P.length-1?"[" + (document.getElementById("c"+i).value||"…") + "]":"")}).join("")}</script>`;
    }
    case "table": {
      const cols = strs(d.columns), rows = strs(d.rows);
      return `<div class="card" style="overflow:auto"><table><tr>${cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr>${rows.map((r, i) => `<tr><th>${esc(r)}</th>${cols.slice(1).map((_, j) => `<td><input id="t${i}_${j}" aria-label="${esc(r)}, ${esc(cols[j + 1])}"></td>`).join("")}</tr>`).join("")}</table></div>
<script>var C=${json(cols)},R=${json(rows)};function answer(){return "| "+C.join(" | ")+" |\\n"+R.map(function(r,i){return "| "+r+" | "+C.slice(1).map(function(_,j){return document.getElementById("t"+i+"_"+j).value||" "}).join(" | ")+" |"}).join("\\n")}</script>`;
    }
    case "plot": {
      const ax = { x0: num(d.xmin, -10), x1: num(d.xmax, 10), y0: num(d.ymin, -10), y1: num(d.ymax, 10), xl: String(d.xlabel ?? "x"), yl: String(d.ylabel ?? "y") };
      return `<div class="card"><canvas id="cv" width="520" height="380" style="max-width:100%;background:#fff;border:1px solid var(--line);border-radius:.4rem;cursor:crosshair"></canvas>
<div class="row"><button onclick="P.pop();draw()">Undo point</button><button onclick="P=[];draw()">Clear</button><span id="pts" class="q"></span></div></div>
<script>var A=${json(ax)},P=[],cv=document.getElementById("cv"),g=cv.getContext("2d"),W=cv.width,H=cv.height,m=36;
function X(x){return m+(x-A.x0)/(A.x1-A.x0)*(W-2*m)}function Y(y){return H-m-(y-A.y0)/(A.y1-A.y0)*(H-2*m)}
function draw(){g.clearRect(0,0,W,H);g.strokeStyle="#d2d5ca";g.fillStyle="#62685f";g.font="12px system-ui";for(var i=0;i<=10;i++){var x=A.x0+i*(A.x1-A.x0)/10,y=A.y0+i*(A.y1-A.y0)/10;g.beginPath();g.moveTo(X(x),m);g.lineTo(X(x),H-m);g.moveTo(m,Y(y));g.lineTo(W-m,Y(y));g.stroke();g.fillText(+x.toFixed(2),X(x)-8,H-m+14);g.fillText(+y.toFixed(2),4,Y(y)+4)}
g.fillText(A.xl,W-m-20,H-6);g.fillText(A.yl,6,m-10);g.strokeStyle="#355e48";g.fillStyle="#355e48";g.lineWidth=2;g.beginPath();P.forEach(function(p,i){i?g.lineTo(X(p[0]),Y(p[1])):g.moveTo(X(p[0]),Y(p[1]))});g.stroke();g.lineWidth=1;P.forEach(function(p){g.beginPath();g.arc(X(p[0]),Y(p[1]),4,0,7);g.fill()});document.getElementById("pts").textContent=P.map(function(p){return "("+p[0]+", "+p[1]+")"}).join(" ")}
cv.onclick=function(e){var r=cv.getBoundingClientRect(),px=(e.clientX-r.left)*W/r.width,py=(e.clientY-r.top)*H/r.height;var x=A.x0+(px-m)/(W-2*m)*(A.x1-A.x0),y=A.y0+(H-m-py)/(H-2*m)*(A.y1-A.y0);P.push([+x.toFixed(2),+y.toFixed(2)]);draw()};draw();
function answer(){return "Points in the order placed: "+(P.map(function(p){return "("+p[0]+", "+p[1]+")"}).join(", ")||"(none)")}</script>`;
    }
    case "code": {
      return `<div class="card"><textarea id="code" rows="12" style="width:100%;font-family:ui-monospace,Consolas,monospace" spellcheck="false">${esc(d.starter)}</textarea>
<div class="row"><button onclick="run()">Run</button></div><pre id="out" aria-live="polite"></pre></div>
<script>function run(){var o=[],log=function(){o.push([].map.call(arguments,function(a){return typeof a==="object"?JSON.stringify(a):String(a)}).join(" "))};try{new Function("console",document.getElementById("code").value)({log:log,error:log,warn:log})}catch(e){o.push("Error: "+e.message)}document.getElementById("out").textContent=o.join("\\n");return o.join("\\n")}
function answer(){var out=run();return "Code:\\n"+document.getElementById("code").value+"\\n\\nOutput:\\n"+(out||"(none)")}</script>`;
    }
  }
}

/** One complete page for a template. Unknown or malformed data still gives a working page (empty lists). */
export function templatePage(template: Template, data: Record<string, unknown>, title: string, question: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${STYLE}</head>
<body><h1>${esc(title)}</h1><p class="q">${esc(question)}</p>${body(template, data ?? {})}${SUBMIT_BAR}</body></html>`;
}
