import { defineConfig, type Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { spawn, type ChildProcess } from "node:child_process";
import type { ServerResponse } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";

// Browser-only dev (no Tauri): run `sage --rpc` and expose its stdio at /__pi (GET = SSE of stdout lines, POST = one
// stdin line). Under `tauri dev` (TAURI_ENV_PLATFORM set) the Rust shell owns the process and this does nothing.
function devSage(): Plugin {
  let child: ChildProcess | undefined;
  const clients = new Set<ServerResponse>();
  const start = () => {
    child?.kill();
    const p = spawn("bun", ["../sage/sage.ts", "--rpc"], { stdio: ["pipe", "pipe", "inherit"] });
    let buf = "";
    p.stdout!.setEncoding("utf8").on("data", (d: string) => {
      buf += d;
      for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) {
        const line = buf.slice(0, i).replace(/\r$/, "");
        if (line) for (const c of clients) c.write(`data: ${line}\n\n`);
      }
    });
    child = p;
  };
  return {
    name: "sage-dev-rpc",
    apply: "serve",
    configureServer(s) {
      if (process.env.TAURI_ENV_PLATFORM || process.env.VITEST) return;
      start();
      process.on("exit", () => child?.kill());
      // Pages Sage made (activities, visuals), only from the Sage folder: the dev stand-in for Tauri's asset protocol.
      const home = resolve(process.env.SAGE_HOME ?? join(homedir(), ".sage"));
      s.middlewares.use("/__file", (req, res) => {
        const p = resolve(new URL(req.url ?? "", "http://x").searchParams.get("p") ?? "");
        if (!p.startsWith(home + sep) || !existsSync(p)) { res.statusCode = 404; return void res.end(); }
        res.setHeader("content-type", p.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream");
        createReadStream(p).pipe(res);
      });
      s.middlewares.use("/__pi", (req, res) => {
        if (req.method === "GET") {
          res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
          res.write(": open\n\n"); // flush headers so EventSource.onopen fires
          clients.add(res); req.on("close", () => clients.delete(res));
          return;
        }
        if (req.url?.includes("restart=1")) { start(); return void res.end("ok"); }
        let body = "";
        req.on("data", c => (body += c)).on("end", () => { child?.stdin?.write(body.replace(/\n/g, "") + "\n"); res.end("ok"); });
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
