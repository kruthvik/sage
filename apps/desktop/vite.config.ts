import { defineConfig, type Plugin } from "vite";
import type {} from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { spawn, type ChildProcess } from "node:child_process";
import type { ServerResponse } from "node:http";
import { createReadStream, realpathSync, statSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";

const previewTypes = new Set([".html", ".htm", ".pdf", ".md", ".txt", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]);
export function resolveDevPreview(home: string, requested: string) {
  if (!isAbsolute(requested) || !previewTypes.has(extname(requested).toLowerCase())) return;
  try {
    const profile = realpathSync(home), file = realpathSync(requested);
    if (!previewTypes.has(extname(file).toLowerCase()) || !statSync(file).isFile()) return;
    if (["sources", "study/activities", "study/visuals", "study/resources", "study/boards"].some(dir => {
      const rel = relative(join(profile, dir), file);
      return rel && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
    })) return file;
  } catch { /* missing or unreadable */ }
}

export function allowsDevOrigin(headers: import("node:http").IncomingHttpHeaders, port: number, write = false) {
  const host = headers.host;
  if (![ `localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}` ].includes(host ?? "")) return false;
  return headers["sec-fetch-site"] === "same-origin" &&
    (!(write || headers.origin !== undefined) || headers.origin === `http://${host}`);
}

// Browser-only dev (no Tauri): run `sage --rpc` and expose its stdio at /__pi (GET = SSE of stdout lines, POST = one
// stdin line). Under `tauri dev` (TAURI_ENV_PLATFORM set) the Rust shell owns the process and this does nothing.
function devSage(): Plugin {
  let child: ChildProcess | undefined;
  const clients = new Set<ServerResponse>();
  const token = randomBytes(32).toString("hex");
  const start = () => {
    child?.kill();
    const p = spawn("bun", ["../sage/sage.ts", "--rpc"], { stdio: ["pipe", "pipe", "inherit"] });
    let buf = "";
    p.stdout!.setEncoding("utf8").on("data", (d: string) => {
      buf += d;
      for (;;) {
        const i = buf.indexOf("\n");
        if (i < 0) break;
        const line = buf.slice(0, i).replace(/\r$/, "");
        buf = buf.slice(i + 1);
        if (line) for (const c of clients) c.write(`data: ${line}\n\n`);
      }
    });
    p.stdin?.on("error", () => { /* The individual write callback reports failures. */ });
    child = p;
  };
  return {
    name: "sage-dev-rpc",
    apply: "serve",
    configureServer(s) {
      if (process.env.TAURI_ENV_PLATFORM || process.env.VITEST) return;
      start();
      process.on("exit", () => child?.kill());
      const home = process.env.SAGE_HOME ?? join(homedir(), ".sage");
      const local = (req: import("node:http").IncomingMessage) => {
        const address = s.httpServer?.address();
        return !!address && typeof address !== "string" && allowsDevOrigin(req.headers, address.port, req.method === "POST");
      };
      const refuse = (res: ServerResponse, status: number) => { res.statusCode = status; res.end(); };
      const query = (url?: string) => new URL(url ?? "/", "http://localhost").searchParams;
      s.middlewares.use("/__pi_token", (req, res) => {
        if (req.method !== "GET" || !local(req)) return refuse(res, 403);
        res.setHeader("cache-control", "no-store");
        res.end(token);
      });
      s.middlewares.use("/__file", (req, res) => {
        if (req.method !== "GET" || !local(req)) return refuse(res, 403);
        const p = resolveDevPreview(home, query(req.url).get("p") ?? "");
        if (!p) return refuse(res, 404);
        res.setHeader("content-security-policy", "sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads");
        res.setHeader("x-content-type-options", "nosniff");
        res.setHeader("content-type", /\.html?$/i.test(p) ? "text/html; charset=utf-8" : "application/octet-stream");
        createReadStream(p).on("error", () => res.destroy()).pipe(res);
      });
      s.middlewares.use("/__pi", (req, res) => {
        const params = query(req.url);
        const credential = req.method === "GET" ? params.get("token") : req.headers["x-sage-dev-token"];
        if (!local(req) || credential !== token) return refuse(res, 403);
        if (req.method === "GET") {
          res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
          res.write(": open\n\n"); // flush headers so EventSource.onopen fires
          clients.add(res); res.on("close", () => clients.delete(res));
          return;
        }
        if (req.method !== "POST") return refuse(res, 405);
        if (params.get("restart") === "1") { start(); return void res.end("ok"); }
        let body = "";
        req.setEncoding("utf8").on("data", c => {
          if (res.writableEnded) return;
          body += c;
          if (body.length > 32 * 1024 * 1024) { body = ""; refuse(res, 413); }
        }).on("end", () => {
          if (res.writableEnded) return;
          if (!child?.stdin?.writable) return refuse(res, 503);
          child.stdin.write(`${body.replace(/[\r\n]/g, "")}\n`, err => err ? refuse(res, 503) : res.end("ok"));
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), devSage()],
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  worker: { format: "es" }, // the Kokoro worker loads the ONNX engine with a dynamic import
  optimizeDeps: { exclude: ["ort-dist"] }, // dev: pre-bundling turns its `?url` imports into modules, not URLs
  test: { environment: "jsdom", include: ["src/**/*.test.ts"], globals: true },
  resolve: {
    ...(process.env.VITEST ? { conditions: ["browser"] } : {}),
    // The ONNX engine files that ship with @huggingface/transformers (lib/kokoro.worker.ts bundles them).
    alias: { "ort-dist": resolve(import.meta.dirname, "node_modules/@huggingface/transformers/dist") },
  },
});
