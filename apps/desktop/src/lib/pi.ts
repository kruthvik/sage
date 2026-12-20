// Pi RPC client (pi-coding-agent docs/rpc.md). Sage runs as `sage --rpc`; this file only moves JSON lines.
// Tauri: Rust pipes stdio (`pi_send` command, `pi` event). Browser dev: the Vite plugin exposes /__pi (SSE + POST).

// Pi extension records have open, extension-defined fields. Validate at the consumer.
type ExtensionField = any;
export type Rec = Record<string, ExtensionField>;
export type Status = { state: "starting" } | { state: "ready"; notice?: string | null } | { state: "exited"; code?: number | null; log: string };

export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

interface Transport { send(line: string): Promise<void>; restart(): Promise<void> }

async function tauriTransport(onLine: (l: string) => void, onStatus: (s: Status) => void): Promise<Transport> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  await listen<string>("pi", e => onLine(e.payload));
  // The status read below can be older than a "sidecar" event that arrives first; a late "starting" would then
  // drop the requests already in flight, and the app would hang on "Starting". The newest event wins.
  let heard = false;
  await listen<Status>("sidecar", e => { heard = true; onStatus(e.payload); });
  const now = await invoke<Status>("sidecar_status");
  if (!heard) onStatus(now);
  return { send: line => invoke("pi_send", { line }), restart: () => invoke("sidecar_restart") };
}

async function devTransport(onLine: (l: string) => void, onStatus: (s: Status) => void): Promise<Transport> {
  const auth = await fetch("/__pi_token", { mode: "same-origin" });
  if (!auth.ok) throw new Error(`Sage dev bridge authorization failed (${auth.status})`);
  const token = await auth.text();
  const es = new EventSource(`/__pi?token=${encodeURIComponent(token)}`);
  es.onopen = () => onStatus({ state: "ready" });
  es.onmessage = m => onLine(m.data);
  es.onerror = () => onStatus({ state: "exited", log: "Lost the dev bridge (/__pi). Is `bun run dev` still running?" });
  const post = async (url: string, body?: string) => {
    const response = await fetch(url, { method: "POST", mode: "same-origin", headers: { "x-sage-dev-token": token }, body });
    if (!response.ok) throw new Error(`Sage dev bridge request failed (${response.status})`);
  };
  return { send: line => post("/__pi", line), restart: () => post("/__pi?restart=1") };
}

export class Pi {
  private t?: Transport;
  private n = 0;
  private pending = new Map<string, { res: (d: any) => void; rej: (e: Error) => void }>();
  onRecord: (r: Rec) => void = () => {};
  onStatus: (s: Status) => void = () => {};

  async connect() {
    const line = (l: string) => this.receive(l);
    const status = (s: Status) => {
      if (s.state !== "ready") {
        for (const p of this.pending.values()) p.rej(new Error(s.state === "exited" ? "Sage stopped" : "Sage is restarting"));
        this.pending.clear();
      }
      this.onStatus(s);
    };
    this.t = await (isTauri() ? tauriTransport(line, status) : devTransport(line, status));
  }

  /** Send a command and wait for its `response`. Rejects with Pi's error text on `success: false`. */
  call<T = any>(cmd: Rec): Promise<T> {
    const id = `g${++this.n}`;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.t!.send(JSON.stringify({ ...cmd, id })).catch(e => { this.pending.delete(id); rej(e instanceof Error ? e : new Error(String(e))); });
    });
  }

  /** Fire-and-forget record (extension_ui_response has no response). */
  send(rec: Rec) { return this.t!.send(JSON.stringify(rec)); }
  restart() { return this.t!.restart(); }

  receive(line: string) {
    let r: Rec;
    try { r = JSON.parse(line); } catch { return; }
    if (r.type === "response" && r.id && this.pending.has(r.id)) {
      const p = this.pending.get(r.id)!; this.pending.delete(r.id);
      if (r.success) p.res(r.data); else p.rej(new Error(r.error ?? `${r.command} failed`));
      return;
    }
    this.onRecord(r);
  }
}
