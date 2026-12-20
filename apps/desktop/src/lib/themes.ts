// Themes = a full token set (see styles/tokens.css) plus an optional font. The default, Sage obsidian ("warm-paper" ids,
// kept so saved choices still load), follows the system light/dark setting; every other theme sets all tokens. Meaning never rests on colour alone: components pair it with text.
import { syncAppIcon } from "./appIcon.ts";

export interface Theme { id: string; label: string; mode?: "light" | "dark"; tokens?: Record<string, string>; font?: string }

type Palette = { paper: string; surface: string; ink: string; muted: string; line: string; accent: string; onAccent: string; hover: string; soft: string; block: string; blockSoft: string; prec: string; precSoft: string };
const t = (p: Palette): Record<string, string> => ({
  "--paper": p.paper, "--surface": p.surface, "--ink": p.ink, "--muted": p.muted, "--line": p.line,
  "--accent": p.accent, "--on-accent": p.onAccent, "--accent-hover": p.hover, "--accent-soft": p.soft,
  "--block": p.block, "--block-soft": p.blockSoft, "--prec": p.prec, "--prec-soft": p.precSoft, "--polish": p.muted, "--polish-soft": p.soft,
});

export const THEMES: Theme[] = [
  { id: "warm-paper", label: "Sage (follows system)" },
  { id: "warm-paper-light", label: "Sage, light", mode: "light" },
  { id: "warm-paper-dark", label: "Sage, obsidian", mode: "dark" },
  { id: "sage-green", label: "Sage green", mode: "light", tokens: { ...t({ paper: "#f6f3ed", surface: "#fffdf8", ink: "#262923", muted: "#62675d", line: "#dcd7cb", accent: "#355e48", onAccent: "#ffffff", hover: "#2a4c3a", soft: "#e1ebe2", block: "#a33a2a", blockSoft: "#f7e3de", prec: "#8a6312", precSoft: "#f5ecd7" }), "--side": "#eee9df", "--bubble": "#e4ebe3", "--reading": '"Sitka Text", Charter, Georgia, serif' } },
  { id: "sepia", label: "Sepia", mode: "light", font: 'Georgia, "Iowan Old Style", serif', tokens: t({ paper: "#f3ead8", surface: "#fbf5e9", ink: "#3b2f22", muted: "#6a5a46", line: "#ddcfb6", accent: "#8a4b1f", onAccent: "#fbf5e9", hover: "#6f3c18", soft: "#efe0c8", block: "#9b2f22", blockSoft: "#f3d9d2", prec: "#7a5a12", precSoft: "#efe1bf" }) },
  { id: "snow", label: "Snow (clean light)", mode: "light", tokens: t({ paper: "#f7f8fa", surface: "#ffffff", ink: "#1d2330", muted: "#5d6677", line: "#dfe3ea", accent: "#2f5bd3", onAccent: "#ffffff", hover: "#2549ad", soft: "#e6edfc", block: "#b4232c", blockSoft: "#fbe4e5", prec: "#8a5a00", precSoft: "#fbefd5" }) },
  { id: "solarized-light", label: "Solarized light", mode: "light", tokens: t({ paper: "#fdf6e3", surface: "#fffbee", ink: "#073642", muted: "#586e75", line: "#e4dcc3", accent: "#1a6fa8", onAccent: "#fdf6e3", hover: "#155a8a", soft: "#e3eef3", block: "#b3201f", blockSoft: "#f8e1d6", prec: "#7a5c00", precSoft: "#f4ead0" }) },
  { id: "lavender", label: "Lavender", mode: "light", tokens: t({ paper: "#f5f3fa", surface: "#fcfbff", ink: "#29243a", muted: "#666079", line: "#ddd8ea", accent: "#6b4fbb", onAccent: "#ffffff", hover: "#58409d", soft: "#ebe5f8", block: "#a8324a", blockSoft: "#f6e0e5", prec: "#8a5d00", precSoft: "#f5ead2" }) },
  { id: "forest", label: "Forest", mode: "dark", tokens: t({ paper: "#141c17", surface: "#1c2620", ink: "#e3ecdf", muted: "#9fb2a1", line: "#33443a", accent: "#7fcf95", onAccent: "#10261a", hover: "#9fe0b1", soft: "#24392b", block: "#f19a8b", blockSoft: "#41261f", prec: "#e4c56c", precSoft: "#3a3420" }) },
  { id: "midnight", label: "Midnight", mode: "dark", tokens: t({ paper: "#0f1420", surface: "#171e2e", ink: "#e4e9f4", muted: "#9aa6bf", line: "#2b3550", accent: "#8ab4ff", onAccent: "#0f1a33", hover: "#a9c7ff", soft: "#1f2b47", block: "#ff9a9a", blockSoft: "#3d2229", prec: "#f1cd78", precSoft: "#3a321f" }) },
  { id: "graphite", label: "Graphite", mode: "dark", tokens: t({ paper: "#18181a", surface: "#222225", ink: "#ececee", muted: "#a2a2aa", line: "#3a3a40", accent: "#d6d6dc", onAccent: "#18181a", hover: "#ffffff", soft: "#2e2e33", block: "#f29b8f", blockSoft: "#3e2723", prec: "#e7c873", precSoft: "#39331f" }) },
  { id: "nord", label: "Nord", mode: "dark", tokens: t({ paper: "#2e3440", surface: "#3b4252", ink: "#eceff4", muted: "#b5bfcf", line: "#4c566a", accent: "#88c0d0", onAccent: "#2e3440", hover: "#a3d3e0", soft: "#434c5e", block: "#e2949b", blockSoft: "#4a3a42", prec: "#ebcb8b", precSoft: "#4a4536" }) },
  { id: "solarized-dark", label: "Solarized dark", mode: "dark", tokens: t({ paper: "#002b36", surface: "#073642", ink: "#eee8d5", muted: "#93a1a1", line: "#1d4a55", accent: "#2aa198", onAccent: "#002b36", hover: "#3cc0b5", soft: "#0d3e4a", block: "#f27d6f", blockSoft: "#3b2a2a", prec: "#d9b13b", precSoft: "#2f3a2a" }) },
  { id: "rose", label: "Rosé night", mode: "dark", tokens: t({ paper: "#191724", surface: "#1f1d2e", ink: "#e0def4", muted: "#a8a4c0", line: "#393552", accent: "#ebbcba", onAccent: "#191724", hover: "#f4d2d0", soft: "#2a273f", block: "#eb6f92", blockSoft: "#3a2333", prec: "#f6c177", precSoft: "#3a3226" }) },
  { id: "high-contrast", label: "High contrast, light", mode: "light", tokens: t({ paper: "#ffffff", surface: "#ffffff", ink: "#000000", muted: "#262626", line: "#000000", accent: "#00442a", onAccent: "#ffffff", hover: "#002e1c", soft: "#d8eadf", block: "#8b0000", blockSoft: "#ffe0e0", prec: "#5c3d00", precSoft: "#fff0cc" }) },
  { id: "high-contrast-dark", label: "High contrast, dark", mode: "dark", tokens: t({ paper: "#000000", surface: "#0a0a0a", ink: "#ffffff", muted: "#e0e0e0", line: "#ffffff", accent: "#7dffb5", onAccent: "#000000", hover: "#b3ffd4", soft: "#0f2d1e", block: "#ff8a8a", blockSoft: "#330000", prec: "#ffd666", precSoft: "#332600" }) },
];
const extra: Theme[] = [];
/** Add a theme (built-in ids are kept); a theme with the same id replaces the older copy, so an edited theme file wins. */
export const registerTheme = (theme: Theme) => {
  if (THEMES.some(x => x.id === theme.id)) return;
  const i = extra.findIndex(x => x.id === theme.id);
  if (i >= 0) extra[i] = theme; else extra.push(theme);
};
export const allThemes = () => THEMES.concat(extra);

/** WCAG contrast ratio of two #rrggbb colours (1 to 21). */
export function contrast(a: string, b: string) {
  const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map(c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((t, c, i) => t + c * [0.2126, 0.7152, 0.0722][i]!, 0); };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Layout and text preferences as CSS variables on <body> (applyTheme resets <html>'s inline style). */
export function applyLayout(p: { chatWidth: string; textSize: number; lineHeight: string; font: string; replyFont: string; accent: string }) {
  const s = document.body.style;
  s.setProperty("--chat-width", { narrow: "40rem", normal: "48rem", wide: "62rem", full: "100%" }[p.chatWidth] ?? "48rem");
  s.setProperty("--text-size", `${p.textSize}px`);
  s.setProperty("--lh", { compact: "1.45", normal: "1.6", relaxed: "1.8" }[p.lineHeight] ?? "1.6");
  const fonts: Record<string, string> = { sans: 'system-ui, "Segoe UI", sans-serif', serif: '"Sitka Text", Charter, Georgia, "Times New Roman", serif', mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace' };
  for (const [k, v] of [["--font", fonts[p.font]], ["--reading", fonts[p.replyFont]]] as const) if (v) s.setProperty(k, v); else s.removeProperty(k);
  // Your own accent colour on top of any theme: hover and soft tints mix from it, button text picks black or white.
  const a = /^#[0-9a-f]{6}$/i.test(p.accent) ? p.accent : "";
  if (a) {
    const n = parseInt(a.slice(1), 16), light = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 160;
    s.setProperty("--accent", a); s.setProperty("--on-accent", light ? "#111111" : "#ffffff");
    s.setProperty("--primary", "var(--accent)"); s.setProperty("--on-primary", "var(--on-accent)");
    s.setProperty("--accent-hover", `color-mix(in srgb, ${a} 82%, ${light ? "white" : "black"})`);
    s.setProperty("--accent-soft", `color-mix(in srgb, ${a} 16%, var(--paper))`);
  } else for (const k of ["--accent", "--on-accent", "--accent-hover", "--accent-soft", "--primary", "--on-primary"]) s.removeProperty(k);
  syncAppIcon();
}

export function applyTheme(id: string) {
  const theme = allThemes().find(x => x.id === id) ?? THEMES[0]!, root = document.documentElement;
  if (theme.mode) root.dataset.mode = theme.mode; else delete root.dataset.mode;
  root.removeAttribute("style");
  for (const [k, v] of Object.entries(theme.tokens ?? {})) if (/^--[\w-]+$/.test(k)) root.style.setProperty(k, v);
  if (theme.mode) root.style.colorScheme = theme.mode; // native parts (dropdown lists, scrollbars) follow the theme, not the system
  // Other themes: sidebar = paper, user bubble = accent-soft, reading text = their own font (only the default reads in
  // serif), primary buttons and highlights in their own accent colours, soft shadows, no paper grain.
  const own = [["--side", "var(--surface)"], ["--raised", "color-mix(in srgb, var(--ink) 5%, var(--surface))"], ["--bubble", "var(--accent-soft)"], ["--reading", "var(--font)"], ["--primary", "var(--accent)"], ["--on-primary", "var(--on-accent)"],
    ["--sun", "var(--prec)"], ["--lift", "0 10px 28px #0003"], ["--grain", "none"]] as const;
  if (theme.tokens) for (const [k, v] of own) if (!theme.tokens[k]) root.style.setProperty(k, v);
  if (theme.font) root.style.setProperty("--font", theme.font);
  syncAppIcon();
}

/** Any CSS colour (a hex, var(), color-mix()) as #rrggbb, read back from the browser. */
function hex(v: string) {
  const el = document.createElement("i");
  el.style.color = v; document.body.append(el);
  const c = getComputedStyle(el).color; el.remove();
  const n = (c.match(/[\d.]+/g) ?? []).map(Number), unit = c.startsWith("color(") ? 255 : 1; // color(srgb 0-1 …) from color-mix
  return "#" + n.slice(0, 3).map(x => Math.round(x * unit).toString(16).padStart(2, "0")).join("");
}
/** A theme's colours for a generated page, in apps/sage/page-kit.ts THEMES order: page, sheet, ink, muted, line, accent,
 *  accent tint, second accent. No theme: the one on screen now (the Generate box's "App theme"). */
export function pagePalette(theme?: Theme) {
  const css = getComputedStyle(document.documentElement);
  const get = (k: string) => (theme ? theme.tokens?.[k] : css.getPropertyValue(k).trim()) ?? "";
  const paper = get("--paper"), surface = get("--surface") || paper, accent = get("--accent");
  const colors = [paper, surface, get("--ink"), get("--muted"), get("--line"), accent, get("--accent-soft") || `color-mix(in srgb, ${accent} 16%, ${surface})`, get("--block") || accent].map(hex);
  return { colors, dark: contrast(colors[0]!, "#ffffff") > contrast(colors[0]!, "#000000") };
}

/** The app's colours and fonts for a Sage page in a frame that asks for them ({sage: "theme?"}): activity pages
 *  (apps/sage/lesson.ts SUBMIT_HELPER) and generated study pages (apps/sage/page-kit.ts THEMED). */
export function pageTheme() {
  const css = getComputedStyle(document.documentElement);
  const vars = Object.fromEntries(["--paper", "--surface", "--ink", "--muted", "--line", "--accent", "--accent-soft", "--primary", "--on-primary", "--font", "--display", "--mono"].map(k => [k, css.getPropertyValue(k).trim()]).filter(([, v]) => v));
  return { sage: "theme", vars, dark: matchMedia("(prefers-color-scheme: dark)").matches && document.documentElement.dataset.theme !== "light" };
}
