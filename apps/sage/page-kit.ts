// The one style kit for every HTML page Sage or a model writes (resources, Generate pages, visuals): base look,
// ready components, the learner's theme. Models use its classes first and may add their own CSS on top.
/** One look for every page Sage saves (flashcards, drills, slides, the helper's own pages): a calm sheet, readable type,
 *  clear buttons and fields. Put first, so a page's own styles still win. */
/** The app's scroll bars (desktop styles/app.css), so a page shown in the side pane does not bring the grey Windows ones. */
export const SCROLLBARS = `::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}::-webkit-scrollbar-button{display:none}::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--muted,#5f5f69) 35%,transparent);border-radius:10px;border:2px solid transparent;background-clip:padding-box}::-webkit-scrollbar-thumb:hover{background-color:color-mix(in srgb,var(--muted,#5f5f69) 60%,transparent)}`;
/** The head of every page's CSS: the fonts (an @import must come first), then the scroll bars. */
export const FONTS = `@import url("https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap");${SCROLLBARS}`;
export const BASE_CSS = `${FONTS}:root{--ink:#18181b;--muted:#5f5f69;--line:#e4e4e7;--paper:#fff;--bg:#f7f7f8;--accent:#0369a1;--soft:#e0f2fe;--good:#047857;--bad:#c81e1e;color-scheme:light}
*{box-sizing:border-box}body{margin:0;padding:2rem 1rem 3rem;background:var(--bg);color:var(--ink);font-size:16px;line-height:1.6;font-family:var(--font,"Instrument Sans","Segoe UI",system-ui,sans-serif)}
main,.sheet{max-width:46rem;margin:0 auto;background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:1.75rem 2rem;box-shadow:0 1px 3px #0000000d}
h1{font:400 2.2rem/1.1 "Instrument Serif",Georgia,serif;margin:0 0 .35rem}h1+p,.sub{color:var(--muted);margin-top:0}h2{font-size:1.2rem;margin:1.6rem 0 .5rem}h3{font-size:1.02rem;margin:1.1rem 0 .3rem}
button{font:inherit;font-size:.92rem;padding:.45rem .95rem;border-radius:8px;border:1px solid var(--line);background:var(--paper);color:var(--ink);cursor:pointer}button:hover{border-color:var(--accent)}
button.primary,button[type=submit]{background:var(--accent);border-color:var(--accent);color:#fff}button[aria-pressed=true]{background:var(--soft);border-color:var(--accent);color:var(--accent);font-weight:600}
input,select,textarea{font:inherit;padding:.5rem .65rem;border:1px solid var(--line);border-radius:8px;background:var(--paper);color:var(--ink)}textarea{width:100%;min-height:9rem;resize:vertical}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}table{border-collapse:collapse;width:100%}td,th{border:1px solid var(--line);padding:.35rem .6rem;text-align:left}th{background:var(--soft)}
.row{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}small,.muted{color:var(--muted)}
.stack{display:grid;gap:.75rem}.grid{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.center{text-align:center}
.card{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:1rem 1.15rem;margin:.75rem 0}
.callout{border-left:4px solid var(--accent);background:var(--soft);padding:.65rem .9rem;border-radius:0 8px 8px 0;margin:.75rem 0}.callout>b:first-child,.callout>strong:first-child{display:block;font-size:.78rem;letter-spacing:.05em;text-transform:uppercase;color:var(--accent)}
.callout.tip{border-color:var(--good);background:color-mix(in srgb,var(--good) 9%,var(--paper))}.callout.tip>b:first-child,.callout.tip>strong:first-child{color:var(--good)}
.callout.mistake{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 9%,var(--paper))}.callout.mistake>b:first-child,.callout.mistake>strong:first-child{color:var(--bad)}
.callout.example{border-color:#b45309;background:color-mix(in srgb,#b45309 9%,var(--paper))}.callout.example>b:first-child,.callout.example>strong:first-child{color:#b45309}
.q{font-weight:600;margin:.2rem 0 .6rem}.hint{color:var(--muted);font-size:.9rem}
.choices{display:grid;gap:.4rem;padding:0;margin:.4rem 0;list-style:none}.choices label{display:flex;gap:.55rem;align-items:flex-start;border:1px solid var(--line);border-radius:8px;padding:.5rem .7rem;cursor:pointer}.choices label:hover{border-color:var(--accent)}.choices input{margin-top:.3rem}
.right{border-color:var(--good)!important;background:color-mix(in srgb,var(--good) 10%,var(--paper))}.wrong{border-color:var(--bad)!important;background:color-mix(in srgb,var(--bad) 10%,var(--paper))}
.feedback{border:1px solid var(--line);border-radius:8px;padding:.6rem .8rem;margin:.6rem 0}.feedback.right{color:var(--good)}.feedback.wrong{color:var(--bad)}.feedback>*{color:var(--ink)}.feedback>b:first-child,.feedback>strong:first-child{color:inherit}
.score,.badge{display:inline-block;padding:.15rem .6rem;border-radius:999px;background:var(--soft);color:var(--accent);font-weight:600;font-size:.85rem}
.steps{display:flex;flex-wrap:wrap;gap:.4rem;margin:.2rem 0 1rem;font-size:.82rem;color:var(--muted)}.steps .on{color:var(--accent);font-weight:700}
details.reveal{border:1px solid var(--line);border-radius:8px;padding:.5rem .8rem;margin:.6rem 0}details.reveal>summary{cursor:pointer;color:var(--accent);font-weight:600}details.reveal[open]>summary{margin-bottom:.4rem}
table.entry td,table.entry th{padding:.2rem .3rem}table.entry input,table.entry select{width:100%;min-width:0;padding:.3rem .45rem;border-radius:6px}table.entry .amt,table.entry .amt input{text-align:right;font-variant-numeric:tabular-nums}table.entry .indent{padding-left:1.6rem}table.entry tr.total td{border-top:2px solid var(--ink);font-weight:600}
.caption{color:var(--muted);font-size:.9rem;margin:.3rem 0 .8rem}`;
/** The kit's classes in one line, for every prompt that writes an HTML page (resources, Generate, visuals). */
export const PAGE_KIT = "Sage adds a style kit to every HTML page, themed to the learner's app colours, so use its classes instead of styling from scratch: main (the sheet), h1 with p.sub, .card, .callout (.tip .mistake .example; a first <b> is its label), .q (a question), .hint, ul.choices with <label><input type=radio> …</label>, .feedback.right / .feedback.wrong (and .right / .wrong on any input or cell), .score and .badge, .steps (span.on is the current step), details.reveal with <summary> (show answer), table.entry for journal, ledger and statement lines (td.amt right-aligns amounts, td.indent indents, tr.total), .row (buttons in a line), .stack, .grid, .caption, button.primary, and the colours var(--accent) var(--soft) var(--good) var(--bad) var(--line) var(--muted). When the kit does not fit (a game board, a canvas, a custom widget), write your own components, CSS and code freely, built on those colour variables so the page still follows the learner's theme. Maths and pictures render by themselves in every page, offline: write maths in \\(...\\) or $$...$$ (also \\[...\\]; a single $ is money, never maths), and a picture as <img data-picture=\"words to find it\"> (or an upload.wikimedia.org URL). Do not load KaTeX or write your own renderer.";
/** In the app, a page takes the learner's theme (Settings: Study pages use this theme): it asks, and the app answers with
 *  its colour and font tokens (desktop BrowserPane.svelte), mapped onto BASE_CSS's names. Elsewhere it keeps its light look. */
export const PAGE_RICH = `<script>${String.raw`(function(){var P=parent;if(P===window)return;
var need=/\$\$|\\\(|\\\[|\$[^\s$]([^$]*[^\s$])?\$/,ready,timer,n=0,pend={};
function boot(){return ready||(ready=new Promise(function(ok){
if(window.renderMathInElement)return ok();
addEventListener("message",function f(e){var d=e.data;if(e.source!==P||!d||d.sage!=="katex")return;removeEventListener("message",f);
var s=document.createElement("style");s.textContent=d.css;document.head.appendChild(s);
[d.js,d.auto].forEach(function(t){var c=document.createElement("script");c.textContent=t;document.head.appendChild(c)});ok()});
P.postMessage({sage:"katex?"},"*")}))}
addEventListener("message",function(e){var d=e.data,i;if(e.source!==P||!d||d.sage!=="image"||!(i=pend[d.id]))return;
if(d.url){i.src=d.url;if(!i.alt)i.alt=d.alt||"";i.title=d.credit||""}});
function pics(){[].forEach.call(document.querySelectorAll("img[data-picture]:not([data-asked])"),function(i){i.setAttribute("data-asked","1");pend[++n]=i;
P.postMessage({sage:"image?",id:n,query:i.getAttribute("data-picture"),drawing:i.hasAttribute("data-drawing")},"*")})}
var obs=new MutationObserver(function(){clearTimeout(timer);timer=setTimeout(scan,150)});
function watch(){obs.observe(document.body,{childList:true,subtree:true,characterData:true})}
function scan(){pics();var t=document.body&&document.body.innerText;if(!t||!need.test(t))return;obs.disconnect();
boot().then(function(){try{renderMathInElement(document.body,{delimiters:[{left:"$$",right:"$$",display:true},{left:"\\[",right:"\\]",display:true},{left:"\\(",right:"\\)",display:false}],throwOnError:false,strict:"ignore",trust:false,ignoredClasses:["katex"]})}catch(x){}watch()})}
function go(){scan();watch()}
if(document.readyState==="complete")go();else addEventListener("load",go)})()`}</script>`;
export const THEMED = PAGE_RICH + `<script>addEventListener("message",function(e){if(e.source!==parent||!e.data||e.data.sage!=="theme")return;var v=e.data.vars,r=document.documentElement.style,m={"--paper":"--bg","--surface":"--paper","--ink":"--ink","--muted":"--muted","--line":"--line","--accent":"--accent","--accent-soft":"--soft","--font":"--font"};for(var k in m)if(v[k])r.setProperty(m[k],v[k]);if(e.data.dark)r.colorScheme="dark"});if(parent!==window)parent.postMessage({sage:"theme?"},"*")</script>`;
/** A page written by a model gets the base look and the kit under its own styles. */
export const withBase = (html: string) => /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => `${m}<style>${BASE_CSS}</style>${THEMED}`) : html.replace(/^(\s*<!doctype html>)?/i, m => `${m}<style>${BASE_CSS}</style>${THEMED}`);
/** Themes the learner picks for a designed page (Generate box): page, sheet, ink, muted, line, accent, accent tint, second accent. */
export const THEMES: Record<string, string[]> = {
  sage: ["#f7f7f8", "#ffffff", "#18181b", "#5f5f69", "#e4e4e7", "#0369a1", "#e0f2fe", "#7c3aed"],
  paper: ["#f3efe7", "#fbf9f4", "#1c1917", "#6b6259", "#e2dacd", "#1e3a8a", "#e3e8f7", "#9f1239"],
  obsidian: ["#09090b", "#131316", "#fafafa", "#a1a1aa", "#2a2a2f", "#38bdf8", "#0b2533", "#a78bfa"],
  ocean: ["#edf3f8", "#ffffff", "#0f1d2b", "#52657a", "#d5e1ea", "#1d4ed8", "#dbe6fe", "#0e7490"],
  forest: ["#f0f3ee", "#fcfdfb", "#16201a", "#5a6b5f", "#d9e2d6", "#166534", "#dcf3e3", "#a16207"],
  sunset: ["#fbf0ea", "#fffaf7", "#2a1712", "#7a5e55", "#efdacf", "#c2410c", "#ffe8d6", "#be185d"],
};
const BUILT_IN = new Set(Object.keys(THEMES));
/** Page themes with light text on a dark page (diagrams switch to their dark look). */
export const DARK_THEMES = new Set(["obsidian"]);
const themeRule = ([k, v]: [string, string[]]) => `[data-theme=${k}]{--bg:${v[0]};--paper:${v[1]};--ink:${v[2]};--muted:${v[3]};--line:${v[4]};--accent:${v[5]};--soft:${v[6]};--accent2:${v[7]};color-scheme:${DARK_THEMES.has(k) ? "dark" : "light"}}`;
export const themeCss = () => Object.entries(THEMES).filter(([k]) => BUILT_IN.has(k)).map(themeRule).join("");
/** An app theme as a page theme (the Generate box's "App theme" and the learner's own themes): the app sends its colours
 *  with /make, in THEMES order. False when the id or colours are not usable (the page then keeps "sage"). */
export function addPageTheme(id: string, colors: unknown, dark: boolean) {
  if (BUILT_IN.has(id) || !/^[a-z0-9-]{1,48}$/.test(id) || !Array.isArray(colors) || colors.length !== 8 || !colors.every(c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c))) return false;
  THEMES[id] = colors as string[];
  if (dark) DARK_THEMES.add(id); else DARK_THEMES.delete(id);
  return true;
}
/** CSS for the themes added after the page styles were built: the colours and the page's theme-switcher dot. */
export const addedThemeCss = () => Object.entries(THEMES).filter(([k]) => !BUILT_IN.has(k))
  .map(e => `${themeRule(e)}.themes [data-t=${e[0]}]{background:linear-gradient(135deg,${e[1][1]} 50%,${e[1][5]} 50%)}`).join("");
