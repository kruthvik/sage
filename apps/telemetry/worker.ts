interface Statement {
  bind(...values: number[]): Statement;
  run(): Promise<unknown>;
  first<T>(): Promise<T | null>;
}
interface Env {
  DB: { prepare(sql: string): Statement };
  REPORT_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
const reply = (status: number) => new Response(null, { status, headers });

async function readTotals(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("text/plain") || !request.body) return;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(96);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > bytes.length) { void reader.cancel().catch(() => undefined); return; }
      bytes.set(value, size);
      size += value.length;
    }
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
    if (!data || typeof data !== "object" || Object.keys(data).length !== 2 || !("seconds" in data) || !("lessons" in data)) return;
    const { seconds, lessons } = data;
    if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 0 || seconds > 900) return;
    if ((lessons !== 0 && lessons !== 1) || (!seconds && !lessons)) return;
    return { seconds, lessons };
  } catch { return undefined; }
}

export default {
  async fetch(request: Request, { DB, REPORT_LIMIT }: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/v1/metrics") return reply(404);
    try {
      if (request.method === "GET") {
        const totals = await DB.prepare("SELECT seconds, lessons FROM totals WHERE id = 1").first<{ seconds: number; lessons: number }>();
        return totals ? Response.json(totals, { headers }) : reply(503);
      }
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, POST" } });
      // One shared limit per Cloudflare location. Do not key it by IP or device.
      if (!(await REPORT_LIMIT.limit({ key: "reports" })).success) return reply(429);
      const totals = await readTotals(request);
      if (!totals) return reply(400);
      await DB.prepare("INSERT INTO totals (id, seconds, lessons) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET seconds = seconds + excluded.seconds, lessons = lessons + excluded.lessons")
        .bind(totals.seconds, totals.lessons).run();
      return reply(204);
    } catch { return reply(503); }
  },
};
