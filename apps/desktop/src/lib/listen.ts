// A listening recap script (apps/sage/resources.ts KINDS.audio, saved as .listen.md): "# title", "## section"s of
// spoken text, and pause questions as "> [!PAUSE] question" with the answer on the next "> " lines.
import { sentences, speechText } from "./tts.svelte.ts";

export type ListenItem = { say: string } | { pause: string; answer: string };
export interface ListenScript { title: string; parts: { title: string; items: ListenItem[] }[] }

export function parseListen(md: string, fallback = "Listening recap"): ListenScript {
  const lines = md.replace(/\r/g, "").split("\n"), parts: ListenScript["parts"] = [];
  let title = fallback, para: string[] = [];
  const part = () => parts.at(-1) ?? (parts.push({ title: "", items: [] }), parts.at(-1)!);
  const flush = () => {
    const t = para.join(" ").trim(); para = [];
    if (t) for (const s of sentences(speechText(t), true)) if (s.trim()) part().items.push({ say: s.trim() });
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!, h = l.match(/^(#{1,3})\s+(.+)/), p = l.match(/^>\s*\[!PAUSE\]\s*(.*)$/i);
    if (h) { flush(); if (h[1] === "#") title = h[2]!.trim(); else parts.push({ title: h[2]!.trim(), items: [] }); }
    else if (p) {
      flush();
      const answer: string[] = [];
      while (lines[i + 1]?.startsWith(">")) answer.push(lines[++i]!.replace(/^>\s?/, ""));
      part().items.push({ pause: speechText(p[1]!).trim(), answer: speechText(answer.join(" ")).trim() });
    } else if (!l.trim() || /^-{3,}$/.test(l.trim())) flush();
    else para.push(l.replace(/^>\s?/, ""));
  }
  flush();
  return { title, parts: parts.filter(p => p.items.length) };
}
