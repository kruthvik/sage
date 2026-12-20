// Desktop app sign-in (Settings → Accounts): Pi's own login flows (account sign-in or API key) run inside Sage, so the
// learner never needs Pi's terminal. Pi's prompts become the app's dialogs; the sign-in link and device code go to the
// app as the "sage-auth" widget. Credentials go in Sage's own login file (sage.ts authFile), never in a Pi install's.
// Custom endpoints (Ollama, LM Studio, vLLM, a proxy) have no Pi login: they live in Pi's models.json in Sage's agent folder.
import type * as pi from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** What a login needs from the runtime that createRuntime() built. */
export interface AuthServices { modelRuntime: pi.ModelRuntime; settingsManager: { getOrCreateDeviceId(): string } }
/** Dialog titles start with this, so the app shows them in Settings → Accounts. */
export const AUTH_TITLE = "Sign in · ";

/** The request formats Pi speaks to a compatible server (models.json "api"). */
export const ENDPOINT_APIS = ["openai-completions", "openai-responses", "anthropic-messages", "google-generative-ai"] as const;
export interface Endpoint { name: string; baseUrl: string; api: string; apiKey?: string; models: string[] }
type ModelsFile = { providers?: Record<string, { baseUrl?: string; models?: unknown[]; [k: string]: unknown }>; [k: string]: unknown };

const modelsFile = () => join(process.env.PI_CODING_AGENT_DIR ?? "", "models.json");
/** models.json as it is; {} when absent. Throws on a broken file, so Sage never overwrites what someone wrote by hand. */
function readModels(file: string): ModelsFile {
  if (!existsSync(file)) return {};
  try { const v = JSON.parse(readFileSync(file, "utf8")); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* below */ }
  throw new Error(`${file} is not valid JSON. Fix or remove it first.`);
}
/** Ids of the models.json providers that define their own models: the custom endpoints. */
export const customIds = (file = modelsFile()) => {
  try { return new Set(Object.entries(readModels(file).providers ?? {}).filter(([, p]) => Array.isArray(p?.models)).map(([id]) => id)); } catch { return new Set<string>(); }
};
/** Adds or replaces one endpoint; returns its provider id. */
export function saveEndpoint(e: Endpoint, file = modelsFile()): string {
  const name = String(e.name ?? "").trim(), models = [...new Set((e.models ?? []).map(m => String(m).trim()).filter(Boolean))];
  let url: URL;
  try { url = new URL(String(e.baseUrl ?? "").trim()); } catch { throw new Error("The server URL is not a valid address, e.g. http://localhost:11434/v1."); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("The server URL must start with http:// or https://.");
  if (!name) throw new Error("Give the endpoint a name.");
  if (!(ENDPOINT_APIS as readonly string[]).includes(e.api)) throw new Error(`Unknown API type "${e.api}".`);
  if (!models.length || models.length > 50) throw new Error("List 1 to 50 model IDs.");
  const id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "endpoint"}`;
  // Pi runs "!command" and expands "$NAME" in apiKey; "$$" and "$!" keep a pasted key literal. A keyless local server
  // still needs some key, or Pi hides its models.
  const key = e.apiKey?.trim() ? e.apiKey.trim().replace(/\$/g, "$$$$").replace(/^!/, "$$!") : "none";
  const data = readModels(file);
  data.providers = { ...data.providers, [id]: { name, baseUrl: url.href.replace(/\/$/, ""), api: e.api, apiKey: key, models: models.map(m => ({ id: m })) } };
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return id;
}
export function removeEndpoint(id: string, file = modelsFile()) {
  const data = readModels(file);
  if (!Array.isArray(data.providers?.[id]?.models)) throw new Error("That is not a custom endpoint.");
  delete data.providers![id];
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

export function accountFeatures(services: () => AuthServices | undefined) {
  return (api: pi.ExtensionAPI) => {
    let busy: { provider: string; abort: AbortController } | null = null;
    let step: { url?: string; code?: string; text?: string } = {};

    async function push(ctx: pi.ExtensionContext) {
      const s = services();
      if (ctx.mode !== "rpc" || !s) return;
      const m = s.modelRuntime;
      const saved = new Map((await m.listCredentials().catch(() => [])).map(c => [c.providerId, c.type]));
      const custom = customIds();
      const providers = m.getProviders().filter(p => p.auth.oauth || p.auth.apiKey?.login || custom.has(p.id)).map(p => ({
        id: p.id, name: p.name, account: p.auth.oauth ? p.auth.oauth.loginLabel ?? p.auth.oauth.name : "", key: !!p.auth.apiKey?.login,
        saved: saved.get(p.id) ?? "", ready: m.hasConfiguredAuth(p.id), ...(custom.has(p.id) ? { custom: true } : {}),
      })).sort((a, b) => Number(b.ready) - Number(a.ready) || a.name.localeCompare(b.name));
      ctx.ui.setWidget("sage-auth", [JSON.stringify({ providers, busy: busy?.provider ?? "", step, file: process.env.PI_CODING_AGENT_DIR ? join(process.env.PI_CODING_AGENT_DIR, "auth.json") : "" })]);
    }

    // .catch: a new session can replace this one during the await, and the stale ctx then throws; the new one pushes again.
    api.on("session_start", (_e, ctx) => { void push(ctx).catch(() => undefined); });
    api.registerCommand("sage-auth", { description: "(desktop app) resend the sign-in list", handler: async (_a, ctx) => push(ctx) });

    // JSON {provider, type: "oauth" | "api_key", key?}. A key typed in Settings answers the key prompt, so it never shows in a dialog.
    api.registerCommand("sage-login", { description: "(desktop app) sign in to a model provider", handler: async (args, ctx) => {
      const s = services();
      let a: { provider?: string; type?: string; key?: string };
      try { a = JSON.parse(args); } catch { return; }
      const provider = s?.modelRuntime.getProvider(String(a.provider ?? ""));
      if (!s || !provider || !ctx.hasUI) { ctx.ui.notify("Unknown provider.", "error"); return; }
      if (busy) { ctx.ui.notify(`Finish or cancel the ${busy.provider} sign-in first.`, "warning"); return; }
      const type = a.type === "api_key" ? "api_key" : "oauth";
      let key = a.key?.trim() || undefined;
      busy = { provider: provider.id, abort: new AbortController() }; step = {};
      await push(ctx);
      const ask = AUTH_TITLE + provider.name;
      const fail = () => { throw new Error("Login cancelled"); };
      const previous = ctx.model;
      try {
        await s.modelRuntime.login(provider.id, type, {
          signal: busy.abort.signal,
          async prompt(p) {
            const opts = { signal: p.signal ? AbortSignal.any([busy!.abort.signal, p.signal]) : busy!.abort.signal };
            if (p.type === "select") {
              const labels = p.options.map(o => o.description ? `${o.label} — ${o.description}` : o.label);
              const pick = await ctx.ui.select(`${ask}: ${p.message}`, labels, opts);
              return p.options[labels.indexOf(pick ?? "")]?.id ?? fail();
            }
            if (p.type === "secret" && key) { const k = key; key = undefined; return k; }
            const v = await ctx.ui.input(`${ask}: ${p.message}`, p.placeholder, opts);
            // Empty is an answer (llama.cpp: default URL, no key); the flow says if it needs one. Only a closed dialog cancels.
            return v === undefined ? fail() : v.trim();
          },
          notify(e) {
            if (e.type === "auth_url") step = { url: e.url, text: e.instructions };
            else if (e.type === "device_code") step = { url: e.verificationUri, code: e.userCode, text: "Enter this code on the sign-in page." };
            else step = { ...step, text: [e.message, ...(e.type === "info" ? (e.links ?? []).map(l => l.url) : [])].join("\n") };
            void push(ctx);
          },
        }, { getDeviceId: () => s.settingsManager.getOrCreateDeviceId(), agentName: "Sage" });
        // Dynamic catalogs (e.g. OpenRouter) stay empty until the first signed-in refresh.
        await s.modelRuntime.refresh({ providers: [provider.id], signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
        // No usable model yet (Pi's placeholder is provider "unknown", or a provider with no login): use one from the
        // new provider, so the first message just works.
        if (!previous || !s.modelRuntime.hasConfiguredAuth(previous.provider)) {
          const first = (await s.modelRuntime.getAvailable(provider.id).catch(() => []))[0];
          if (first) await api.setModel(first);
        }
        ctx.ui.notify(type === "oauth" ? `Signed in to ${provider.name}.` : `Saved the API key for ${provider.name}.`, "info");
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        ctx.ui.notify(msg === "Login cancelled" || busy?.abort.signal.aborted ? "Sign-in cancelled." : `Could not sign in to ${provider.name}: ${msg}`, msg === "Login cancelled" ? "info" : "error");
      } finally {
        busy = null; step = {};
        await push(ctx);
      }
    } });

    api.registerCommand("sage-login-cancel", { description: "(desktop app) cancel the running sign-in", handler: async () => { busy?.abort.abort(); } });

    // JSON Endpoint. models.json is re-read by refresh, so the models show at once.
    const endpoint = (change: (args: string) => string) => async (args: string, ctx: pi.ExtensionContext) => {
      const s = services();
      if (!s) return;
      try {
        const id = change(args);
        await s.modelRuntime.refresh({ signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
        ctx.ui.notify(id, "info");
      } catch (e) { ctx.ui.notify(`Could not save the endpoint: ${(e as Error).message}`, "error"); }
      await push(ctx);
    };
    api.registerCommand("sage-endpoint", { description: "(desktop app) add or replace a custom model endpoint", handler: endpoint(args => {
      let e: Endpoint;
      try { e = JSON.parse(args); } catch { throw new Error("bad request"); }
      saveEndpoint(e);
      return `Saved the endpoint "${String(e.name).trim()}". Pick its model under Models.`;
    }) });
    api.registerCommand("sage-endpoint-remove", { description: "(desktop app) remove a custom model endpoint", handler: endpoint(args => {
      removeEndpoint(args.trim()); return "Removed the endpoint.";
    }) });

    api.registerCommand("sage-logout", { description: "(desktop app) sign out of a model provider", handler: async (args, ctx) => {
      const s = services(), id = args.trim();
      if (!s?.modelRuntime.getProvider(id)) { ctx.ui.notify("Unknown provider.", "error"); return; }
      try { await s.modelRuntime.logout(id); ctx.ui.notify(`Signed out of ${s.modelRuntime.getProvider(id)!.name}.`, "info"); }
      catch (e) { ctx.ui.notify(`Could not sign out: ${(e as Error).message}`, "error"); }
      await push(ctx);
    } });
  };
}
