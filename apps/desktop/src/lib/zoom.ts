// Page zoom for the whole app (Ctrl + / Ctrl − / Ctrl 0), kept between runs. The desktop app zooms its webview;
// browser dev uses CSS zoom.
import { isTauri } from "./pi.ts";
import { store } from "./store.svelte.ts";

const STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const KEY = "sage.zoom";
let level = (() => { try { const v = Number(localStorage.getItem(KEY)); return STEPS.includes(v) ? v : 1; } catch { return 1; } })();

async function apply(show: boolean) {
  try { localStorage.setItem(KEY, String(level)); } catch { /* not kept: fine */ }
  if (isTauri()) {
    const { getCurrentWebview } = await import("@tauri-apps/api/webview");
    await getCurrentWebview().setZoom(level);
  } else document.documentElement.style.setProperty("zoom", String(level));
  if (show) store.toast(`Zoom ${Math.round(level * 100)}%`);
}

/** The zoom now: CSS pixels × this = the window's logical pixels (native child webviews are placed in those). */
export const zoomLevel = () => level;
/** +1 zooms in one step, -1 out, 0 back to 100%. */
export function zoom(step: 1 | -1 | 0) {
  const i = STEPS.indexOf(level);
  level = step === 0 ? 1 : STEPS[Math.min(STEPS.length - 1, Math.max(0, i + step))]!;
  void apply(true).catch(() => undefined);
}
/** At start: the zoom the learner left the app at. */
export function restoreZoom() { if (level !== 1) void apply(false).catch(() => undefined); }
