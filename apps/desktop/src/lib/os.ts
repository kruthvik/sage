// OS work: open files/folders/URLs, pick files, run `sage update` / `sage pi …`. Browser dev degrades to a toast.
import { isTauri } from "./pi.ts";
import { store } from "./store.svelte.ts";

export async function openPath(path: string) {
  if (!isTauri()) return store.toast(`Open: ${path}`);
  const { openPath } = await import("@tauri-apps/plugin-opener");
  await store.run(openPath(path));
}
export async function openUrl(url: string) {
  if (!/^https?:/.test(url)) return;
  if (!isTauri()) return void window.open(url, "_blank", "noopener");
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await store.run(openUrl(url));
}
export async function pickFiles(defaultPath?: string): Promise<string[]> {
  if (!isTauri()) { const p = prompt("File path (absolute)"); return p ? [p] : []; }
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ multiple: true, ...(defaultPath ? { defaultPath } : {}) });
  return Array.isArray(r) ? r : r ? [r] : [];
}
/** Runs `sage update` or `sage pi <args>` through the shell. */
export async function sageCli(args: string[]): Promise<{ ok: boolean; output: string } | undefined> {
  if (!isTauri()) { store.toast(`Run in a terminal: sage ${args.join(" ")}`); return undefined; }
  const { invoke } = await import("@tauri-apps/api/core");
  return store.run(invoke<{ ok: boolean; output: string }>("sage_cli", { args }));
}

export const toBase64 = (f: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] ?? "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(f);
});
