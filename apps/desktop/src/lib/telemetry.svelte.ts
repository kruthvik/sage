import { isTauri } from "./pi.ts";
import { createTelemetry, SAMPLE_MS } from "./telemetry.ts";

const SAGE_COLLECTOR = "https://sage-telemetry.samuraismash.workers.dev/v1/metrics";
export const telemetry = createTelemetry(import.meta.env.VITE_SAGE_TELEMETRY_URL ?? SAGE_COLLECTOR);
const KEY = "sage.shareUsage.v1";
function usageEnabled() {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === null || saved === "yes";
  } catch { return false; }
}
class UsageConsent {
  available = isTauri() && telemetry.available;
  enabled = $state(this.available && usageEnabled());
  set(enabled: boolean) {
    this.enabled = this.available && enabled;
    telemetry.enable(this.enabled, performance.now());
    try { localStorage.setItem(KEY, this.enabled ? "yes" : "no"); } catch { /* The change still applies in this window. */ }
  }
}
export const usageConsent = new UsageConsent();

export function watchTelemetry(studying: () => boolean) {
  const events = ["pointerdown", "keydown", "wheel", "pointermove"] as const;
  const input = (event: Event) => { if (event.isTrusted && studying()) telemetry.input(performance.now()); };
  const sample = () => telemetry.sample(performance.now(), studying());
  const pause = () => telemetry.sample(performance.now(), false);
  const close = () => telemetry.flush();
  const visibility = () => { pause(); if (document.hidden) close(); };
  for (const event of events) window.addEventListener(event, input, { passive: true });
  for (const event of ["blur", "focus"]) window.addEventListener(event, pause);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", close);
  const timer = window.setInterval(sample, SAMPLE_MS);
  return () => {
    for (const event of events) window.removeEventListener(event, input);
    for (const event of ["blur", "focus"]) window.removeEventListener(event, pause);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", close);
    window.clearInterval(timer);
  };
}
