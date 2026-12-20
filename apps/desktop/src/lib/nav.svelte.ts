// Back and forward through the places you went, like a browser: sessions, Settings and side-pane tabs. Mouse back and
// forward buttons, Alt+←/→ (Ctrl+←/→ outside text boxes), the keyboard's Back/Forward keys and a two-finger sideways
// swipe on the touchpad all move through it. Web pages in the side pane keep their own history (WebView2 handles it).
import { untrack } from "svelte";
import { store } from "./store.svelte.ts";
import { browser } from "./browser.svelte.ts";

export interface Place { session: string; view: "chat" | "settings"; tab: number | "lesson" }
const same = (a: Place, b: Place) => a.session === b.session && a.view === b.view && a.tab === b.tab;

/** A browser-style history: visiting a new place drops the places ahead of you. */
export class History<T> {
  list = $state<T[]>([]);
  at = $state(-1);
  constructor(private eq: (a: T, b: T) => boolean, private max = 100) {}
  get canBack() { return this.at > 0; }
  get canForward() { return this.at < this.list.length - 1; }
  visit(p: T) {
    if (this.at >= 0 && this.eq(this.list[this.at]!, p)) return;
    this.list = [...this.list.slice(0, this.at + 1), p].slice(-this.max);
    this.at = this.list.length - 1;
  }
  back() { return this.canBack ? this.list[--this.at] : undefined; }
  forward() { return this.canForward ? this.list[++this.at] : undefined; }
}

const SWIPE = 140; // px of sideways touchpad travel that counts as a swipe
const editable = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])");
/** Something under the pointer can still scroll sideways in this direction: the swipe is that scroll, not navigation. */
function scrollsX(t: EventTarget | null, dx: number) {
  for (let el = t instanceof Element ? t : null; el; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
    if (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
  }
  return false;
}

class Nav {
  h = new History<Place>(same);
  /** The swipe in progress, for the arrow at the window edge: direction and progress (1 = it will go). */
  swipe = $state<{ dir: -1 | 1; p: number } | null>(null);
  private going = false;
  private acc = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;

  track() {
    $effect.root(() => {
      $effect(() => {
        const p: Place = { session: String(store.state.sessionFile ?? ""), view: store.view, tab: browser.active };
        if (p.session && store.loaded && !this.going) untrack(() => this.h.visit(p));
      });
    });
  }
  async go(d: -1 | 1) {
    if (this.going || store.opening !== null) return;
    const p = d < 0 ? this.h.back() : this.h.forward();
    if (!p) return;
    this.going = true;
    try {
      if (p.session !== store.state.sessionFile && !await store.openSession(p.session)) {
        if (d < 0) this.h.forward(); else this.h.back();
        return;
      }
      browser.active = p.tab === "lesson" || browser.tabs.some(t => t.id === p.tab) ? p.tab : "lesson"; // a closed tab: its pane
      if (p.tab !== "lesson") browser.visible = true;
      store.view = p.view;
    } finally { this.going = false; }
  }

  key(e: KeyboardEvent) {
    let d: -1 | 1;
    if (e.key === "BrowserBack" || e.key === "ArrowLeft") d = -1;
    else if (e.key === "BrowserForward" || e.key === "ArrowRight") d = 1;
    else return false;
    const arrow = e.key.startsWith("Arrow");
    if (arrow && !(e.altKey && !e.ctrlKey && !e.shiftKey) && !(e.ctrlKey && !e.altKey && !e.shiftKey && !editable(e.target))) return false;
    e.preventDefault(); void this.go(d);
    return true;
  }
  /** Mouse buttons 4 and 5 (back, forward). */
  mouse(e: MouseEvent) {
    if (e.button !== 3 && e.button !== 4) return;
    e.preventDefault();
    if (e.type === "mouseup") void this.go(e.button === 3 ? -1 : 1);
  }
  /** A two-finger sideways swipe: right goes back, left goes forward. */
  wheel(e: WheelEvent) {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey || scrollsX(e.target, e.deltaX)) return;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { // fingers lifted: go if the swipe went far enough (swiping back cancels it)
      if (this.swipe?.p === 1) void this.go(this.swipe.dir);
      this.acc = 0; this.swipe = null;
    }, 200);
    this.acc += e.deltaX;
    const dir = this.acc < 0 ? -1 : 1;
    if (!(dir < 0 ? this.h.canBack : this.h.canForward)) { this.swipe = null; return; }
    this.swipe = { dir, p: Math.min(Math.abs(this.acc) / SWIPE, 1) };
  }
}

export const nav = new Nav();
