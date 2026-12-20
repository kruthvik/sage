// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { allowsDevOrigin, resolveDevPreview } from "../vite.config.ts";

test("the dev bridge requires the exact localhost origin and same-origin browser requests", () => {
  const headers = { host: "localhost:5173", origin: "http://localhost:5173", "sec-fetch-site": "same-origin" };
  expect(allowsDevOrigin(headers, 5173, true)).toBe(true);
  expect(allowsDevOrigin({ ...headers, origin: undefined }, 5173, true)).toBe(false);
  expect(allowsDevOrigin({ ...headers, origin: "http://localhost:5174" }, 5173, true)).toBe(false);
  expect(allowsDevOrigin({ ...headers, "sec-fetch-site": "cross-site" }, 5173)).toBe(false);
  expect(allowsDevOrigin({ ...headers, host: "example.test:5173" }, 5173)).toBe(false);
});

test("only approved files inside preview roots can be served", () => {
  const home = mkdtempSync(join(tmpdir(), "sage-preview-"));
  try {
    const sources = join(home, "sources"), privateDir = join(home, "agent");
    mkdirSync(sources); mkdirSync(privateDir);
    const notes = join(sources, "notes.md"), secret = join(privateDir, "private.md");
    writeFileSync(notes, "notes"); writeFileSync(secret, "private");
    writeFileSync(join(privateDir, "auth.json"), "{}");
    symlinkSync(privateDir, join(sources, "escape"), "junction");
    expect(resolveDevPreview(home, notes)).toBe(notes);
    expect(resolveDevPreview(home, secret)).toBeUndefined();
    expect(resolveDevPreview(home, join(privateDir, "auth.json"))).toBeUndefined();
    expect(resolveDevPreview(home, join(sources, "escape", "private.md"))).toBeUndefined();
  } finally { rmSync(home, { recursive: true, force: true }); }
});
