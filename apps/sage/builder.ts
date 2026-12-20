// Builder mode: Sage without the teaching. `/build <what>` turns the session into a coding agent that makes Pi extensions,
// skills, prompt templates and desktop-app themes for the learner, in ~/.sage. `/build off` (or a new session) teaches again.
// App themes: ~/.sage/themes/*.json, sent to the app with the settings (sage.ts sendConfig) and added to Settings → Theme.
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { definePrompt } from "./prompts.ts";
import { hostAction } from "./lesson.ts";

export const builder = { on: false };
export const themesDir = (home: string) => join(home, "themes");

/** The learner's own app themes: valid JSON files with an id, a label and "--token" colours. Others are skipped. */
export function loadThemes(home: string) {
  const dir = themesDir(home);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith(".json")).flatMap(f => {
    try {
      const t = JSON.parse(readFileSync(join(dir, f), "utf8"));
      if (typeof t?.id !== "string" || typeof t?.label !== "string" || typeof t?.tokens !== "object" || !t.tokens) return [];
      const tokens = Object.fromEntries(Object.entries(t.tokens).filter(([k, v]) => /^--[\w-]+$/.test(k) && typeof v === "string"));
      return [{ id: `user-${t.id}`, label: t.label, mode: t.mode === "dark" ? "dark" : "light", tokens, ...(typeof t.font === "string" ? { font: t.font } : {}) }];
    } catch { return []; }
  });
}

const BUILDER = definePrompt("builder", "Builder (extensions and themes)",
  "Used after /build: Sage stops teaching and builds extensions, skills, prompt templates and app themes for you. {placeholders} are filled in by Sage.",
  `You are Sage's builder. The user wants to extend or customize Sage itself. Do not teach, quiz, or use any lesson tool. Work like a careful coding agent: if the request is unclear, ask ONE short question; otherwise build it, check it, and report in a few lines.

What you can make, and where it goes:
- Extension (new tools, slash commands, event hooks, dialogs, status widgets): one TypeScript file {extensions}/<name>.ts, or a folder with index.ts. Read {docs}/extensions.md first. Types come from "@earendil-works/pi-coding-agent" (import type only); tool schemas use Type from "typebox". Pi loads these at run time; no build step.
- Skill (instructions and files the agent loads when relevant): {skills}/<name>/SKILL.md. Read {docs}/skills.md.
- Prompt template (a reusable /command): {prompts}/<name>.md. Read {docs}/prompt-templates.md.
- App theme (the desktop app's colours and fonts): {themes}/<id>.json as {"id": "...", "label": "...", "mode": "light" or "dark", "tokens": {...}, "font": "optional CSS font stack"}. Tokens (CSS colours unless noted): --paper (page), --surface (cards, inputs), --side (sidebar), --bubble (the user's messages), --ink (text), --muted (quiet text), --line (borders), --accent, --on-accent (text on accent), --accent-hover, --accent-soft (tints), --block and --block-soft (wrong, errors), --prec and --prec-soft (partly right, warnings), --sun (highlights), --primary and --on-primary (main buttons), --lift (box-shadow), --reading (font of Sage's replies), --r (corner radius, e.g. .5rem). Set every colour token, with readable contrast (text on its background at least 4.5:1).
- A package to share or install elsewhere: a folder with package.json and "keywords": ["pi-package"]. Read {docs}/packages.md.
Pi's other docs (sessions, models, settings, RPC, themes for Pi's terminal) are in {docs}.

Check your work before you report:
- TypeScript: {bun} build <file> --target=bun --no-bundle --outfile <a temp file>, and fix every error.
- JSON: parse it (read it back, or {bun} -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <file>).
Then tell the user what you made, where it is, and that it loads after **Restart Sage** (Settings → Pi). A new theme then appears in Settings → Theme.

Stay inside {home}: never change study/ (lessons, memory) or any other file unless the user asks. Ask before you install a package or run a network command.`);

/** /build: switch the next replies to the builder prompt. */
export function builderPrompt(vars: Record<string, string>) {
  return BUILDER(vars.study!).replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

export function builderFeatures(home: string) {
  return (api: ExtensionAPI) => {
    api.on("session_start", () => { builder.on = false; });
    api.registerCommand("build", { description: "Build an extension, skill, prompt template or app theme with Sage (no teaching). /build off to teach again", handler: async (args, ctx) => {
      if (args.trim() === "off") { builder.on = false; ctx.ui.notify("Back to teaching.", "info"); return; }
      builder.on = true;
      mkdirSync(themesDir(home), { recursive: true });
      ctx.ui.notify("Builder mode: Sage builds extensions, skills, prompt templates and themes. /build off to teach again.", "info");
      if (args.trim()) api.sendUserMessage(args.trim()); // the learner's own words
      else hostAction(api, ctx, "Builder mode", "The learner wants to build something for Sage. Ask them what, briefly, with a few ideas: a tool, a slash command, a skill, or an app theme.");
    } });
  };
}
