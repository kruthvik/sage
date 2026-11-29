import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { loadPi, PI_PINNED, validateSelection } from "../src/sdk.ts";
import { sagePaths } from "../../core/src/paths.ts";

test("the pinned pi loads and exposes every export Sage uses", async () => {
  const { sdk, source } = await loadPi(sagePaths(await mkdtemp(join(tmpdir(), "sage-home-"))));
  expect(source).toBe("bundled");
  expect(sdk.VERSION).toBe(PI_PINNED);
});

test("selections are validated before use", () => {
  expect(() => validateSelection({ install: "../../evil", version: "1.5.0" })).toThrow(/Invalid/);
  expect(() => validateSelection({ install: "install-00000000-0000-0000-0000-000000000000", version: "2.0.0" })).toThrow(/Invalid/);
});

test("F13: engine code imports Pi only through packages/pi-adapter", () => {
  const root = join(import.meta.dir, "..", "..", "..");
  const offenders: string[] = [];
  // The Pi-native tutor and its generated installer copies are not engine source.
  const excluded = new Set([
    join(root, "apps", "sage"), join(root, "packages", "pi-adapter"),
    join(root, "apps", "desktop", "src-tauri", "sidecar"), join(root, "apps", "desktop", "src-tauri", "target"),
  ]);
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const p = join(dir, name);
      if (excluded.has(p)) continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|js)$/.test(name) && /from\s+["']@earendil-works\/pi-|import\(["']@earendil-works\/pi-/.test(readFileSync(p, "utf8"))) offenders.push(p);
    }
  };
  for (const d of ["packages", "apps"]) walk(join(root, d));
  expect(offenders).toEqual([]);
});
