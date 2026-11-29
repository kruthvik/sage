// The window has no system title bar (tauri.conf.json "decorations": false), so the app draws its own (TitleBar.svelte):
// drag to move, double-click to maximize, and buttons for minimize, maximize/restore, full screen and close.
import { isTauri } from "./pi.ts";

const w = async () => (await import("@tauri-apps/api/window")).getCurrentWindow();

class Win {
  full = $state(false);
  max = $state(false);
  private watching = false;

  /** Follow the window's real state: Win+Up, Snap and a drag to the top edge change it too. */
  async watch() {
    if (!isTauri() || this.watching) return;
    this.watching = true;
    const win = await w();
    const sync = async () => { if (this.switching) return; this.full = await win.isFullscreen(); this.max = await win.isMaximized(); };
    await sync();
    await win.onResized(() => void sync());
  }
  async minimize() { await (await w()).minimize(); }
  async toggleMax() { const win = await w(); if (!(await win.isFullscreen())) await win.toggleMaximize(); }
  private wasMax = false;
  private switching = false;
  /** Windowed full screen: the window covers the screen, with no drag. Reads the real state (not this.full, which a
   *  resize event can reset mid-change), and leaves "maximized" first: Windows does not cover the screen from it. */
  async toggleFull() {
    if (this.switching) return;
    this.switching = true;
    try {
      const win = await w(), on = !(await win.isFullscreen());
      if (on) { this.wasMax = await win.isMaximized(); if (this.wasMax) await win.unmaximize(); }
      await win.setFullscreen(on);
      if (!on && this.wasMax) await win.maximize();
      this.full = await win.isFullscreen(); this.max = await win.isMaximized();
    } finally { this.switching = false; }
  }
  async close() { await (await w()).close(); }
}

export const win = new Win();
