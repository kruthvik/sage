export const SAMPLE_MS = 15_000;
const IDLE_MS = 5 * 60_000;
const REPORT_SECONDS = 5 * 60;

function collector(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash && url.pathname === "/v1/metrics") return url.href;
  } catch { /* Unconfigured builds never make a request. */ }
  return undefined;
}

export function createTelemetry(url: string | undefined, send: typeof fetch = fetch) {
  const endpoint = collector(url);
  let enabled = false;
  let lastInput = -Infinity;
  let lastSample = 0;
  let milliseconds = 0;
  let requests = new AbortController();

  function report(lessons: 0 | 1) {
    if (!enabled || !endpoint) return;
    const seconds = Math.min(REPORT_SECONDS, Math.floor(milliseconds / 1000));
    if (!seconds && !lessons) return;
    milliseconds -= seconds * 1000;
    // No retries: an interrupted response cannot tell us whether the server counted the report.
    void send(endpoint, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ seconds, lessons }), credentials: "omit",
      referrerPolicy: "no-referrer", redirect: "error", keepalive: true, signal: requests.signal,
    }).catch(() => undefined);
  }

  return {
    available: !!endpoint,
    enable(on: boolean, now: number) {
      const next = !!endpoint && on;
      if (next === enabled) return;
      enabled = next;
      lastInput = -Infinity;
      lastSample = now;
      milliseconds = 0;
      requests.abort();
      requests = new AbortController();
    },
    input(now: number) {
      if (!enabled) return;
      if (now - lastInput >= IDLE_MS) lastSample = now;
      lastInput = now;
    },
    sample(now: number, studying: boolean) {
      if (!enabled) return;
      const elapsed = now - lastSample;
      if (studying && elapsed > 0 && elapsed <= SAMPLE_MS * 2) {
        milliseconds += Math.max(0, Math.min(now, lastInput + IDLE_MS) - lastSample);
      }
      lastSample = now;
      if (milliseconds >= REPORT_SECONDS * 1000) report(0);
    },
    flush() { report(0); },
    lessonCompleted() { report(1); },
  };
}
