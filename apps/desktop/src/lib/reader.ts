// Reader view for web pages: Mozilla's Readability picks the article out of the page's HTML; the app shows plain text
// blocks only (never the page's own markup or scripts), which also makes the text safe to select and send on.
import { Readability } from "@mozilla/readability";

export interface Article { title: string; byline?: string; blocks: { tag: string; text: string }[] }

const BLOCKS = "h1,h2,h3,h4,h5,h6,p,li,blockquote,pre";

export function parseArticle(html: string): Article | null {
  const found = new Readability(new DOMParser().parseFromString(html, "text/html")).parse();
  if (!found?.content) return null;
  const body = new DOMParser().parseFromString(found.content, "text/html");
  const blocks = [...body.querySelectorAll(BLOCKS)]
    .filter(el => !el.querySelector(BLOCKS)) // a quote or list item that holds paragraphs: take the paragraphs
    .map(el => ({ tag: el.tagName.toLowerCase(), text: (el.textContent ?? "").replace(/\s+/g, " ").trim() }))
    .filter(b => b.text);
  return blocks.length ? { title: found.title || "Article", byline: found.byline || undefined, blocks } : null;
}

/** The article as Markdown, for adding it to the lesson's sources. */
export function articleMarkdown(a: Article, url: string) {
  const line = (b: Article["blocks"][number]) => /^h[1-6]$/.test(b.tag) ? `## ${b.text}` : b.tag === "li" ? `- ${b.text}` : b.tag === "blockquote" ? `> ${b.text}` : b.text;
  return `# ${a.title}\n\nSource: ${url}\n\n${a.blocks.map(line).join("\n\n")}\n`;
}
