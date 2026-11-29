// `sage serve` (SPEC §17, M3): WebSocket JSON-RPC 2.0 on loopback, launch token, one learner lease per session.
// Security: binds 127.0.0.1 only; Host and Origin must be loopback on this port (blocks DNS rebinding and cross-site pages);
// the launch token is compared in constant time. Only learner-owned engine events can come from a client (F10, via the driver).
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { ServerWebSocket } from "bun";
import { Ledger } from "../../../packages/storage/src/ledger.ts";
import { SessionDriver, type DriverRuntime, type ServerEvent } from "../../../packages/agent/src/driver.ts";
import { DEFAULT_ROLE_MODELS, GRADER_CALIBRATION, type RoleModels } from "../../../packages/agent/src/host.ts";
import { buildPacket } from "../../../packages/agent/src/packet.ts";
import { EngineError, replay } from "../../../packages/engine/src/loop.ts";
import { publicItem } from "../../../packages/engine/src/state.ts";
import { usedMin } from "../../../packages/engine/src/pacing.ts";
import { IMAGE_LIMITS, putImage } from "../../../packages/storage/src/blobs.ts";
import { SourceStore } from "../../../packages/sources/src/store.ts";
import { intakeFile, intakeText, intakeTranscript, intakeUrl, type Intake } from "../../../packages/sources/src/intake.ts";
import { youtubeId } from "../../../packages/sources/src/captions.ts";
import { findUnpdf } from "../../../packages/sources/src/unpdf.ts";
import { sagePackages } from "../../../packages/pi-adapter/src/update.ts";

/** Capability registry (SPEC §16; owner M6: graph and drawing stay honestly unavailable in Phase 1). */
const CAPABILITIES = [
  { id: "calculate", available: true, note: "numeric answers are checked in code (final value, with tolerance); answer keys are cross-checked by the checker role" },
  { id: "graph", available: false, note: "not in Phase 1: no plotting yet, so items don't ask you to draw or read a graph Sage would render" },
  { id: "drawing", available: false, note: "not in Phase 1 (Excalidraw would be a large dependency); photograph paper working instead (scrap_work)" },
];
import type { EngineEvent } from "../../../packages/engine/src/state.ts";
import type { Goal, ResponseInput } from "../../../packages/core/src/types.ts";
import type { SagePaths } from "../../../packages/pi-adapter/src/sdk.ts";
import { METHODS, API_VERSION, check, schemaDocument } from "./schema.ts";
import { CONSOLE_HTML } from "./console.ts";

export const ERR = { parse: -32700, invalid: -32600, method: -32601, params: -32602, engine: 1001, lease: 1002, notImplemented: 1003, unknownSession: 1004 } as const;
class RpcError extends Error { constructor(readonly code: number, message: string, readonly data?: unknown) { super(message); } }

interface Conn { id: string; sessions: Set<string> }
export interface ServeOptions { paths: SagePaths; rt: DriverRuntime; port?: number; token?: string; now?: () => string }

const defaultsFor = (g: Partial<Goal>): Goal => ({
  mode: "cram", pace: "normal", allowedAids: [], ...g,
  preview: { profile: "cram", feedbackRigor: "rigorous", ...(g.preview ?? {}), toggles: { diagnostic: false, hints: true, studio: false, diagrams: false, pdfCheatsheets: false, obsidianExport: false, reviewBeforeAdvance: true, ...(g.preview?.toggles ?? {}) } },
} as Goal);

export function startServer(opts: ServeOptions) {
  const token = opts.token ?? randomBytes(24).toString("hex");
  mkdirSync(dirname(opts.paths.db), { recursive: true });
  const ledger = new Ledger(opts.paths.db);
  const settingsFile = join(opts.paths.home, "settings.json");
  // Local counters only (SPEC: on by default, visible toggle, nothing uploaded).
  const usageFile = join(opts.paths.home, "data", "usage.json");
  const usageOn = () => { try { return JSON.parse(readFileSync(usageFile, "utf8")).enabled !== false; } catch { return true; } };
  const writeJson = (f: string, v: unknown) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 2)); };
  const readSettings = (): { roleModels?: Partial<RoleModels>; exportFontPath?: string; vaultPath?: string } => { try { return JSON.parse(readFileSync(settingsFile, "utf8")); } catch { return {}; } };
  const readModels = (): RoleModels => ({ ...DEFAULT_ROLE_MODELS, ...readSettings().roleModels });
  const sources = new SourceStore(ledger, opts.now);
  // Obsidian (owner M6): with a vault set, session folders are written under <vault>/Sage/ (frontmatter + [[wikilinks]]); never over user notes.
  const exportsRoot = (vault = readSettings().vaultPath) => vault ? join(vault, "Sage") : opts.paths.home;
  const wire = (d: SessionDriver) => { const st = readSettings(); d.exportsHome = exportsRoot(st.vaultPath); d.obsidian = !!st.vaultPath; d.exportFontPath = st.exportFontPath; d.blobsDir = join(opts.paths.home, "data", "blobs"); d.sources = sources; return d; };
  const drivers = new Map<string, SessionDriver>();
  const leases = new Map<string, string>(); // sessionId → conn id
  const sockets = new Map<string, ServerWebSocket<Conn>>();

  const broadcast = (e: ServerEvent) => { for (const ws of sockets.values()) if (ws.data.sessions.has(e.sessionId)) ws.send(JSON.stringify({ jsonrpc: "2.0", method: "event", params: e })); };
  const driver = (id: string) => {
    let d = drivers.get(id);
    if (!d) {
      if (!ledger.sessions().includes(id)) throw new RpcError(ERR.unknownSession, `unknown session ${id}`);
      d = wire(SessionDriver.resume(id, ledger, opts.rt, readModels(), broadcast, opts.now)); drivers.set(id, d);
    }
    return d;
  };
  const lease = (c: Conn, id: string, take = false) => {
    const holder = leases.get(id);
    if (holder && holder !== c.id && sockets.has(holder) && !take) throw new RpcError(ERR.lease, "another client holds this session; resume with takeLease to take over");
    leases.set(id, c.id); c.sessions.add(id);
  };

  async function dispatch(c: Conn, method: string, p: Record<string, unknown>): Promise<unknown> {
    const spec = METHODS[method];
    if (!spec) throw new RpcError(ERR.method, `unknown method ${method}`);
    const problems = check(spec.params, p);
    if (problems.length) throw new RpcError(ERR.params, problems.join("; "));
    if (spec.impl === false) throw new RpcError(ERR.notImplemented, `${method} is reserved in API v${API_VERSION} and not implemented yet${spec.note ? ` (${spec.note})` : ""}`);
    const id = p.sessionId as string | undefined;
    if (spec.learner && id && method !== "session.create") { driver(id); if (leases.get(id) !== c.id) throw new RpcError(ERR.lease, "this client does not hold the session lease; call session.resume"); }
    const act = async (ev: EngineEvent) => { const d = driver(id!); try { await d.learner(ev); } catch (e) { if (e instanceof EngineError) throw new RpcError(ERR.engine, e.message); throw e; } return d.view(); };

    switch (method) {
      case "session.create": {
        const ids = ((p.goal as Partial<Goal>).sourceIds ?? []) as string[], usable = new Set(sources.usable(ids).map(r => r.sourceId));
        const blocked = ids.filter(x => !usable.has(x));
        if (blocked.length) throw new RpcError(ERR.params, `sources not usable (accept them with shareWithModels first, and not removed): ${blocked.join(", ")}`);
        const sessionId = randomUUID();
        const videoSources = sources.usable(ids).filter(r => r.url && youtubeId(r.url)).map(r => ({ sourceId: r.sourceId, title: r.title, url: r.url! }));
        const { videoSources: _, ...g } = p.goal as Partial<Goal>; // host-owned field
        const d = SessionDriver.create(defaultsFor({ ...g, ...(videoSources.length ? { videoSources } : {}) }), sessionId, ledger, opts.rt, readModels(), broadcast, opts.now);
        wire(d); drivers.set(sessionId, d); lease(c, sessionId);
        void d.drain(); // planning runs while the client subscribes; events arrive as notifications
        return { sessionId };
      }
      case "session.list": return ledger.sessions().map(s => { const first = ledger.engineLog(s)[0]?.event as Extract<EngineEvent, { type: "session_created" }> | undefined; return { sessionId: s, objective: first?.goal.objective, phase: drivers.get(s)?.state.phase }; });
      case "session.resume": { const d = driver(id!); lease(c, id!, p.takeLease === true); return d.view(); }
      case "session.retry": { const d = driver(id!); const retried = await d.retry(); return { retried, ...d.view() }; }
      case "session.end": { const v = await act({ type: "control", action: "stop" }); leases.delete(id!); return v; }
      case "plan.get": return driver(id!).state.plan ?? null;
      case "plan.edit": return act({ type: "plan_edited", plan: p.plan as never });
      case "plan.approve": return act({ type: "plan_approved" });
      case "plan.merge": return act({ type: "plan_nodes_merged", nodeIds: p.nodeIds as string[] });
      case "diagnostic.skip": case "control.teach": return act({ type: "control", action: "teach" });
      case "control.morePractice": return act({ type: "control", action: "morePractice" });
      case "control.advance": return act({ type: "control", action: "advance" });
      case "control.leaveWithGaps": return act({ type: "control", action: "leaveWithGaps", ...(p.confirmToken ? { confirmToken: p.confirmToken as string } : {}) });
      case "control.stop": return act({ type: "control", action: "stop" });
      case "control.resume": return act({ type: "control", action: "resume" });
      case "item.submit": {
        const d = driver(id!), cur = d.state.current;
        const input: ResponseInput | undefined = Array.isArray(p.indices) ? { kind: "indices", indices: p.indices as number[] } : typeof p.choice === "number" ? { kind: "choice", index: p.choice } : typeof p.text === "string" ? { kind: "text", text: p.text } : p.fields ? { kind: "fields", fields: p.fields as Record<string, string> } : undefined;
        if (!input) throw new RpcError(ERR.params, "give text, choice, indices or fields");
        const latencyMs = typeof p.latencyMs === "number" ? p.latencyMs : cur ? Date.now() - Date.parse(cur.presentedAt) : 0;
        return act({ type: "response_submitted", input, responseEventId: randomUUID(), latencyMs: Math.max(0, latencyMs) });
      }
      case "hint.request": return act({ type: "hint_requested", level: p.level as 1 | 2 | 3 });
      case "chunk.peek": return act({ type: "chunk_peeked" });
      case "source.open": {
        const sid = String(p.spanId).split(":")[0]!, span = sources.get(sid) ? sources.spans(sid).find(e => e.spanId === p.spanId) : undefined;
        if (!span) throw new RpcError(ERR.params, "unknown span");
        await act({ type: "source_opened", spanId: span.spanId, text: span.text });
        return { link: span.link ?? null };
      }
      case "feedback.ack": return act({ type: "feedback_acked", attemptId: p.attemptId as string });
      case "grade.dispute": return act({ type: "grade_disputed", attemptId: p.attemptId as string, argument: p.argument as string });
      case "pace.set": return act({ type: "pace_set", pace: p.pace as "normal" | "speed_up" });
      case "time.extend": return act({ type: "time_extended", minutes: p.minutes as number });
      case "reviews.consent": return act({ type: "reviews_consented", subskillIds: p.subskillIds as string[] });
      case "state.get": { const d = driver(id!); c.sessions.add(id!); return { ...d.view(), current: d.state.current ? { itemId: d.state.current.itemId, item: publicItem(d.state.items.get(d.state.current.itemId)!) } : null, feedbackAttemptId: d.state.feedbackAttemptId ?? null, timeline: d.state.timeline.slice(-30) }; }
      case "context.inspect": { const d = driver(id!); return buildPacket(d.state, d.state.candidates, "(inspection)"); }
      case "research.status": return { packs: driver(id!).view().packs, searchAvailable: true };
      case "research.pack": { const pk = driver(id!).state.packs.get(p.packId as string); if (!pk) throw new RpcError(ERR.params, "unknown pack"); return pk; }
      case "sources.acceptPack": return act({ type: "research_pack_accepted", packId: p.packId as string, ...(p.itemIds ? { itemIds: p.itemIds as string[] } : {}) });
      case "export.get": { const r = await driver(id!).exportNow("session"); const sheets = [...r.written, ...r.unchanged, ...r.userEdited].filter(p => /(^|\/)cheatsheet\.md$/.test(p)).sort();
        return { ...r, sessionMd: readFileSync(join(r.dir, "session.md"), "utf8"), cheatsheets: sheets.map(path => ({ path, md: readFileSync(join(r.dir, path), "utf8") })) }; }
      case "settings.get": return { roleModels: readModels(), exportFontPath: readSettings().exportFontPath ?? null, vaultPath: readSettings().vaultPath ?? null, capabilities: [...CAPABILITIES, findUnpdf(opts.paths.agent)
          ? { id: "pdf_text", available: true, note: "pdf.js (unpdf, the copy pi-web-access installed in Sage's agent dir)" }
          : { id: "pdf_text", available: false, note: "unpdf not found (run sage setup); only simple standard-font PDFs give text, the rest go to local OCR (≤ 12 pages)" }], graderCalibration: GRADER_CALIBRATION, apiVersion: API_VERSION };
      case "settings.set": {
        const rm = p.roleModels as Record<string, { provider?: unknown; model?: unknown }> | undefined;
        for (const [role, m] of Object.entries(rm ?? {})) if (!(role in DEFAULT_ROLE_MODELS) || typeof m?.provider !== "string" || typeof m?.model !== "string") throw new RpcError(ERR.params, `roleModels.${role} needs a known role with provider and model`);
        const fp = p.exportFontPath;
        if (fp !== undefined && fp !== null && !(typeof fp === "string" && /\.(ttf|otf)$/i.test(fp) && existsSync(fp))) throw new RpcError(ERR.params, "exportFontPath must be an existing local .ttf/.otf file (or null to use the built-in font)");
        const vp = p.vaultPath;
        if (vp !== undefined && vp !== null && !(typeof vp === "string" && isAbsolute(vp) && existsSync(vp) && statSync(vp).isDirectory())) throw new RpcError(ERR.params, "vaultPath must be an existing absolute folder (your Obsidian vault), or null");
        const next = { ...readModels(), ...rm } as RoleModels;
        const cur = readSettings(), exportFontPath = fp === undefined ? cur.exportFontPath : fp ?? undefined, vaultPath = vp === undefined ? cur.vaultPath : vp ?? undefined;
        writeJson(settingsFile, { ...cur, roleModels: next, exportFontPath, vaultPath });
        for (const d of drivers.values()) { d.models = next; d.exportFontPath = exportFontPath; d.exportsHome = exportsRoot(vaultPath); d.obsidian = !!vaultPath; }
        return { roleModels: next, exportFontPath: exportFontPath ?? null, vaultPath: vaultPath ?? null };
      }
      case "image.consent": {
        const imgs = p.images as { dataBase64: string }[];
        if (!imgs.length || imgs.length > IMAGE_LIMITS.maxImages) throw new RpcError(ERR.params, `send 1–${IMAGE_LIMITS.maxImages} photos`);
        const d = driver(id!), bytes = imgs.map(i => Buffer.from(i.dataBase64, "base64"));
        if (bytes.reduce((n, b) => n + b.length, 0) > 12 * 1024 * 1024) throw new RpcError(ERR.params, "photos must total 12 MB or less");
        let hashes: string[];
        try { hashes = bytes.map(b => putImage(d.blobsDir!, b).hash); } catch (e) { throw new RpcError(ERR.params, (e as Error).message); }
        const m = d.models.transcriber;
        return act({ type: "image_consented", blobHashes: hashes, provider: m.provider, model: m.model });
      }
      case "transcription.confirm": {
        const d = driver(id!), cur = d.state.current;
        const latencyMs = typeof p.latencyMs === "number" ? p.latencyMs : cur ? Date.now() - Date.parse(cur.presentedAt) : 0;
        return act({ type: "transcription_confirmed", text: p.text as string, responseEventId: randomUUID(), latencyMs: Math.max(0, latencyMs) });
      }
      case "sources.add": {
        let it: Intake;
        try {
          if (typeof p.dataBase64 === "string") {
            if (typeof p.name !== "string") throw new Error("name is required with dataBase64");
            const bytes = Buffer.from(p.dataBase64, "base64");
            if (bytes.length > 16 * 1024 * 1024) throw new Error("files must be 16 MB or less");
            const unpdfEntry = findUnpdf(opts.paths.agent);
            it = await intakeFile(p.name, bytes, undefined, unpdfEntry ? { unpdfEntry } : {});
          } else if (typeof p.url === "string") it = typeof p.transcript === "string" ? intakeTranscript(p.url, p.transcript, typeof p.title === "string" ? p.title : undefined) : await intakeUrl(p.url);
          else if (typeof p.text === "string") it = intakeText(typeof p.title === "string" ? p.title : "Pasted notes", p.text);
          else if (typeof p.notePath === "string") {
            const vault = readSettings().vaultPath;
            if (!vault) throw new Error("set settings.vaultPath to import Obsidian notes");
            const full = resolve(vault, p.notePath), rel = relative(vault, full);
            if (rel.startsWith("..") || isAbsolute(rel) || !/\.md$/i.test(full)) throw new Error("notePath must be a .md file inside the vault");
            it = { ...intakeText(basename(full, ".md"), readFileSync(full, "utf8")), kind: "note", method: "obsidian-note-v1" }; // read only; Sage never writes to user notes
          } else throw new Error("give a file (name + dataBase64), a url, text, or a notePath");
        } catch (e) { throw new RpcError(ERR.params, (e as Error).message); }
        return sources.add({ ...it, ...(p.examSample === true ? { examSample: true } : {}) });
      }
      case "sources.preview": { const rec = sources.get(p.sourceId as string); if (!rec) throw new RpcError(ERR.params, "unknown source"); return { ...rec, excerpts: sources.spans(rec.sourceId).slice(0, 60), untrusted: "excerpts are the source's text, shown as data" }; }
      case "sources.accept": try { return sources.accept(p.sourceId as string, p.shareWithModels as boolean); } catch (e) { throw new RpcError(ERR.params, (e as Error).message); }
      case "sources.remove": try { return sources.remove(p.sourceId as string); } catch (e) { throw new RpcError(ERR.params, (e as Error).message); }
      case "sources.list": return sources.list();
      case "extensions.list": return { packages: await sagePackages(opts.paths), notice: "pi extensions run with your OS privileges. Sage's isolated home is not a sandbox." };
      case "usage.get": {
        if (id) return driver(id).state.spend;
        if (!usageOn()) return { enabled: false };
        // shortcut: replays every session per call; fine for a personal ledger, cache per session if it grows past ~100 sessions.
        let minutes = 0;
        for (const s of ledger.sessions()) { try { minutes += usedMin(drivers.get(s)?.state ?? replay(ledger.engineLog(s))); } catch { /* ledger from an older engine */ } }
        return { enabled: true, sessions: ledger.sessions().length, hours: Math.round(minutes / 6) / 10, calls: ledger.calls().filter(x => x.phase === "completed").length };
      }
      case "usage.set": { writeJson(usageFile, { enabled: p.enabled }); return { enabled: p.enabled }; }
    }
    throw new RpcError(ERR.method, `unhandled method ${method}`);
  }

  const server = Bun.serve<Conn>({
    hostname: "127.0.0.1", port: opts.port ?? 0,
    fetch(req, srv) {
      const url = new URL(req.url), port = srv.port, host = req.headers.get("host") ?? "", origin = req.headers.get("origin");
      const loopback = (h: string) => h === `127.0.0.1:${port}` || h === `localhost:${port}`;
      if (!loopback(host) || (origin && !loopback(origin.replace(/^https?:\/\//, "")))) return new Response("forbidden", { status: 403 });
      const given = Buffer.from(url.searchParams.get("token") ?? ""), want = Buffer.from(token);
      if (given.length !== want.length || !timingSafeEqual(given, want)) return new Response("unauthorized", { status: 401 });
      if (url.pathname === "/ws") return srv.upgrade(req, { data: { id: randomUUID(), sessions: new Set() } }) ? undefined : new Response("upgrade failed", { status: 400 });
      if (url.pathname === "/schema.json") return Response.json(schemaDocument());
      if (url.pathname === "/") return new Response(CONSOLE_HTML, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; connect-src ws://127.0.0.1:* ws://localhost:*" } });
      return new Response("not found", { status: 404 });
    },
    websocket: {
      maxPayloadLength: 24 * 1024 * 1024, // photo intake (≤ 12 MB images) and source files (≤ 16 MB) as base64 plus JSON
      open(ws) { sockets.set(ws.data.id, ws); },
      close(ws) { sockets.delete(ws.data.id); for (const [s, h] of leases) if (h === ws.data.id) leases.delete(s); },
      async message(ws, raw): Promise<void> {
        let req: { jsonrpc?: string; id?: unknown; method?: unknown; params?: unknown };
        try { req = JSON.parse(String(raw)); } catch { return void ws.send(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: ERR.parse, message: "parse error" } })); }
        const id = req.id ?? null;
        if (req.jsonrpc !== "2.0" || typeof req.method !== "string") return void ws.send(JSON.stringify({ jsonrpc: "2.0", id, error: { code: ERR.invalid, message: "invalid request" } }));
        try { const result = await dispatch(ws.data, req.method, (req.params ?? {}) as Record<string, unknown>); ws.send(JSON.stringify({ jsonrpc: "2.0", id, result: result ?? null })); }
        catch (e) {
          const err = e instanceof RpcError ? { code: e.code, message: e.message, ...(e.data ? { data: e.data } : {}) } : { code: -32603, message: (e as Error).message };
          ws.send(JSON.stringify({ jsonrpc: "2.0", id, error: err }));
        }
      },
    },
  });
  const url = `http://127.0.0.1:${server.port}/?token=${token}`;
  return { url, ws: `ws://127.0.0.1:${server.port}/ws?token=${token}`, token, port: server.port, stop: () => { server.stop(true); ledger.close(); }, drivers };
}
