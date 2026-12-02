// Resource chats: the lesson panel's Generate opens a new conversation in the sidebar, between the learner and the
// model that makes the resource. The learner says what they want first; the model asks what it needs, makes it with
// make_resource, and revises it on request. The chat works for the lesson session it came from: same lesson, sources and
// resources folder (lesson.ts ownerSession), so whatever it makes is listed with that lesson.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { lessonStore, linkStudio, refreshFooter, sourcesDir, studioOf, type Studio } from "./lesson.ts";
import { missesText, RESOURCES, type ResourceType } from "./resources.ts";

const OPTION_WORDS: Record<string, Record<string, string>> = {
  scope: { node: "only the current node", mistakes: "only my mistakes", sources: "only my source files" },
  length: { short: "short", long: "thorough and long" },
  level: { easier: "easier than the lesson", harder: "harder than the lesson" },
};
/** The learner's choices from the Generate box, in words. */
export function optionsText(opts: Record<string, unknown>) {
  const words = Object.entries(OPTION_WORDS).map(([k, m]) => m[String(opts[k])]).filter(Boolean);
  if (opts.pdf) words.push("as a PDF");
  if (opts.interactive) words.push("interactive");
  return words.join(", ");
}

/** The system prompt of a resource chat. */
export function studioPrompt(study: string, s: Studio) {
  const lesson = lessonStore(study).load(), type = (s.type in RESOURCES ? s.type : "other") as ResourceType, [label, , what] = RESOURCES[type];
  return `You are Sage's resource maker. In this chat you make ONE study resource with the learner: a ${label}${s.focus ? ` on "${s.focus}"` : ""}. This is a normal conversation, not a lesson: no teaching sequence, no quizzes, no lesson tools.

How it goes:
1. First reply: in 2-4 lines, say what you plan to make from what you know (the lesson, its nodes, their mistakes, their sources), then ask the few things that really change the result (which topics or nodes, depth and length, format, difficulty, anything to include or leave out). Plain questions in the chat are fine here. Skip what they already told you.
2. When they answer, or say "just make it", make it at once with **make_resource** (type "${type === "other" ? "other" : type}"; pdf: true if they want a PDF or printout; html for an interactive one). Read the sources you need first (read_source for PDFs; delegate long reading).
3. Then say in one or two lines what you made and offer changes. Each change: make it again with make_resource (same title replaces it).

What a good ${label} is: ${what}
Make it look designed, not dumped: a one-line subtitle under the title, ## sections in a logical order, tables for every comparison or list of forms, bold key terms, ==highlight== for the few things to memorise, callouts ("> [!TIP]", "> [!MISTAKE]", "> [!RULE]", "> [!EXAMPLE]", "> [!SUMMARY]") for traps, rules and worked examples, LaTeX for maths. Short paragraphs, no walls of text, no filler entries ("none", "no direct antonym", "N/A"). Accurate and in the sources' own terms; cite the source file and page for facts that come from them.

${lesson ? `The lesson: "${lesson.topic}"\nNodes:\n${lesson.nodes.map((n, i) => `${i + 1}. ${n.title}${n.shortTermAt ? " (mastered)" : ""}`).join("\n")}${lesson.target ? `\nWhat the exam tests:\n${lesson.target}` : ""}\n\nThe learner's graded misses:\n${missesText(lesson)}` : "There is no lesson in the session this came from: make it from the learner's request and their sources."}

Their source files are in ${sourcesDir(study)}.${optionsText(s.opts) ? `\nThey chose in the Generate box: ${optionsText(s.opts)}.` : ""}`;
}

export function studioFeatures(study: string) {
  return (api: ExtensionAPI) => {
    // JSON {origin, type, label, focus, opts}: sent by the app in the NEW session it just opened for the resource chat.
    api.registerCommand("sage-studio", { description: "(desktop app) make this session a resource chat for a lesson session", handler: async (args, ctx) => {
      let p: Partial<Studio>;
      try { p = JSON.parse(args); } catch { return; }
      const origin = String(p.origin ?? "").replace(/[^\w-]+/g, "").slice(0, 80), type = String(p.type ?? "");
      if (!origin || !(type in RESOURCES) || studioOf(study)) return;
      const s: Studio = { origin, type, label: String(p.label ?? RESOURCES[type as ResourceType][0]).slice(0, 60), focus: String(p.focus ?? "").trim().slice(0, 500), opts: typeof p.opts === "object" && p.opts ? p.opts : {} };
      linkStudio(study, s);
      const lesson = lessonStore(study).load();
      api.setSessionName(`${s.label}${s.focus ? `: ${s.focus.slice(0, 40)}` : lesson ? ` · ${lesson.topic.slice(0, 40)}` : ""}`);
      refreshFooter(study, ctx);
      api.sendUserMessage(`I want to make a ${s.label.toLowerCase()}${s.focus ? `: ${s.focus}` : lesson ? ` for "${lesson.topic}"` : ""}.${optionsText(s.opts) ? ` (${optionsText(s.opts)})` : ""} Ask me what you need first.`);
    } });
  };
}
