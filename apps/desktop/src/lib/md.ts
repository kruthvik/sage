// Markdown + maths for tutor text, items, feedback and cheat sheets. Model output is untrusted: raw HTML is escaped,
// links are http(s)/mailto only, KaTeX runs with trust off. Maths rule matches packages/exports/src/latex.ts and the
// dev console: $…$ counts only when it holds a command, ^, _ or braces, so "$500 and $200" stays text.
import { Marked } from "marked";
import katex from "katex";

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const marked = new Marked({
  gfm: true, breaks: true,
  renderer: {
    html: ({ text }) => esc(text),
    link({ href, text }) { return /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text; },
    image: ({ text }) => esc(text),
  },
});

const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\p{N}])\$([^$\n]+?)\$(?!\p{N})/gu;

export function math(tex: string, display: boolean): string {
  return katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: false, strict: "ignore", maxExpand: 500, maxSize: 20 });
}

// GitHub-style callouts: "> [!IMPORTANT]" opens an outlined block (the tutor's one load-bearing idea per message).
// Each kind shows a small label so the learner can scan a lesson by what each block is.
const CALLOUT = /<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|EXAMPLE|DEFINITION|RULE|MISTAKE|SUMMARY)\](?:<br>|\s)*/gi;
const LABEL: Record<string, string> = { note: "Note", tip: "Tip", important: "Key idea", warning: "Watch out", caution: "Careful", example: "Example", definition: "Definition", rule: "Rule", mistake: "Common mistake", summary: "Summary" };

/** Markdown → safe HTML with typeset maths. HTML comments (the tutor's hidden source notes) are dropped. */
export function md(src: string, inline = false): string {
  const slots: string[] = [];
  const text = src.replace(/<!--[\s\S]*?(-->|$)/g, "").replace(MATH, (all, dd, br, pa, d) => {
    if (d !== undefined && !/\\[a-zA-Z]|[\^_{]/.test(d)) return all;
    slots.push(math((dd ?? br ?? pa ?? d).trim(), dd !== undefined || br !== undefined));
    return `\u0000${slots.length - 1}\u0000`;
  });
  const html = inline ? marked.parseInline(text, { async: false }) : marked.parse(text, { async: false });
  return html.replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, "</table></div>").replace(CALLOUT, (_, kind: string) => `<blockquote class="callout ${kind.toLowerCase()}"><span class="callout-label">${LABEL[kind.toLowerCase()]}</span><p>`).replace(/==([^=\n<]{1,200})==/g, "<mark>$1</mark>").replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]!);
}

export { esc };
