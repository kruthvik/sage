import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import worker from "./worker.ts";

test("collector stores only one aggregate and refuses invalid reports", async () => {
  const db = new Database(":memory:");
  try {
    db.exec(await Bun.file(new URL("./schema.sql", import.meta.url)).text());
    const met = "/v1/metrics";
    let allow = true;
    const call = (method: string, body?: string, path = met) =>
      worker.fetch(new Request("https://telemetry.example.com" + path, { method, body, headers: { "Content-Type": "text/plain;charset=UTF-8" } }), {
        REPORT_LIMIT: { async limit({ key }) { expect(key).toBe("reports"); return { success: allow }; } },
        DB: { prepare(sql) {
          const statement = db.query(sql);
          let args: number[] = [];
          return {
            bind(...values) { args = values; return this; },
            async run() { statement.run(...args); },
            async first<T>() { return statement.get(...args) as T | null; },
          };
        } },
      });
    expect(await (await call("GET")).json()).toEqual({ seconds: 0, lessons: 0 });
    const added = await Promise.all([call("POST", '{"seconds":900,"lessons":0}'), call("POST", '{"seconds":23,"lessons":1}')]);
    expect(added.map(r => r.status)).toEqual([204, 204]);
    for (const body of ['{"seconds":0,"lessons":0}', '{"seconds":901,"lessons":0}', '{"seconds":0,"lessons":2}', '{"seconds":-1,"lessons":1}', '{"seconds":1.5,"lessons":1}', '{"seconds":1,"lessons":1,"id":"synthetic"}', " ".repeat(100), "{"]) {
      expect((await call("POST", body)).status).toBe(400);
    }
    allow = false;
    expect((await call("POST", '{"seconds":1,"lessons":1}')).status).toBe(429);
    expect((await call("PUT", "{}")).status).toBe(405);
    expect((await call("GET", undefined, "/")).status).toBe(404);
    expect(await (await call("GET")).json()).toEqual({ seconds: 923, lessons: 1 });
    expect(db.query("SELECT * FROM totals").all()).toEqual([{ id: 1, seconds: 923, lessons: 1 }]);
  } finally { db.close(); }
});
