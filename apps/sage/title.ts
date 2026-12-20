// Chat names: after Sage's first reply in a session that has no name yet, the helper model (Settings → Models) reads
// the opening exchange and names the chat in a few words, so the session list says what was studied, not the first
// thing typed. A name you gave (rename, a resource chat) is never replaced.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { subagent } from "./tools.ts";
import { definePrompt } from "./prompts.ts";

const TITLE_PROMPT = definePrompt("title", "Chat namer", "Names each chat in a few words after Sage's first reply.",
  "You name study chats. Read the opening exchange and reply with only a title of 2 to 6 words that says what is being studied (e.g. Partial derivatives, Ser vs estar, Cell respiration exam cram). Title case, no quotes, no final period, no emoji.");

/** The model's reply as a clean one-line title, or "" when it is not usable. */
export function cleanTitle(reply: string): string {
  const line = reply.split("\n").map(l => l.trim()).find(Boolean) ?? "";
  const t = line.replace(/^(title|chat name)\s*:\s*/i, "").replace(/^[\s"'“”‘’*#`_-]+|[\s"'“”‘’*#`_.!-]+$/g, "").replace(/\s+/g, " ");
  return t.length >= 2 && t.split(" ").length <= 10 ? t.slice(0, 60) : "";
}

const said = (content: unknown) => typeof content === "string" ? content
  : Array.isArray(content) ? content.filter((p: { type?: string }) => p?.type === "text").map((p: { text: string }) => p.text).join("\n") : "";

type BranchEntry = { type: string; message?: { role: string; content: unknown }; content?: unknown };

/** The opening exchange to name, or "" before Sage has written any text. A lesson chat starts with the app's hidden
 *  lesson message and tool calls with no text, so this reads every learner/app message and every text reply in order. */
export function openingText(branch: BranchEntry[]): string {
  const lines: string[] = [];
  let replied = false;
  for (const e of branch) {
    const [who, text] = e.type === "custom_message" ? ["Learner", said(e.content)]
      : e.type === "message" && (e.message?.role === "user" || e.message?.role === "assistant") ? [e.message.role === "user" ? "Learner" : "Sage", said(e.message.content)] : ["", ""];
    if (!text.trim()) continue;
    if (who === "Sage") replied = true;
    lines.push(`${who}: ${text.trim().slice(0, 1500)}`);
    if (replied && lines.join("\n\n").length > 3000) break;
  }
  return replied ? lines.join("\n\n").slice(0, 4000) : "";
}

export function chatTitles(agentDir: string, study: string) {
  return (api: ExtensionAPI) => {
    const tried = new Set<string>(); // one try per session per run; a failed call (offline) tries again next turn
    api.on("agent_end", (_e, ctx) => {
      if (api.getSessionName()) return;
      const id = ctx.sessionManager.getSessionId();
      if (tried.has(id)) return;
      const opening = openingText(ctx.sessionManager.getBranch() as BranchEntry[]);
      if (!opening) return;
      tried.add(id);
      void subagent(ctx, agentDir, study, TITLE_PROMPT(study), opening, undefined, [])
        .then(r => {
          const name = cleanTitle(r);
          // The learner may have renamed it or opened another session meanwhile.
          if (name && !api.getSessionName() && ctx.sessionManager.getSessionId() === id) api.setSessionName(name);
        })
        .catch(() => tried.delete(id));
    });
  };
}
