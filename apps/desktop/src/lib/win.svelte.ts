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
    const sync = async () => { this.full = await win.isFullscreen(); this.max = await win.isMaximized(); };
    await sync();
    await win.onResized(() => void sync());
  }
  async minimize() { await (await w()).minimize(); }
  async toggleMax() { if (!this.full) await (await w()).toggleMaximize(); }
  /** Windowed full screen: the window covers the screen, with no drag. */
  async toggleFull() { const win = await w(); this.full = !this.full; await win.setFullscreen(this.full); }
  async close() { await (await w()).close(); }
}

export const win = new Win();
