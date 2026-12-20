import { expect, test, vi } from "vitest";
import { createTelemetry, SAMPLE_MS } from "./lib/telemetry.ts";

const url = "https://telemetry.example.com/v1/metrics";
const fixture = (endpoint: string | undefined = url) => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
  return { send, usage: createTelemetry(endpoint, send) };
};

test("does not send before activation and refuses unsafe or unconfigured collectors", () => {
  for (const endpoint of [url, "", url.replace("https:", "http:"), url + "?id=1"]) {
    const { send, usage } = fixture(endpoint);
    usage.input(0);
    usage.sample(SAMPLE_MS, true);
    usage.lessonCompleted();
    if (endpoint !== url) { usage.enable(true, 0); usage.lessonCompleted(); }
    expect(send).not.toHaveBeenCalled();
  }
});

test("counts only recent focused time and sends only the two counters", () => {
  const { send, usage } = fixture();
  usage.enable(true, 0);
  usage.input(0);
  for (let t = SAMPLE_MS; t <= 6 * 60_000; t += SAMPLE_MS) usage.sample(t, true);
  usage.sample(7 * 60_000, true); // a suspended timer adds nothing
  usage.input(7 * 60_000);
  usage.sample(7 * 60_000 + SAMPLE_MS, false);
  usage.lessonCompleted();
  expect(send).toHaveBeenCalledTimes(2);
  const [address, init] = send.mock.calls[0]!;
  expect(address).toBe(url);
  expect(send.mock.calls.map(([, r]) => JSON.parse(String(r?.body)))).toEqual([
    { seconds: 300, lessons: 0 }, { seconds: 0, lessons: 1 },
  ]);
  expect(init).toMatchObject({ method: "POST", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" });
});

test("opting out clears pending time and cancels the request", () => {
  const { send, usage } = fixture();
  usage.enable(true, 0);
  usage.lessonCompleted();
  usage.input(0);
  usage.sample(SAMPLE_MS, true);
  usage.enable(false, SAMPLE_MS);
  expect(send.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  usage.flush();
  usage.lessonCompleted();
  usage.enable(true, SAMPLE_MS);
  usage.flush();
  expect(send).toHaveBeenCalledTimes(1);
});

test("time reports at five active minutes without a completion", () => {
  const { send, usage } = fixture();
  usage.enable(true, 0);
  for (let t = 0; t <= 300_000; t += SAMPLE_MS) {
    usage.sample(t, true);
    usage.input(t);
  }
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual({ seconds: 300, lessons: 0 });
});

test("desktop reporting defaults on, preserves opt-out, and stays off in the browser preview", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", send);
  vi.stubEnv("VITE_SAGE_TELEMETRY_URL", undefined);
  const key = "sage.shareUsage.v1";
  localStorage.removeItem(key);
  try {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    vi.resetModules();
    const { telemetry, usageConsent } = await import("./lib/telemetry.svelte.ts");
    expect(usageConsent.available).toBe(true);
    expect(usageConsent.enabled).toBe(true);
    expect(localStorage.getItem(key)).toBeNull();
    // App activates the reporter using the resolved setting when it mounts.
    telemetry.enable(usageConsent.enabled, 0);
    telemetry.lessonCompleted();
    expect(send).toHaveBeenCalledWith("https://sage-telemetry.samuraismash.workers.dev/v1/metrics", expect.objectContaining({ body: '{"seconds":0,"lessons":1}' }));
    usageConsent.set(false);
    telemetry.lessonCompleted();
    expect(localStorage.getItem(key)).toBe("no");
    expect(send).toHaveBeenCalledTimes(1);
    vi.resetModules();
    expect((await import("./lib/telemetry.svelte.ts")).usageConsent.enabled).toBe(false);
    localStorage.removeItem(key);
    vi.stubEnv("VITE_SAGE_TELEMETRY_URL", "");
    vi.resetModules();
    expect((await import("./lib/telemetry.svelte.ts")).usageConsent.enabled).toBe(false);
    vi.stubEnv("VITE_SAGE_TELEMETRY_URL", undefined);
    vi.unstubAllGlobals();
    vi.resetModules();
    const preview = await import("./lib/telemetry.svelte.ts");
    preview.usageConsent.set(true);
    expect(preview.usageConsent.enabled).toBe(false);
  } finally {
    localStorage.removeItem(key);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
}, 20_000); // four cold module re-imports exceed the 5s default under full-suite load
