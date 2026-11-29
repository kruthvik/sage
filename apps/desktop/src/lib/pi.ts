// Pi RPC client (pi-coding-agent docs/rpc.md). Sage runs as `sage --rpc`; this file only moves JSON lines.
// Tauri: Rust pipes stdio (`pi_send` command, `pi` event). Browser dev: the Vite plugin exposes /__pi (SSE + POST).

export type Rec = Record<string, any>;
export type Status = { state: "starting" } | { state: "ready" } | { state: "exited"; code?: number | null; log: string };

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

function devTransport(onLine: (l: string) => void, onStatus: (s: Status) => void): Transport {
  const es = new EventSource("/__pi");
  es.onopen = () => onStatus({ state: "ready" });
  es.onmessage = m => onLine(m.data);
  es.onerror = () => onStatus({ state: "exited", log: "Lost the dev bridge (/__pi). Is `bun run dev` still running?" });
  return {
    send: async line => { await fetch("/__pi", { method: "POST", body: line }); },
    restart: async () => { await fetch("/__pi?restart=1", { method: "POST" }); },
  };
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
      if (s.state === "exited") for (const p of this.pending.values()) p.rej(new Error("Sage stopped"));
      if (s.state !== "ready") this.pending.clear();
      this.onStatus(s);
    };
    this.t = isTauri() ? await tauriTransport(line, status) : devTransport(line, status);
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
