// The browser pane: tabs for Sage's activities, visuals and web pages, beside the chat. Sage opens a tab through the
// "sage-browser" widget (apps/sage/lesson.ts `show`); the learner can also type an address or a search.
import { isTauri } from "./pi.ts";

export interface Tab { id: number; title: string; url: string; src: string; file?: string; rev: number }

/** Local files: Tauri's asset protocol; browser dev: the Vite /__file route (limited to the Sage folder). */
async function fileSrc(file: string) {
  if (!isTauri()) return `/__file?p=${encodeURIComponent(file)}`;
  const { convertFileSrc } = await import("@tauri-apps/api/core");
  return convertFileSrc(file);
}

/** Address bar text → URL: a URL as typed, a bare domain with https, anything else a web search. */
export function toUrl(input: string) {
  const s = input.trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) return `https://${s}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(s)}`;
}

/** Pages kept loaded: each is its own browser process (30-150 MB). Older tabs reload when opened again. */
export const LIVE_TABS = 2;

class Browser {
  tabs = $state<Tab[]>([]);
  #active = $state<number | "lesson">("lesson");
  /** Tab ids, most recently shown first; only these keep their page loaded. */
  live = $state<number[]>([]);
  visible = $state(true);
  private n = 0;

  get active() { return this.#active; }
  set active(v: number | "lesson") {
    this.#active = v;
    if (typeof v === "number") this.live = [v, ...this.live.filter(x => x !== v)].slice(0, LIVE_TABS);
  }

  get current() { return this.tabs.find(t => t.id === this.active); }

  async open(page: { title?: string; file?: string; url?: string }) {
    const src = page.file ? await fileSrc(page.file) : page.url ? toUrl(page.url) : "";
    if (!src) return;
    // Sage re-showing the same file (a rebuilt visual) reloads its tab instead of adding another.
    const same = page.file ? this.tabs.find(t => t.file === page.file) : undefined;
    if (same) { same.rev++; this.active = same.id; this.visible = true; return; }
    const tab: Tab = { id: ++this.n, title: page.title || page.url || "Page", url: page.url ?? page.file ?? "", src, file: page.file, rev: 0 };
    this.tabs.push(tab);
    this.active = tab.id; this.visible = true;
  }
  navigate(tab: Tab, input: string) { tab.url = tab.src = toUrl(input); tab.title = tab.url; tab.file = undefined; tab.rev++; }
  close(id: number) {
    const i = this.tabs.findIndex(t => t.id === id);
    this.tabs.splice(i, 1);
    this.live = this.live.filter(x => x !== id);
    if (this.active === id) this.active = this.tabs[Math.max(0, i - 1)]?.id ?? "lesson";
  }
  /** Sites that refuse to be framed open in their own native window (no app permissions). */
  async popOut(tab: Tab) {
    if (!isTauri()) return void window.open(tab.src, "_blank", "noopener");
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    new WebviewWindow(`page-${Date.now()}`, { url: tab.src, title: tab.title, width: 1100, height: 800 });
  }
}

export const browser = new Browser();
