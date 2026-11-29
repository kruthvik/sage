// Editable system prompts. Each module registers its built-in prompt here; a file in study/prompts/<name>.md replaces it.
// Settings → System prompts edits these files through the hidden commands in sage.ts (sage-config, sage-prompt-save).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
