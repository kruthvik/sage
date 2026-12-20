// Markdown + maths for tutor text, items, feedback and cheat sheets. Model output is untrusted: raw HTML is escaped,
// links are http(s)/mailto only, KaTeX runs with trust off. Maths rule matches packages/exports/src/latex.ts and the
// dev console: $…$ counts when it holds a command, ^, _ or braces, or has
// no space just inside either $ (Pandoc's rule: $x$ and $(1,2)$ are maths), so "$500 and $200" stays text.
import { Marked } from "marked";
import katex from "katex";

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const IMG_OK = /^(https:\/\/(upload|thumb)\.wikimedia\.org\/|data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$)/i;

const marked = new Marked({
  gfm: true, breaks: true,
  renderer: {
    html: ({ text }) => esc(text),
    link({ href, text }) { return /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text; },
    // Pictures show only from the hosts the app's CSP allows (Wikimedia) or inline raster data; any other source stays as its alt text.
    image: ({ href, text }) => IMG_OK.test(href) ? `<img class="md-img" src="${esc(href)}" alt="${esc(text)}" loading="lazy">` : esc(text),
  },
});

const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\p{N}])\$((?:\\.|[^$\n\\])+?)\$(?!\p{N})/gu; // \$ inside maths is a literal dollar, never the closer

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
    // Maths never opens on a closing bracket or ends on an opening one: "Debit ($) | Credit ($)" is money, twice.
    if (d !== undefined && (!/\\[a-zA-Z]|[\^_{]|^\S(?:.*\S)?$/.test(d) || /^[)\]}]|[([{]$/.test(d))) return all;
    slots.push(math((dd ?? br ?? pa ?? d).trim(), dd !== undefined || br !== undefined));
    return `\u0000${slots.length - 1}\u0000`;
  });
  const html = inline ? marked.parseInline(text, { async: false }) : marked.parse(text, { async: false });
  // Code blocks get a Copy button (Md.svelte handles the click); read aloud skips <pre>, so it never says "Copy".
  return html.replace(/<pre>/g, '<pre><button type="button" class="copy-code" title="Copy code">Copy</button>').replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, "</table></div>").replace(CALLOUT, (_, kind: string) => `<blockquote class="callout ${kind.toLowerCase()}"><span class="callout-label">${LABEL[kind.toLowerCase()]}</span><p>`).replace(/==([^=\n<]{1,200})==/g, "<mark>$1</mark>")
    // [está]{lang=es}: words in another language, shown as they are and read aloud with that language's voice (lib/speech.ts).
    .replace(/\[([^\]\n]{1,400})\]\{lang=([a-z]{2})(?:-[a-zA-Z]{2})?\}/g, '<span lang="$2">$1</span>').replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]!);
}

export { esc };
