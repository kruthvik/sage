// Editable system prompts. Each module registers its built-in prompt here; a file in study/prompts/<name>.md replaces it.
// Settings → System prompts edits these files through the hidden commands in sage.ts (sage-config, sage-prompt-save).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** How every helper that writes for the learner should sound (2026-12-08: "make it not speak like AI slop"). The tutor
 *  has the same rule in tutor.md's opening paragraph. */
export const WRITING = "Write like a sharp human teacher, not like an AI: plain, specific words; no stock phrases (\"Great question\", \"Let's dive in\", \"It's important to note\", \"In summary\", \"delve\", \"crucial\", \"key takeaway\"); no \"not just X, but Y\"; no lists of three for rhythm; no filler intros or closing remarks; bold only the few words that matter.";
export interface PromptDef { name: string; label: string; about: string; text: string }
export const PROMPTS = new Map<string, PromptDef>();
export const promptFile = (study: string, name: string) => join(study, "prompts", `${name}.md`);

/** Register a built-in prompt; the returned getter reads the learner's override when there is one. */
export function definePrompt(name: string, label: string, about: string, text: string) {
  PROMPTS.set(name, { name, label, about, text });
  return (study: string) => {
    const f = promptFile(study, name);
    const own = existsSync(f) ? readFileSync(f, "utf8") : "";
    return own.trim() ? own : text;
  };
}
