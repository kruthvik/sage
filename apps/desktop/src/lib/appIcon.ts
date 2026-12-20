// The window and taskbar icon in the theme's colours, the same mark as the sidebar logo (Logo.svelte). The icon file
// that ships with the app stays as it is (installer, Start menu); this repaints the running window's icon.
import { isTauri } from "./pi.ts";

const LEAF = "M256 104c-86 40-132 112-132 196 0 50 26 92 68 108 10-78 42-144 96-196-44 58-66 122-70 200 14 4 24 4 38 4 96 0 152-88 128-196-12-54-56-96-128-116z";
let last = "", pending = 0;

/** Call after the theme or the accent colour changes. */
export function syncAppIcon() {
  if (!isTauri()) return;
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => void paint());
}

async function paint() {
  const css = getComputedStyle(document.body), bg = css.getPropertyValue("--accent").trim() || "#38bdf8", fg = css.getPropertyValue("--on-accent").trim() || "#ffffff";
  if (`${bg}|${fg}` === last) return;
  last = `${bg}|${fg}`;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!; g.scale(.5, .5);
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, 512, 512, 72); g.fill();
  g.fillStyle = fg; g.beginPath(); g.arc(388, 124, 62, 0, Math.PI * 2); g.fill(); g.fill(new Path2D(LEAF));
  const png = await new Promise<Blob | null>(r => c.toBlob(r, "image/png"));
  if (!png) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setIcon(new Uint8Array(await png.arrayBuffer())).catch(() => { last = ""; });
}
