// The browser pane: tabs for Sage's activities, visuals and web pages, beside the chat. Sage opens a tab through the
// "sage-browser" widget (apps/sage/lesson.ts `show`); the learner can also type an address or a search.
import { isTauri } from "./pi.ts";
import { articleMarkdown, parseArticle, type Article } from "./reader.ts";
// The store imports this module, so it is loaded when first used.
const appStore = () => import("./store.svelte.ts").then(m => m.store);

export interface Tab { id: number; title: string; url: string; src: string; file?: string; activityId?: string; rev: number; native?: string; canGoBack?: boolean; canGoForward?: boolean; load?: "loading" | "ready" | "failed"; requestedUrl?: string; popupUrl?: string; trail?: string[]; at?: number; reader?: Article; page?: number; zoom?: number }
type SavedTab = Pick<Tab, "title" | "url" | "file" | "page" | "zoom" | "trail" | "at" | "activityId">;
export interface NativePageState { label: string; url: string; title: string; canGoBack: boolean; canGoForward: boolean }
export interface NativePageLoad { label: string; status: "loading" | "ready" | "failed" | "popup"; url?: string }
export type NativeAction = { type: "create"; x: number; y: number; width: number; height: number } | { type: "attach" | "navigate"; url: string } | { type: "back" | "forward" | "reload" | "html" | "selection" } | { type: "find"; query: string; back: boolean } | { type: "zoom"; scale: number };
/** "html" and "selection" answer with the page's HTML and the selected text, "find" with "true" when it found a match;
 *  every other action answers null. */
export async function controlSource(label: string, action: NativeAction) {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("source_reader", { label, action });
}

/**
 * Keep the tab's own trail of pages. A webview that is unloaded (see LIVE_TABS) loses its history; the trail survives,
 * so Back and Forward still work after the tab loads again. A page seen one step back or forward moves along the trail;
 * any other page starts a new branch.
 */
export function visit(tab: Tab, url: string, replace = false) {
  const trail = tab.trail ??= [], at = tab.at ?? -1;
  if (trail[at] === url) return;
  tab.reader = undefined;
  if (replace && at === 0 && trail.length === 1) { trail[0] = url; return; } // the first page redirected: still the first page
  if (at > 0 && trail[at - 1] === url) tab.at = at - 1;
  else if (trail[at + 1] === url) tab.at = at + 1;
  else { trail.splice(at + 1, trail.length, url); tab.at = trail.length - 1; }
}
export const canBack = (t: Tab) => !!t.canGoBack || (t.at ?? 0) > 0;
export const canForward = (t: Tab) => !!t.canGoForward || (t.at ?? 0) < (t.trail?.length ?? 0) - 1;

/** Local files: Tauri's asset protocol; browser dev: the Vite /__file route (limited to the Sage folder). */
export async function fileSrc(file: string) {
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

/** The pages the learner visited, newest first, for the whole app; bookmarks belong to a session (Browser.useSession).
 *  Kept on this computer only (localStorage). */
export interface Place { url: string; title: string; at: number }
const PLACES = "sage-browser-places", HISTORY_MAX = 300, PAGES = "sage-pages:", LEGACY_DONE = "sage-bookmarks-per-session";
function loadPlaces(): { bookmarks: Place[]; history: Place[] } {
  try { const p = JSON.parse(localStorage.getItem(PLACES) ?? ""); if (Array.isArray(p?.bookmarks) && Array.isArray(p?.history)) return p; } catch { /* first run or cleared */ }
  return { bookmarks: [], history: [] };
}
export const places = $state(typeof localStorage === "undefined" ? { bookmarks: [] as Place[], history: [] as Place[] } : loadPlaces());
// Bookmarks from before they were per session (2026-12-14) go to the first session opened, once; until then they stay saved.
let legacy: Place[] | undefined = places.bookmarks.length && typeof localStorage !== "undefined" && !localStorage.getItem(LEGACY_DONE) ? [...places.bookmarks] : undefined;
const savePlaces = () => {
  try { localStorage.setItem(PLACES, JSON.stringify({ history: places.history, bookmarks: legacy ?? [] })); browser.save(); } catch { /* storage full: keep working without it */ }
};
/** A page seen: to the top of the history, once. */
export function remember(url: string, title: string) {
  places.history = [{ url, title, at: Date.now() }, ...places.history.filter(p => p.url !== url)].slice(0, HISTORY_MAX);
  savePlaces();
}
export const bookmarked = (url: string) => places.bookmarks.some(b => b.url === url);
export function toggleBookmark(url: string, title: string) {
  places.bookmarks = bookmarked(url) ? places.bookmarks.filter(b => b.url !== url) : [{ url, title, at: Date.now() }, ...places.bookmarks];
  savePlaces();
}
export function clearHistory() { places.history = []; savePlaces(); }
/** Zoom steps, as in a desktop browser. */
export const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

/** Pages kept loaded: each is its own browser process (30-150 MB). Older tabs reload when opened again. */
export const LIVE_TABS = 2;

class Browser {
  tabs = $state<Tab[]>([]);
  #active = $state<number | "lesson">("lesson");
  /** Tab ids, most recently shown first; only these keep their page loaded. */
  live = $state<number[]>([]);
  visible = $state(true);
  /** The pane's own view when no tab is shown. */
  section = $state<"plan" | "sources" | "resources" | "chat" | "browser">("plan");
  expanded = $state(false);
  private n = 0;
  /** The open session (its file): its tabs and bookmarks are saved under it. "" = not saved. */
  private session = "";
  private switches = 0;

  get active() { return this.#active; }
  set active(v: number | "lesson") {
    this.#active = v;
    if (v === "lesson") this.expanded = false;
    if (typeof v === "number") this.live = [v, ...this.live.filter(x => x !== v)].slice(0, LIVE_TABS);
    this.save();
  }

  get current() { return this.tabs.find(t => t.id === this.active); }
  /** Pages belong to a session (2026-12-14): a new session starts with none, and an earlier one reopens the tabs and
   *  bookmarks it had. Called when the app opens or switches a session (store.svelte.ts loadOnce). */
  async useSession(key: string) {
    if (key === this.session) return;
    this.save();
    let saved: { tabs?: SavedTab[]; active?: number; bookmarks?: Place[] } = {};
    try { saved = JSON.parse(localStorage.getItem(PAGES + key) ?? "{}") ?? {}; } catch { /* none or unreadable: start empty */ }
    if (legacy && key) { saved.bookmarks = [...(saved.bookmarks ?? []), ...legacy.filter(b => !saved.bookmarks?.some(x => x.url === b.url))]; legacy = undefined; localStorage.setItem(LEGACY_DONE, "1"); }
    this.session = ""; const ticket = ++this.switches;
    this.tabs = []; this.live = []; this.active = "lesson"; this.expanded = false;
    places.bookmarks = Array.isArray(saved.bookmarks) ? saved.bookmarks : [];
    const tabs = await Promise.all((Array.isArray(saved.tabs) ? saved.tabs : []).filter(t => t?.url || t?.file).map(async (t): Promise<Tab> =>
      ({ id: ++this.n, title: t.title || t.url, url: t.url, file: t.file, page: t.page, zoom: t.zoom, trail: t.trail, at: t.at, activityId: t.activityId, rev: 0, src: t.file ? await fileSrc(t.file) : t.url })));
    if (ticket !== this.switches) return; // another session was opened meanwhile
    this.session = key;
    this.tabs = tabs;
    const shown = tabs[saved.active ?? -1];
    if (shown) this.active = shown.id;
    this.save();
  }
  /** Save the open session's tabs and bookmarks. Called after every change to them. */
  save() {
    if (!this.session || typeof localStorage === "undefined") return;
    const tabs: SavedTab[] = this.tabs.map(t => ({ title: t.title, url: t.url, file: t.file, page: t.page, zoom: t.zoom, trail: t.trail, at: t.at, activityId: t.activityId }));
    try { localStorage.setItem(PAGES + this.session, JSON.stringify({ tabs, active: this.tabs.findIndex(t => t.id === this.active), bookmarks: places.bookmarks })); } catch { /* storage full */ }
  }
  /** Show the side chat (SideChat.svelte) in the pane. */
  showSideChat() { this.active = "lesson"; this.section = "chat"; this.visible = true; }

  async open(page: { title?: string; file?: string; url?: string; activityId?: string; page?: number }) {
    if (!page.file && !page.url) return;
    const src = page.file ? await fileSrc(page.file) : toUrl(page.url!);
    // Sage re-showing the same file (a rebuilt visual) reloads its tab instead of adding another; a source asked at a
    // page goes to that page.
    const same = page.file ? this.tabs.find(t => t.file === page.file) : undefined;
    if (same) { if (page.page) same.page = page.page; else same.rev++; same.activityId = page.activityId; this.active = same.id; this.visible = true; this.save(); return; }
    const tab: Tab = { id: ++this.n, title: page.title || page.url || "Page", url: page.url ?? page.file ?? "", src, file: page.file, activityId: page.activityId, rev: 0, page: page.page };
    if (!page.file) visit(tab, src);
    this.tabs.push(tab);
    this.active = tab.id; this.visible = true;
    this.save();
  }
  async navigate(tab: Tab, input: string) {
    const url = toUrl(input);
    if (tab.native) return controlSource(tab.native, { type: "navigate", url });
    tab.url = tab.src = url; tab.title = url; tab.file = undefined; tab.activityId = undefined; tab.rev++;
    visit(tab, url); this.save();
  }
  async control(tab: Tab, type: "back" | "forward" | "reload") {
    // The page has no history of its own (its webview was unloaded): go to the neighbor on the tab's trail.
    const next = type === "back" ? tab.trail?.[(tab.at ?? 0) - 1] : type === "forward" ? tab.trail?.[(tab.at ?? 0) + 1] : undefined;
    if (next && !(type === "back" ? tab.canGoBack : tab.canGoForward)) return this.navigate(tab, next);
    if (tab.native) {
      if (type === "reload" && tab.load === "failed" && tab.requestedUrl) {
        return controlSource(tab.native, { type: "navigate", url: tab.requestedUrl });
      }
      await controlSource(tab.native, { type });
    }
    else if (type === "reload") tab.rev++;
  }
  nativeState(state: NativePageState) {
    const tab = this.tabs.find(t => t.native === state.label);
    if (!tab || !/^https?:\/\//i.test(state.url)) return;
    tab.url = tab.src = state.url;
    tab.title = state.title || state.url;
    tab.canGoBack = state.canGoBack;
    tab.canGoForward = state.canGoForward;
    visit(tab, state.url, !state.canGoBack);
    if (state.title) remember(state.url, state.title); else this.save();
  }
  /** Find text in a web page; false when there is no (further) match. */
  async find(tab: Tab, query: string, back = false) {
    if (!tab.native || !query) return false;
    return (await controlSource(tab.native, { type: "find", query, back })) === "true";
  }
  /** One zoom step in (1) or out (-1), or back to 100% (0). A page loaded again keeps its tab's zoom. */
  async zoom(tab: Tab, step: -1 | 0 | 1) {
    const at = ZOOMS.indexOf(tab.zoom ?? 1);
    tab.zoom = step === 0 ? 1 : ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (at < 0 ? ZOOMS.indexOf(1) : at) + step))]!;
    this.save();
    if (tab.native) await controlSource(tab.native, { type: "zoom", scale: tab.zoom });
  }
  nativeLoad(event: NativePageLoad) {
    const tab = this.tabs.find(t => t.native === event.label);
    if (!tab) return;
    const url = /^https?:\/\//i.test(event.url ?? "") ? event.url : undefined;
    if (event.status === "popup") { tab.popupUrl = url; return; }
    tab.load = event.status;
    if (event.status === "loading") { tab.requestedUrl = url; tab.popupUrl = undefined; }
  }
  /** The page's article for reader view; toggles it off when it is on. */
  async toggleReader(tab: Tab) {
    if (tab.reader) { tab.reader = undefined; return; }
    const article = await this.article(tab);
    if (article) tab.reader = article;
    else (await appStore()).toast("No article text found on this page.", "warning");
  }
  private async article(tab: Tab) {
    const html = tab.native ? await controlSource(tab.native, { type: "html" }) : null;
    return html ? parseArticle(html) : null;
  }
  /** Text the learner selected in the page (or in its reader view). */
  async selected(tab: Tab) {
    const text = tab.reader ? window.getSelection()?.toString() : tab.native ? await controlSource(tab.native, { type: "selection" }) : "";
    return (text ?? "").trim();
  }
  /** Put the selection in the message box as a quote; the learner types the question after it. */
  async quoteInChat(tab: Tab) {
    const text = (await this.selected(tab)).replace(/\s*\n\s*/g, " ").slice(0, 600);
    const store = await appStore();
    if (!text) return store.toast("Select some text on the page first.", "info");
    store.draft = `${store.draft}${store.draft ? " " : ""}"${text}" `;
  }
  /** Add the selection, or else the page's article, to the lesson's sources (the same /add-source path as a dropped file). */
  async addToSources(tab: Tab) {
    const picked = await this.selected(tab);
    const article = picked ? undefined : tab.reader ?? await this.article(tab);
    const title = tab.reader?.title ?? article?.title ?? tab.title;
    const text = picked ? `# ${title}\n\nSource: ${tab.url}\n\n${picked}\n` : article ? articleMarkdown(article, tab.url) : "";
    const store = await appStore();
    if (!text) return store.toast("Select some text, or open a page with an article.", "info");
    const { invoke } = await import("@tauri-apps/api/core");
    await store.addSources([await invoke<string>("save_page_text", { name: title, text })]);
  }
  close(id: number) {
    const i = this.tabs.findIndex(t => t.id === id);
    this.tabs.splice(i, 1);
    this.live = this.live.filter(x => x !== id);
    if (this.active === id) this.active = this.tabs[Math.max(0, i - 1)]?.id ?? "lesson";
    this.save();
  }
}

export const browser = new Browser();

/** Files the study panel can show itself (PDF, text, web pages, pictures); anything else opens in its own app. */
export const readsInApp = (path: string) => /\.(pdf|md|markdown|txt|html?|png|jpe?g|gif|webp|svg)$/i.test(path);
/** Preview a file: in the study panel when it can, else in its own app. Used for sources and chat attachments. */
export async function previewFile(path: string) {
  if (readsInApp(path)) { void browser.open({ title: path.split(/[\/]/).pop() ?? path, file: path }); return; }
  const { openPath } = await import("./os.ts"); // os.ts imports the store; a lazy import keeps this module free of it
  void openPath(path);
}
